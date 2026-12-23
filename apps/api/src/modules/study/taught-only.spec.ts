import { describe, expect, it, vi } from 'vitest'
import { QuestionDifficulty, QuestionType } from '@assessiq/types'
import { AiService } from '../ai/ai.service'
import { taughtText } from '../learning/lesson-content'
import { StudyService } from './study.service'

const user = { id: 'learner', organizationId: null } as never
const quiz = { count: 1, difficulty: QuestionDifficulty.HARD }
const content = {
  introduction: 'Waves transfer energy [S1].',
  sections: [{ heading: 'Frequency', body: 'Frequency is $f=1/T$ [S2].' }],
  keyTerms: [{ term: 'Period', definition: 'Time for one cycle.' }],
  workedExamples: [{ title: 'Tuning fork', problem: 'T is 0.5 s.', steps: ['Invert T.'], answer: '2 Hz' }],
  applications: ['Radio tuning.'],
  summary: ['Shorter period, higher frequency.'],
  diagramIdeas: ['Draw a standing wave.'],
  examQuestions: [{ question: 'Derive the Doppler shift.', type: 'essay' }],
}

function setup(lesson: { content: unknown } | null) {
  const db = {
    topic: { findUnique: vi.fn().mockResolvedValue({ id: 'waves', name: 'Waves', courseId: 'physics', subTopics: [] }) },
    course: { findUniqueOrThrow: vi.fn().mockResolvedValue({ title: 'Physics', subject: 'Physics' }) },
    topicLesson: { findFirst: vi.fn().mockResolvedValue(lesson) },
    question: { create: vi.fn(({ data }) => Promise.resolve({ id: 'q', ...data })) },
    flashcard: { create: vi.fn(({ data }) => Promise.resolve({ id: 'c', ...data })) },
  }
  const ai = {
    generateQuestions: vi.fn().mockResolvedValue([{ type: 'MCQ', questionText: 'Q', options: [], correctAnswer: 'A' }]),
    generateFlashcards: vi.fn().mockResolvedValue([{ front: 'F', back: 'B' }]),
  }
  const retrieval = {
    retrieve: vi.fn().mockResolvedValue([{ id: 'p', documentId: 'doc', text: 'Doppler effect notes.' }]),
  }
  const service = new StudyService(
    db as never, {} as never, { findOne: vi.fn() } as never, ai as never, {} as never, retrieval as never,
  )
  return { db, ai, retrieval, service }
}

describe('taughtText', () => {
  it('keeps what the lesson teaches, without citations, practice questions or drawing ideas', () => {
    const text = taughtText(content)
    for (const part of ['transfer energy.', '$f=1/T$.', 'Period: Time', 'Invert T.', '2 Hz', 'Radio', 'Shorter period'])
      expect(text).toContain(part)
    expect(text).not.toMatch(/\[S\d|Doppler|Draw a/)
  })
  it('copes with missing content', () => expect(taughtText(null)).toBe(''))
})

describe('quizzes and flashcards after a lesson', () => {
  it('are written from the latest lesson only, not from other notes', async () => {
    const { db, ai, retrieval, service } = setup({ content })
    await service.generateQuiz('waves', quiz, user)
    await service.generateFlashcards('waves', { count: 1 }, user)
    expect(db.topicLesson.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { topicId: 'waves' }, orderBy: { version: 'desc' } }),
    )
    expect(ai.generateQuestions).toHaveBeenCalledWith(
      taughtText(content),
      expect.objectContaining({ taughtLesson: true, groundedInMaterial: true }),
    )
    expect(ai.generateFlashcards).toHaveBeenCalledWith(
      taughtText(content),
      expect.objectContaining({ groundedInMaterial: true }),
    )
    expect(retrieval.retrieve).not.toHaveBeenCalled()
  })

  it('never substitute unrelated stock questions when the AI fails', async () => {
    const { db, ai, service } = setup({ content })
    ai.generateQuestions.mockRejectedValue(new Error('down'))
    ai.generateFlashcards.mockRejectedValue(new Error('down'))
    await expect(service.generateQuiz('waves', quiz, user)).rejects.toThrow('try again')
    await expect(service.generateFlashcards('waves', { count: 1 }, user)).rejects.toThrow('try again')
    expect(db.question.create).not.toHaveBeenCalled()
    expect(db.flashcard.create).not.toHaveBeenCalled()
  })

  it('still use uploaded notes when there is no lesson', async () => {
    const { ai, service } = setup(null)
    await service.generateQuiz('waves', quiz, user)
    expect(ai.generateQuestions).toHaveBeenCalledWith(
      'Doppler effect notes.',
      expect.objectContaining({ taughtLesson: false, groundedInMaterial: true }),
    )
  })
})

describe('question instructions', () => {
  const build = (taughtLesson: boolean) =>
    (AiService.prototype as unknown as { buildPrompt: (text: string, opts: object) => string }).buildPrompt('TEXT', {
      ...quiz, types: [QuestionType.MCQ], groundedInMaterial: true, taughtLesson,
    })
  it('forbid untaught content for a lesson quiz, and keep wider scope for lecturers’ notes', () => {
    expect(build(true)).toContain('Never require a term, fact, formula')
    expect(build(true)).not.toContain('Questions may go beyond')
    expect(build(false)).toContain('Questions may go beyond')
  })
})
