import { useEffect, useState } from 'react'
import { View } from 'react-native'
import { router } from 'expo-router'
import {
  Badge,
  Bar,
  Button,
  Card,
  Choice,
  Empty,
  Loading,
  Notice,
  Screen,
  T,
} from '@/components/ui'
import { ReminderInvite } from '@/components/ReminderInvite'
import { Grid } from '@/components/Wide'
import { record, timeZone } from '@/lib/api'
import { arrangeTopics } from '@/lib/arrange-topics'
import { relativeDay } from '@/lib/study-week'
import type { MovedSession, StudySession } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const KIND = { LEARN: 'Learn', REVIEW: 'Review', REVISION: 'Final revision' } as const
const FEELINGS = [
  { value: 1, label: 'Lost' },
  { value: 2, label: 'Shaky' },
  { value: 3, label: 'Mostly' },
  { value: 4, label: 'Well' },
  { value: 5, label: 'Could teach it' },
]

const dayName = (iso: string) => {
  const today = new Intl.DateTimeFormat('en-CA').format(new Date())
  const name = relativeDay(iso.slice(0, 10), today)
  return /^(Today|Tomorrow|Yesterday)$/.test(name) ? name.toLowerCase() : name
}
// Topics are put in order once per outline; asking again while the app is open would change nothing
let arranged = false

export default function Today() {
  const today = useLoad<StudySession[]>(`/study/sessions/today?timeZone=${timeZone()}`)
  // After today's list, because opening Today on a new day is what moves missed study
  const after = today.data || today.error ? timeZone() : null
  const overdue = useLoad<{ id: string }[]>(after && `/study/sessions/overdue?timeZone=${after}`)
  const moved = useLoad<MovedSession[]>(after && `/study/sessions/moved?timeZone=${after}`)
  const [finishing, setFinishing] = useState<string | null>(null)
  const [feeling, setFeeling] = useState<number | null>(null)
  const sessions = today.data ?? []
  const done = sessions.filter((s) => s.status === 'COMPLETED').length
  // Yesterday's list can still be showing when these first load, so look again once today's arrives
  const reloadMoved = moved.reload
  const reloadOverdue = overdue.reload
  useEffect(() => {
    if (!today.data) return
    void reloadMoved()
    void reloadOverdue()
  }, [today.data, reloadMoved, reloadOverdue])
  const loaded = !!today.data?.length
  useEffect(() => {
    if (!loaded || arranged) return
    arranged = true
    void arrangeTopics()
  }, [loaded])
  const minutes = sessions
    .filter((s) => s.status !== 'COMPLETED')
    .reduce((sum, s) => sum + s.estimatedMinutes, 0)

  function complete({ id, topic }: StudySession) {
    record({
      type: 'session.complete',
      sessionId: id,
      ...(topic && { topicId: topic.id }),
      ...(feeling && { confidenceRating: feeling }),
    })
    today.setData(sessions.map((s) => (s.id === id ? { ...s, status: 'COMPLETED' } : s)))
    setFinishing(null)
  }

  return (
    <Screen
      top
      wide
      refresh={() => {
        void today.refresh().then(() => Promise.all([overdue.reload(), moved.reload()]))
      }}
      refreshing={today.refreshing}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <T kind="display" style={{ flex: 1 }}>
          Today
        </T>
        <Button
          label="Study plan"
          icon="calendar-outline"
          kind="secondary"
          onPress={() => router.push('/plan')}
        />
      </View>
      {today.error && <Notice retry={() => void today.reload()}>{today.error}</Notice>}
      {!today.data && !today.error && <Loading />}
      {today.data?.length === 0 && (
        <Empty
          icon="calendar"
          title="Nothing planned today"
          body="Pick any topic from your courses, or let us share your week across them."
          action={
            <View style={{ gap: 10 }}>
              <Button label="See my study plan" onPress={() => router.push('/plan')} />
              <Button
                label="Go to my courses"
                kind="secondary"
                onPress={() => router.push('/courses')}
              />
            </View>
          }
        />
      )}
      {sessions.length > 0 && (
        <Card tint>
          <T kind="strong">
            {done === sessions.length
              ? 'All done. Well done!'
              : `${done} of ${sessions.length} done`}
          </T>
          <Bar percent={(done / sessions.length) * 100} />
          {minutes > 0 && (
            <T kind="small" tone="muted">
              About {minutes} min left
            </T>
          )}
        </Card>
      )}
      {done > 0 && <ReminderInvite />}
      {!!moved.data?.length && (
        <Card>
          <T kind="strong">We moved what you missed</T>
          {moved.data.slice(0, 4).map((m) => (
            <T key={m.id} kind="small" tone="muted">
              <T kind="small">{m.topic.name}</T>{' '}
              {m.to
                ? `was for ${dayName(m.from)}, now ${dayName(m.to)}`
                : `was for ${dayName(m.from)}. There is no free time left for it in your plan`}
            </T>
          ))}
          {moved.data.length > 4 && (
            <T kind="small" tone="muted">
              and {moved.data.length - 4} more
            </T>
          )}
        </Card>
      )}
      {!!overdue.data?.length && (
        <Notice tone="warn">
          {`${overdue.data.length} unfinished from earlier days. Open your study plan to move ${overdue.data.length === 1 ? 'it' : 'them'} to later days.`}
        </Notice>
      )}
      <Grid min={360}>
        {sessions.map((s) => {
          const complete_ = s.status === 'COMPLETED'
          return (
            <Card key={s.id} style={complete_ && { opacity: 0.65 }}>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <T kind="label" tone="muted" style={{ flexShrink: 1 }}>
                  {s.startTime && s.endTime ? `${s.startTime}–${s.endTime}` : 'Anytime'} ·{' '}
                  {s.estimatedMinutes} min
                </T>
                <Badge
                  label={complete_ ? 'Done' : KIND[s.kind]}
                  tone={complete_ ? 'good' : 'accent'}
                />
              </View>
              <T kind="heading">{s.topic?.name ?? 'Course study'}</T>
              <T kind="small" tone="muted">
                {s.course.title}
              </T>
              {!!s.note && !complete_ && (
                <T kind="small" tone="muted">
                  {s.note}
                </T>
              )}
              {!complete_ && finishing !== s.id && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                  <Button
                    label={s.kind === 'LEARN' ? 'Study' : 'Revise'}
                    accessibilityLabel={`Study ${s.topic?.name ?? s.course.title}`}
                    style={{ flex: 1 }}
                    onPress={() =>
                      s.topic
                        ? router.push({ pathname: '/topics/[id]', params: { id: s.topic.id } })
                        : router.push({ pathname: '/courses/[id]', params: { id: s.course.id } })
                    }
                  />
                  <Button
                    label="Done"
                    icon="checkmark"
                    kind="secondary"
                    accessibilityLabel={`Mark ${s.topic?.name ?? s.course.title} done`}
                    onPress={() => {
                      setFinishing(s.id)
                      setFeeling(null)
                    }}
                  />
                </View>
              )}
              {finishing === s.id && !complete_ && (
                <View style={{ gap: 12, marginTop: 6 }}>
                  <Choice
                    label="How well did you get it? (optional)"
                    value={feeling}
                    options={FEELINGS}
                    onChange={setFeeling}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button label="Save" style={{ flex: 1 }} onPress={() => complete(s)} />
                    <Button label="Cancel" kind="quiet" onPress={() => setFinishing(null)} />
                  </View>
                </View>
              )}
            </Card>
          )
        })}
      </Grid>
    </Screen>
  )
}
