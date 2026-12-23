'use client'

import { useEffect, useState } from 'react'
import { useApi } from '@/hooks/use-api'
import { ChatMarkdown } from './ChatMarkdown'
import { MathText } from './MathText'

interface SavedQuestion {
  id: string
  question: string
  selectedText: string | null
  answer: string
  createdAt: string
  topic: { id: string; name: string } | null
}

/** Questions this student asked before, newest first. Tap one to read its answer again. */
export function QuestionHistory({
  courseId,
  topicId,
  excludeIds,
  open,
}: {
  courseId: string
  /** Only this topic; leave out for every question in the course. */
  topicId?: string
  /** Questions already visible in the current conversation. */
  excludeIds: string[]
  /** Start expanded; the student can still fold it away. */
  open: boolean
}) {
  const api = useApi()
  const [items, setItems] = useState<SavedQuestion[]>([])
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    setFailed(false)
    api
      .get<SavedQuestion[]>(
        `/study/courses/${encodeURIComponent(courseId)}/questions${topicId ? `?topicId=${encodeURIComponent(topicId)}` : ''}`,
      )
      .then((result) => {
        if (active) setItems(result)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [api, courseId, topicId, attempt])

  async function remove(id: string) {
    setDeleting(id)
    setError('')
    try {
      await api.del(`/study/questions/${encodeURIComponent(id)}`)
      setItems((current) => current.filter((item) => item.id !== id))
    } catch {
      setError('Could not delete that question. Try again.')
    } finally {
      setDeleting(null)
    }
  }

  if (failed)
    return (
      <p className="text-xs text-slate-500">
        Could not load your earlier questions.{' '}
        <button
          type="button"
          onClick={() => setAttempt((value) => value + 1)}
          className="min-h-11 font-semibold text-violet-700 underline"
        >
          Try again
        </button>
      </p>
    )
  const earlier = items.filter((item) => !excludeIds.includes(item.id))
  if (!earlier.length) return null

  return (
    <details open={open} aria-live="off" className="text-left text-sm">
      <summary className="cursor-pointer py-2 font-semibold text-slate-800">
        Your earlier questions ({earlier.length})
      </summary>
      {error && (
        <p role="alert" className="py-1 text-xs text-red-700">
          {error}
        </p>
      )}
      <ul className="mt-1 space-y-2">
        {earlier.map((item) => (
          <li key={item.id}>
            <details className="rounded-xl border border-slate-200 bg-white open:border-violet-300">
              <summary className="cursor-pointer list-none rounded-xl p-3 hover:bg-violet-50 [&::-webkit-details-marker]:hidden">
                <span className="line-clamp-2 font-medium text-slate-900">
                  <MathText>{item.question}</MathText>
                </span>
                <span className="mt-0.5 block text-xs text-slate-500">
                  {!topicId && item.topic && `${item.topic.name} · `}
                  {new Date(item.createdAt).toLocaleDateString(undefined, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </summary>
              <div className="border-t border-slate-200 p-3 text-slate-800">
                {item.selectedText && (
                  <blockquote className="mb-3 line-clamp-4 rounded-lg bg-violet-50 p-2 text-xs text-violet-900">
                    {item.selectedText}
                  </blockquote>
                )}
                <ChatMarkdown>{item.answer}</ChatMarkdown>
                <button
                  type="button"
                  disabled={deleting !== null}
                  onClick={() => void remove(item.id)}
                  aria-label={`Delete question: ${item.question}`}
                  className="mt-2 min-h-11 text-xs font-medium text-slate-500 underline hover:text-red-700"
                >
                  {deleting === item.id ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </details>
  )
}
