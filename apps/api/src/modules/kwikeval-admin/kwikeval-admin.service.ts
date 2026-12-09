import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { Prisma } from '@assessiq/db'
import { PrismaService } from '../prisma/prisma.service'
import { KWIKEVAL_ADMIN_REQUIRED } from './kwikeval-admin.guard'
import {
  KwikevalAccessDto,
  KwikevalAdminQueryDto,
  KwikevalSpendQueryDto,
  KwikevalStatusDto,
} from './kwikeval-admin.dto'

const DAY = 86_400_000

// Who counts as a KwikEval user. Lecturers sign up into their own workspace;
// students are standalone accounts that have joined at least one class. A student
// account can also be used for Nightklass: one account, one status.
const LECTURER: Prisma.UserWhereInput = { role: { in: ['ORG_ADMIN', 'TEACHER'] }, organizationId: { not: null } }
const STUDENT: Prisma.UserWhereInput = { role: 'STUDENT', enrollments: { some: {} } }
const KWIKEVAL_USER: Prisma.UserWhereInput = { deletedAt: null, OR: [LECTURER, STUDENT] }
const KWIKEVAL_CLASS: Prisma.CourseWhereInput = { organizationId: { not: null } }
const KWIKEVAL_AI: Prisma.AIUsageLogWhereInput = { organizationId: { not: null } }

const USER_SUMMARY = {
  id: true,
  name: true,
  email: true,
  role: true,
  status: true,
  institution: true,
  createdAt: true,
  lastLoginAt: true,
  emailVerifiedAt: true,
  organizationId: true,
  kwikevalAdmin: { select: { role: true } },
} as const

const isLecturer = (u: { role: string; organizationId: string | null }) =>
  (u.role === 'ORG_ADMIN' || u.role === 'TEACHER') && u.organizationId !== null

const money = (n: number | null | undefined) => Number((n ?? 0).toFixed(4))

