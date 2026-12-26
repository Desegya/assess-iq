import { useCallback, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { useOnFocus } from '@/lib/use-focus'
import { Badge, Bar, Button, Card, Empty, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf, record } from '@/lib/api'
import { planPath } from '@/lib/offline-core'
import { addDays, formatDay, formatMinutes, relativeDay, weekOf } from '@/lib/study-week'
import { useColors } from '@/lib/theme'
import type { PlannedSession, Timetable } from '@/lib/types'

type Item = PlannedSession & { courseId: string; courseTitle: string }
interface Plan {
  timetable: Timetable | null
  planIds: string[]
  items: Item[]
}
const KIND = { LEARN: 'Learn', REVIEW: 'Review', REVISION: 'Final revision' } as const
const dayOf = (item: Item) => item.scheduledDate.slice(0, 10)
const isDone = (item: Item) => item.status === 'COMPLETED'
// Missed work has already been planned again on a later day, so it is no longer something to do
const isMoved = (item: Item) => item.status === 'MISSED' || item.status === 'RESCHEDULED'
const isOpen = (item: Item) => !isDone(item) && !isMoved(item)

async function fetchPlan(): Promise<Plan> {
  const timetable = await api.get<Timetable | null>('/study/timetables/current')
  const plans = await Promise.all(
    (timetable?.courses ?? []).map(async (course) => ({
      course,
      plan: await api.get<{ id: string; sessions: PlannedSession[] }>(
        planPath(course.id),
      ),
    })),
  )
  return {
    timetable: timetable ?? null,
    planIds: plans.map(({ plan }) => plan.id),
    items: plans
      .flatMap(({ course, plan }) =>
        plan.sessions.map((s) => ({ ...s, courseId: course.id, courseTitle: course.title })),
      )
      .sort(
        (a, b) =>
          dayOf(a).localeCompare(dayOf(b)) ||
          (a.startTime ?? '').localeCompare(b.startTime ?? '') ||
          a.courseTitle.localeCompare(b.courseTitle),
      ),
  }
}

export default function StudyPlan() {
  const c = useColors()
  const [data, setData] = useState<Plan | null>(null)
  const [error, setError] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const turn = useRef(0)

  const load = useCallback(async () => {
    const mine = ++turn.current
    try {
      const plan = await fetchPlan()
      if (mine !== turn.current) return
      setData(plan)
      setError('')
    } catch (err) {
      if (mine === turn.current) setError(messageOf(err))
    }
  }, [])
  useOnFocus(
    useCallback(() => {
      void load()
      return () => void turn.current++
    }, [load]),
  )

  async function act(name: string, work: () => Promise<unknown>) {
    setBusy(name)
    setError('')
    try {
      await work()
      await load() // Finishing or moving a session can reshape later days
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }

  const items = data?.items ?? []
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: data?.timetable?.settings?.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const day = picked ?? today
  const week = weekOf(day)
  const inWeek = items.filter((item) => week.includes(dayOf(item)) && !isMoved(item))
  const done = inWeek.filter(isDone).length
  const shown = items.filter((item) => dayOf(item) === day && !isMoved(item))
  const missed = items.filter((item) => isOpen(item) && dayOf(item) < today).length
  const next = items.find((item) => isOpen(item) && dayOf(item) > day)

  return (
    <Screen
      refresh={() => {
        setRefreshing(true)
        void load().finally(() => setRefreshing(false))
      }}
      refreshing={refreshing}
    >
      {!!error && <Notice retry={() => void load()}>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && !data.timetable && (
        <Empty
          icon="calendar"
          title="Let’s map out your week"
          body="Tell us how many hours you have. We’ll share them across your courses, a little each day."
          action={<Button label="Build my study plan" onPress={() => router.push('/plan/edit')} />}
        />
      )}
      {data?.timetable && (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <T kind="heading">
                {week.includes(today)
                  ? 'This week'
                  : `${formatDay(week[0]!, { day: 'numeric', month: 'short' })} – ${formatDay(week[6]!, { day: 'numeric', month: 'short' })}`}
              </T>
              <T kind="small" tone="muted">
                {inWeek.length
                  ? `${done} of ${inWeek.length} done · ${formatMinutes(inWeek.reduce((sum, i) => sum + i.estimatedMinutes, 0))} planned`
                  : 'Nothing planned'}
              </T>
            </View>
            {(['chevron-back', 'chevron-forward'] as const).map((icon, i) => (
              <Pressable
                key={icon}
                accessibilityRole="button"
                accessibilityLabel={i ? 'Next week' : 'Previous week'}
                onPress={() => setPicked(addDays(day, i ? 7 : -7))}
                style={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name={icon} size={22} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 5 }}>
            {week.map((date) => {
              const list = inWeek.filter((item) => dayOf(item) === date)
              const on = date === day
              const finished = list.length > 0 && list.every(isDone)
              return (
                <Pressable
                  key={date}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length ? `${list.length} planned${finished ? ', all done' : ''}` : 'free'}`}
                  onPress={() => setPicked(date)}
                  style={{
                    flex: 1,
                    alignItems: 'center',
                    gap: 4,
                    paddingVertical: 10,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: on ? c.accent : 'transparent',
                    backgroundColor: on ? c.tint : c.soft,
                  }}
                >
                  <T kind="label" tone="muted" maxFontSizeMultiplier={1.1} style={{ fontSize: 11 }}>
                    {formatDay(date, { weekday: 'short' })}
                  </T>
                  <T
                    kind="strong"
                    tone={date === today ? 'accent' : 'ink'}
                    maxFontSizeMultiplier={1.2}
                  >
                    {Number(date.slice(8))}
                  </T>
                  <View style={{ height: 14, justifyContent: 'center' }}>
                    {finished ? (
                      <Icon name="checkmark" size={14} color={c.good} />
                    ) : (
                      <View style={{ flexDirection: 'row', gap: 3 }}>
                        {list.slice(0, 3).map((item) => (
                          <View
                            key={item.id}
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 3,
                              backgroundColor: isDone(item) ? c.good : c.accent,
                            }}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                </Pressable>
              )
            })}
          </View>
          {inWeek.length > 0 && <Bar percent={(done / inWeek.length) * 100} />}

          {missed > 0 && (
            <Card style={{ backgroundColor: c.warnSoft, borderColor: c.lineStrong }}>
              <T kind="strong">
                {missed} unfinished {missed === 1 ? 'session' : 'sessions'}
              </T>
              <T kind="small" tone="muted">
                We can spread {missed === 1 ? 'it' : 'them'} over your coming days.
              </T>
              <Button
                label="Move to later days"
                kind="secondary"
                busy={busy === 'move'}
                disabled={busy !== null}
                // One plan covers every course in the timetable, so moving any of them moves all
                onPress={() =>
                  void act('move', () => api.post(`/study/plans/${data.planIds[0]}/redistribute`))
                }
              />
            </Card>
          )}

          <T kind="heading">{relativeDay(day, today)}</T>
          {!shown.length && (
            <Card tint>
              <T kind="strong">A free day</T>
              {next ? (
                <T
                  kind="small"
                  tone="accent"
                  accessibilityRole="button"
                  onPress={() => setPicked(dayOf(next))}
                >
                  Next up: {next.topic?.name ?? next.courseTitle}, {relativeDay(dayOf(next), today)}
                </T>
              ) : (
                <T kind="small" tone="muted">
                  Nothing else is planned after this.
                </T>
              )}
            </Card>
          )}
          {shown.map((item) => (
            <Card key={item.id} style={isDone(item) && { opacity: 0.65 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T kind="label" tone="muted" style={{ flex: 1 }}>
                  {item.startTime && item.endTime ? `${item.startTime}–${item.endTime}` : 'Anytime'}{' '}
                  · {item.estimatedMinutes} min
                </T>
                <Badge
                  label={isDone(item) ? 'Done' : KIND[item.kind]}
                  tone={isDone(item) ? 'good' : 'accent'}
                />
              </View>
              <T kind="heading">{item.topic?.name ?? 'Course study'}</T>
              <T kind="small" tone="muted">
                {item.courseTitle}
              </T>
              {!isDone(item) && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                  <Button
                    label={item.kind === 'LEARN' ? 'Study' : 'Revise'}
                    accessibilityLabel={`Study ${item.topic?.name ?? item.courseTitle}`}
                    style={{ flex: 1 }}
                    onPress={() =>
                      item.topic
                        ? router.push({ pathname: '/topics/[id]', params: { id: item.topic.id } })
                        : router.push({
                            pathname: '/courses/[id]',
                            params: { id: item.courseId },
                          })
                    }
                  />
                  {dayOf(item) <= today && (
                    <Button
                      label="Done"
                      icon="checkmark"
                      kind="secondary"
                      accessibilityLabel={`Mark ${item.topic?.name ?? item.courseTitle} done`}
                      disabled={busy !== null}
                      onPress={() => {
                        record({
                          type: 'session.complete',
                          sessionId: item.id,
                          ...(item.topic && { topicId: item.topic.id }),
                        })
                        void load()
                      }}
                    />
                  )}
                </View>
              )}
            </Card>
          ))}
          <Button
            label="Change my plan"
            icon="options-outline"
            kind="secondary"
            onPress={() => router.push('/plan/edit')}
          />
        </>
      )}
    </Screen>
  )
}
