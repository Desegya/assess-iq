import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { randomBytes } from 'node:crypto'
import { Bulletin, BulletinAudience, EmailKind, Prisma } from '@assessiq/db'
import { AuthUser } from '@assessiq/types'
import { EmailContent, renderEmail } from '../email/email-templates'
import { EmailService, firstName } from '../email/email.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { PrismaService } from '../prisma/prisma.service'
import {
  AutomaticKind,
  chooseReminder,
  chooseTip,
  daysBetweenReminders,
  kindsDue,
  lagosClock,
  Period,
  streakBefore,
  StudyFacts,
  summarise,
} from './study-emails.rules'
import { Wording } from './wordings'

const DAY = 86_400_000
export const CHOICES = ['reminders', 'summaries', 'news'] as const
export type Choice = (typeof CHOICES)[number]
export type Choices = Record<Choice, boolean>

const CHOICE_OF: Record<EmailKind, Choice> = {
  REMINDER: 'reminders',
  WEEKLY: 'summaries',
  MONTHLY: 'summaries',
  TIP: 'news',
  BULLETIN: 'news',
}
const SETTING_OF = {
  REMINDER: 'email.reminders',
  WEEKLY: 'email.weekly',
  MONTHLY: 'email.monthly',
  TIP: 'email.tips',
} as const
const FOOTER: Record<EmailKind, { why: string; stop: string }> = {
  REMINDER: { why: 'You get these because study reminders are on in your account.', stop: 'Stop study reminders' },
  WEEKLY: { why: 'You get this at the end of a week you studied.', stop: 'Stop summaries' },
  MONTHLY: { why: 'You get this after a month you studied in.', stop: 'Stop summaries' },
  TIP: { why: 'You get a study tip once a week, never the same one twice.', stop: 'Stop tips and news' },
  BULLETIN: { why: 'You get news from NightKlass now and then.', stop: 'Stop tips and news' },
}
const BUTTON: Record<string, { label: string; path: string }> = {
  start: { label: 'Add my first course', path: '/courses/new' },
  cards: { label: 'Go through my cards', path: '/flashcards' },
  weak: { label: 'Try it again', path: '/weak-topics' },
}
const START = { label: 'Start studying', path: '/today' }

type Content = Pick<EmailContent, 'heading' | 'paragraphs' | 'stats' | 'items'> & {
  key: string
  button?: { label: string; path: string }
}
interface Learner { id: string; name: string; email: string; createdAt: Date }
type Outcome = 'sent' | 'skipped' | 'failed'

/**
 * Study reminders, summaries, tips and bulletins. Every send is recorded before it leaves, under
 * a unique (learner, slot) pair, so restarts and several servers can never email someone twice.
 * A send that fails is not tried again: a missing reminder is better than a repeated one.
 */
