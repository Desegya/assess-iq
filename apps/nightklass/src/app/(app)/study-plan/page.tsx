'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'
import { PageHeader } from '@/components/product/PageHeader'
import { SkeletonCard } from '@/components/ui/Skeleton'
import { EmptyState } from '@/components/ui/EmptyState'

interface Timetable {
  courses: { id: string; title: string; weeklyMinutes: number | null }[]
  settings: { timeZone: string; autoAdjust: boolean }
  lastChange: string
}
interface Session {
  id: string
  scheduledDate: string
  startTime: string | null
  endTime: string | null
  estimatedMinutes: number
  status: string
  kind: string
  topic: { id: string; name: string } | null
}
type ScheduledSession = Session & { courseId: string; courseTitle: string }

export default function StudyPlanPage() {
  const api = useApi()
  const [data, setData] = useState<{
    timetable: Timetable | null
    sessions: ScheduledSession[]
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [showPast, setShowPast] = useState(false)

  useEffect(() => {
    let active = true
    setError(null)
    setData(null)
    async function load() {
      try {
        const timetable = await api.get<Timetable | null>('/study/timetables/current')
        const plans = await Promise.all(
          (timetable?.courses ?? []).map(async (course) => {
            const plan = await api.get<{ sessions: Session[] }>(
              `/study/plans/current?courseId=${encodeURIComponent(course.id)}`,
            )
            return plan.sessions.map((session) => ({
              ...session,
              courseId: course.id,
              courseTitle: course.title,
            }))
          }),
        )
        if (active)
          setData({
            timetable,
            sessions: plans
              .flat()
              .sort(
                (a, b) =>
                  a.scheduledDate.localeCompare(b.scheduledDate) ||
                  (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
                  a.courseTitle.localeCompare(b.courseTitle),
              ),
          })
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Could not load your study plan.')
      }
    }
    void load()
    return () => {
      active = false
    }
  }, [api, attempt])

  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: data?.timetable?.settings?.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const days = new Map<string, ScheduledSession[]>()
  for (const session of data?.sessions ?? []) {
    const date = session.scheduledDate.slice(0, 10)
    if (!showPast && date < today) continue
    days.set(date, [...(days.get(date) ?? []), session])
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="My study plan"
        description="Your saved timetable across your courses, day by day."
        eyebrow="Your schedule"
        icon="calendar"
        action={
          <Link href="/courses" className="btn-secondary">
            Back to courses
          </Link>
        }
      />
      {error && (
        <div role="alert" className="card p-4 text-sm text-red-700">
          {error}
          <button className="btn-secondary ml-3" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </button>
        </div>
      )}
      {!data && !error && <SkeletonCard />}
      {data && !data.timetable && (
        <EmptyState
          illustration="empty"
          title="No saved study plan yet"
          subtitle="On Courses, choose Suggest a study plan, preview it, then select Use this study plan to save it."
          action={
            <Link href="/courses" className="btn-primary">
              Go to courses
            </Link>
          }
        />
      )}
      {data?.timetable && (
        <>
          <section className="card space-y-3 p-5">
            <h2 className="font-semibold text-slate-900">Your courses</h2>
            <div className="flex flex-wrap gap-2">
              {data.timetable.courses.map((course) => (
                <Link key={course.id} href={`/courses/${course.id}/plan`} className="btn-secondary">
                  {course.title}
                  {course.weeklyMinutes
                    ? ` · ${(course.weeklyMinutes / 60).toFixed(1)} hr/week`
                    : ''}
                </Link>
              ))}
            </div>
            <p className="text-sm text-slate-500">{data.timetable.lastChange}</p>
            <p className="text-xs text-slate-500">
              {data.timetable.settings?.autoAdjust
                ? 'Automatic adjustments on'
                : 'Manual adjustments'}{' '}
              · Times in {data.timetable.settings?.timeZone ?? 'your local timezone'}. Change your
              plan using “Suggest a study plan” on Courses.
            </p>
            <Link
              href="/today"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-violet-700"
            >
              Open today’s tasks →
            </Link>
          </section>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={showPast}
              onChange={(event) => setShowPast(event.target.checked)}
            />
            Show past sessions
          </label>
          {days.size === 0 && (
            <p className="card p-5 text-sm text-slate-600">
              No upcoming sessions. Show past sessions to review your saved schedule, or suggest a
              new plan from Courses.
            </p>
          )}
          {[...days.entries()].map(([date, sessions]) => (
            <section key={date} className="card p-5">
              <h2 className="mb-3 font-semibold text-slate-900">
                {date === today ? 'Today · ' : ''}
                {new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </h2>
              <ul className="space-y-3">
                {sessions.map((session) => (
                  <li key={session.id} className="rounded-xl bg-slate-50 p-4">
                    <Link
                      href={`/courses/${session.courseId}/plan`}
                      className="text-sm font-semibold text-violet-700 hover:underline"
                    >
                      {session.courseTitle}
                    </Link>
                    <p className="mt-1 text-sm text-slate-800">
                      {session.topic?.name ?? 'Course study'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {session.startTime
                        ? `${session.startTime}–${session.endTime}`
                        : 'Anytime this day'}{' '}
                      · {session.estimatedMinutes} min · {session.kind.toLowerCase()} ·{' '}
                      {session.status.replaceAll('_', ' ').toLowerCase()}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  )
}
