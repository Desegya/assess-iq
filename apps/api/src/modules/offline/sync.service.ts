import { Injectable, Logger } from '@nestjs/common'
import { Prisma } from '@assessiq/db'
import type { AuthUser } from '@assessiq/types'
import { PrismaService } from '../prisma/prisma.service'
import { StudyService } from '../study/study.service'
import type { SyncActionDto, SyncDto } from './sync.dto'

/**
 * applied: saved. superseded: newer work already covers it. dropped: what it refers to is gone.
 * failed: a problem on our side, so the phone should keep it and try again; every other status is final.
 */
export type ActionStatus = 'applied' | 'superseded' | 'dropped' | 'failed'
export interface ActionResult {
  id: string
  status: ActionStatus
  scorePercent?: number
}

type Outcome = Omit<ActionResult, 'id'> & {
  quiz?: { topicId: string; courseId: string; scorePercent: number }
  sessionCourseId?: string
}

/** Never in the future, and never before the thing studied existed. */
export function studyTime(occurredAt: string, clockError: number, notBefore: Date, now: Date) {
  const time = new Date(occurredAt).getTime() + clockError
  return time > now.getTime() || time < notBefore.getTime() ? now : new Date(time)
}

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name)
  constructor(
    private readonly prisma: PrismaService,
    private readonly study: StudyService,
  ) {}

  /** Applies queued work in order. Each action takes effect exactly once, however often it is sent. */
  async sync(dto: SyncDto, user: AuthUser) {
    const now = new Date()
    const clockError = now.getTime() - new Date(dto.sentAt).getTime()
    const results: ActionResult[] = []
    const quizzes = new Map<string, NonNullable<Outcome['quiz']>>()
    const sessionCourses = new Set<string>()

    for (const action of dto.actions) {
      try {
        const { quiz, sessionCourseId, ...result } = await this.once(action, user, clockError, now)
        results.push({ id: action.id, ...result })
        if (quiz) quizzes.set(quiz.topicId, quiz)
        if (sessionCourseId) sessionCourses.add(sessionCourseId)
      } catch (err) {
        this.logger.error(`event=sync_action_failed type=${action.type} reason=${String(err).slice(0, 200)}`)
        // Later work can depend on this one (two reviews of one card), so stop and let the phone resend from here
        results.push({ id: action.id, status: 'failed' })
        break
      }
    }

    // The work itself is saved; replanning is a bonus that must not turn it into an error
    for (const quiz of quizzes.values())
      await this.study
        .adjustPlanAfterQuiz(quiz.topicId, quiz.courseId, quiz.scorePercent, user)
        .catch((err) => this.logger.warn(`Plan adjustment after sync failed: ${String(err)}`))
    for (const courseId of sessionCourses) await this.study.adjustAfterSession(courseId, user)
    return { results }
  }

  private once(action: SyncActionDto, user: AuthUser, clockError: number, now: Date): Promise<Outcome> {
    return this.prisma.$transaction(async (tx) => {
      // One student's work is applied one action at a time, even when two phones sync together
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(610101304::int, hashtext(${user.id}))`
      const key = { userId_actionId: { userId: user.id, actionId: action.id } }
      const seen = await tx.studyAction.findUnique({ where: key })
      if (seen) return { ...(seen.result as object), status: seen.status as ActionStatus }

      const time = (notBefore: Date) => studyTime(action.occurredAt, clockError, notBefore, now)
      const outcome = await this.apply(tx, action, user, time)
      const { quiz: _quiz, sessionCourseId: _course, status, ...result } = outcome
      await tx.studyAction.create({
        data: {
          userId: user.id,
          actionId: action.id,
          type: action.type,
          status,
          result,
          occurredAt: time(new Date(0)),
        },
      })
      return outcome
    })
  }

  private apply(tx: Prisma.TransactionClient, action: SyncActionDto, user: AuthUser, time: (from: Date) => Date) {
    if (action.type === 'flashcard.review') return this.review(tx, action, user, time)
    if (action.type === 'session.complete') return this.complete(tx, action, user, time)
    return this.quiz(tx, action, user, time)
  }

  private async review(
    tx: Prisma.TransactionClient,
    action: SyncActionDto,
    user: AuthUser,
    time: (from: Date) => Date,
  ): Promise<Outcome> {
    const card = await tx.flashcard.findFirst({ where: { id: action.flashcardId!, studentId: user.id } })
    if (!card) return { status: 'dropped' }
    const at = time(card.createdAt)
    // Already reviewed more recently somewhere else: that schedule is the better guide
    if (card.lastReviewedAt && card.lastReviewedAt > at) return { status: 'superseded' }
    await this.study.saveReview(tx, card, action.rating!, at)
    return { status: 'applied' }
  }

  private async complete(
    tx: Prisma.TransactionClient,
    action: SyncActionDto,
    user: AuthUser,
    time: (from: Date) => Date,
  ): Promise<Outcome> {
    const session =
      (await tx.studySession.findFirst({ where: { id: action.sessionId!, studentId: user.id } })) ??
      // Rebuilding a plan replaces its future sessions, so fall back to the same topic's next unfinished one
      (action.topicId
        ? await tx.studySession.findFirst({
            where: {
              studentId: user.id,
              topicId: action.topicId,
              status: { not: 'COMPLETED' },
              studyPlan: { status: 'ACTIVE' },
            },
            orderBy: { scheduledDate: 'asc' },
          })
        : null)
    if (!session) return { status: 'dropped' }
    if (session.status === 'COMPLETED') return { status: 'superseded' }
    const { confidenceRating, actualMinutes } = action
    await this.study.saveCompletion(tx, session, { confidenceRating, actualMinutes }, time(session.createdAt))
    return { status: 'applied', sessionCourseId: session.courseId }
  }

  /** Marks the answers again here: the score on the phone is only a preview. */
  private async quiz(
    tx: Prisma.TransactionClient,
    action: SyncActionDto,
    user: AuthUser,
    time: (from: Date) => Date,
  ): Promise<Outcome> {
    const answers = new Map(action.answers!.map((a) => [a.questionId, a.selectedAnswer]))
    const questions = await tx.question.findMany({
      where: {
        id: { in: [...answers.keys()] },
        topicId: action.topicId!,
        createdById: user.id,
        questionType: { in: ['MCQ', 'TRUE_FALSE'] },
      },
      include: { topic: { select: { courseId: true } } },
    })
    const courseId = questions[0]?.topic?.courseId
    if (!courseId) return { status: 'dropped' }

    const byId = new Map(questions.map((q) => [q.id, q]))
    const results = [...answers.keys()].flatMap((id) => {
      const q = byId.get(id)
      if (!q) return []
      const isCorrect = answers.get(id) === q.correctAnswer
      return [
        { questionId: id, isCorrect, score: isCorrect ? 1 : 0, maxScore: 1, correctAnswer: q.correctAnswer, explanation: q.explanation },
      ]
    })
    const scorePercent = Math.round((results.filter((r) => r.isCorrect).length / results.length) * 100)
    await this.study.saveQuizAttempt(
      tx,
      {
        studentId: user.id,
        topicId: action.topicId!,
        courseId,
        difficulty: questions[0]!.difficulty,
        scorePercent,
        questionCount: results.length,
        results,
      },
      time(new Date(Math.max(...questions.map((q) => q.createdAt.getTime())))),
    )
    return { status: 'applied', scorePercent, quiz: { topicId: action.topicId!, courseId, scorePercent } }
  }
}
