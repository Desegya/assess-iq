import type { Prisma } from '@assessiq/db'

const DAY = 86_400_000
// Namespaces the advisory lock that serialises pass changes for one user
const PASS_LOCK = 610101300

/** A pass that covers the given moment and has not been revoked. */
export const activePassWhere = (userId: string, at = new Date()): Prisma.PremiumPassWhereInput => ({
  userId,
  revokedAt: null,
  startsAt: { lte: at },
  endsAt: { gt: at },
})

type PassReader = {
  premiumPass: { findFirst: (args: Prisma.PremiumPassFindFirstArgs) => Promise<unknown> }
}

/** Works with the Prisma client or a transaction client. */
export async function isPremium(db: PassReader, userId: string, at = new Date()) {
  return !!(await db.premiumPass.findFirst({
    where: activePassWhere(userId, at),
    select: { id: true },
  }))
}

/** Call inside a transaction before changing a user's passes. */
export function lockPasses(db: Prisma.TransactionClient, userId: string) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(${PASS_LOCK}::int, hashtext(${userId}))`
}

/**
 * Adds a pass that starts when the current one ends, so buying or granting early
 * never wastes days. Call after lockPasses in the same transaction.
 */
export async function addPass(
  db: Prisma.TransactionClient,
  userId: string,
  days: number,
  meta: {
    source: 'PAYSTACK' | 'ADMIN' | 'PROMOTION'
    plan?: 'MONTH' | 'SEMESTER'
    paymentId?: string
    grantedById?: string
    note?: string
    benefits?: Prisma.InputJsonValue
    policyVersion?: number
  },
) {
  const now = new Date()
  const latest = await db.premiumPass.findFirst({
    where: { userId, revokedAt: null, endsAt: { gt: now } },
    orderBy: { endsAt: 'desc' },
    select: { endsAt: true },
  })
  const startsAt = latest ? latest.endsAt : now
  return db.premiumPass.create({
    data: {
      userId,
      benefits: meta.benefits,
      policyVersion: meta.policyVersion,
      startsAt,
      endsAt: new Date(startsAt.getTime() + days * DAY),
      source: meta.source,
      plan: meta.plan ?? null,
      paymentId: meta.paymentId ?? null,
      grantedById: meta.grantedById ?? null,
      note: meta.note ?? null,
    },
  })
}

/** Ends every current and future pass now. Paid passes stay on record. */
export function revokePasses(db: Prisma.TransactionClient, userId: string) {
  return db.premiumPass.updateMany({
    where: { userId, revokedAt: null, endsAt: { gt: new Date() } },
    data: { revokedAt: new Date() },
  })
}
