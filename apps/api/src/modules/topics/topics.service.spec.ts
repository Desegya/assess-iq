import { describe, expect, it, vi } from 'vitest'
import { TopicsService } from './topics.service'

const user = { id: 'learner', organizationId: null, role: 'STUDENT' } as never

function setup(ownerId = 'learner') {
  const topics = [
    { id: 'mine-1', courseId: 'mine', order: 0 },
    { id: 'mine-2', courseId: 'mine', order: 1 },
    { id: 'other-1', courseId: 'other', order: 7 },
  ]
  const prisma = {
    $transaction: (work: Promise<unknown>[]) => Promise.all(work),
    topic: {
      updateMany: vi.fn(async ({ where, data }) => {
        const found = topics.filter((t) => t.id === where.id && t.courseId === where.courseId)
        found.forEach((t) => Object.assign(t, data))
        return { count: found.length }
      }),
      findMany: vi.fn(async () => []),
    },
  }
  const service = new TopicsService(prisma as never, { findOne: async () => ({ id: 'mine', ownerId }) } as never)
  vi.spyOn(service, 'recordRevision').mockResolvedValue(undefined as never)
  return { service, topics }
}

describe('reordering topics', () => {
  it('reorders this course and never touches a topic from another one', async () => {
    const { service, topics } = setup()
    await service.reorder('mine', { topicIds: ['mine-2', 'mine-1', 'other-1'] }, user)
    expect(topics.map((t) => t.order)).toEqual([1, 0, 7])
  })

  it('refuses a course the student does not own', async () => {
    const { service } = setup('someone-else')
    await expect(service.reorder('mine', { topicIds: ['mine-1'] }, user)).rejects.toThrow()
  })
})
