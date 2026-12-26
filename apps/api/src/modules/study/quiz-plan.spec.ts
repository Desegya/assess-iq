import { describe, expect, it } from 'vitest'
import { QuestionType } from '@assessiq/types'
import { planQuiz } from './quiz-plan'

const { MCQ, SHORT_ANSWER, THEORY } = QuestionType
const lesson = (sections: number, examples: number, asks: string[]) => ({
  sections: Array(sections).fill({ heading: 'H', body: 'B' }),
  workedExamples: Array(examples).fill({}),
  examQuestions: asks.map((type) => ({ question: 'Q', type })),
})

describe('planQuiz', () => {
  it('covers each part of the lesson, with calculations and an essay when it taught them', () => {
    expect(planQuiz(lesson(6, 3, ['calculation', 'essay']), 'MEDIUM')).toEqual({
      difficulty: 'MEDIUM',
      count: 8,
      mix: [
        { type: MCQ, count: 5 },
        { type: SHORT_ANSWER, count: 2 },
        { type: THEORY, count: 1 },
      ],
      minutes: 19,
      parts: 6,
    })
  })
  it('does not set an essay a lesson never prepared for', () =>
    expect(planQuiz(lesson(5, 0, ['short']), 'HARD').mix).toEqual([
      { type: MCQ, count: 4 },
      { type: SHORT_ANSWER, count: 1 },
    ]))
  it('is gentler after a poor score, but still asks for something in writing', () =>
    expect(planQuiz(lesson(6, 2, ['essay']), 'EASY').mix.map((m) => m.type)).toEqual([MCQ, SHORT_ANSWER]))
  it('stays between 5 and 10 questions, with or without a lesson', () => {
    expect(planQuiz(lesson(20, 5, []), 'MEDIUM').count).toBe(10)
    expect(planQuiz(lesson(1, 0, []), 'MEDIUM').count).toBe(5)
    expect(planQuiz(null, 'MEDIUM')).toMatchObject({ count: 5, parts: null })
  })
  it('always adds up', () => {
    for (const level of ['EASY', 'MEDIUM', 'HARD'] as const)
      for (let n = 0; n < 12; n++) {
        const plan = planQuiz(lesson(n, n % 3, n % 2 ? ['essay'] : []), level)
        expect(plan.mix.reduce((sum, m) => sum + m.count, 0)).toBe(plan.count)
      }
  })
})
