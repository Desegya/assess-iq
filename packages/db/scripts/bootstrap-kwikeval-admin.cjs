/* Run only from a trusted deployment shell with DATABASE_URL supplied. */
// Makes the first KwikEval owner. After that, owners grant access in the admin console.
const { PrismaClient, Prisma } = require('../generated/client')
const prisma = new PrismaClient()
async function main() {
  const email = process.argv[2]?.trim().toLowerCase()
  if (!process.env.DATABASE_URL || !email || process.argv.length !== 3)
    throw new Error(
      'Usage: DATABASE_URL=<deployment database> node scripts/bootstrap-kwikeval-admin.cjs <existing-account-email>',
    )
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(610101201)`
      if (await tx.kwikevalAdmin.count())
        throw new Error(
          'KwikEval administration is already provisioned. An existing owner must grant further access in the admin console.',
        )
      const user = await tx.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: { id: true, status: true, deletedAt: true },
      })
      if (!user || user.status !== 'ACTIVE' || user.deletedAt)
        throw new Error('Provisioning requires an existing, active KwikEval account. Sign up first, then run this again.')
      await tx.kwikevalAdmin.create({ data: { userId: user.id, role: 'OWNER' } })
      await tx.kwikevalAdminAudit.create({
        data: { actorId: user.id, action: 'OWNER_BOOTSTRAPPED', resourceType: 'user', resourceId: user.id },
      })
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  )
  console.log('KwikEval owner provisioned. Sign in to KwikEval as usual and open /admin/dashboard.')
}
main()
  .catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
