import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answered, canAnswer, clock, fillPicks, weakestTopic } from './mock.ts'
import type { MockAttempt } from './types'

const paper = (over: object = {}) =>
  ({
    answers: {},
    specification: {
      sections: [
        { id: 'a', title: 'Objectives', count: 1, choose: 1, marks: 1 },
        { id: 'b', title: 'Essays', count: 3, choose: 2, marks: 10 },
      ],
    },
    questions: [
      { id: 'q1', sectionId: 'a', subjectKey: 'government', topic: 'Law' },
      { id: 'q2', sectionId: 'b', subjectKey: 'government', topic: 'Democracy' },
      { id: 'q3', sectionId: 'b', subjectKey: 'government', topic: 'Democracy' },
      { id: 'q4', sectionId: 'b', subjectKey: 'government', topic: 'Voting' },
    ],
    ...over,
  }) as unknown as MockAttempt

test('a choice section stops at its limit, and picked questions stay open', () => {
  const p = paper()
  const [q1, q2, , q4] = p.questions
  assert.equal(canAnswer(p, q1!, []), true)
  assert.equal(canAnswer(p, q4!, ['q2']), true)
  assert.equal(canAnswer(p, q4!, ['q2', 'q3']), false)
  assert.equal(canAnswer(p, q2!, ['q2', 'q3']), true)
})

test('only answers that will be marked are counted', () => {
  const answers = { q1: 'A', q2: 'written', q3: '  ', q4: 'written but not picked' }
  assert.deepEqual(answered(paper(), answers, ['q2', 'q3']), { done: 2, of: 3 })
})

test('submitting fills missing picks, preferring questions with writing in them', () => {
  assert.deepEqual(fillPicks(paper(), { q4: 'some work' }, ['q3']), ['q3', 'q4'])
  assert.deepEqual(fillPicks(paper(), {}, []), ['q2', 'q3'])
  assert.deepEqual(fillPicks(paper(), {}, ['q2', 'q4']), ['q2', 'q4'])
  assert.deepEqual(fillPicks(paper({ specification: {} }), {}, []), [])
})

test('the weakest topic ignores questions that were not picked or not marked', () => {
  const results = [
    { questionId: 'q1', score: 1, maxScore: 1 },
    { questionId: 'q2', score: 4, maxScore: 10 },
    { questionId: 'q4', score: null, maxScore: 10 },
  ]
  assert.deepEqual(weakestTopic(paper({ result: { results } })), {
    subjectKey: 'government',
    topic: 'Democracy',
  })
  results[1]!.score = 9
  assert.equal(weakestTopic(paper({ result: { results } })), null)
})

test('the clock reads like a clock', () => {
  assert.equal(clock(7200), '2:00:00')
  assert.equal(clock(3599), '59:59')
  assert.equal(clock(65), '1:05')
  assert.equal(clock(0), '0:00')
})