@Injectable()
export class StudyEmailsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StudyEmailsService.name)
  private timer?: ReturnType<typeof setInterval>
  private running = false
  private stopping = false
  /** Automatic runs finished by this server, e.g. "2026-12-28:REMINDER" */
  private finished = new Set<string>()
  /** The email provider accepts two messages a second */
  spacingMs = 600

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RuntimeSettingsService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.run().catch((err) => this.logger.error(`event=study_emails_failed reason=${String(err).slice(0, 200)}`)), 5 * 60_000)
    this.timer.unref()
  }
  onModuleDestroy() {
    this.stopping = true
    if (this.timer) clearInterval(this.timer)
  }

  private site() {
    return (this.config.get<string>('NIGHTKLASS_URL') || (process.env.NODE_ENV === 'production' ? 'https://nightklass.com' : 'http://localhost:3002')).replace(/\/$/, '')
  }
  /** Where mail apps send their own "Unsubscribe" button. They only accept HTTPS. */
  private apiBase() {
    const railway = process.env.RAILWAY_PUBLIC_DOMAIN
    const url = railway ? `https://${railway}` : this.config.get<string>('API_URL', '')
    return url.startsWith('https://') ? `${url.replace(/\/$/, '')}/api/v1` : null
  }

  // ─── Who ──────────────────────────────────────────────────────────────────

  /** NightKlass learners with a confirmed email who still want this kind. KwikEval students are left out. */
  audience(choice: Choice, segment: BulletinAudience = 'EVERYONE', now = new Date()): Prisma.UserWhereInput {
    const pass = { some: { revokedAt: null, startsAt: { lte: now }, endsAt: { gt: now } } }
    const recently = { gte: new Date(now.getTime() - 14 * DAY) }
    return {
      role: 'STUDENT',
      organizationId: null,
      status: 'ACTIVE',
      deletedAt: null,
      emailVerifiedAt: { not: null },
      AND: [
        { OR: [{ ownedCourses: { some: {} } }, { profileCompletedAt: { not: null } }, { enrollments: { none: {} } }] },
        { OR: [{ emailPreference: null }, { emailPreference: { [choice]: true } }] },
        ...(segment === 'PREMIUM' ? [{ premiumPasses: pass }] : []),
        ...(segment === 'FREE' ? [{ NOT: { premiumPasses: pass } }] : []),
        ...(segment === 'AWAY' ? [{ createdAt: { lt: recently.gte }, studySessions: { none: { completedAt: recently } }, flashcards: { none: { lastReviewedAt: recently } }, studyActions: { none: { occurredAt: recently } } }] : []),
      ],
    }
  }

  // ─── Scheduler ────────────────────────────────────────────────────────────

  async run(now = new Date()) {
    if (this.running) return
    this.running = true
    try {
      const { day } = lagosClock(now)
      for (const kind of kindsDue(now, await this.settings.get<number>('email.reminderHour'))) {
        const name = `${day}:${kind}`
        if (this.finished.has(name) || !(await this.settings.get<boolean>(SETTING_OF[kind]))) continue
        if (await this.automatic(kind, now)) this.finished.add(name)
      }
      for (const bulletin of await this.prisma.bulletin.findMany({ where: { status: 'SENDING' }, orderBy: { startedAt: 'asc' } }))
        await this.sendBulletin(bulletin, now)
    } finally {
      this.running = false
    }
  }

  private async hasRoom(now: Date) {
    const [limit, sent] = await Promise.all([
      this.settings.get<number>('email.dailyLimit'),
      this.prisma.emailSend.count({ where: { createdAt: { gte: lagosClock(now).startsAt }, status: { not: 'FAILED' } } }),
    ])
    return sent < limit
  }

  /** True when everyone has been looked at; false when it should carry on later. */
  private async automatic(kind: AutomaticKind, now: Date) {
    const { day, startsAt } = lagosClock(now)
    const extra = (await this.prisma.emailWording.findMany({ where: { approvedAt: { not: null } } })) as (Wording & { situation: string })[]
    for (let after: string | undefined; ; ) {
      const learners: Learner[] = await this.prisma.user.findMany({
        // One of these emails a day at most, bulletins included
        where: { ...this.audience(CHOICE_OF[kind], 'EVERYONE', now), emailSends: { none: { createdAt: { gte: startsAt } } } },
        orderBy: { id: 'asc' },
        take: 100,
        ...(after ? { cursor: { id: after }, skip: 1 } : {}),
        select: { id: true, name: true, email: true, createdAt: true },
      })
      if (!learners.length) return true
      for (const learner of learners) {
        if (this.stopping) return false
        try {
          const content = await this.compose(kind, learner, now, extra)
          if (!content) continue
          if (!(await this.hasRoom(now))) {
            this.logger.warn(`event=study_email_limit_reached kind=${kind} day=${day}`)
            return false
          }
          await this.send(learner, kind, day, content, now)
        } catch (err) {
          this.logger.error(`event=study_email_failed kind=${kind} userId=${learner.id} reason=${String(err).slice(0, 200)}`)
        }
      }
      after = learners[learners.length - 1]!.id
    }
  }

  private async sendBulletin(bulletin: Bulletin, now: Date) {
    const slot = `bulletin:${bulletin.id}`
    for (;;) {
      const [learner] = await this.prisma.user.findMany({
        where: { ...this.audience('news', bulletin.audience, now), createdAt: { lte: bulletin.startedAt ?? now }, emailSends: { none: { slot } } },
        orderBy: { id: 'asc' },
        take: 1,
        select: { id: true, name: true, email: true, createdAt: true },
      })
      if (!learner) {
        await this.prisma.bulletin.updateMany({ where: { id: bulletin.id, status: 'SENDING' }, data: { status: 'SENT', finishedAt: new Date() } })
        return
      }
      const live = await this.prisma.bulletin.findUnique({ where: { id: bulletin.id }, select: { status: true } })
      if (this.stopping || live?.status !== 'SENDING' || !(await this.hasRoom(now))) return
      await this.send(learner, 'BULLETIN', slot, this.bulletinContent(bulletin), now, bulletin.id)
    }
  }

  bulletinContent(b: Pick<Bulletin, 'heading' | 'body' | 'buttonLabel' | 'buttonUrl'>): Content {
    return {
      key: 'bulletin',
      heading: b.heading,
      paragraphs: paragraphs(b.body),
      ...(b.buttonLabel && b.buttonUrl ? { button: { label: b.buttonLabel, path: b.buttonUrl } } : {}),
    }
  }

  // ─── What ─────────────────────────────────────────────────────────────────

  private async compose(kind: AutomaticKind, learner: Learner, now: Date, extra: (Wording & { situation: string })[]): Promise<Content | null> {
    if (kind === 'WEEKLY' || kind === 'MONTHLY') return this.summary(kind, learner.id, now)
    const sends = await this.prisma.emailSend.findMany({
      where: { userId: learner.id, kind },
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { key: true, createdAt: true },
    })
    const facts = await this.facts(learner.id, now)
    const used = sends.map((s) => s.key)
    if (kind === 'TIP') {
      const tip = chooseTip(facts, used, extra.filter((w) => w.situation === 'tip'))
      return tip ? { key: `tip:${tip.id}`, heading: tip.heading, paragraphs: paragraphs(tip.body), button: START } : null
    }
    const { startsAt } = lagosClock(now)
    // Already studied today, or joined today: leave them be
    if (facts.lastActive && facts.lastActive >= startsAt) return null
    if (learner.createdAt >= startsAt) return null
    const ignored = sends.filter((s) => s.createdAt > (facts.lastActive ?? new Date(0))).length
    const gap = daysBetweenReminders(ignored)
    if (gap === null) return null
    if (sends[0] && lagosClock(sends[0].createdAt).startsAt.getTime() > startsAt.getTime() - gap * DAY) return null
    const chosen = chooseReminder(facts, used, extra)
    if (!chosen) return null
    return {
      key: chosen.key,
      heading: chosen.heading,
      paragraphs: paragraphs(chosen.body),
      items: ['cards', 'weak', 'start'].includes(chosen.situation) ? [] : facts.items,
      button: BUTTON[chosen.situation] ?? START,
    }
  }

  private async facts(studentId: string, now: Date): Promise<StudyFacts & { lastActive: Date | null; items: { title: string; detail: string }[] }> {
    const { day } = lagosClock(now)
    // Plan days are stored as midnight UTC of the calendar date
    const today = new Date(`${day}T00:00:00Z`)
    const session = { select: { scheduledDate: true, estimatedMinutes: true, kind: true, topicId: true, topic: { select: { name: true } }, course: { select: { title: true } } } } as const
    const waiting = { studentId, studyPlan: { status: 'ACTIVE' as const }, status: { in: ['NOT_STARTED' as const, 'IN_PROGRESS' as const] } }
    const [courses, planned, missed, done, dueCards, quizzes, card, action, mock] = await Promise.all([
      this.prisma.course.count({ where: { ownerId: studentId } }),
      this.prisma.studySession.findMany({ where: { ...waiting, scheduledDate: { gte: today, lt: new Date(today.getTime() + DAY) } }, orderBy: [{ startTime: 'asc' }, { createdAt: 'asc' }], take: 3, ...session }),
      // Away for a while: the plan is rearranged when they return, starting with what was missed
      this.prisma.studySession.findMany({ where: { ...waiting, scheduledDate: { lt: today } }, orderBy: [{ scheduledDate: 'asc' }, { createdAt: 'asc' }], take: 1, ...session }),
      this.prisma.studySession.findMany({ where: { studentId, completedAt: { not: null } }, orderBy: { completedAt: 'desc' }, take: 1000, select: { completedAt: true, topicId: true } }),
      this.prisma.flashcard.count({ where: { studentId, dueDate: { lte: now } } }),
      this.prisma.selfQuizAttempt.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 20, select: { topicId: true, scorePercent: true, createdAt: true } }),
      this.prisma.flashcard.findFirst({ where: { studentId, lastReviewedAt: { not: null } }, orderBy: { lastReviewedAt: 'desc' }, select: { lastReviewedAt: true } }),
      this.prisma.studyAction.findFirst({ where: { userId: studentId }, orderBy: { occurredAt: 'desc' }, select: { occurredAt: true } }),
      this.prisma.examMockAttempt.findFirst({ where: { studentId }, orderBy: { startedAt: 'desc' }, select: { startedAt: true } }),
    ])
    const sessions = planned.length ? planned : missed
    const first = sessions[0]
    const title = (s: (typeof sessions)[number]) => s.topic?.name ?? 'Revision'
    const plans = first
      ? await this.prisma.studyPlan.findMany({ where: { studentId, status: 'ACTIVE', planType: 'EXAM_DATE', examDate: { gt: today } }, orderBy: { examDate: 'asc' }, take: 5, select: { examDate: true, course: { select: { title: true } } } })
      : []
    const exam = plans.find((p) => p.course.title === first?.course.title)
    // Only the latest try at each topic counts, and only if it was recent
    const seen = new Set<string>()
    const latest = quizzes.filter((q) => !seen.has(q.topicId) && seen.add(q.topicId))
    const low = latest.find((q) => q.scorePercent < 60 && now.getTime() - q.createdAt.getTime() < 14 * DAY)
    const weak = low && (await this.prisma.topic.findFirst({ where: { id: low.topicId, archivedAt: null }, select: { name: true } }))
    const times = [done[0]?.completedAt, quizzes[0]?.createdAt, card?.lastReviewedAt, action?.occurredAt, mock?.startedAt].filter((t): t is Date => !!t)
    const lastActive = times.length ? new Date(Math.max(...times.map((t) => t.getTime()))) : null
    return {
      hasCourse: courses > 0,
      next: first && { topic: title(first), course: first.course.title },
      exam: exam && { course: exam.course.title, days: Math.round((Date.parse(exam.examDate.toISOString().slice(0, 10)) - today.getTime()) / DAY) },
      streak: streakBefore(day, new Set(done.map((s) => lagosClock(s.completedAt!).day))),
      daysAway: lastActive && Math.round((today.getTime() - Date.parse(lagosClock(lastActive).day)) / DAY),
      topicsDone: new Set(done.flatMap((s) => s.topicId ?? [])).size,
      dueCards,
      weak: weak ? { topic: weak.name, score: low!.scorePercent } : undefined,
      lastActive,
      items: sessions.map((s) => ({ title: title(s), detail: `${s.course.title} · about ${s.estimatedMinutes} minutes` })),
    }
  }

  private async period(studentId: string, from: Date, to: Date): Promise<Period> {
    const range = { gte: from, lt: to }
    const [sessions, quizzes] = await Promise.all([
      this.prisma.studySession.findMany({ where: { studentId, completedAt: range }, select: { topicId: true, actualMinutes: true, estimatedMinutes: true, completedAt: true } }),
      this.prisma.selfQuizAttempt.findMany({ where: { studentId, createdAt: range }, orderBy: { createdAt: 'asc' }, select: { topicId: true, scorePercent: true, createdAt: true } }),
    ])
    return {
      topics: new Set(sessions.flatMap((s) => s.topicId ?? [])).size,
      minutes: sessions.reduce((sum, s) => sum + (s.actualMinutes ?? s.estimatedMinutes), 0),
      days: new Set([...sessions.map((s) => s.completedAt!), ...quizzes.map((q) => q.createdAt)].map((t) => lagosClock(t).day)).size,
      quizzes: quizzes.map((q) => ({ topic: q.topicId, score: q.scorePercent, at: q.createdAt })),
    }
  }

  private async summary(kind: 'WEEKLY' | 'MONTHLY', studentId: string, now: Date): Promise<Content | null> {
    const { startsAt } = lagosClock(now)
    let to = now
    let from = new Date(now.getTime() - 7 * DAY)
    let earlier = new Date(from.getTime() - 7 * DAY)
    let month = ''
    if (kind === 'MONTHLY') {
      to = startsAt // the first of this month
      const start = (back: number) => {
        const d = new Date(startsAt.getTime() + 3_600_000)
        return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - back, 1) - 3_600_000)
      }
      from = start(1)
      earlier = start(2)
      month = new Date(from.getTime() + DAY).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })
    }
    const [current, previous] = await Promise.all([this.period(studentId, from, to), this.period(studentId, earlier, from)])
    const topicIds = [...new Set(current.quizzes.map((q) => q.topic))]
    const [names, old] = topicIds.length
      ? await Promise.all([
          this.prisma.topic.findMany({ where: { id: { in: topicIds } }, select: { id: true, name: true } }),
          this.prisma.selfQuizAttempt.findMany({ where: { studentId, topicId: { in: topicIds }, createdAt: { lt: from } }, orderBy: { createdAt: 'asc' }, select: { topicId: true, scorePercent: true } }),
        ])
      : [[], []]
    const name = new Map(names.map((t) => [t.id, t.name]))
    const summary = summarise(
      kind,
      { ...current, quizzes: current.quizzes.filter((q) => name.has(q.topic)).map((q) => ({ ...q, topic: name.get(q.topic)! })) },
      previous,
      new Map(old.filter((q) => name.has(q.topicId)).map((q) => [name.get(q.topicId)!, q.scorePercent])),
      month,
    )
    return summary && { key: kind.toLowerCase(), ...summary, button: { label: 'See what’s next', path: '/today' } }
  }

  // ─── Sending ──────────────────────────────────────────────────────────────

  render(kind: EmailKind, name: string, content: Content, token: string) {
    const page = `${this.site()}/emails#token=${token}`
    const { why, stop } = FOOTER[kind]
    const { key: _key, button, ...rest } = content
    return renderEmail(this.email.brand('nightklass'), {
      ...rest,
      preview: content.paragraphs[0] ?? '',
      greeting: `Hi ${firstName(name)},`,
      ...(button ? { button: { label: button.label, url: button.path.startsWith('/') ? this.site() + button.path : button.path } } : {}),
      footer: why,
      unsubscribe: { label: stop, url: `${page}&stop=${CHOICE_OF[kind]}`, settingsUrl: page },
    })
  }

  private async preference(userId: string) {
    return this.prisma.emailPreference.upsert({ where: { userId }, create: { userId, token: randomBytes(24).toString('base64url') }, update: {} })
  }

  private message(to: string, kind: EmailKind, name: string, content: Content, token: string) {
    const api = this.apiBase()
    return {
      to,
      app: 'nightklass' as const,
      subject: content.heading.replace(/\s+/g, ' ').trim(),
      ...this.render(kind, name, content, token),
      ...(api
        ? {
            headers: {
              'List-Unsubscribe': `<${api}/emails/unsubscribe?token=${token}&stop=${CHOICE_OF[kind]}>`,
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
          }
        : {}),
    }
  }

  private async send(learner: Learner, kind: EmailKind, slot: string, content: Content, now: Date, bulletinId?: string): Promise<Outcome> {
    // Read at the last moment: they may have pressed Stop since the list was made
    const preference = await this.preference(learner.id)
    let row: { id: string }
    try {
      if (!preference[CHOICE_OF[kind]]) return 'skipped'
      row = await this.prisma.emailSend.create({ data: { userId: learner.id, kind, slot, key: content.key, bulletinId, createdAt: now }, select: { id: true } })
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') return 'skipped' // another server has it
      throw err
    }
    let status: 'SENT' | 'FAILED' = 'SENT'
    try {
      await this.email.deliver(this.message(learner.email, kind, learner.name, content, preference.token))
    } catch (err) {
      status = 'FAILED'
      this.logger.warn(`event=study_email_not_sent kind=${kind} userId=${learner.id} reason=${String(err).slice(0, 200)}`)
    }
    await this.prisma.emailSend.updateMany({ where: { id: row.id }, data: { status } })
    if (this.spacingMs) await new Promise((r) => setTimeout(r, this.spacingMs))
    return status === 'SENT' ? 'sent' : 'failed'
  }

  /** To the administrator only, and never counted as sent to a learner. */
  async sendSample(userId: string, kind: EmailKind, content?: Content) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } })
    const { token } = await this.preference(userId)
    try {
      await this.email.deliver(this.message(user.email, kind, user.name, content ?? SAMPLES[kind], token))
    } catch (err) {
      throw new BadRequestException(`The email could not be sent: ${err instanceof Error ? err.message : 'unknown reason'}`)
    }
    return { message: `Sent to ${user.email}.` }
  }

  preview(kind: EmailKind, content: Content = SAMPLES[kind]) {
    return this.render(kind, 'Ada', content, 'preview')
  }

  // ─── Choices ──────────────────────────────────────────────────────────────

  async choices(user: AuthUser): Promise<Choices> {
    const { reminders, summaries, news } = await this.preference(user.id)
    return { reminders, summaries, news }
  }

  async choose(user: AuthUser, change: Partial<Choices>): Promise<Choices> {
    await this.preference(user.id)
    const { reminders, summaries, news } = await this.prisma.emailPreference.update({ where: { userId: user.id }, data: change })
    return { reminders, summaries, news }
  }

  /** From a link in an email: the token allows changing these choices and nothing else. */
  async chooseByLink(token: string, change: Partial<Choices>): Promise<Choices> {
    const found = await this.prisma.emailPreference.findUnique({ where: { token } })
    if (!found) throw new NotFoundException('This link no longer works. Sign in and open Account to choose your emails.')
    const { reminders, summaries, news } = Object.keys(change).length
      ? await this.prisma.emailPreference.update({ where: { token }, data: change })
      : found
    return { reminders, summaries, news }
  }

  // ─── Bulletins ────────────────────────────────────────────────────────────

  async startBulletin(id: string, actorId: string) {
    await this.prisma.$transaction(async (tx) => {
      const started = await tx.bulletin.updateMany({ where: { id, status: { in: ['DRAFT', 'STOPPED'] } }, data: { status: 'SENDING', finishedAt: null } })
      if (!started.count) throw new ConflictException('This bulletin is already being sent')
      await tx.bulletin.updateMany({ where: { id, startedAt: null }, data: { startedAt: new Date() } })
      await tx.nightklassAdminAudit.create({ data: { actorId, action: 'bulletin.send', resourceType: 'bulletin', resourceId: id } })
    })
    void this.run().catch((err) => this.logger.error(`event=bulletin_failed id=${id} reason=${String(err).slice(0, 200)}`))
  }
}

