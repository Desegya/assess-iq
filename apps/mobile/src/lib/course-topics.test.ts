import assert from 'node:assert/strict'
import test from 'node:test'
import { firstOf, nextTopic, pickTopics, type Status } from './course-topics.ts'
import type { Topic } from './types'

const topic = (id: string, name: string, parentTopicId: string | null = null) =>
  ({ id, name, parentTopicId }) as Topic
const topics = [
  topic('a', 'Enzymes'),
  topic('b', 'Proteins'),
  topic('c', 'Lipids'),
  topic('c1', 'Cell membranes', 'c'),
]
const status = new Map<string, Status>([
  ['a', 'strong'],
  ['b', 'weak'],
  ['c', 'not-started'],
])
const ids = (list: Topic[]) => list.map((t) => t.id)

test('finds a topic by its own name or by a subtopic', () => {
  assert.deepEqual(ids(pickTopics(topics, status, 'all', ' enz ')), ['a'])
  assert.deepEqual(ids(pickTopics(topics, status, 'all', 'membrane')), ['c'])
})

test('filters by how the topic is going', () => {
  assert.deepEqual(ids(pickTopics(topics, status, 'all', '')), ['a', 'b', 'c'])
  assert.deepEqual(ids(pickTopics(topics, status, 'weak', '')), ['b'])
  assert.deepEqual(ids(pickTopics(topics, status, 'new', '')), ['c'])
})

test('suggests a weak topic first, then a new one, and nothing once all are fine', () => {
  assert.equal(nextTopic(topics, status)?.topic.id, 'b')
  assert.equal(nextTopic(topics, new Map([...status, ['b', 'ok']]))?.topic.id, 'c')
  assert.equal(nextTopic(topics, new Map([['a', 'strong']])), null)
})

test('only shortens a list that is clearly long', () => {
  assert.equal(firstOf(Array(10).fill(0)).length, 10)
  assert.equal(firstOf(Array(30).fill(0)).length, 8)
})
