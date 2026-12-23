'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'
import { useCourses } from '@/hooks/use-courses'
import { CourseTimetablePlanner } from '@/components/courses/CourseTimetablePlanner'
import { Icon } from '@/components/product/Icon'
import { StudyArtwork } from '@/components/product/StudyArtwork'
import { Skeleton } from '@/components/ui/Skeleton'
import { getDistinctSubjectColors, getSubjectColor } from '@/lib/subject-color'
import { addDays, formatDay, formatMinutes, relativeDay, weekOf } from '@/lib/study-week'

interface Timetable {
  courses: { id: string; title: string; weeklyMinutes: number | null }[]
  settings?: { timeZone: string; autoAdjust: boolean }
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

const KIND_LABEL: Record<string, string> = {
  LEARN: 'Learn',
  REVIEW: 'Review',
  REVISION: 'Final revision',
}
const isDone = (session: Session) => session.status === 'COMPLETED'
// Missed work has already been planned again on a later day, so it is no longer something to do.
const isMoved = (session: Session) => ['MISSED', 'RESCHEDULED'].includes(session.status)
const isOpen = (session: Session) => !isDone(session) && !isMoved(session)
const dayOf = (session: Session) => session.scheduledDate.slice(0, 10)
const studyHref = (session: ScheduledSession) =>
  session.topic ? `/topics/${session.topic.id}/learn` : `/courses/${session.courseId}`
const topicName = (session: ScheduledSession) =>
  session.topic?.name ?? (session.kind === 'LEARN' ? 'Course study' : 'Revision')
const timeLabel = (session: Session) =>
  session.startTime && session.endTime ? `${session.startTime}–${session.endTime}` : 'Anytime'
const sumMinutes = (sessions: Session[]) =>
  sessions.reduce((sum, session) => sum + session.estimatedMinutes, 0)

export default function StudyPlanPage() {
  const api = useApi()
  const { courses, error: coursesError, reload: reloadCourses } = useCourses()
  const [data, setData] = useState<{
    timetable: Timetable | null
    sessions: ScheduledSession[]
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [plannerOpen, setPlannerOpen] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const sequence = useRef(0)

  // Refreshes in place: the current plan stays on screen while a newer one loads.
  const load = useCallback(async () => {
    const request = ++sequence.current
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
      if (request !== sequence.current) return
      setError(null)
      setData({
        timetable,
        sessions: plans
          .flat()
          .sort(
            (a, b) =>
              dayOf(a).localeCompare(dayOf(b)) ||
              (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
              a.courseTitle.localeCompare(b.courseTitle),
          ),
      })
    } catch (err) {
      if (request === sequence.current)
        setError(err instanceof Error ? err.message : 'Could not load your study plan.')
    }
  }, [api])

  useEffect(() => {
    void load()
    return () => {
      ++sequence.current
    }
  }, [load])

  async function complete(session: ScheduledSession) {
    setSaving(session.id)
    setError(null)
    setNotice('')
    try {
      await api.post(`/study/sessions/${session.id}/complete`, {})
      setData(
        (current) =>
          current && {
            ...current,
            sessions: current.sessions.map((item) =>
              item.id === session.id ? { ...item, status: 'COMPLETED' } : item,
            ),
          },
      )
      setNotice(`Nice work! ${topicName(session)} is done.`)
      void load() // Finishing a task can reshape later days.
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this session. Try again.')
    } finally {
      setSaving(null)
    }
  }

  const timetable = data?.timetable
  const sessions = data?.sessions ?? []
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: timetable?.settings?.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const day = selectedDay ?? today
  const week = weekOf(day)
  const thisWeek = week.includes(today)
  const byDay = new Map<string, ScheduledSession[]>()
  for (const session of sessions)
    byDay.set(dayOf(session), [...(byDay.get(dayOf(session)) ?? []), session])

  const colors = getDistinctSubjectColors((timetable?.courses ?? []).map((course) => course.id))
  const colorOf = (courseId: string) => colors.get(courseId) ?? getSubjectColor(courseId)

  const next = sessions.find((session) => isOpen(session) && dayOf(session) >= today)
  const todaySessions = (byDay.get(today) ?? []).filter((session) => !isMoved(session))
  const finishedToday = todaySessions.length > 0 && todaySessions.every(isDone)
  const weekSessions = week
    .flatMap((date) => byDay.get(date) ?? [])
    .filter((session) => !isMoved(session))
  const weekDone = weekSessions.filter(isDone)
  const daySessions = byDay.get(day) ?? []
  const nextIsToday = !!next && dayOf(next) === today

  const planner = plannerOpen && !!courses?.length && (
    <CourseTimetablePlanner
      courses={courses}
      onClose={() => setPlannerOpen(false)}
      onApplied={() => {
        setPlannerOpen(false)
        setSelectedDay(null)
        setNotice('Your new study plan is ready.')
        void load()
        window.scrollTo({ top: 0 })
      }}
    />
  )

  return (
    <div className="space-y-4 sm:space-y-5">
      <header className="flex items-center justify-between gap-3">
        <h1 className="!mb-0 !text-[32px] sm:!text-[38px]">Study plan</h1>
        {timetable && (
          <button
            type="button"
            className="btn-secondary"
            disabled={!courses?.length}
            aria-expanded={plannerOpen}
            onClick={() => setPlannerOpen((open) => !open)}
          >
            <Icon name="edit" className="h-4 w-4" />
            Adjust plan
          </button>
        )}
      </header>

      <p role="status" className={notice ? 'text-sm font-medium text-emerald-700' : 'sr-only'}>
        {notice}
      </p>
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
          <button type="button" className="btn-secondary" onClick={() => void load()}>
            Reload plan
          </button>
        </div>
      )}

      {!data && !error && (
        <div className="space-y-4" aria-label="Loading your study plan">
          <Skeleton className="h-44 w-full !rounded-[24px]" />
          <Skeleton className="h-36 w-full !rounded-[24px]" />
        </div>
      )}

      {data && !timetable && !plannerOpen && (
        <section className="flex flex-col items-center gap-6 rounded-[24px] bg-gradient-to-br from-[#f3eaff] via-[#faf5ff] to-[#fff4e8] dark:from-[#33274f] dark:via-[#261f38] dark:to-[#2e2430] px-6 py-10 text-center sm:flex-row sm:px-10 sm:text-left">
          <StudyArtwork variant="plan" className="shrink-0" />
          <div>
            <h2 className="product-display !text-[32px]">Let’s map out your week.</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
              Tell us how many hours you have. We’ll share them across your courses, a little each
              day.
            </p>
            {courses?.length === 0 ? (
              <Link href="/courses/new" className="btn-primary mt-5">
                <Icon name="plus" /> Add your first course
              </Link>
            ) : (
              <button
                type="button"
                className="btn-primary mt-5"
                disabled={!courses}
                onClick={() => setPlannerOpen(true)}
              >
                <Icon name="spark" /> Build my study plan
              </button>
            )}
            {coursesError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {coursesError}{' '}
                <button
                  type="button"
                  className="min-h-11 underline"
                  onClick={() => void reloadCourses()}
                >
                  Try again
                </button>
              </p>
            )}
          </div>
        </section>
      )}

