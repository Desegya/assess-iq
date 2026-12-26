'use client'

import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { Icon } from '@/components/product/Icon'
import { PendingLabel } from '@/components/product/PendingLabel'
import { Skeleton } from '@/components/ui/Skeleton'
import { useApi } from '@/hooks/use-api'

interface Ref {
  id: string
  title: string
}

interface Step {
  course: Ref
  session: { id: string } | null
  next: {
    reason: 'PLAN' | 'NEXT_TOPIC' | 'WEAK'
    topic: { id: string; name: string }
    course: Ref
  } | null
}

export type NextStepState = Step | 'loading' | 'unavailable'

/** What to study after a topic. Asked for only once `ready`, so it reflects the quiz just marked. */
export function useNextStep(topicId: string, ready: boolean): NextStepState {
  const api = useApi()
  const [step, setStep] = useState<NextStepState>('loading')
  useEffect(() => {
    if (!ready) return
    let active = true
    setStep('loading')
    const timeZone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)
    api
      .get<Step>(`/study/topics/${topicId}/next?timeZone=${timeZone}`)
      .then((value) => active && setStep(value))
      .catch(() => active && setStep('unavailable'))
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId, ready])
  return step
}

function describe(step: NextStepState, topicId: string, weak: boolean) {
  if (weak)
    return {
      title: 'Go over this lesson once more',
      reason: 'A second read now, while the questions are fresh, is the quickest way to fix the gaps.',
      href: `/topics/${topicId}/learn`,
      label: 'Reread the lesson',
    }
  if (step === 'loading') return null
  if (step === 'unavailable')
    return {
      title: 'Keep going',
      reason: 'See what else is on your plan today.',
      href: '/today',
      label: 'Open today’s plan',
    }
  const { next, course } = step
  if (!next)
    return {
      title: `You’ve studied every topic in ${course.title}`,
      reason: 'Keep it fresh with a few flashcards, or see how ready you are.',
      href: `/courses/${course.id}`,
      label: 'Back to the course',
    }
  return {
    title: next.topic.name,
    reason: {
      PLAN: `Next on your plan today · ${next.course.title}`,
      NEXT_TOPIC: `The next topic in ${next.course.title}`,
      WEAK: `You’ve studied everything in ${next.course.title}. This one needs another look.`,
    }[next.reason],
    href: `/topics/${next.topic.id}/learn`,
    label: next.reason === 'WEAK' ? 'Revise this topic' : 'Start this topic',
  }
}

/** The way out of a finished quiz: one clear recommendation, with quieter alternatives beside it. */
export function NextStep({
  step,
  topicId,
  weak,
  done,
  children,
}: {
  step: NextStepState
  topicId: string
  weak: boolean
  /** The quiz already ticked today's session off */
  done?: boolean
  children?: ReactNode
}) {
  const api = useApi()
  const [marking, setMarking] = useState<'idle' | 'saving' | 'done' | 'failed'>('idle')
  const advice = describe(step, topicId, weak)
  const loaded = typeof step === 'object' ? step : null

  async function markDone(sessionId: string) {
    setMarking('saving')
    try {
      await api.post(`/study/sessions/${sessionId}/complete`, {})
      setMarking('done')
    } catch {
      setMarking('failed')
    }
  }

  return (
    <section aria-labelledby="next-step" className="card border-2 !border-violet-200 p-6">
      <h2 id="next-step" className="text-xs font-semibold uppercase tracking-wide text-violet-700">
        What’s next
      </h2>
      {advice ? (
        <>
          <p className="mt-2 text-xl font-semibold text-slate-900">{advice.title}</p>
          <p className="mt-1 text-sm text-slate-600">{advice.reason}</p>
          <Link href={advice.href} prefetch className="btn-primary mt-4 w-full sm:w-auto">
            <PendingLabel pending="Opening…">
              {advice.label} <Icon name="arrow" className="h-4 w-4" />
            </PendingLabel>
          </Link>
        </>
      ) : (
        <div role="status" aria-label="Finding your next topic" className="mt-3 space-y-3">
          <Skeleton className="h-6 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-11 w-40" />
        </div>
      )}

      {done && (
        <p className="mt-4 text-sm font-semibold text-emerald-700">✓ Ticked off your study plan</p>
      )}
      {!done && !weak && loaded?.session && (
        <div className="mt-4 text-sm text-slate-600" aria-live="polite">
          {marking === 'done' ? (
            <p className="font-semibold text-emerald-700">✓ Today’s session is marked done</p>
          ) : (
            <button
              onClick={() => void markDone(loaded.session!.id)}
              disabled={marking === 'saving'}
              className="btn-secondary"
            >
              <Icon name="check" />
              {marking === 'saving' ? 'Saving…' : 'Mark today’s session done'}
            </button>
          )}
          {marking === 'failed' && (
            <p role="alert" className="mt-2 text-red-700">
              That didn’t save. Please try again.
            </p>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        {children}
        {weak && loaded?.next && (
          <Link href={`/topics/${loaded.next.topic.id}/learn`} className="btn-secondary text-sm">
            Move on to {loaded.next.topic.name}
          </Link>
        )}
      </div>
    </section>
  )
}

/** Repeats the recommendation after the marked answers, so the bottom of the page is not a dead end. */
export function NextStepFooter({ step, topicId, weak }: { step: NextStepState; topicId: string; weak: boolean }) {
  const advice = describe(step, topicId, weak)
  return advice ? (
    <Link href={advice.href} className="btn-primary w-full">
      <PendingLabel pending="Opening…">
        {weak || typeof step !== 'object' || !step.next ? advice.label : `Next: ${advice.title}`}
        <Icon name="arrow" className="h-4 w-4" />
      </PendingLabel>
    </Link>
  ) : null
}
