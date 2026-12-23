import { useState } from 'react'
import { Alert, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { openLink } from '@/components/Rich'
import { Button, Card, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { daysAway } from '@/lib/mock'
import type { ExamDates } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const day = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

export default function Dates() {
  const { goal } = useLocalSearchParams<{ goal: string }>()
  const { data, error, reload, refresh, refreshing } = useLoad<ExamDates>(
    `/exam-preparation/goals/${goal}/calendar`,
  )
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState('')
  const [planned, setPlanned] = useState<string | null>(null)

  async function plan(courseId: string) {
    setBusy(courseId)
    setFailed('')
    try {
      await api.post('/study/plans/generate', { goalId: goal, courseId })
      setPlanned(courseId)
    } catch (err) {
      setFailed(messageOf(err))
    } finally {
      setBusy(null)
    }
  }
  const askPlan = (courseId: string, subject: string) =>
    Alert.alert(
      `Plan ${subject}?`,
      'This makes a new study plan up to your exam date. Sessions you’ve finished stay finished.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Make the plan', onPress: () => void plan(courseId) },
      ],
    )

  const dates = data?.calendar
  return (
    <Screen refresh={() => void refresh()} refreshing={refreshing}>
      {error && <Notice retry={() => void reload()}>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && !dates && (
        <>
          <T kind="display">No dates yet.</T>
          <T tone="muted">{data.note}</T>
        </>
      )}
      {data && dates && (
        <>
          <View style={{ gap: 6 }}>
            <T kind="display">{daysAway(dates.daysUntilStart)}</T>
            <T tone="muted">
              {day(dates.startDate)}
              {dates.endDate ? ` to ${day(dates.endDate)}` : ''}
            </T>
          </View>
          <Notice tone="warn">{data.note}</Notice>
          {data.papers.length > 0 && <T kind="heading">Your papers</T>}
          {data.papers.map((p) => (
            <Card key={`${p.subject}-${p.paperCode}-${p.date}`} style={{ gap: 3 }}>
              <T kind="label" tone="accent">
                {day(p.date)}
              </T>
              <T kind="strong">{p.subject}</T>
              <T kind="small" tone="muted">
                {p.title} · {p.paperCode}
              </T>
              <T kind="small" tone="muted">
                {p.startTime
                  ? `${p.startTime}${p.endTime ? ` to ${p.endTime}` : ''}, Nigeria time`
                  : 'Time not announced yet'}
              </T>
              {!!p.notes && (
                <T kind="small" tone="muted">
                  {p.notes}
                </T>
              )}
            </Card>
          ))}
          {data.deadlines.some((d) => d.date) && (
            <View style={{ gap: 4 }}>
              <T kind="heading">Plan your study</T>
              <T kind="small" tone="muted">
                We’ll spread each subject’s topics over the days you have left.
              </T>
            </View>
          )}
          {!!failed && <Notice>{failed}</Notice>}
          {data.deadlines
            .filter((d) => d.date)
            .map((d) => (
              <Card key={d.courseId} style={{ gap: 10 }}>
                <T kind="strong">{d.subject}</T>
                {planned === d.courseId ? (
                  <Button
                    label="Planned. See my plan"
                    icon="checkmark"
                    kind="secondary"
                    onPress={() => router.push('/plan')}
                  />
                ) : (
                  <Button
                    label={`Plan until ${day(d.date!)}`}
                    kind="secondary"
                    busy={busy === d.courseId}
                    disabled={!!busy}
                    onPress={() => askPlan(d.courseId, d.subject)}
                  />
                )}
              </Card>
            ))}
          <T kind="small" tone="muted">
            Source: {dates.sourceNote}
          </T>
          {dates.fileUrl && (
            <Button
              label="See the original timetable"
              icon="open-outline"
              kind="quiet"
              onPress={() => void openLink(dates.fileUrl!)}
            />
          )}
        </>
      )}
    </Screen>
  )
}