      {planner}

      {timetable && (
        <>
          <section
            aria-label="Up next"
            className="relative isolate overflow-hidden rounded-[24px] bg-gradient-to-br from-[#2b1a52] via-[#4b2b91] to-[#7545cf] p-5 text-white sm:p-7"
          >
            <NightSky />
            <div className="flex items-center justify-between gap-6">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-[#e2d3ff]">
                  {next
                    ? nextIsToday
                      ? 'Up next today'
                      : finishedToday
                        ? `Today is done. Next up ${relativeDay(dayOf(next), today).replace('Tomorrow', 'tomorrow')}`
                        : `Nothing left today. Next up ${relativeDay(dayOf(next), today).replace('Tomorrow', 'tomorrow')}`
                    : 'All caught up'}
                </p>
                <h2 className="mt-1.5 line-clamp-3 text-xl font-semibold leading-snug sm:text-[26px]">
                  {next ? topicName(next) : 'You’ve finished every session in this plan.'}
                </h2>
                {next && (
                  <p className="mt-1.5 text-sm text-[#e2d3ff]">
                    {next.courseTitle} · {next.estimatedMinutes} min
                    {next.startTime && ` · ${timeLabel(next)}`}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2 sm:mt-5">
                  {next ? (
                    <>
                      <Link
                        href={studyHref(next)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-[#fff] px-5 text-sm font-semibold text-[#4b2b91] transition-colors hover:bg-[#f3eaff] focus-visible:!outline-white"
                      >
                        {nextIsToday ? 'Start studying' : 'Get ahead'}
                        <Icon name="arrow" className="h-4 w-4" />
                      </Link>
                      {nextIsToday && (
                        <button
                          type="button"
                          disabled={saving !== null}
                          onClick={() => void complete(next)}
                          className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border border-white/40 px-4 text-sm font-medium transition-colors hover:bg-[#fff]/10 focus-visible:!outline-white disabled:opacity-60"
                        >
                          <Icon name="check" className="h-4 w-4" />
                          {saving === next.id ? 'Saving…' : 'Mark done'}
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={!courses?.length}
                      onClick={() => setPlannerOpen(true)}
                      className="inline-flex min-h-11 items-center rounded-[14px] bg-[#fff] px-5 text-sm font-semibold text-[#4b2b91] focus-visible:!outline-white"
                    >
                      Plan what’s next
                    </button>
                  )}
                </div>
              </div>
              {todaySessions.length > 0 && (
                <TodayRing
                  done={todaySessions.filter(isDone).length}
                  total={todaySessions.length}
                />
              )}
            </div>
          </section>

          <section aria-label="Your week" className="card p-3 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">
                  {thisWeek
                    ? 'This week'
                    : `${formatDay(week[0]!, { day: 'numeric', month: 'short' })} – ${formatDay(week[6]!, { day: 'numeric', month: 'short' })}`}
                </h2>
                <p className="text-xs text-slate-500">
                  {weekSessions.length
                    ? `${weekDone.length} of ${weekSessions.length} sessions done · ${formatMinutes(sumMinutes(weekSessions))} planned`
                    : 'No sessions planned'}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                {day !== today && (
                  <button
                    type="button"
                    onClick={() => setSelectedDay(null)}
                    className="min-h-11 rounded-xl px-3 text-sm font-semibold text-violet-700 hover:bg-violet-50"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Previous week"
                  onClick={() => setSelectedDay(addDays(day, -7))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-nk-muted hover:bg-violet-50"
                >
                  <Icon name="back" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next week"
                  onClick={() => setSelectedDay(addDays(day, 7))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl text-nk-muted hover:bg-violet-50"
                >
                  <Icon name="arrow" className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-2">
              {week.map((date) => {
                const items = (byDay.get(date) ?? []).filter((session) => !isMoved(session))
                const active = date === day
                const allDone = items.length > 0 && items.every(isDone)
                return (
                  <button
                    key={date}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${
                      items.length
                        ? `${items.length} session${items.length === 1 ? '' : 's'}${allDone ? ', all done' : ''}`
                        : 'free'
                    }`}
                    onClick={() => setSelectedDay(date)}
                    className={`flex min-w-0 flex-col items-center rounded-2xl border px-0.5 py-2 transition-colors lg:min-h-[148px] lg:items-stretch lg:px-2 lg:text-left ${
                      active
                        ? 'border-nk-accent bg-nk-tint'
                        : 'border-transparent bg-nk-soft hover:border-nk-line-accent'
                    }`}
                  >
                    <span className="flex flex-col items-center gap-1 lg:flex-row lg:justify-between">
                      <span className="text-[11px] font-medium text-nk-muted lg:text-xs">
                        {formatDay(date, { weekday: 'short' })}
                      </span>
                      <span
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${date === today ? 'bg-nk-accent text-white' : ''}`}
                      >
                        {Number(date.slice(8))}
                      </span>
                    </span>
                    {/* Phones: one dot per session. The full list for the chosen day sits just below. */}
                    <span className="mt-1.5 flex h-2 items-center gap-0.5 lg:hidden">
                      {allDone ? (
                        <Icon name="check" className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        items
                          .slice(0, 4)
                          .map((session) => (
                            <span
                              key={session.id}
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ background: colorOf(session.courseId).hex }}
                            />
                          ))
                      )}
                    </span>
                    <span className="mt-2 hidden space-y-1 lg:block">
                      {items.slice(0, 3).map((session) => (
                        <span
                          key={session.id}
                          className={`block truncate rounded-lg px-2 py-1 text-xs font-medium text-nk-ink ${isDone(session) ? 'line-through opacity-60' : ''}`}
                          style={{
                            background: `${colorOf(session.courseId).hex}26`,
                            boxShadow: `inset 3px 0 ${colorOf(session.courseId).hex}`,
                          }}
                        >
                          {session.topic?.name ?? session.courseTitle}
                        </span>
                      ))}
                      {items.length > 3 && (
                        <span className="block px-2 text-xs text-nk-muted">
                          {items.length - 3} more
                        </span>
                      )}
                      {items.length === 0 && (
                        <span className="block px-1 text-xs text-nk-muted">Free</span>
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <section aria-labelledby="day-heading">
              <h2 id="day-heading" className="mb-3 px-1 text-base font-semibold">
                {relativeDay(day, today)}
                {daySessions.some(isOpen) && (
                  <span className="font-normal text-slate-500">
                    {' '}
                    · {formatMinutes(sumMinutes(daySessions.filter(isOpen)))} to go
                  </span>
                )}
              </h2>
              {daySessions.length === 0 ? (
                <p className="rounded-2xl bg-nk-soft p-5 text-sm text-slate-600">
                  {day < today
                    ? 'Nothing was planned for this day.'
                    : 'A free day. Rest, or get ahead with your next session.'}
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {daySessions.map((session) => {
                    const color = colorOf(session.courseId)
                    const done = isDone(session)
                    const moved = isMoved(session)
                    return (
                      <li
                        key={session.id}
                        className="card flex items-center gap-3 p-3.5 sm:gap-4 sm:p-4"
                      >
                        <span
                          className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-2xl sm:flex"
                          style={{ background: `${color.hex}26` }}
                        >
                          <Icon
                            name={done ? 'check' : session.kind === 'LEARN' ? 'book' : 'target'}
                          />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className={`text-xs font-semibold ${color.text}`}>
                            {session.courseTitle}
                          </p>
                          <h3
                            className={`text-[15px] font-semibold leading-snug ${done || moved ? 'text-nk-muted' : ''}`}
                          >
                            {topicName(session)}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {KIND_LABEL[session.kind] ?? 'Study'} · {session.estimatedMinutes} min
                            {session.startTime && ` · ${timeLabel(session)}`}
                            {done && ' · Done'}
                            {moved && ' · Moved to a later day'}
                          </p>
                        </div>
                        {!moved && (
                          <div className="flex shrink-0 gap-2">
                            {!done && day <= today && (
                              <button
                                type="button"
                                disabled={saving !== null}
                                aria-label={`Mark ${topicName(session)} done`}
                                onClick={() => void complete(session)}
                                className="btn-secondary !px-3.5 sm:!px-5"
                              >
                                <Icon name="check" className="h-4 w-4" />
                                <span className="hidden sm:inline">
                                  {saving === session.id ? 'Saving…' : 'Done'}
                                </span>
                              </button>
                            )}
                            {done && session.topic ? (
                              <Link
                                href={`/topics/${session.topic.id}/quiz`}
                                className="btn-secondary"
                              >
                                Take a quiz
                              </Link>
                            ) : (
                              <Link
                                href={studyHref(session)}
                                aria-label={`${done ? 'Open' : 'Start'} ${topicName(session)}`}
                                className="btn-secondary !border-transparent !bg-nk-tint-strong !text-nk-accent"
                              >
                                {done ? 'Open' : 'Start'}
                              </Link>
                            )}
                          </div>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section aria-label="Course balance" className="card p-5">
              <h2 className="text-base font-semibold">
                {thisWeek ? 'Your courses this week' : 'Your courses that week'}
              </h2>
              <ul className="mt-4 space-y-4">
                {timetable.courses.map((course) => {
                  const planned = weekSessions.filter((session) => session.courseId === course.id)
                  const total = sumMinutes(planned)
                  const done = sumMinutes(planned.filter(isDone))
                  return (
                    <li key={course.id}>
                      <Link href={`/courses/${course.id}/plan`} className="group block">
                        <span className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="font-medium group-hover:text-violet-700">
                            {course.title}
                          </span>
                          <span className="shrink-0 text-xs text-slate-500">
                            {total ? `${formatMinutes(done)} of ${formatMinutes(total)}` : 'None'}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className="mt-1.5 block h-2 overflow-hidden rounded-full"
                          style={{ background: `${colorOf(course.id).hex}2e` }}
                        >
                          <span
                            className="block h-full rounded-full transition-[width] duration-500"
                            style={{
                              width: `${total ? (done / total) * 100 : 0}%`,
                              background: colorOf(course.id).hex,
                            }}
                          />
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
              <details className="mt-5 border-t border-nk-line pt-3 text-xs text-slate-500">
                <summary className="cursor-pointer py-3 font-medium">
                  {timetable.settings?.autoAdjust
                    ? 'Adjusts as you study'
                    : 'Only changes when you adjust it'}
                </summary>
                <p className="leading-relaxed">{timetable.lastChange}</p>
                {timetable.settings?.timeZone && (
                  <p className="mt-1">Times shown in {timetable.settings.timeZone}.</p>
                )}
              </details>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

function TodayRing({ done, total }: { done: number; total: number }) {
  const circumference = 2 * Math.PI * 42
  return (
    <div className="relative hidden h-28 w-28 shrink-0 sm:block">
      <svg viewBox="0 0 100 100" aria-hidden="true" className="-rotate-90">
        <circle cx="50" cy="50" r="42" fill="none" stroke="#ffffff2e" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r="42"
          fill="none"
          stroke="#ffd58a"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - done / total)}
          opacity={done ? 1 : 0}
          style={{ transition: 'stroke-dashoffset 0.7s ease-out' }}
        />
      </svg>
      <p className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-xl font-semibold">
          {done}/{total}
        </span>
        <span className="text-xs text-[#e2d3ff]">done today</span>
      </p>
    </div>
  )
}

/** Decorative night sky behind the next session. */
function NightSky() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 200"
      preserveAspectRatio="xMaxYMid slice"
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
    >
      <path d="M150 200Q260 110 400 140V200Z" fill="#ffffff" opacity=".05" />
      <path d="M220 200Q320 150 400 172V200Z" fill="#ffffff" opacity=".07" />
      {[
        [212, 28, 1.2],
        [251, 62, 0.9],
        [286, 22, 1.5],
        [312, 88, 1],
        [345, 14, 1],
        [384, 40, 1.4],
        [236, 104, 0.8],
        [388, 104, 0.9],
      ].map(([cx, cy, r]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="#ffe7bd" opacity=".75" />
      ))}
    </svg>
  )
}
