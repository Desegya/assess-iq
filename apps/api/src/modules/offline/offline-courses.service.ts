import { Injectable, NotFoundException } from '@nestjs/common'
import type { AuthUser, LessonVisual } from '@assessiq/types'
import { CoursesService } from '../courses/courses.service'
import { EntitlementsService } from '../entitlements/entitlements.service'
import { PrismaService } from '../prisma/prisma.service'
import { lessonTag } from '../study/study.service'

/** Stored size is not known for older pictures; generated ones are around this. */
const TYPICAL_PICTURE_BYTES = 1_500_000
const QUESTIONS_PER_TOPIC = 20
const DAY_MS = 86_400_000

@Injectable()
export class OfflineCoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly courses: CoursesService,
    private readonly entitlements: EntitlementsService,
  ) {}

  /** null = unlimited. The limits are for individual learners, as with every other plan limit. */
  private async limit(user: AuthUser) {
    return user.organizationId ? null : (await this.entitlements.resolve(user.id)).limits.offlineCourses
  }

  async list(user: AuthUser) {
    const [limit, saved] = await Promise.all([
      this.limit(user),
      this.prisma.offlineCourse.findMany({
        where: { userId: user.id },
        orderBy: { createdAt: 'asc' },
        select: { courseId: true, createdAt: true, course: { select: { title: true } } },
      }),
    ])
    return {
      limit,
      courses: saved.map((s) => ({ id: s.courseId, title: s.course.title, savedAt: s.createdAt })),
    }
  }

  /** Takes a download slot. Repeating it is free, and courses already saved survive a lower limit. */
  async save(courseId: string, user: AuthUser) {
    await this.courses.findOne(courseId, user) // access check
    const key = { userId: user.id, courseId }
    await this.entitlements.capacity(user.id, async (db) => {
      if (await db.offlineCourse.findUnique({ where: { userId_courseId: key } })) return
      if (!user.organizationId)
        await this.entitlements.check(
          db,
          user.id,
          'offlineCourses',
          await db.offlineCourse.count({ where: { userId: user.id } }),
        )
      await db.offlineCourse.create({ data: key })
    })
    return this.contents(courseId, user)
  }

  async remove(courseId: string, user: AuthUser) {
    await this.prisma.offlineCourse.deleteMany({ where: { userId: user.id, courseId } })
    return { saved: false }
  }

  private async requireSaved(courseId: string, user: AuthUser) {
    const course = await this.courses.findOne(courseId, user) // access check
    if (!(await this.prisma.offlineCourse.findUnique({ where: { userId_courseId: { userId: user.id, courseId } } })))
      throw new NotFoundException('Save this course for offline study first')
    return course
  }

  private latestLessons(courseId: string) {
    return this.prisma.topicLesson.findMany({
      where: { topic: { courseId, archivedAt: null } },
      orderBy: [{ topicId: 'asc' }, { version: 'desc' }],
      distinct: ['topicId'],
      select: { id: true, topicId: true, version: true, content: true },
    })
  }

  /**
   * Everything small, plus which lesson version each topic is on. A version never changes once written,
   * so the phone fetches only lesson IDs it does not have yet, from the ordinary lesson endpoint.
   */
  async contents(courseId: string, user: AuthUser) {
    const course = await this.requireSaved(courseId, user)
    const lessons = await this.latestLessons(courseId)
    const [flashcards, sessions, quizzes, explainers] = await Promise.all([
      this.prisma.flashcard.findMany({
        where: { studentId: user.id, courseId },
        select: {
          id: true, topicId: true, front: true, back: true, dueDate: true, intervalDays: true,
          easeFactor: true, repetitions: true, lastReviewedAt: true,
        },
      }),
      this.prisma.studySession.findMany({
        where: {
          studentId: user.id,
          courseId,
          studyPlan: { status: 'ACTIVE' },
          // From before today, so "today" is complete in every time zone
          scheduledDate: { gte: new Date(Date.now() - 2 * DAY_MS) },
        },
        orderBy: [{ scheduledDate: 'asc' }, { startTime: 'asc' }],
        select: {
          id: true, topicId: true, scheduledDate: true, startTime: true, endTime: true, kind: true, note: true,
          estimatedMinutes: true, status: true, completedAt: true,
        },
      }),
      this.quizzes(lessons, user),
      // Diagrams asked for later; the lesson itself never changes, so they travel separately
      this.prisma.lessonExplainer.findMany({
        where: { lessonId: { in: lessons.map((l) => l.id) } },
        select: { id: true, lessonId: true, sectionIndex: true, visual: true },
      }),
    ])

    const items = lessons.map((lesson) => {
      const { visuals } = (lesson.content ?? {}) as { visuals?: LessonVisual[] }
      const pictures = (Array.isArray(visuals) ? visuals : []).filter((v) => v.storageKey)
      return {
        id: lesson.id,
        topicId: lesson.topicId,
        version: lesson.version,
        pictures: pictures.length,
        approxBytes:
          Buffer.byteLength(JSON.stringify(lesson.content)) +
          pictures.reduce((sum, v) => sum + (v.bytes ?? TYPICAL_PICTURE_BYTES), 0),
      }
    })
    return {
      course: {
        id: course.id, title: course.title, courseCode: course.courseCode, level: course.level,
        semester: course.semester, creditUnits: course.creditUnits, targetExamDate: course.targetExamDate,
      },
      topics: course.topics.map(({ id, name, description, parentTopicId, order }) => ({
        id, name, description, parentTopicId, order,
      })),
      lessons: items,
      approxBytes: items.reduce((sum, l) => sum + l.approxBytes, 0),
      flashcards,
      sessions,
      quizzes,
      explainers,
      generatedAt: new Date(),
    }
  }

  /**
   * Ready-made objective questions with their answers, so the phone can mark them. Only the student's own
   * self-quizzes, written from the lesson version being downloaded; exam-bank questions never qualify.
   */
  private async quizzes(lessons: { id: string; topicId: string }[], user: AuthUser) {
    const questions = await this.prisma.question.findMany({
      where: {
        createdById: user.id,
        topicId: { in: lessons.map((l) => l.topicId) },
        questionType: { in: ['MCQ', 'TRUE_FALSE'] },
        tags: { hasSome: lessons.map((l) => lessonTag(l.id)) },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, topicId: true, questionText: true, questionType: true, options: true,
        correctAnswer: true, explanation: true, difficulty: true,
      },
    })
    return lessons.flatMap(({ id, topicId }) => {
      const own = questions.filter((q) => q.topicId === topicId).slice(0, QUESTIONS_PER_TOPIC)
      return own.length ? [{ topicId, lessonId: id, questions: own.map(({ topicId: _t, ...q }) => q) }] : []
    })
  }
}
