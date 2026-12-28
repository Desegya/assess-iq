import type { PrismaService } from '../prisma/prisma.service'
import type { AuthUser } from '@assessiq/types'
import type { PlanTopic } from './plan-builder'
import { arrangeTopics, savedOrder } from './study-order'

export async function loadPlanTopics(
  database: Pick<PrismaService, 'topic' | 'topicMastery' | 'studySession' | 'course'>,
  courseId: string,
  user: AuthUser,
): Promise<PlanTopic[]> {
  const outline = await database.topic.findMany({
    where: { courseId, parentTopicId: null, archivedAt: null },
    orderBy: { order: 'asc' },
    include: { subTopics: { where: { archivedAt: null }, select: { id: true } } },
  })
  const course = await database.course.findUnique({ where: { id: courseId }, select: { studyOrder: true } })
  const topics = arrangeTopics(outline, savedOrder(course?.studyOrder))
  const ids = topics.flatMap((t) => [t.id, ...t.subTopics.map((subtopic) => subtopic.id)])
  const [masteries, completed] = await Promise.all([
    database.topicMastery.findMany({ where: { studentId: user.id, topicId: { in: ids } } }),
    database.studySession.findMany({
      where: { studentId: user.id, topicId: { in: ids }, status: 'COMPLETED' },
      select: {
        topicId: true,
        kind: true,
        actualMinutes: true,
        estimatedMinutes: true,
        confidenceRating: true,
        completedAt: true,
      },
    }),
  ])
  return topics.map((t) => {
    const family = new Set([t.id, ...t.subTopics.map((subtopic) => subtopic.id)])
    const mine = completed.filter((s) => s.topicId !== null && family.has(s.topicId))
    const ratings = mine.map((s) => s.confidenceRating).filter((r): r is number => r != null)
    const assessed = masteries.filter((m) => family.has(m.topicId))
    const scores = assessed
      .map((m) => m.quizAverage)
      .filter((score): score is number => score !== null)
    const studiedAt = [...mine.map((s) => s.completedAt), ...assessed.map((m) => m.lastAssessedAt)]
      .filter((date): date is Date => !!date)
      .map((date) => +date)
    return {
      id: t.id,
      name: t.name,
      estimatedMinutes: t.estimatedMinutes,
      subtopicCount: t.subTopics.length,
      mastery: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      confidence: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null,
      completedMinutes: mine
        .filter((s) => s.kind !== 'REVISION')
        .reduce((sum, s) => sum + (s.actualMinutes ?? s.estimatedMinutes), 0),
      lastStudied: studiedAt.length ? new Date(Math.max(...studiedAt)) : null,
      reviewsDone: mine.filter((s) => s.kind !== 'LEARN').length,
      needs: t.needs,
      effort: t.effort,
    }
  })
}
