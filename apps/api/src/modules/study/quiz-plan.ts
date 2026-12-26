import { QuestionType } from '@assessiq/types'
import type { LessonContent } from '../ai/ai.service'
import type { DIFFICULTY_STEPS } from './quiz-scoring'

type Level = (typeof DIFFICULTY_STEPS)[number]
export interface QuizPlan {
  difficulty: Level
  count: number
  /** How many of each type, in the order they are asked. */
  mix: { type: QuestionType; count: number }[]
  /** A rough time to finish. */
  minutes: number
  /** Parts of the lesson the quiz is spread over. Null when there is no lesson yet. */
  parts: number | null
}

const MINUTES: Partial<Record<QuestionType, number>> = {
  [QuestionType.MCQ]: 1,
  [QuestionType.SHORT_ANSWER]: 3,
  [QuestionType.THEORY]: 8,
}

/**
 * The quiz that shows whether a lesson was understood. Decided here, not by the student: someone
 * unsure of a topic would otherwise choose the few easy questions that hide it. Every quiz has
 * something to write, because multiple choice alone can be guessed.
 */
export function planQuiz(content: unknown, difficulty: Level): QuizPlan {
  const lesson = (content ?? {}) as Partial<LessonContent>
  const size = (list: unknown) => (Array.isArray(list) ? list.length : 0)
  const sections = size(lesson.sections)
  const examples = size(lesson.workedExamples)
  const asks = Array.isArray(lesson.examQuestions) ? lesson.examQuestions.map((q) => q.type) : []

  // At least a question for each part, within what a student will finish in one sitting
  const count = Math.min(10, Math.max(5, sections + Math.min(2, examples)))
  // An essay is only fair when the lesson prepared them for one, and not while they are struggling
  const essay = difficulty !== 'EASY' && asks.some((a) => a === 'essay' || a === 'structured') ? 1 : 0
  const short = difficulty !== 'EASY' && (examples > 0 || asks.includes('calculation')) ? 2 : 1
  const mix = [
    { type: QuestionType.MCQ, count: count - essay - short },
    { type: QuestionType.SHORT_ANSWER, count: short },
    { type: QuestionType.THEORY, count: essay },
  ].filter((m) => m.count > 0)
  return {
    difficulty,
    count,
    mix,
    minutes: mix.reduce((sum, m) => sum + m.count * MINUTES[m.type]!, 0),
    parts: sections || null,
  }
}
