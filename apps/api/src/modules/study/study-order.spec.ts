import { describe, expect, it } from 'vitest'
import { arrangeDay, arrangeTopics, orderKey, readOrder, type StudyOrder } from './study-order'

const outline = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }))
const order = (topics: [string, string[], number?][]): StudyOrder => ({
  key: 'k',
  topics: topics.map(([id, needs, effort = 2]) => ({ id, needs, effort })),
})
const ids = (list: { id: string }[]) => list.map((t) => t.id).join('')

describe('study order', () => {
  it('reads the numbered answer and ignores nonsense in it', () => {
    const read = readOrder(
      [
        { topic: 2, needs: [], effort: 1 },
        { topic: 1, needs: [2, 2, 1, 99], effort: 9 },
        { topic: 1, needs: [] },
        { topic: 77 },
        null,
        { topic: 4, needs: 'x' },
        { topic: 3, needs: [1], effort: 3 },
      ],
      outline,
    )
    expect(read.topics).toEqual([
      { id: 'b', needs: [], effort: 1 },
      { id: 'a', needs: ['b'], effort: 2 },
      { id: 'd', needs: [], effort: 2 },
      { id: 'c', needs: ['a'], effort: 3 },
    ])
    expect(() => readOrder([{ topic: 1 }], outline)).toThrow('left topics out')
  })

  it('never puts a topic before what it builds on, even if the answer did', () => {
    expect(ids(arrangeTopics(outline, order([['d', ['a']], ['c', []], ['a', ['b']], ['b', []]])))).toBe('cbad')
  })

  it('survives topics that need each other, removed topics and new ones', () => {
    expect(ids(arrangeTopics(outline, order([['a', ['b']], ['b', ['a']], ['c', []], ['d', []]])))).toBe('cdab')
    expect(ids(arrangeTopics(outline, order([['gone', []], ['c', ['gone']], ['a', []], ['d', []]])))).toBe('cabd')
    expect(ids(arrangeTopics(outline, null))).toBe('abcd')
  })

  it('is worked out again only when the outline changes', () => {
    expect(orderKey(outline)).toBe(orderKey(outline.map((t) => ({ ...t, extra: 1 }))))
    expect(orderKey(outline)).not.toBe(orderKey(outline.slice(1)))
  })

  it('opens the day with the most demanding new course, foundations first, and keeps set times', () => {
    const s = (courseId: string, topicId: string, kind = 'LEARN', startTime: string | null = null) => ({ id: topicId, courseId, topicId, kind, startTime })
    const orders = new Map([
      ['c1', order([['light', [], 1]])],
      ['c2', order([['base', [], 2], ['hard', ['base'], 3]])],
    ])
    expect(arrangeDay([s('c1', 'light'), s('c2', 'hard'), s('c2', 'base', 'REVIEW')], orders).map((x) => x.id)).toEqual(['base', 'hard', 'light'])
    expect(arrangeDay([s('c2', 'hard', 'LEARN', '19:00'), s('c1', 'light', 'LEARN', '18:00')], orders).map((x) => x.id)).toEqual(['light', 'hard'])
  })
})
