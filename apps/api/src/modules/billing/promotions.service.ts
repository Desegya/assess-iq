import { BadRequestException, ConflictException, Injectable } from '@nestjs/common'
import { Prisma } from '@assessiq/db'
import { PrismaService } from '../prisma/prisma.service'
import { EntitlementsService } from '../entitlements/entitlements.service'

export const promotionReservations = (id: string): Prisma.PaymentWhereInput => ({
  promotionId: id,
  OR: [
    { initializedAt: { not: null } },
    { status: 'SUCCESS' },
    { quoteExpiresAt: { gt: new Date() } },
  ],
})
@Injectable()
export class PromotionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: EntitlementsService,
  ) {}
  async list() {
    const rows = await this.prisma.promotion.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        reservedUses: await this.prisma.payment.count({ where: promotionReservations(row.id) }),
      })),
    )
  }
  async create(
    input: {
      code: string
      kind: string
      value: number
      startsAt: string
      expiresAt: string
      maxUses: number
      maxPerUser: number
      plans: string[]
      targetEmails: string[]
      reason: string
    },
    actorId: string,
  ) {
    const code = input.code.trim().toUpperCase()
    if (!/^[A-Z0-9_-]{3,40}$/.test(code))
      throw new BadRequestException(
        'Code must contain 3–40 letters, numbers, hyphens or underscores',
      )
    if (input.kind === 'PERCENT' && input.value > 100)
      throw new BadRequestException('Percentage cannot exceed 100')
    const startsAt = new Date(input.startsAt),
      expiresAt = new Date(input.expiresAt)
    if (!(expiresAt > startsAt) || !(expiresAt > new Date()))
      throw new BadRequestException('Offer must end after its start and in the future')
    const emails = [...new Set(input.targetEmails.map((email) => email.trim().toLowerCase()))]
    try {
      return await this.prisma.$transaction(async (db) => {
        await this.access.owner(db, actorId)
        const users = emails.length
          ? await db.user.findMany({
              where: {
                email: { in: emails, mode: 'insensitive' },
                role: 'STUDENT',
                organizationId: null,
                status: 'ACTIVE',
                deletedAt: null,
              },
              select: { id: true },
            })
          : []
        if (users.length !== emails.length)
          throw new BadRequestException(
            'Every target email must belong to an active Nightklass learner',
          )
        const { targetEmails: _, reason, ...fields } = input
        const row = await db.promotion.create({
          data: {
            ...fields,
            code,
            startsAt,
            expiresAt,
            userIds: users.map((u) => u.id),
            createdById: actorId,
          },
        })
        await db.nightklassAdminAudit.create({
          data: {
            actorId,
            action: 'promotion.create',
            resourceType: 'promotion',
            resourceId: row.id,
            metadata: { code, kind: row.kind, value: row.value, reason },
          },
        })
        return row
      })
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('That discount code already exists')
      throw error
    }
  }
  async toggle(id: string, enabled: boolean, reason: string, actorId: string) {
    return this.prisma.$transaction(async (db) => {
      await this.access.owner(db, actorId)
      const row = await db.promotion.update({ where: { id }, data: { enabled } })
      await db.nightklassAdminAudit.create({
        data: {
          actorId,
          action: 'promotion.state',
          resourceType: 'promotion',
          resourceId: id,
          metadata: { enabled, reason },
        },
      })
      return row
    })
  }
  async discount(
    db: Prisma.TransactionClient,
    code: string,
    userId: string,
    plan: string,
    price: number,
  ) {
    const normalized = code.trim().toUpperCase()
    await db.$executeRaw`SELECT pg_advisory_xact_lock(610101304::int, hashtext(${normalized}))`
    const offer = await db.promotion.findUnique({ where: { code: normalized } })
    const now = new Date()
    const unavailable = () =>
      new BadRequestException(
        'This offer is unavailable, expired or not eligible for your account and plan',
      )
    if (
      !offer ||
      !offer.enabled ||
      offer.startsAt > now ||
      offer.expiresAt <= now ||
      (offer.plans.length && !offer.plans.includes(plan)) ||
      (offer.userIds.length && !offer.userIds.includes(userId))
    )
      throw unavailable()
    const existing = await db.payment.findFirst({
      where: {
        promotionId: offer.id,
        userId,
        plan: plan as 'MONTH' | 'SEMESTER',
        status: 'PENDING',
        initializedAt: null,
        quoteExpiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    })
    if (existing) return { promotionId: offer.id, discountKobo: existing.discountKobo, existing }
    const used = await db.payment.count({ where: promotionReservations(offer.id) })
    const mine = await db.payment.count({ where: { ...promotionReservations(offer.id), userId } })
    if (used >= offer.maxUses || mine >= offer.maxPerUser) throw unavailable()
    const discount =
      offer.kind === 'PERCENT'
        ? Math.floor((price * offer.value) / 100)
        : Math.min(price, offer.value)
    return { promotionId: offer.id, discountKobo: discount, existing: null }
  }
}
