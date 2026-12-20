import { EntitlementsService } from '../entitlements/entitlements.service'
import {
  ForbiddenException,
  UnauthorizedException,
  BadRequestException,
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
import { PaystackClient, type PaystackTransaction } from './paystack.client'
import { activePassWhere, addPass, lockPasses } from './premium'

export type Plan = 'MONTH' | 'SEMESTER'

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name)
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RuntimeSettingsService,
    private readonly paystack: PaystackClient,
    private readonly config: ConfigService,
    private readonly entitlements: EntitlementsService,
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
    return {
      paymentsEnabled: this.paystack.isConfigured() && !paused,
      plans: [
        { id: 'MONTH' as const, name: 'Monthly pass', priceNgn: month, days: monthDays },
        { id: 'SEMESTER' as const, name: 'Semester pass', priceNgn: semester, days: semesterDays },
      ],
    }
  }

  private async days(plan: Plan) {
    return this.settings.get<number>(plan === 'MONTH' ? 'billing.monthDays' : 'billing.semesterDays')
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
    const [status, payments] = await Promise.all([
      this.status(user.id),
      this.prisma.payment.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { reference: true, plan: true, amountKobo: true, status: true, paidAt: true, createdAt: true, channel: true },
      }),
    ])
    return { ...status, payments }
  }

  // ─── Checkout ─────────────────────────────────────────────────────────────

  private siteUrl() {
    const explicit = this.config.get<string>('NIGHTKLASS_URL')
    if (explicit) return explicit.replace(/\/$/, '')
    return new URL(this.config.get<string>('PASSWORD_RESET_URL', 'http://localhost:3002/reset-password')).origin
  }

  async checkout(user: AuthUser, plan: Plan) {
    // Premium is a Nightklass learner product
    if (user.organizationId !== null || user.role !== 'STUDENT')
      throw new ForbiddenException('Premium is available on Nightklass learner accounts')
    if (await this.settings.get<boolean>('billing.salesPaused'))
      throw new ServiceUnavailableException('Premium sales are paused for now. Please try again later.')
    const account = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } })
    const price = await this.settings.get<number>(plan === 'MONTH' ? 'billing.monthPriceNgn' : 'billing.semesterPriceNgn')
    const amountKobo = Math.round(price * 100)
    if (!this.paystack.isConfigured()) throw new ServiceUnavailableException('Payments are not configured')
    const policy = await this.entitlements.policy('PREMIUM')
    const durationDays = await this.days(plan)
    const reference = `nk_${randomBytes(12).toString('hex')}`

    // Record first, so a payment Paystack confirms is always ours to match
    await this.prisma.payment.create({ data: { userId: user.id, reference, plan, amountKobo, durationDays, benefits: policy.limits, policyVersion: policy.version, initializedAt: new Date() } })
    const site = this.siteUrl()
    const { authorizationUrl } = await this.paystack.initialize({
      email: account.email,
      amountKobo,
      reference,
      callbackUrl: `${site}/premium/return`,
      metadata: { plan, product: 'nightklass-premium', cancel_action: `${site}/premium` },
    })
    await this.prisma.payment.update({ where: { reference }, data: { authorizationUrl } })
    return { reference, authorizationUrl }
  }

  /** Called from the return page: asks Paystack, then grants the pass if paid. */
  async confirm(user: AuthUser, reference: string) {
    const payment = await this.prisma.payment.findFirst({ where: { reference, userId: user.id } })
    if (!payment) throw new NotFoundException('Payment not found')
    if (['PENDING', 'FAILED', 'REVIEW', 'SUCCESS'].includes(payment.status) && this.paystack.isConfigured()) {
      await this.settle(await this.paystack.verify(reference))
    }
    const [latest, status] = await Promise.all([
      this.prisma.payment.findUniqueOrThrow({
        where: { reference },
        select: { reference: true, plan: true, amountKobo: true, status: true, paidAt: true, failureReason: true },
      }),
      this.status(user.id),
    ])
    return { payment: latest, ...status }
  }

  // ─── Webhook ──────────────────────────────────────────────────────────────

  /** Paystack webhook. Only signed requests are acted on; unknown events are ignored. */
  async webhook(rawBody: Buffer | undefined, headers: Record<string, string | string[] | undefined>) {
    if (!this.paystack.verifyWebhook(rawBody, headers)) throw new UnauthorizedException('Invalid payment notification')
    const event = JSON.parse(rawBody!.toString('utf8')) as { event?: string; data?: Record<string, any> }
    if (!event.event || !event.data) throw new BadRequestException('Invalid payment event')
    const d = event.data
    const reference = event.event.startsWith('refund.') || event.event.startsWith('charge.dispute.')
      ? d.transaction?.reference : d.reference
    const id = createHash('sha256').update(rawBody!).digest('hex')
    const saved = await this.prisma.paymentEvent.upsert({
      where: { id }, update: {}, create: { id, reference: typeof reference === 'string' ? reference : null,
        event: event.event, data: { amount: d.amount ?? null, status: d.status ?? null } },
    })
    if (saved.processedAt) return { ok: true }
    if (typeof reference === 'string') {
      // Ask the provider for authoritative state; event ordering cannot decide money state.
      if (event.event === 'charge.success') {
        await this.settle({ reference, status: d.status ?? 'success', amount: Number(d.amount),
          requestedAmount: d.requested_amount == null ? null : Number(d.requested_amount),
          currency: d.currency ?? '', channel: d.channel ?? null, paidAt: d.paid_at ?? null })
      } else if (event.event.startsWith('refund.') || event.event.startsWith('charge.dispute.')) {
        await this.settle(await this.paystack.verify(reference))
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
      await this.transaction(payment.userId, async db => {
        await db.payment.update({ where: { id: payment.id }, data: { status: 'REVERSED', failureReason: 'Payment reversed by provider' } })
        await db.premiumPass.updateMany({ where: { paymentId: payment.id, revokedAt: null }, data: { revokedAt: new Date() } })
        const now = new Date()
        const remaining = await db.premiumPass.findMany({ where: { userId: payment.userId, revokedAt: null, endsAt: { gt: now } }, orderBy: { startsAt: 'asc' } })
        let cursor = now
        for (const pass of remaining) {
          if (pass.startsAt <= now) { cursor = pass.endsAt; continue }
          const endsAt = new Date(cursor.getTime() + pass.endsAt.getTime() - pass.startsAt.getTime())
          await db.premiumPass.update({ where: { id: pass.id }, data: { startsAt: cursor, endsAt } })
          cursor = endsAt
        }
      })
      return
    }
    if (payment.status === 'SUCCESS' || payment.status === 'REVERSED') return

    if (tx.status === 'success') {
      if (!Number.isSafeInteger(tx.amount) || tx.amount < 0 || (tx.requestedAmount != null && !Number.isSafeInteger(tx.requestedAmount))) throw new BadRequestException('Invalid payment amount')
      // When fees are passed on to the customer, amount includes them and requested_amount is our price
      const price = tx.requestedAmount ?? tx.amount
      if (price !== payment.amountKobo || tx.amount < payment.amountKobo || tx.currency !== payment.currency) {
        this.logger.error(
          `event=paystack_amount_mismatch reference=${tx.reference} expected=${payment.amountKobo}${payment.currency} got=${price}/${tx.amount}${tx.currency}`,
        )
        await this.prisma.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: { status: 'REVIEW', failureReason: 'Amount or currency did not match the checkout' },
        })
        return
      }
      const days = payment.durationDays ?? await this.days(payment.plan)
      await this.transaction(payment.userId, async (db) => {
        const claimed = await db.payment.updateMany({
          where: { id: payment.id, status: { in: ['PENDING', 'FAILED', 'REVIEW'] } },
          data: { status: 'SUCCESS', channel: tx.channel, paidAt: tx.paidAt ? new Date(tx.paidAt) : new Date() },
        })
        if (claimed.count === 0) return // the webhook and the return page raced; the other one won
        await addPass(db, payment.userId, days, { source: 'PAYSTACK', plan: payment.plan, paymentId: payment.id, benefits: payment.benefits as Prisma.InputJsonValue ?? undefined, policyVersion: payment.policyVersion ?? undefined })
      })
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

  isActive(userId: string) {
    return this.prisma.premiumPass.findFirst({ where: activePassWhere(userId), select: { id: true } }).then(Boolean)
  }
}
