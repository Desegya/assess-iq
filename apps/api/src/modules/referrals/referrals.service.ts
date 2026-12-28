import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { randomBytes } from 'node:crypto'
import { Prisma } from '@assessiq/db'
import { AuthUser } from '@assessiq/types'
import { PaystackClient, PaystackRejected, type PaystackTransfer } from '../billing/paystack.client'
import { EntitlementsService } from '../entitlements/entitlements.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { PrismaService } from '../prisma/prisma.service'
import { cleanCode, firstName, inbox, newReferralCode, payoutState, percentOf } from './referral-rules'

type DB = Prisma.TransactionClient
type Payout = Prisma.ReferralPayoutGetPayload<object>
const DAY = 86_400_000
const PAYOUT_LOCK = 610101305
/** After sign-up, how long a friend's code can still be typed in (for people who joined in the app). */
const CLAIM_DAYS = 7
/** Paystack not knowing a transfer this long after we sent it means it never arrived there. */
const LOST_AFTER_MS = 10 * 60_000
const HOLDS_MONEY = ['REQUESTED', 'SENDING', 'PAID'] as const

export interface Rates {
  enabled: boolean
  percent: number
  friendPercent: number
  purchasesPerFriend: number
  holdDays: number
  minimumPayoutNgn: number
}

/** A real purchase: money was paid. Free passes from promotions never count. */
const paidPurchase = (userId: string) =>
  ({
    userId,
    provider: 'paystack',
    amountKobo: { gt: 0 },
    status: { in: ['SUCCESS', 'REVERSED'] },
  }) satisfies Prisma.PaymentWhereInput

