import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common'
import { Prisma } from '@assessiq/db'
import { randomUUID } from 'crypto'
import { PrismaService } from '../prisma/prisma.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { activePassWhere } from '../billing/premium'
import { FEATURES, Feature, Limits, storedLimits, validateLimits, windowStart } from './features'

type DB = Prisma.TransactionClient
/** Starting value only: the owner changes it under admin plans. Courses already added always stay. */
export const FREE_COURSES = 3

export function courseLimitMessage(limit: number, tier: string) {
  const courses = `${limit} course${limit === 1 ? '' : 's'}`
  return tier === 'PREMIUM'
    ? `Your pass covers ${courses}. Remove one you no longer need to add another.`
    : `The free plan covers ${courses}. Get Premium to add more. The courses you already have stay yours.`
}

export function explainerLimitMessage(limit: number, tier: string) {
  if (limit === 0) return 'Visual explanations are not available on your plan.'
  return tier === 'PREMIUM'
    ? 'You’ve used today’s visual explanations. You’ll have more tomorrow.'
    : 'You’ve used today’s free visual explanations. Get Premium for more, or come back tomorrow.'
}

@Injectable()
export class EntitlementsService {
  private readonly logger = new Logger(EntitlementsService.name)
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RuntimeSettingsService,
  ) {}
  async defaults(tier: string): Promise<Limits> {
    const limits = Object.fromEntries(Object.keys(FEATURES).map((k) => [k, null])) as Limits
    limits.uploadBytes = 20 * 1024 * 1024
    limits.voiceLessons = await this.settings.get<number>(
      tier === 'PREMIUM' ? 'voice.premiumMonthlyLessons' : 'voice.freeMonthlyLessons',
    )
    // Enough to try real courses for free; a full semester load is a reason to go Premium.
    if (tier !== 'PREMIUM') limits.courses = FREE_COURSES
    limits.diagramsPerLesson = tier === 'PREMIUM' ? 4 : 1
    limits.explainers = tier === 'PREMIUM' ? 20 : 1
    limits.offlineCourses = tier === 'PREMIUM' ? null : 1
    limits.visuals =
      tier === 'PREMIUM' || (await this.settings.get<string>('premium.lessonVisuals')) === 'all'
        ? null
        : 0
    return limits
  }
  async policy(tier: string, db: DB = this.prisma) {
    const row = await db.featurePolicy.findUnique({ where: { tier } })
    return {
      tier,
      version: row?.version ?? 0,
      limits: row
        ? storedLimits(row.limits, await this.defaults(tier))
        : await this.defaults(tier),
    }
  }
  async resolve(userId: string, db: DB = this.prisma) {
    const pass = await db.premiumPass.findFirst({
      where: activePassWhere(userId),
      orderBy: { startsAt: 'desc' },
    })
    const policy = await this.policy(pass ? 'PREMIUM' : 'FREE', db)
    const limits = pass?.benefits
      ? storedLimits(pass.benefits, await this.defaults('PREMIUM'))
      : { ...policy.limits }
    if (
      !pass &&
      policy.version === 0 &&
      (await this.settings.get<string>('premium.lessonVisuals')) === 'allowlist' &&
      (process.env.LESSON_VISUALS_ALLOWED_USER_IDS ?? '')
        .split(',')
        .map((id) => id.trim())
        .includes(userId)
    )
      limits.visuals = null
    const overrides = await db.featureOverride.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    })
    for (const override of overrides)
      if (override.feature in FEATURES) limits[override.feature as Feature] = override.limit
    return { tier: policy.tier, version: pass?.policyVersion ?? policy.version, limits, overrides }
  }
  async lock(db: DB, userId: string) {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(610101302::int, hashtext(${userId}))`
  }
  async capacity<T>(userId: string, fn: (db: DB) => Promise<T>) {
    return this.prisma.$transaction(
      async (db) => {
        await this.lock(db, userId)
        return fn(db)
      },
      { timeout: 15_000 },
    )
  }
  async check(db: DB, userId: string, feature: Feature, used: number, units = 1) {
    const { limits, tier } = await this.resolve(userId, db)
    const limit = limits[feature]
    if (limit !== null && used + units > limit)
      throw new ForbiddenException({
        code: 'FEATURE_LIMIT',
        feature,
        limit,
        used,
        message: feature === 'courses' ? courseLimitMessage(limit, tier) : feature === 'explainers' ? explainerLimitMessage(limit, tier) : `${FEATURES[feature].label}: your plan allows ${limit} ${FEATURES[feature].unit}${FEATURES[feature].period === 'day' ? ' per UTC day' : ''}. Free capacity, wait for reset, or review Premium.`,
      })
  }
  async reserve(userId: string, feature: Feature, requestKey = randomUUID(), units = 1) {
    return this.capacity(userId, async (db) => {
      const previous = await db.featureUsage.findUnique({
        where: { userId_feature_requestKey: { userId, feature, requestKey } },
      })
      if (previous && previous.status !== 'FAILED')
        throw new ConflictException(
          'This request was already accepted. Check your saved work before retrying.',
        )
      const start = windowStart(feature)
      const total = await db.featureUsage.aggregate({
        where: { userId, feature, windowStart: start, status: { not: 'FAILED' } },
        _sum: { units: true },
      })
      await this.check(db, userId, feature, total._sum.units ?? 0, units)
      return db.featureUsage.upsert({
        where: { userId_feature_requestKey: { userId, feature, requestKey } },
        create: { userId, feature, requestKey, units, windowStart: start },
        update: { status: 'PENDING', windowStart: start, units },
      })
    })
  }
  async mockExists(userId: string, requestKey: string) {
    return this.prisma.examMockAttempt.findUnique({
      where: { studentId_requestKey: { studentId: userId, requestKey } },
      select: { id: true },
    })
  }
  async finish(id: string, ok: boolean) {
    await this.prisma.featureUsage
      .update({ where: { id }, data: { status: ok ? 'COMMITTED' : 'FAILED' } })
      .catch(() => this.logger.error(`event=feature_usage_unsettled id=${id}`))
  }
  async owner(db: DB, actorId: string) {
    const admin = await db.nightklassAdmin.findUnique({
      where: { userId: actorId },
      include: { user: true },
    })
    if (
      !admin ||
      admin.role !== 'OWNER' ||
      admin.user.status !== 'ACTIVE' ||
      admin.user.deletedAt ||
      admin.user.organizationId
    )
      throw new ForbiddenException('Owner access required')
  }
  async publish(tier: string, value: unknown, version: number, reason: string, actorId: string) {
    if (!['FREE', 'PREMIUM'].includes(tier)) throw new BadRequestException('Unknown plan')
    const limits = validateLimits(value)
    const before = await this.policy(tier)
    return this.prisma.$transaction(
      async (db) => {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(610101303::bigint)`
        await this.owner(db, actorId)
        const current = await db.featurePolicy.findUnique({ where: { tier } })
        if ((current?.version ?? 0) !== version)
          throw new ConflictException('Plan changed. Reload before publishing.')
        if (tier === 'PREMIUM') {
          // Legacy purchases retain the policy that applied before this publication.
          await db.premiumPass.updateMany({
            where: { benefits: { equals: Prisma.DbNull } },
            data: { benefits: before.limits, policyVersion: before.version },
          })
          await db.payment.updateMany({
            where: { benefits: { equals: Prisma.DbNull } },
            data: { benefits: before.limits, policyVersion: before.version },
          })
        }
        const row = await db.featurePolicy.upsert({
          where: { tier },
          create: { tier, limits, version: 1 },
          update: { limits, version: { increment: 1 } },
        })
        await db.nightklassAdminAudit.create({
          data: {
            actorId,
            action: 'plan.publish',
            resourceType: 'plan',
            resourceId: tier,
            metadata: { reason, before: before.limits, after: limits, version: row.version },
          },
        })
        return row
      },
      { timeout: 15_000 },
    )
  }
  async grant(
    userId: string,
    feature: Feature,
    limit: number | null,
    expiresAt: Date,
    reason: string,
    actorId: string,
  ) {
    if (
      !(feature in FEATURES) ||
      (limit !== null && (!Number.isSafeInteger(limit) || limit < 0 || limit > 2_000_000_000)) ||
      !(expiresAt > new Date())
    )
      throw new BadRequestException('Invalid feature grant')
    if (feature === 'uploadBytes' && (limit === null || limit > 20 * 1024 * 1024))
      throw new BadRequestException('Maximum file size is 20 MB')
    return this.prisma.$transaction(async (db) => {
      await this.owner(db, actorId)
      if (
        !(await db.user.findFirst({
          where: {
            id: userId,
            organizationId: null,
            role: 'STUDENT',
            deletedAt: null,
            status: 'ACTIVE',
          },
        }))
      )
        throw new NotFoundException('Active learner not found')
      await this.lock(db, userId)
      const grant = await db.featureOverride.create({
        data: { userId, feature, limit, expiresAt, reason, actorId },
      })
      await db.nightklassAdminAudit.create({
        data: {
          actorId,
          action: 'feature.grant',
          resourceType: 'feature-override',
          resourceId: grant.id,
          metadata: { userId, feature, limit, reason, expiresAt: expiresAt.toISOString() },
        },
      })
      return grant
    })
  }
  async revoke(id: string, actorId: string, reason: string) {
    return this.prisma.$transaction(async (db) => {
      await this.owner(db, actorId)
      const grant = await db.featureOverride.findUnique({ where: { id } })
      if (!grant) throw new NotFoundException('Grant not found')
      await this.lock(db, grant.userId)
      await db.featureOverride.update({ where: { id }, data: { revokedAt: new Date() } })
      await db.nightklassAdminAudit.create({
        data: {
          actorId,
          action: 'feature.revoke',
          resourceType: 'feature-override',
          resourceId: id,
          metadata: { reason },
        },
      })
      return { revoked: true }
    })
  }
  /** Lessons first recorded for this learner this month. Adding a diagram to one later is included. */
  async voiceLessonsUsed(userId: string, db: DB = this.prisma) {
    const lessons = await db.lessonAudioClip.groupBy({
      by: ['lessonId'],
      where: { requestedById: userId, status: { not: 'FAILED' } },
      _min: { createdAt: true },
    })
    const since = windowStart('voiceLessons')
    return lessons.filter((l) => l._min.createdAt! >= since).length
  }
  async overview(userId: string) {
    const policy = await this.resolve(userId)
    const [courses, subjects, documents, offlineCourses] = await Promise.all([
      this.prisma.course.count({ where: { ownerId: userId, examSubjectKey: null } }),
      this.prisma.course.count({ where: { ownerId: userId, examSubjectKey: { not: null } } }),
      this.prisma.document.aggregate({
        where: { uploadedById: userId },
        _sum: { fileSizeBytes: true },
        _count: true,
      }),
      this.prisma.offlineCourse.count({ where: { userId } }),
    ])
    const usage = await this.prisma.featureUsage.groupBy({
      by: ['feature'],
      where: { userId, windowStart: windowStart('lessons'), status: { not: 'FAILED' } },
      _sum: { units: true },
    })
    const used: Record<string, number> = {
      courses,
      subjects,
      offlineCourses,
      documents: documents._count,
      storageBytes: documents._sum.fileSizeBytes ?? 0,
      voiceLessons: await this.voiceLessonsUsed(userId),
    }
    for (const row of usage) used[row.feature] = row._sum.units ?? 0
    return { ...policy, catalogue: FEATURES, used }
  }
}
