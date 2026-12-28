import { PromotionsService } from './promotions.service'
import { EntitlementsService } from '../entitlements/entitlements.service'
import {
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { randomBytes, createHash } from 'crypto'
import { Prisma } from '@assessiq/db'
import { AuthUser } from '@assessiq/types'
import { PrismaService } from '../prisma/prisma.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { ReferralsService } from '../referrals/referrals.service'
import { PaystackClient, type PaystackTransaction } from './paystack.client'
import { activePassWhere, addPass, lockPasses } from './premium'
import { percentOf } from '../referrals/referral-rules'

export type Plan = 'MONTH' | 'SEMESTER'

/**
 * How many times more AI help a pass gives per day, rounded down, or null when it is not clearly more.
 * Both a cost and a request limit apply, so only the smaller increase can be promised.
 */
export function aiMultiplier([premiumUsd, freeUsd, premiumRequests, freeRequests]: [number, number, number, number]) {
  if (!(freeUsd > 0) || !(freeRequests > 0)) return null
  const times = Math.floor(Math.min(premiumUsd / freeUsd, premiumRequests / freeRequests))
  return times >= 2 ? times : null
}

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name)
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RuntimeSettingsService,
    private readonly paystack: PaystackClient,
    private readonly config: ConfigService,
    private readonly entitlements: EntitlementsService,
    private readonly promotions: PromotionsService,
    private readonly referrals: ReferralsService,
  ) {}

  // ─── Plans and status ──────────────────────────────────────────────────────

  async plans() {
    const [month, semester, monthDays, semesterDays, paused] = await Promise.all([
      this.settings.get<number>('billing.monthPriceNgn'),
      this.settings.get<number>('billing.semesterPriceNgn'),
      this.settings.get<number>('billing.monthDays'),
      this.settings.get<number>('billing.semesterDays'),
      this.settings.get<boolean>('billing.salesPaused'),
    ])
    const [premium, free, ...ai] = await Promise.all([
      this.entitlements.policy('PREMIUM'),
      this.entitlements.policy('FREE'),
      this.settings.get<number>('ai.premiumDailyBudgetUsd'),
      this.settings.get<number>('ai.userDailyBudgetUsd'),
      this.settings.get<number>('ai.premiumDailyRequests'),
      this.settings.get<number>('ai.userDailyRequests'),
    ])
    return {
      benefits: premium.limits,
      // What a learner has without a pass, so the difference shown is always the real one
      freeBenefits: free.limits,
      aiMultiplier: aiMultiplier(ai as [number, number, number, number]),
      salesPaused: paused,
      paymentsEnabled: this.paystack.isConfigured() && !paused,
      plans: [
        { id: 'MONTH' as const, name: 'Monthly pass', priceNgn: month, days: monthDays },
        { id: 'SEMESTER' as const, name: 'Semester pass', priceNgn: semester, days: semesterDays },
      ],
    }
  }

  private async days(plan: Plan) {
    return this.settings.get<number>(
      plan === 'MONTH' ? 'billing.monthDays' : 'billing.semesterDays',
    )
  }

  /** Current premium status, from the latest-ending active pass chain. */
  async status(userId: string) {
    const now = new Date()
    const passes = await this.prisma.premiumPass.findMany({
      where: { userId, revokedAt: null, endsAt: { gt: now } },
      orderBy: { endsAt: 'desc' },
      select: { startsAt: true, endsAt: true, source: true, plan: true },
    })
    const active = passes.some((p) => p.startsAt <= now)
    // Passes chain back to back, so the latest end is when premium runs out
    return { premium: active, premiumUntil: active ? passes[0]!.endsAt : null }
  }

  async me(user: AuthUser) {
    const [status, friendDiscountPercent, payments] = await Promise.all([
      this.status(user.id),
      // Set for someone who joined through a friend and has not bought yet
      this.referrals.friendPercent(user.id),
      this.prisma.payment.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          reference: true,
          plan: true,
          amountKobo: true,
          status: true,
          paidAt: true,
          createdAt: true,
          channel: true,
          discountKobo: true,
          baseAmountKobo: true,
        },
      }),
    ])
    return { ...status, friendDiscountPercent, payments }
  }

  // ─── Checkout ─────────────────────────────────────────────────────────────

  private siteUrl() {
    const explicit = this.config.get<string>('NIGHTKLASS_URL')
    if (explicit) return explicit.replace(/\/$/, '')
    return new URL(
      this.config.get<string>('PASSWORD_RESET_URL', 'http://localhost:3002/reset-password'),
    ).origin
  }

  private async assertSales(user: AuthUser) {
    if (user.organizationId !== null || user.role !== 'STUDENT')
      throw new ForbiddenException('Premium is available on Nightklass learner accounts')
    if (await this.settings.get<boolean>('billing.salesPaused'))
      throw new ServiceUnavailableException(
        'Premium sales are paused. Existing purchases can still be confirmed.',
      )
  }

  async quote(user: AuthUser, plan: Plan, code?: string) {
    await this.assertSales(user)
    const baseAmountKobo = Math.round(
      (await this.settings.get<number>(
        plan === 'MONTH' ? 'billing.monthPriceNgn' : 'billing.semesterPriceNgn',
      )) * 100,
    )
    const durationDays = await this.days(plan)
    const policy = await this.entitlements.policy('PREMIUM')
    // A friend's invite code typed here works like following their link
    if (code?.trim() && (await this.referrals.claim(user, code))) code = undefined
    const friendPercent = code?.trim() ? null : await this.referrals.friendPercent(user.id)
    const payment = await this.prisma.$transaction(async (db) => {
      // Serialise code reservations across every buyer before checking its use limits.
      const discount = code?.trim()
        ? await this.promotions.discount(db, code, user.id, plan, baseAmountKobo)
        : { promotionId: null, discountKobo: percentOf(baseAmountKobo, friendPercent ?? 0), existing: null }
      if (discount.existing) return discount.existing
      const amountKobo = baseAmountKobo - discount.discountKobo
      if (amountKobo > 0 && !this.paystack.isConfigured())
        throw new ServiceUnavailableException('Payments are not configured')
      return db.payment.create({
        data: {
          userId: user.id,
          reference: `nk_${randomBytes(12).toString('hex')}`,
          plan,
          baseAmountKobo,
          amountKobo,
          promotionId: discount.promotionId,
          discountKobo: discount.discountKobo,
          durationDays,
          benefits: policy.limits,
          policyVersion: policy.version,
          provider: amountKobo === 0 ? 'promotion' : 'paystack',
          quoteExpiresAt: new Date(Date.now() + 15 * 60_000),
        },
      })
    })
    return {
      reference: payment.reference,
      plan,
      baseAmountKobo: payment.baseAmountKobo,
      amountKobo: payment.amountKobo,
      discountKobo: payment.discountKobo,
      friendDiscount: !payment.promotionId && payment.discountKobo > 0,
      days: payment.durationDays,
      benefits: payment.benefits,
      expiresAt: payment.quoteExpiresAt,
    }
  }

  async checkout(user: AuthUser, plan: Plan, reference?: string) {
    if (user.organizationId !== null || user.role !== 'STUDENT')
      throw new ForbiddenException('Premium is available on Nightklass learner accounts')
    const ref = reference ?? (await this.quote(user, plan)).reference
    const payment = await this.prisma.payment.findFirst({
      where: { reference: ref, userId: user.id, plan },
    })
    if (!payment) throw new NotFoundException('Purchase not found')
    const returnUrl = `${this.siteUrl()}/premium/return?reference=${encodeURIComponent(ref)}`
    if (payment.status === 'SUCCESS') return { reference: ref, authorizationUrl: returnUrl }
    if (payment.status === 'REVERSED')
      throw new ConflictException('This purchase was reversed. Review your payment history.')
    if (payment.authorizationUrl)
      return { reference: ref, authorizationUrl: payment.authorizationUrl }
    await this.assertSales(user)
    if (!payment.initializedAt && payment.quoteExpiresAt && payment.quoteExpiresAt <= new Date())
      throw new ConflictException('This offer expired. Review a fresh price before paying.')
    if (payment.amountKobo === 0) {
      await this.settle({
        reference: ref,
        status: 'success',
        amount: 0,
        requestedAmount: 0,
        currency: 'NGN',
        channel: 'promotion',
        paidAt: new Date().toISOString(),
      })
      return { reference: ref, authorizationUrl: returnUrl }
    }
    const now = new Date()
    const claimed = await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        OR: [{ checkoutLeaseUntil: null }, { checkoutLeaseUntil: { lte: now } }],
      },
      data: {
        initializedAt: payment.initializedAt ?? now,
        checkoutLeaseUntil: new Date(Date.now() + 30_000),
      },
    })
    if (!claimed.count)
      throw new ConflictException(
        'Checkout is already opening. Check this purchase before retrying.',
      )
    const account = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { email: true },
    })
    const { authorizationUrl } = await this.paystack.initialize({
      email: account.email,
      amountKobo: payment.amountKobo,
      reference: ref,
      callbackUrl: `${this.siteUrl()}/premium/return`,
      metadata: { plan, product: 'nightklass-premium', cancel_action: `${this.siteUrl()}/premium` },
    })
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { authorizationUrl, checkoutLeaseUntil: null },
    })
    return { reference: ref, authorizationUrl }
  }

  /** Called from the return page: asks Paystack, then grants the pass if paid. */
  async confirm(user: AuthUser, reference: string) {
    const payment = await this.prisma.payment.findFirst({ where: { reference, userId: user.id } })
    if (!payment) throw new NotFoundException('Payment not found')
    if (
      payment.provider === 'paystack' &&
      payment.initializedAt !== null &&
      ['PENDING', 'FAILED', 'REVIEW', 'SUCCESS'].includes(payment.status) &&
      this.paystack.isConfigured()
    ) {
      await this.settle(await this.paystack.verify(reference))
    }
    const [latest, status] = await Promise.all([
      this.prisma.payment.findUniqueOrThrow({
        where: { reference },
        select: {
          reference: true,
          plan: true,
          amountKobo: true,
          status: true,
          paidAt: true,
          failureReason: true,
        },
      }),
      this.status(user.id),
    ])
    return { payment: latest, ...status }
  }

  // ─── Webhook ──────────────────────────────────────────────────────────────

  /** Paystack webhook. Only signed requests are acted on; unknown events are ignored. */
  async webhook(
    rawBody: Buffer | undefined,
    headers: Record<string, string | string[] | undefined>,
  ) {
    if (!this.paystack.verifyWebhook(rawBody, headers))
      throw new UnauthorizedException('Invalid payment notification')
    const event = JSON.parse(rawBody!.toString('utf8')) as {
      event?: string
      data?: Record<string, any>
    }
    if (!event.event || !event.data) throw new BadRequestException('Invalid payment event')
    const d = event.data
    const reference =
      event.event.startsWith('refund.') || event.event.startsWith('charge.dispute.')
        ? d.transaction?.reference
        : d.reference
    const id = createHash('sha256').update(rawBody!).digest('hex')
    const saved = await this.prisma.paymentEvent.upsert({
      where: { id },
      update: {},
      create: {
        id,
        reference: typeof reference === 'string' ? reference : null,
        event: event.event,
        data: { amount: d.amount ?? null, status: d.status ?? null },
      },
    })
    if (saved.processedAt) return { ok: true }
    if (typeof reference === 'string') {
      // Ask the provider for authoritative state; event ordering cannot decide money state.
      if (event.event === 'charge.success') {
        await this.settle({
          reference,
          status: d.status ?? 'success',
          amount: Number(d.amount),
          requestedAmount: d.requested_amount == null ? null : Number(d.requested_amount),
          currency: d.currency ?? '',
          channel: d.channel ?? null,
          paidAt: d.paid_at ?? null,
        })
      } else if (event.event.startsWith('refund.') || event.event.startsWith('charge.dispute.')) {
        await this.settle(await this.paystack.verify(reference))
      } else if (event.event.startsWith('transfer.')) {
        await this.referrals.checkPayout(reference)
      }
    }
    await this.prisma.paymentEvent.update({ where: { id }, data: { processedAt: new Date() } })
    return { ok: true }
  }

  // ─── Settlement ───────────────────────────────────────────────────────────

  /**
   * Applies a Paystack result to our payment exactly once. A success must match the
   * amount and currency fixed at checkout; anything else never grants premium.
   */
  async settle(tx: PaystackTransaction) {
    const payment = await this.prisma.payment.findUnique({ where: { reference: tx.reference } })
    if (!payment) {
      this.logger.warn(`event=paystack_unknown_reference reference=${tx.reference}`)
      return
    }
    if (tx.status === 'reversed') {
      await this.transaction(payment.userId, async (db) => {
        await db.payment.update({
          where: { id: payment.id },
          data: { status: 'REVERSED', failureReason: 'Payment reversed by provider' },
        })
        await db.premiumPass.updateMany({
          where: { paymentId: payment.id, revokedAt: null },
          data: { revokedAt: new Date() },
        })
        await this.referrals.takeBack(db, payment.id)
        const now = new Date()
        const remaining = await db.premiumPass.findMany({
          where: { userId: payment.userId, revokedAt: null, endsAt: { gt: now } },
          orderBy: { startsAt: 'asc' },
        })
        let cursor = now
        for (const pass of remaining) {
          if (pass.startsAt <= now) {
            cursor = pass.endsAt
            continue
          }
          const endsAt = new Date(
            cursor.getTime() + pass.endsAt.getTime() - pass.startsAt.getTime(),
          )
          await db.premiumPass.update({
            where: { id: pass.id },
            data: { startsAt: cursor, endsAt },
          })
          cursor = endsAt
        }
      })
      return
    }
    if (payment.status === 'SUCCESS' || payment.status === 'REVERSED') return

    if (tx.status === 'success') {
      if (
        !Number.isSafeInteger(tx.amount) ||
        tx.amount < 0 ||
        (tx.requestedAmount != null && !Number.isSafeInteger(tx.requestedAmount))
      )
        throw new BadRequestException('Invalid payment amount')
      // When fees are passed on to the customer, amount includes them and requested_amount is our price
      const price = tx.requestedAmount ?? tx.amount
      if (
        price !== payment.amountKobo ||
        tx.amount < payment.amountKobo ||
        tx.currency !== payment.currency
      ) {
        this.logger.error(
          `event=paystack_amount_mismatch reference=${tx.reference} expected=${payment.amountKobo}${payment.currency} got=${price}/${tx.amount}${tx.currency}`,
        )
        await this.prisma.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: {
            status: 'REVIEW',
            failureReason: 'Amount or currency did not match the checkout',
          },
        })
        return
      }
      const days = payment.durationDays ?? (await this.days(payment.plan))
      const rates = await this.referrals.rates()
      const granted = await this.transaction(payment.userId, async (db) => {
        const claimed = await db.payment.updateMany({
          where: { id: payment.id, status: { in: ['PENDING', 'FAILED', 'REVIEW'] } },
          data: {
            status: 'SUCCESS',
            failureReason: null,
            channel: tx.channel,
            paidAt: tx.paidAt ? new Date(tx.paidAt) : new Date(),
          },
        })
        if (claimed.count === 0) return // the webhook and the return page raced; the other one won
        await addPass(db, payment.userId, days, {
          source: payment.provider === 'promotion' ? 'PROMOTION' : 'PAYSTACK',
          plan: payment.plan,
          paymentId: payment.id,
          benefits: (payment.benefits as Prisma.InputJsonValue) ?? undefined,
          policyVersion: payment.policyVersion ?? undefined,
        })
        await this.referrals.earn(db, payment, rates)
        return true
      })
      if (granted)
        this.logger.log(`event=premium_purchased reference=${tx.reference} plan=${payment.plan}`)
      return
    }

    // Abandoned or pending checkouts can still be paid; only a definite failure closes them
    if (['failed', 'reversed'].includes(tx.status)) {
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: 'PENDING' },
        data: { status: 'FAILED', failureReason: `Paystack reported ${tx.status}` },
      })
    }
  }

  // ─── Passes (shared with the admin grant) ─────────────────────────────────

  /** Serialises pass changes per user so stacked passes never overlap. */
  async transaction<T>(userId: string, fn: (db: Prisma.TransactionClient) => Promise<T>) {
    return this.prisma.$transaction(async (db) => {
      await lockPasses(db, userId)
      return fn(db)
    })
  }

  async operations() {
    const pendingWhere = {
      status: 'PENDING' as const,
      initializedAt: { not: null },
      createdAt: { lt: new Date(Date.now() - 600_000) },
    }
    const [pending, review, queuedEvents, payments, events] = await Promise.all([
      this.prisma.payment.count({ where: pendingWhere }),
      this.prisma.payment.count({ where: { status: 'REVIEW' } }),
      this.prisma.paymentEvent.count({ where: { processedAt: null } }),
      this.prisma.payment.findMany({
        where: { OR: [pendingWhere, { status: 'REVIEW' }] },
        orderBy: { updatedAt: 'desc' },
        take: 30,
        select: {
          reference: true,
          userId: true,
          amountKobo: true,
          status: true,
          failureReason: true,
          createdAt: true,
        },
      }),
      this.prisma.paymentEvent.findMany({
        where: { event: { startsWith: 'refund.' } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ])
    return { pending, review, queuedEvents, payments, events }
  }

  async verifyAsAdmin(reference: string, reason: string, actorId: string) {
    await this.prisma.$transaction(async (db) => {
      await this.entitlements.owner(db, actorId)
      if (!(await db.payment.findUnique({ where: { reference } })))
        throw new NotFoundException('Payment not found')
      await db.nightklassAdminAudit.create({
        data: {
          actorId,
          action: 'payment.verify',
          resourceType: 'payment',
          resourceId: reference,
          metadata: { reason },
        },
      })
    })
    const payment = await this.prisma.payment.findUniqueOrThrow({ where: { reference } })
    if (payment.provider === 'paystack') await this.settle(await this.paystack.verify(reference))
    return this.prisma.payment.findUniqueOrThrow({
      where: { reference },
      select: { reference: true, status: true, amountKobo: true, failureReason: true },
    })
  }

  isActive(userId: string) {
    return this.prisma.premiumPass
      .findFirst({ where: activePassWhere(userId), select: { id: true } })
      .then(Boolean)
  }
}