@Injectable()
export class KwikevalAdminService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Helpers ──────────────────────────────────────────────────────────────

  private page(q: { page: number; limit: number }) {
    return { skip: (q.page - 1) * q.limit, take: q.limit }
  }
  private result<T>(items: T[], total: number, q: { page: number; limit: number }) {
    return { items, total, page: q.page, limit: q.limit }
  }
  private text(search?: string) {
    return search?.trim() ? { contains: search.trim(), mode: 'insensitive' as const } : undefined
  }

  private audit(
    tx: Prisma.TransactionClient,
    actorId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata: Prisma.InputJsonObject = {},
  ) {
    return tx.kwikevalAdminAudit.create({ data: { actorId, action, resourceType, resourceId, metadata } })
  }

  /** Re-checks the actor's grant inside the transaction, so a revoked admin cannot race a change in. */
  private async transaction<T>(actorId: string, fn: (tx: Prisma.TransactionClient) => Promise<T>) {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const grant = await tx.kwikevalAdmin.findUnique({
            where: { userId: actorId },
            include: { user: { select: { status: true, deletedAt: true } } },
          })
          if (!grant || grant.user.status !== 'ACTIVE' || grant.user.deletedAt)
            throw new ForbiddenException(KWIKEVAL_ADMIN_REQUIRED)
          return fn(tx)
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
      )
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2034', 'P2002'].includes(error.code))
        throw new ConflictException('This record changed. Refresh and try again.')
      throw error
    }
  }

  private async spendByLecturer(since: Date) {
    const groups = await this.prisma.aIUsageLog.groupBy({
      by: ['userId'],
      where: { ...KWIKEVAL_AI, createdAt: { gte: since } },
      _sum: { costUsd: true, inputTokens: true, outputTokens: true },
      _count: { _all: true },
    })
    return groups
      .map((g) => ({
        userId: g.userId,
        costUsd: money(g._sum.costUsd),
        tokens: (g._sum.inputTokens ?? 0) + (g._sum.outputTokens ?? 0),
        calls: g._count._all,
      }))
      .sort((a, b) => b.costUsd - a.costUsd || b.tokens - a.tokens)
  }

  private async withUsers<T extends { userId: string }>(rows: T[]) {
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, name: true, email: true, status: true, institution: true },
    })
    const byId = new Map(users.map((u) => [u.id, u]))
    return rows.map((r) => ({ ...r, user: byId.get(r.userId) ?? null }))
  }

  // ─── Me and overview ──────────────────────────────────────────────────────

  async me(actorId: string) {
    return this.prisma.kwikevalAdmin.findUniqueOrThrow({
      where: { userId: actorId },
      select: { role: true, user: { select: { id: true, name: true, email: true } } },
    })
  }

  async overview() {
    const since = new Date(Date.now() - 30 * DAY)
    const finished = { status: { not: 'IN_PROGRESS' as const } }
    const [
      lecturers, students, newLecturers, newStudents, suspended,
      classes, tests, attempts, attempts30, ai, ai30, top,
    ] = await Promise.all([
      this.prisma.user.count({ where: { ...LECTURER, deletedAt: null } }),
      this.prisma.user.count({ where: { ...STUDENT, deletedAt: null } }),
      this.prisma.user.count({ where: { ...LECTURER, deletedAt: null, createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { ...STUDENT, deletedAt: null, createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { ...KWIKEVAL_USER, status: 'SUSPENDED' } }),
      this.prisma.course.count({ where: KWIKEVAL_CLASS }),
      this.prisma.assessment.count({ where: { status: { in: ['PUBLISHED', 'ACTIVE', 'CLOSED'] } } }),
      this.prisma.attempt.count({ where: finished }),
      this.prisma.attempt.count({ where: { ...finished, submittedAt: { gte: since } } }),
      this.prisma.aIUsageLog.aggregate({ where: KWIKEVAL_AI, _sum: { costUsd: true } }),
      this.prisma.aIUsageLog.aggregate({ where: { ...KWIKEVAL_AI, createdAt: { gte: since } }, _sum: { costUsd: true } }),
      this.spendByLecturer(since),
    ])
    return {
      lecturers, students, newLecturers30d: newLecturers, newStudents30d: newStudents, suspended,
      classes, publishedTests: tests, testsSubmitted: attempts, testsSubmitted30d: attempts30,
      aiCostUsd: money(ai._sum.costUsd),
      aiCostUsd30d: money(ai30._sum.costUsd),
      topSpenders30d: await this.withUsers(top.slice(0, 5)),
    }
  }

  // ─── Users ────────────────────────────────────────────────────────────────

  async users(q: KwikevalAdminQueryDto) {
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      AND: [
        q.kind === 'lecturer' ? LECTURER : q.kind === 'student' ? STUDENT : { OR: [LECTURER, STUDENT] },
        ...(q.search ? [{ OR: [{ name: this.text(q.search) }, { email: this.text(q.search) }] }] : []),
      ],
      ...(q.status ? { status: q.status as never } : {}),
    }
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        ...this.page(q),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { ...USER_SUMMARY, _count: { select: { enrollments: true, teacherCourses: true } } },
      }),
      this.prisma.user.count({ where }),
    ])
    return this.result(
      items.map(({ organizationId, ...u }) => ({ ...u, kind: isLecturer({ ...u, organizationId }) ? 'lecturer' : 'student' })),
      total,
      q,
    )
  }

  async user(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, ...KWIKEVAL_USER },
      select: {
        ...USER_SUMMARY,
        organization: { select: { name: true, type: true } },
        nightklassAdmin: { select: { role: true } },
        _count: { select: { studyPlans: true, studySessions: true, ownedCourses: true, examMockAttempts: true } },
      },
    })
    if (!user) throw new NotFoundException('KwikEval user not found')
    const { _count, organizationId, ...profile } = user
    const lecturer = isLecturer(user)
    // A student account that has also studied on Nightklass: suspending it blocks both
    const alsoNightklass =
      !lecturer && _count.studyPlans + _count.studySessions + _count.ownedCourses + _count.examMockAttempts > 0
    const base = { ...profile, kind: lecturer ? 'lecturer' : 'student', alsoNightklass }

    if (lecturer) {
      const [classes, tests, spend30, spendAll] = await Promise.all([
        this.prisma.course.findMany({
          where: { teacherId: id, ...KWIKEVAL_CLASS },
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true, title: true, courseCode: true, joiningOpen: true, createdAt: true,
            _count: { select: { assessments: true, enrollments: { where: { status: 'ACTIVE' } } } },
          },
        }),
        this.prisma.assessment.findMany({
          where: { createdById: id },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true, title: true, status: true, createdAt: true, lockedAt: true,
            course: { select: { id: true, title: true } },
            _count: { select: { attempts: true } },
          },
        }),
        this.prisma.aIUsageLog.aggregate({
          where: { ...KWIKEVAL_AI, userId: id, createdAt: { gte: new Date(Date.now() - 30 * DAY) } },
          _sum: { costUsd: true, inputTokens: true, outputTokens: true },
          _count: { _all: true },
        }),
        this.prisma.aIUsageLog.aggregate({ where: { ...KWIKEVAL_AI, userId: id }, _sum: { costUsd: true } }),
      ])
      return {
        ...base,
        classes,
        tests,
        ai: {
          costUsd30d: money(spend30._sum.costUsd),
          tokens30d: (spend30._sum.inputTokens ?? 0) + (spend30._sum.outputTokens ?? 0),
          calls30d: spend30._count._all,
          costUsdAllTime: money(spendAll._sum.costUsd),
        },
      }
    }

    const [enrollments, attempts] = await Promise.all([
      this.prisma.courseEnrollment.findMany({
        where: { studentId: id },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true, status: true, createdAt: true,
          course: { select: { id: true, title: true, teacher: { select: { id: true, name: true } } } },
        },
      }),
      this.prisma.attempt.findMany({
        where: { studentId: id },
        orderBy: { startedAt: 'desc' },
        take: 20,
        select: {
          id: true, status: true, startedAt: true, submittedAt: true, percentageScore: true,
          assessment: { select: { id: true, title: true, course: { select: { title: true } } } },
        },
      }),
    ])
    return { ...base, enrollments, attempts }
  }

  async status(id: string, dto: KwikevalStatusDto, actorId: string) {
    return this.transaction(actorId, async (tx) => {
      if (id === actorId) throw new ConflictException('You cannot change your own account status')
      const user = await tx.user.findFirst({
        where: { id, ...KWIKEVAL_USER },
        select: { status: true, kwikevalAdmin: true, nightklassAdmin: true },
      })
      if (!user) throw new NotFoundException('KwikEval user not found')
      if (user.kwikevalAdmin || user.nightklassAdmin)
        throw new ConflictException('Remove this person’s admin access before changing their account status')
      if (user.status === dto.status) return { id, status: dto.status }

      await tx.user.update({
        where: { id },
        // Bumping the session version ends every signed-in session at once
        data: { status: dto.status, ...(dto.status === 'SUSPENDED' ? { sessionVersion: { increment: 1 } } : {}) },
        select: { id: true },
      })
      if (dto.status === 'SUSPENDED')
        await tx.refreshToken.updateMany({ where: { userId: id, isRevoked: false }, data: { isRevoked: true } })
      await this.audit(tx, actorId, dto.status === 'SUSPENDED' ? 'USER_SUSPENDED' : 'USER_REACTIVATED', 'user', id, {
        from: user.status,
        to: dto.status,
        reason: dto.reason,
      })
      return { id, status: dto.status }
    })
  }

  // ─── Admin access ─────────────────────────────────────────────────────────

  async access(id: string, dto: KwikevalAccessDto, actorId: string) {
    return this.transaction(actorId, async (tx) => {
      const actor = await tx.kwikevalAdmin.findUnique({ where: { userId: actorId } })
      if (actor?.role !== 'OWNER') throw new ForbiddenException('Only a KwikEval owner can manage admin access')
      if (id === actorId) throw new ConflictException('You cannot change your own admin access')
      const user = await tx.user.findFirst({
        where: { id, ...KWIKEVAL_USER, status: 'ACTIVE' },
        select: { id: true, kwikevalAdmin: { select: { role: true } } },
      })
      if (!user) throw new NotFoundException('Active KwikEval user not found')
      const from = user.kwikevalAdmin?.role ?? 'NONE'
      if (from === dto.role) return { id, role: dto.role }

      if (dto.role === 'NONE') await tx.kwikevalAdmin.delete({ where: { userId: id } })
      else
        await tx.kwikevalAdmin.upsert({
          where: { userId: id },
          create: { userId: id, role: dto.role },
          update: { role: dto.role },
        })
      await this.audit(tx, actorId, 'ADMIN_ACCESS_CHANGED', 'user', id, { from, to: dto.role, reason: dto.reason })
      return { id, role: dto.role }
    })
  }

  async admins() {
    return this.prisma.kwikevalAdmin.findMany({
      take: 100,
      orderBy: { createdAt: 'asc' },
      select: { role: true, createdAt: true, user: { select: { id: true, name: true, email: true, status: true } } },
    })
  }

  // ─── Classes and tests (read-only) ────────────────────────────────────────

  async classes(q: KwikevalAdminQueryDto) {
    const where: Prisma.CourseWhereInput = {
      ...KWIKEVAL_CLASS,
      ...(q.search
        ? {
            OR: [
              { title: this.text(q.search) },
              { courseCode: this.text(q.search) },
              { joinCode: this.text(q.search) },
              { teacher: { name: this.text(q.search) } },
              { teacher: { email: this.text(q.search) } },
            ],
          }
        : {}),
    }
    const [items, total] = await Promise.all([
      this.prisma.course.findMany({
        where,
        ...this.page(q),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: {
          id: true, title: true, courseCode: true, joinCode: true, joinPolicy: true, joiningOpen: true, createdAt: true,
          teacher: { select: { id: true, name: true, email: true } },
          _count: { select: { assessments: true, enrollments: { where: { status: 'ACTIVE' } } } },
        },
      }),
      this.prisma.course.count({ where }),
    ])
    return this.result(items, total, q)
  }

  /**
   * What a lecturer's class looks like, for support. Never includes questions,
   * answer keys, test codes or students' answers. Each view is recorded.
   */
  async classDetail(id: string, actorId: string) {
    return this.transaction(actorId, async (tx) => {
      const found = await tx.course.findFirst({
        where: { id, ...KWIKEVAL_CLASS },
        select: {
          id: true, title: true, courseCode: true, subject: true, joinCode: true, joinPolicy: true,
          joiningOpen: true, allowedEmailDomains: true, allowedEmails: true, isActive: true, createdAt: true,
          teacher: { select: { id: true, name: true, email: true, status: true } },
        },
      })
      if (!found) throw new NotFoundException('KwikEval class not found')

      const [roster, tests] = await Promise.all([
        tx.courseEnrollment.findMany({
          where: { courseId: id },
          orderBy: { createdAt: 'desc' },
          take: 500,
          select: {
            id: true, status: true, createdAt: true,
            student: { select: { id: true, name: true, email: true, status: true } },
          },
        }),
        tx.assessment.findMany({
          where: { courseId: id },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, title: true, status: true, durationMinutes: true, startTime: true, endTime: true,
            lockedAt: true, accessCode: true, totalQuestions: true, createdAt: true,
          },
        }),
      ])
      const counts = tests.length
        ? await tx.attempt.groupBy({
            by: ['assessmentId', 'status'],
            where: { assessmentId: { in: tests.map((t) => t.id) } },
            _count: { _all: true },
          })
        : []
      await this.audit(tx, actorId, 'CLASS_VIEWED', 'class', id, { title: found.title })

      const { allowedEmails, ...rest } = found
      return {
        ...rest,
        allowedEmailCount: allowedEmails.length,
        roster,
        tests: tests.map(({ accessCode, ...t }) => {
          const mine = counts.filter((c) => c.assessmentId === t.id)
          const count = (s: string) => mine.find((c) => c.status === s)?._count._all ?? 0
          return {
            ...t,
            requiresCode: !!accessCode,
            attempts: {
              inProgress: count('IN_PROGRESS'),
              awaitingMarks: count('SUBMITTED') + count('AUTO_SUBMITTED'),
              marked: count('GRADED'),
            },
          }
        }),
      }
    })
  }

  // ─── AI spend ─────────────────────────────────────────────────────────────

  async aiSpend(q: KwikevalSpendQueryDto) {
    const since = new Date(Date.now() - q.days * DAY)
    const all = await this.spendByLecturer(since)
    const rows = await this.withUsers(all.slice((q.page - 1) * q.limit, q.page * q.limit))
    return {
      days: q.days,
      totalCostUsd: money(all.reduce((n, r) => n + r.costUsd, 0)),
      totalTokens: all.reduce((n, r) => n + r.tokens, 0),
      ...this.result(rows, all.length, q),
    }
  }

  // ─── Audit log ────────────────────────────────────────────────────────────

  async auditLogs(q: KwikevalAdminQueryDto) {
    const where: Prisma.KwikevalAdminAuditWhereInput = q.search
      ? {
          OR: [
            { action: this.text(q.search) },
            { resourceId: this.text(q.search) },
            { actor: { name: this.text(q.search) } },
          ],
        }
      : {}
    const [items, total] = await Promise.all([
      this.prisma.kwikevalAdminAudit.findMany({
        where,
        ...this.page(q),
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: { actor: { select: { id: true, name: true } } },
      }),
      this.prisma.kwikevalAdminAudit.count({ where }),
    ])
    // Name the people acted on, so the log reads without looking up ids
    const userIds = items.filter((i) => i.resourceType === 'user').map((i) => i.resourceId)
    const people = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
    const names = new Map(people.map((p) => [p.id, p.name]))
    return this.result(
      items.map((i) => ({
        ...i,
        resourceName:
          i.resourceType === 'user'
            ? names.get(i.resourceId) ?? null
            : ((i.metadata as { title?: string } | null)?.title ?? null),
      })),
      total,
      q,
    )
  }
}
