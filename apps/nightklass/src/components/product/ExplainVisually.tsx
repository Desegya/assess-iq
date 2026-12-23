'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { LessonVisual as Visual } from '@assessiq/types'
import { ApiError, useApi } from '@/hooks/use-api'
import { Icon } from './Icon'
import { LessonVisual } from './LessonVisual'

/** For the part that will not click: draws it, then plays it like a short video. */
export function ExplainVisually({
  lessonId,
  sectionIndex,
  heading,
  saved,
}: {
  lessonId: string
  sectionIndex: number
  heading: string
  saved?: Visual
}) {
  const api = useApi()
  const [visual, setVisual] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ message: string; limit: boolean } | null>(null)

  if (visual) return <LessonVisual visual={visual} lessonId={lessonId} />

  async function explain() {
    setBusy(true)
    setError(null)
    try {
      setVisual(await api.post<Visual>(`/learning/lessons/${lessonId}/sections/${sectionIndex}/explain`, {}))
    } catch (err) {
      setError({
        message: err instanceof Error ? err.message : 'Could not draw this part. Try again.',
        limit: err instanceof ApiError && err.status === 403,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => void explain()}
        disabled={busy}
        aria-label={busy ? undefined : `Explain visually: ${heading}`}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-violet-100 bg-violet-50 px-4 text-sm font-semibold text-violet-700 hover:bg-violet-100 disabled:opacity-70"
      >
        <Icon name="play" className={`h-4 w-4 ${busy ? 'animate-pulse' : ''}`} />
        {busy ? 'Drawing it out for you…' : 'Explain this visually'}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-slate-700">
          {error.message}{' '}
          {error.limit && error.message.includes('Premium') && (
            <Link href="/premium" className="font-semibold text-violet-700 underline">
              See Premium
            </Link>
          )}
        </p>
      )}
    </div>
  )
}
