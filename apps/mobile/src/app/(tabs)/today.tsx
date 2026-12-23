import { useState } from 'react'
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
import { api, messageOf, timeZone } from '@/lib/api'
import type { StudySession } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const KIND = { LEARN: 'Learn', REVIEW: 'Review', REVISION: 'Final revision' } as const
const FEELINGS = [
  { value: 1, label: 'Lost' },
  { value: 2, label: 'Shaky' },
  { value: 3, label: 'Mostly' },
  { value: 4, label: 'Well' },
  { value: 5, label: 'Could teach it' },
]

export default function Today() {
  const today = useLoad<StudySession[]>(`/study/sessions/today?timeZone=${timeZone()}`)
  const overdue = useLoad<{ id: string }[]>(`/study/sessions/overdue?timeZone=${timeZone()}`)
  const [finishing, setFinishing] = useState<string | null>(null)
  const [feeling, setFeeling] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sessions = today.data ?? []
  const done = sessions.filter((s) => s.status === 'COMPLETED').length
  const minutes = sessions
    .filter((s) => s.status !== 'COMPLETED')
    .reduce((sum, s) => sum + s.estimatedMinutes, 0)

  async function complete(id: string) {
    setBusy(true)
    setError('')
    try {
      await api.post(`/study/sessions/${id}/complete`, feeling ? { confidenceRating: feeling } : {})
      today.setData(sessions.map((s) => (s.id === id ? { ...s, status: 'COMPLETED' } : s)))
      setFinishing(null)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Screen
      top
      refresh={() => {
        void today.refresh()
        void overdue.reload()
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
      {!!overdue.data?.length && (
        <Notice tone="warn">
          {`${overdue.data.length} unfinished from earlier days. Open your study plan to move ${overdue.data.length === 1 ? 'it' : 'them'} to later days.`}
        </Notice>
      )}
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
                    setError('')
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
                {!!error && <Notice>{error}</Notice>}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button
                    label="Save"
                    style={{ flex: 1 }}
                    busy={busy}
                    onPress={() => void complete(s.id)}
                  />
                  <Button label="Cancel" kind="quiet" onPress={() => setFinishing(null)} />
                </View>
              </View>
            )}
          </Card>
        )
      })}
    </Screen>
  )
}