@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name)
  private bankList: { at: number; banks: { code: string; name: string }[] } | null = null

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RuntimeSettingsService,
    private readonly paystack: PaystackClient,
    private readonly config: ConfigService,
    private readonly entitlements: EntitlementsService,
  ) {}

  async rates(): Promise<Rates> {
    const [enabled, percent, friendPercent, purchasesPerFriend, holdDays, minimumPayoutNgn] =
      await Promise.all([
        this.settings.get<boolean>('referrals.enabled'),
        this.settings.get<number>('referrals.percent'),
        this.settings.get<number>('referrals.friendPercent'),
        this.settings.get<number>('referrals.purchasesPerFriend'),
        this.settings.get<number>('referrals.holdDays'),
        this.settings.get<number>('referrals.minimumPayoutNgn'),
      ])
    return { enabled, percent, friendPercent, purchasesPerFriend, holdDays, minimumPayoutNgn }
  }

  // ─── Joining through a friend ─────────────────────────────────────────────

  private referrer(code: string) {
    return this.prisma.user.findFirst({
      where: {
        referralCode: cleanCode(code),
        role: 'STUDENT',
        organizationId: null,
        status: 'ACTIVE',
        deletedAt: null,
      },
      select: { id: true, name: true, email: true },
    })
  }

  async invite(code: string) {
    const rates = await this.rates()
    const referrer = rates.enabled && code.length <= 40 ? await this.referrer(code) : null
    return referrer
      ? { valid: true, name: firstName(referrer.name), friendPercent: rates.friendPercent }
      : { valid: false }
  }

  /** At sign-up. Never throws: an invite problem must not cost someone their account. */
  async joined(friend: { id: string; email: string }, code?: string) {
    if (!code?.trim()) return
    try {
      if (!(await this.rates()).enabled) return
      const referrer = await this.referrer(code)
      if (!referrer || inbox(referrer.email) === inbox(friend.email)) return
      await this.prisma.referral.create({ data: { friendId: friend.id, referrerId: referrer.id } })
    } catch (error) {
      this.logger.error(`event=referral_join_failed error=${error instanceof Error ? error.message : error}`)
    }
  }

  /** At checkout. True when the code is a friend's and now applies; false when it is not an invite code. */
  async claim(user: AuthUser, code: string): Promise<boolean> {
    if (!(await this.rates()).enabled) return false
    if (await this.prisma.promotion.findUnique({ where: { code: cleanCode(code) }, select: { id: true } }))
      return false
    const referrer = await this.referrer(code)
    if (!referrer) return false
    const me = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { email: true, createdAt: true, invitedBy: { select: { referrerId: true } } },
    })
    if (me.invitedBy?.referrerId === referrer.id) return true
    if (referrer.id === user.id || inbox(referrer.email) === inbox(me.email))
      throw new BadRequestException('This is your own invite code. Share it with a friend instead.')
    if (me.invitedBy) throw new BadRequestException('You already joined through another friend’s invite.')
    if (
      Date.now() - me.createdAt.getTime() > CLAIM_DAYS * DAY ||
      (await this.prisma.payment.count({ where: paidPurchase(user.id) }))
    )
      throw new BadRequestException(
        `Invite codes work for new students, in the first ${CLAIM_DAYS} days after signing up.`,
      )
    await this.prisma.referral.upsert({
      where: { friendId: user.id },
      create: { friendId: user.id, referrerId: referrer.id },
      update: {},
    })
    return true
  }

  /** The discount on a first purchase for someone a friend invited, or null when there is none. */
  async friendPercent(userId: string): Promise<number | null> {
    const { enabled, friendPercent } = await this.rates()
    if (!enabled || !friendPercent) return null
    const [invited, bought] = await Promise.all([
      this.prisma.referral.findUnique({ where: { friendId: userId }, select: { friendId: true } }),
      this.prisma.payment.count({ where: paidPurchase(userId) }),
    ])
    return invited && !bought ? friendPercent : null
  }

  // ─── Earning (called while a payment settles, in its transaction) ─────────

  /** The buyer's pass lock is held, so their purchases are counted one at a time. */
  async earn(
    db: DB,
    payment: { id: string; userId: string; amountKobo: number; provider: string },
    rates: Rates,
  ) {
    if (!rates.enabled || payment.provider !== 'paystack' || payment.amountKobo <= 0) return
    const referral = await db.referral.findUnique({
      where: { friendId: payment.userId },
      include: { referrer: { select: { status: true, deletedAt: true } } },
    })
    if (!referral || referral.referrer.deletedAt || referral.referrer.status !== 'ACTIVE') return
    const earlier = await db.payment.count({
      where: { ...paidPurchase(payment.userId), id: { not: payment.id } },
    })
    const amountKobo = percentOf(payment.amountKobo, rates.percent)
    if (earlier >= rates.purchasesPerFriend || amountKobo <= 0) return
    await db.referralEarning.create({
      data: {
        referrerId: referral.referrerId,
        friendId: payment.userId,
        paymentId: payment.id,
        saleKobo: payment.amountKobo,
        percent: rates.percent,
        amountKobo,
        availableAt: new Date(Date.now() + rates.holdDays * DAY),
      },
    })
  }

  /** A refunded sale earns nothing. If it was already paid out, later earnings make up for it. */
  async takeBack(db: DB, paymentId: string) {
    await db.referralEarning.updateMany({
      where: { paymentId, reversedAt: null },
      data: { reversedAt: new Date() },
    })
  }

  // ─── The learner's page ───────────────────────────────────────────────────

  private async balance(db: DB, userId: string) {
    const now = new Date()
    const [waiting, ready, out, paid] = await Promise.all([
      db.referralEarning.aggregate({
        where: { referrerId: userId, reversedAt: null, availableAt: { gt: now } },
        _sum: { amountKobo: true },
      }),
      db.referralEarning.aggregate({
        where: { referrerId: userId, reversedAt: null, availableAt: { lte: now } },
        _sum: { amountKobo: true },
      }),
      db.referralPayout.aggregate({
        where: { userId, status: { in: [...HOLDS_MONEY] } },
        _sum: { amountKobo: true },
      }),
      db.referralPayout.aggregate({ where: { userId, status: 'PAID' }, _sum: { amountKobo: true } }),
    ])
    return {
      waitingKobo: waiting._sum.amountKobo ?? 0,
      availableKobo: (ready._sum.amountKobo ?? 0) - (out._sum.amountKobo ?? 0),
      paidKobo: paid._sum.amountKobo ?? 0,
    }
  }

  private assertLearner(user: AuthUser) {
    if (user.organizationId !== null || user.role !== 'STUDENT')
      throw new ForbiddenException('Refer and earn is for NightKlass student accounts')
  }

  private async code(userId: string): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const { referralCode } = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { referralCode: true },
      })
      if (referralCode) return referralCode
      try {
        await this.prisma.user.updateMany({
          where: { id: userId, referralCode: null },
          data: { referralCode: newReferralCode() },
        })
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error
      }
    }
    throw new ConflictException('Could not make your invite link. Please try again.')
  }

  private siteUrl() {
    return (this.config.get<string>('NIGHTKLASS_URL') || 'http://localhost:3002').replace(/\/$/, '')
  }

  /** Open to everyone while it runs; afterwards only to those who earned something. */
  async open(user: AuthUser) {
    if (user.organizationId !== null || user.role !== 'STUDENT') return { open: false }
    if ((await this.rates()).enabled) return { open: true }
    return { open: !!(await this.prisma.referralEarning.count({ where: { referrerId: user.id } })) }
  }

  async me(user: AuthUser) {
    this.assertLearner(user)
    const rates = await this.rates()
    const [code, balance, friends, friendCount, earnings, payouts, bank] = await Promise.all([
      rates.enabled ? this.code(user.id) : null,
      this.balance(this.prisma, user.id),
      this.prisma.referral.findMany({
        where: { referrerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { friendId: true, createdAt: true, friend: { select: { name: true, deletedAt: true } } },
      }),
      this.prisma.referral.count({ where: { referrerId: user.id } }),
      this.prisma.referralEarning.findMany({
        where: { referrerId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: { friendId: true, amountKobo: true, availableAt: true, reversedAt: true },
      }),
      this.prisma.referralPayout.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          amountKobo: true,
          status: true,
          note: true,
          bankName: true,
          accountNumber: true,
          createdAt: true,
          paidAt: true,
        },
      }),
      this.prisma.referralBankAccount.findUnique({ where: { userId: user.id } }),
    ])
    return {
      ...rates,
      code,
      link: code && `${this.siteUrl()}/register?ref=${code}`,
      balance: { ...balance, availableKobo: Math.max(0, balance.availableKobo) },
      friendCount,
      friends: friends.map((f) => {
        const mine = earnings.filter((e) => e.friendId === f.friendId)
        const kept = mine.filter((e) => !e.reversedAt)
        return {
          name: f.friend.deletedAt ? 'A friend' : firstName(f.friend.name),
          joinedAt: f.createdAt,
          earnedKobo: kept.reduce((sum, e) => sum + e.amountKobo, 0),
          readyAt: kept.find((e) => e.availableAt > new Date())?.availableAt ?? null,
          refunded: mine.length > 0 && kept.length === 0,
        }
      }),
      payouts: payouts.map(({ accountNumber, note, ...p }) => ({
        ...p,
        // Owner-facing notes about Paystack stay in admin until the outcome is final
        note: p.status === 'REJECTED' || p.status === 'FAILED' ? note : null,
        account: `${p.bankName} ••${accountNumber.slice(-4)}`,
      })),
      bank: bank && {
        bankCode: bank.bankCode,
        bankName: bank.bankName,
        accountName: bank.accountName,
        ending: bank.accountNumber.slice(-4),
      },
    }
  }

  async banks() {
    if (!this.bankList || Date.now() - this.bankList.at > DAY)
      this.bankList = { at: Date.now(), banks: await this.paystack.banks() }
    return this.bankList.banks
  }

  async saveBank(user: AuthUser, bankCode: string, accountNumber: string) {
    this.assertLearner(user)
    const bank = (await this.banks()).find((b) => b.code === bankCode)
    if (!bank) throw new BadRequestException('Choose your bank')
    let accountName: string
    try {
      accountName = await this.paystack.accountName(bankCode, accountNumber)
    } catch (error) {
      if (error instanceof PaystackRejected)
        throw new BadRequestException('That account was not found. Check the bank and the number.')
      throw error
    }
    const data = { bankCode, bankName: bank.name, accountNumber, accountName }
    await this.prisma.referralBankAccount.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    })
    return { bankCode, bankName: bank.name, accountName, ending: accountNumber.slice(-4) }
  }

  async requestPayout(user: AuthUser) {
    this.assertLearner(user)
    const { minimumPayoutNgn } = await this.rates()
    return this.locked(user.id, async (db) => {
      const account = await db.user.findUniqueOrThrow({
        where: { id: user.id },
        select: { emailVerifiedAt: true, referralBankAccount: true },
      })
      if (!account.emailVerifiedAt)
        throw new BadRequestException('Confirm your email first. You can resend it from your account page.')
      const bank = account.referralBankAccount
      if (!bank) throw new BadRequestException('Add your bank account first.')
      if (await db.referralPayout.count({ where: { userId: user.id, status: { in: ['REQUESTED', 'SENDING'] } } }))
        throw new ConflictException('You already have a withdrawal on the way.')
      const { availableKobo } = await this.balance(db, user.id)
      if (availableKobo < minimumPayoutNgn * 100)
        throw new BadRequestException(
          `You can withdraw once you have ₦${minimumPayoutNgn.toLocaleString('en-NG')} ready.`,
        )
      const { bankCode, bankName, accountNumber, accountName } = bank
      const payout = await db.referralPayout.create({
        data: {
          userId: user.id,
          amountKobo: availableKobo,
          reference: `nkp_${randomBytes(12).toString('hex')}`,
          bankCode,
          bankName,
          accountNumber,
          accountName,
        },
        select: { id: true, amountKobo: true, status: true },
      })
      this.logger.log(`event=referral_payout_requested id=${payout.id}`)
      return payout
    })
  }

  /** One money change per learner at a time. */
  private locked<T>(userId: string, fn: (db: DB) => Promise<T>) {
    return this.prisma.$transaction(
      async (db) => {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(${PAYOUT_LOCK}::int, hashtext(${userId}))`
        return fn(db)
      },
      { timeout: 15_000 },
    )
  }

  // ─── Paying out (owner) ───────────────────────────────────────────────────

  private async payout(id: string) {
    const payout = await this.prisma.referralPayout.findUnique({ where: { id } })
    if (!payout) throw new NotFoundException('Withdrawal not found')
    return payout
  }

  private audit(db: DB, actorId: string, action: string, payout: Payout, reason?: string) {
    return db.nightklassAdminAudit.create({
      data: {
        actorId,
        action,
        resourceType: 'referral-payout',
        resourceId: payout.id,
        metadata: { amountKobo: payout.amountKobo, reference: payout.reference, ...(reason ? { reason } : {}) },
      },
    })
  }

  async approve(id: string, actorId: string) {
    const { userId } = await this.payout(id)
    const payout = await this.locked(userId, async (db) => {
      await this.entitlements.owner(db, actorId)
      const row = await db.referralPayout.findUniqueOrThrow({ where: { id }, include: { user: true } })
      if (row.status !== 'REQUESTED') throw new ConflictException('This withdrawal has already been handled.')
      if (row.user.deletedAt || row.user.status !== 'ACTIVE')
        throw new ConflictException('This learner’s account is not active. Reject the withdrawal instead.')
      // A sale may have been refunded since they asked
      if ((await this.balance(db, userId)).availableKobo < 0)
        throw new ConflictException(
          'A sale was refunded after this was requested, so it is now too much. Reject it and they can ask again.',
        )
      await this.audit(db, actorId, 'referral-payout.approve', row)
      return db.referralPayout.update({
        where: { id },
        data: {
          status: 'SENDING',
          decidedById: actorId,
          decidedAt: new Date(),
          nextCheckAt: new Date(Date.now() + 60_000),
          note: null,
        },
      })
    })
    await this.send(payout)
    return this.outcome(id)
  }

  /**
   * Asks Paystack to pay. The same reference is used every time, so a repeat can never pay twice.
   * Only a clear "no" from Paystack puts it back in the queue; an unclear answer is checked later.
   */
  private async send(payout: Payout) {
    let recipientCode = payout.recipientCode
    try {
      if (!recipientCode) {
        recipientCode = await this.paystack.createRecipient({
          name: payout.accountName,
          accountNumber: payout.accountNumber,
          bankCode: payout.bankCode,
        })
        await this.prisma.referralPayout.update({ where: { id: payout.id }, data: { recipientCode } })
      }
    } catch (error) {
      // No transfer was attempted, so nothing can have been sent
      return this.backToQueue(payout.id, reasonFor(error))
    }
    try {
      await this.apply(
        payout,
        await this.paystack.transfer({
          amountKobo: payout.amountKobo,
          recipientCode,
          reference: payout.reference,
          reason: 'NightKlass refer and earn',
        }),
      )
    } catch (error) {
      if (!(error instanceof PaystackRejected)) {
        this.logger.warn(`event=referral_payout_unclear id=${payout.id}`)
        return
      }
      // Refused, perhaps because an earlier try already went through under this reference
      const known = await this.lookUp(payout.reference).catch(() => 'unclear' as const)
      if (known === null) await this.backToQueue(payout.id, reasonFor(error))
      else if (known !== 'unclear') await this.apply(payout, known)
    }
  }

  /** Paystack's record of a transfer, or null when it has none. */
  private async lookUp(reference: string): Promise<PaystackTransfer | null> {
    try {
      return await this.paystack.verifyTransfer(reference)
    } catch (error) {
      if (error instanceof PaystackRejected && [400, 404].includes(error.httpStatus) && /not found|invalid/i.test(error.reason))
        return null
      throw error
    }
  }

  private backToQueue(id: string, note: string) {
    return this.prisma.referralPayout.updateMany({
      where: { id, status: 'SENDING' },
      data: { status: 'REQUESTED', note, needsOtp: false, nextCheckAt: null },
    })
  }

  private async apply(payout: Payout, transfer: PaystackTransfer) {
    if (transfer.amount !== payout.amountKobo) {
      this.logger.error(`event=referral_payout_amount_mismatch id=${payout.id}`)
      await this.prisma.referralPayout.update({
        where: { id: payout.id },
        data: { note: 'Paystack shows a different amount. Check this transfer in Paystack.' },
      })
      return
    }
    const status = payoutState(transfer.status)
    const { count } = await this.prisma.referralPayout.updateMany({
      // A paid transfer can still be returned by the bank; a failed one never comes back
      where: { id: payout.id, status: status === 'FAILED' ? { in: ['SENDING', 'PAID'] } : 'SENDING' },
      data: {
        status,
        transferCode: transfer.transferCode ?? payout.transferCode,
        needsOtp: transfer.status === 'otp',
        nextCheckAt: status === 'SENDING' ? new Date(Date.now() + 5 * 60_000) : null,
        paidAt: status === 'PAID' ? new Date() : null,
        note:
          status === 'FAILED'
            ? 'The bank did not accept the transfer. The money is back in your balance; check your account details and try again.'
            : null,
      },
    })
    if (count) this.logger.log(`event=referral_payout_${status.toLowerCase()} id=${payout.id}`)
    else if (status === 'PAID') {
      const now = await this.prisma.referralPayout.findUnique({ where: { id: payout.id } })
      if (now && now.status !== 'PAID')
        this.logger.error(`event=referral_payout_paid_after_close id=${payout.id} status=${now.status}`)
    }
  }

  async finishWithOtp(id: string, otp: string, actorId: string) {
    const payout = await this.payout(id)
    if (payout.status !== 'SENDING' || !payout.needsOtp || !payout.transferCode)
      throw new ConflictException('Paystack is not waiting for a code on this withdrawal.')
    await this.prisma.$transaction(async (db) => {
      await this.entitlements.owner(db, actorId)
      await this.audit(db, actorId, 'referral-payout.code', payout)
    })
    try {
      await this.paystack.finalizeTransfer(payout.transferCode, otp)
    } catch (error) {
      if (error instanceof PaystackRejected) throw new BadRequestException(`Paystack said: ${error.reason}`)
      throw error
    }
    await this.checkPayout(payout.reference)
    return this.outcome(id)
  }

  async reject(id: string, reason: string, actorId: string) {
    const { userId } = await this.payout(id)
    await this.locked(userId, async (db) => {
      await this.entitlements.owner(db, actorId)
      const row = await db.referralPayout.findUniqueOrThrow({ where: { id } })
      if (row.status !== 'REQUESTED') throw new ConflictException('This withdrawal has already been handled.')
      await db.referralPayout.update({
        where: { id },
        data: { status: 'REJECTED', note: reason, decidedById: actorId, decidedAt: new Date() },
      })
      await this.audit(db, actorId, 'referral-payout.reject', row, reason)
    })
    return this.outcome(id)
  }

  private outcome(id: string) {
    return this.prisma.referralPayout.findUniqueOrThrow({
      where: { id },
      select: { id: true, status: true, note: true, needsOtp: true },
    })
  }

  /** From a webhook or the timer: asks Paystack what really happened. */
  async checkPayout(reference: string) {
    const payout = await this.prisma.referralPayout.findUnique({ where: { reference } })
    if (!payout) return // a transfer made by hand in Paystack
    const transfer = await this.lookUp(reference)
    if (transfer) return this.apply(payout, transfer)
    if (payout.decidedAt && Date.now() - payout.decidedAt.getTime() > LOST_AFTER_MS)
      await this.backToQueue(payout.id, 'Paystack has no record of this transfer, so nothing was sent. Try again.')
  }

  async checkSending() {
    const now = new Date()
    const rows = await this.prisma.referralPayout.findMany({
      where: { status: 'SENDING', nextCheckAt: { lte: now } },
      orderBy: { nextCheckAt: 'asc' },
      take: 10,
    })
    for (const row of rows) {
      const claimed = await this.prisma.referralPayout.updateMany({
        where: { id: row.id, status: 'SENDING', nextCheckAt: { lte: now } },
        data: { nextCheckAt: new Date(Date.now() + 5 * 60_000) },
      })
      if (!claimed.count) continue
      await this.checkPayout(row.reference).catch(() =>
        this.logger.warn(`event=referral_payout_check_failed id=${row.id}`),
      )
    }
  }

  // ─── Admin page ───────────────────────────────────────────────────────────

  async adminOverview(actorId: string) {
    const admin = await this.prisma.nightklassAdmin.findUnique({ where: { userId: actorId } })
    const owner = admin?.role === 'OWNER'
    const select = {
      id: true,
      userId: true,
      amountKobo: true,
      status: true,
      reference: true,
      bankCode: true,
      bankName: true,
      accountNumber: true,
      accountName: true,
      needsOtp: true,
      note: true,
      createdAt: true,
      paidAt: true,
      user: { select: { name: true, email: true, createdAt: true } },
    } satisfies Prisma.ReferralPayoutSelect
    const [rates, open, recent, joined, sales, waiting, paid, paystackKobo] = await Promise.all([
      this.rates(),
      this.prisma.referralPayout.findMany({
        where: { status: { in: ['REQUESTED', 'SENDING'] } },
        orderBy: { createdAt: 'asc' },
        take: 50,
        select,
      }),
      this.prisma.referralPayout.findMany({
        where: { status: { in: ['PAID', 'FAILED', 'REJECTED'] } },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select,
      }),
      this.prisma.referral.count(),
      this.prisma.referralEarning.aggregate({
        where: { reversedAt: null },
        _count: true,
        _sum: { saleKobo: true, amountKobo: true },
      }),
      this.prisma.referralPayout.aggregate({
        where: { status: { in: ['REQUESTED', 'SENDING'] } },
        _sum: { amountKobo: true },
      }),
      this.prisma.referralPayout.aggregate({ where: { status: 'PAID' }, _sum: { amountKobo: true } }),
      owner && this.paystack.isConfigured() ? this.paystack.balanceKobo().catch(() => null) : null,
    ])
    const hide = (n: string) => (owner ? n : `••••••${n.slice(-4)}`)
    return {
      rates,
      paystackKobo,
      totals: {
        friendsJoined: joined,
        sales: sales._count,
        salesKobo: sales._sum.saleKobo ?? 0,
        earnedKobo: sales._sum.amountKobo ?? 0,
        requestedKobo: waiting._sum.amountKobo ?? 0,
        paidKobo: paid._sum.amountKobo ?? 0,
      },
      open: await Promise.all(
        open.map(async ({ bankCode, accountNumber, ...p }) => ({
          ...p,
          accountNumber: hide(accountNumber),
          ...(await this.evidence(p.userId, bankCode, accountNumber)),
        })),
      ),
      recent: recent.map(({ bankCode: _, accountNumber, ...p }) => ({ ...p, accountNumber: hide(accountNumber) })),
    }
  }

  /** What an owner needs to spot someone inviting themselves. */
  private async evidence(userId: string, bankCode: string, accountNumber: string) {
    const [friendsJoined, sameBank, earnings] = await Promise.all([
      this.prisma.referral.count({ where: { referrerId: userId } }),
      this.prisma.referralBankAccount.count({ where: { bankCode, accountNumber, userId: { not: userId } } }),
      this.prisma.referralEarning.findMany({
        where: { referrerId: userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          amountKobo: true,
          saleKobo: true,
          reversedAt: true,
          createdAt: true,
          payment: { select: { user: { select: { name: true, email: true, createdAt: true, lastLoginAt: true } } } },
        },
      }),
    ])
    return {
      friendsJoined,
      sameBank,
      sales: earnings.map(({ payment, ...e }) => ({ ...e, friend: payment.user })),
    }
  }
}

function reasonFor(error: unknown) {
  return error instanceof PaystackRejected
    ? `Paystack said: ${error.reason.slice(0, 200)}`
    : 'Paystack could not be reached, so nothing was sent. Try again.'
}