export const paragraphs = (body: string) => body.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean)

const SAMPLES: Record<EmailKind, Content> = {
  REMINDER: { key: 'sample', heading: '12 days to your Biochemistry exam', paragraphs: ['You still have time, and today counts. Enzyme kinetics is a good place to start. Get that one done and tonight will feel lighter.'], items: [{ title: 'Enzyme kinetics', detail: 'Biochemistry · about 25 minutes' }, { title: 'Amino acids', detail: 'Biochemistry · about 10 minutes' }], button: START },
  WEEKLY: { key: 'sample', heading: 'Your week: 6 topics done', paragraphs: ['That’s 2 topics more than the week before. Well done.', 'Thermodynamics went from 45% to 80%. That’s your work paying off.'], stats: [{ value: '6', label: 'topics' }, { value: '3h 20m', label: 'planned study done' }, { value: '78%', label: 'quiz average' }], items: [{ title: 'Worth another look: Membrane transport', detail: '40% on your last quiz' }], button: { label: 'See what’s next', path: '/today' } },
  MONTHLY: { key: 'sample', heading: 'Your December: 21 topics done', paragraphs: ['You made time to study in December, and it shows.'], stats: [{ value: '21', label: 'topics' }, { value: '11h', label: 'planned study done' }, { value: '74%', label: 'quiz average' }], button: { label: 'See what’s next', path: '/today' } },
  TIP: { key: 'sample', heading: 'Close the book and say it back', paragraphs: ['Reading a page again feels like studying, but it can fool you. The words look familiar, so your brain says “I know this.”', 'Try this today: read one section, close it, then say or write everything you remember. Then open it and check what you missed.'], button: START },
  BULLETIN: { key: 'sample', heading: 'A bulletin from NightKlass', paragraphs: ['This is how a bulletin looks.'] },
}
