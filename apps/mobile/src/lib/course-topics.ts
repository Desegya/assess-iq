import type { Readiness, Topic } from './types'

export type Status = Readiness['topics'][number]['status']
export type Filter = 'all' | 'weak' | 'new'

const FIRST = 8
/** The start of a long list. A list only slightly longer is shown whole: a button would save nothing. */
export const firstOf = <T>(list: T[]) => (list.length > FIRST + 2 ? list.slice(0, FIRST) : list)

export function pickTopics(
  topics: Topic[],
  status: Map<string, Status>,
  filter: Filter,
  search: string,
) {
  const wanted = search.trim().toLowerCase()
  return topics.filter((topic) => {
    if (topic.parentTopicId) return false
    const is = status.get(topic.id) ?? 'not-started'
    if (filter === 'weak' && is !== 'weak') return false
    if (filter === 'new' && is !== 'not-started') return false
    return (
      !wanted ||
      topic.name.toLowerCase().includes(wanted) ||
      topics.some((t) => t.parentTopicId === topic.id && t.name.toLowerCase().includes(wanted))
    )
  })
}

/** What to open next: something weak, then something new, then something never quizzed. */
export function nextTopic(topics: Topic[], status: Map<string, Status>) {
  const main = topics.filter((t) => !t.parentTopicId)
  for (const [is, why] of [
    ['weak', 'You found this hard. Go over it again.'],
    ['not-started', 'You haven’t started this one.'],
    ['not-quizzed', 'You’ve read this. Now take a quiz on it.'],
  ] as const) {
    const topic = main.find((t) => status.get(t.id) === is)
    if (topic) return { topic, why }
  }
  return null
}
