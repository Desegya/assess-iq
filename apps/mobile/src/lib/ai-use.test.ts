import assert from 'node:assert/strict'
import { test } from 'node:test'
import { usesAi } from './ai-use.ts'

test('asks before anything that sends study to the AI provider', () => {
  for (const path of [
    '/study/course-suggestions',
    '/study/topic-order',
    '/study/courses/c1/chat',
    '/study/courses/c1/outline/text',
    '/study/courses/c1/outline/photo',
    '/study/courses/c1/outline/expand',
    '/study/courses/c1/outline/document/d1',
    '/study/courses/c1/topics/suggest',
    '/study/topics/t1/quiz/generate',
    '/learning/topics/t1/lesson/generate',
    '/learning/lessons/l1/sections/0/explain',
    '/learning/documents/d1/map',
    '/documents/upload',
    '/documents/d1/approve-course-material',
    '/exam-preparation/waec-papers/start',
  ])
    assert.equal(usesAi('POST', path, {}), true, path)
})

test('leaves everything else alone', () => {
  for (const path of [
    '/courses',
    '/courses/c1/topics/bulk',
    '/offline/sync',
    '/study/plans/generate',
    '/study/quiz-attempts/a1/flashcards',
    '/exam-preparation/practice',
    '/exam-preparation/mocks',
    '/learning/lessons/l1/report',
  ])
    assert.equal(usesAi('POST', path, {}), false, path)
  assert.equal(usesAi('GET', '/study/courses/c1/questions'), false)
})

test('only written quiz answers need AI marking', () => {
  const path = '/study/topics/t1/quiz/submit?timeZone=Africa%2FLagos'
  assert.equal(usesAi('POST', path, { answers: [{ selectedAnswer: 'A' }] }), false)
  assert.equal(
    usesAi('POST', path, { answers: [{ selectedAnswer: 'A' }, { textAnswer: 'Because' }] }),
    true,
  )
})
