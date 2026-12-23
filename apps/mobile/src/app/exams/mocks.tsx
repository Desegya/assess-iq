import { useState } from 'react'
import { View } from 'react-native'
import { randomUUID } from 'expo-crypto'
import { router, useLocalSearchParams } from 'expo-router'
import { LeavesOut } from '@/components/LeavesOut'
import { Badge, Button, Card, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import type { ExamGoal, MockAttempt, MockAvailability, MockSummary, WaecPaper } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function Mocks() {
  const { goal: id } = useLocalSearchParams<{ goal: string }>()
  const goals = useLoad<ExamGoal[]>('/exam-preparation/goals')
  const goal = goals.data?.find((g) => g.id === id)
  const waec = goal?.exam === 'WAEC'
  const base = `/exam-preparation/goals/${id}`
  const jamb = useLoad<MockAvailability>(goal && !waec ? `${base}/mock-availability` : null)
  const papers = useLoad<WaecPaper[]>(goal && waec ? `${base}/waec-papers` : null)
  const past = useLoad<MockSummary[]>('/exam-preparation/mocks')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  // The same key is sent until a start succeeds, so a lost reply cannot start two mocks
  const [key, setKey] = useState(randomUUID)

  const open = (attemptId: string) =>
    router.push({ pathname: '/exams/mock/[id]', params: { id: attemptId, goal: id } })
  async function start(paperId?: string) {
    setBusy(paperId ?? 'jamb')
    setError('')
    try {
      const made = await api.post<MockAttempt>(
        paperId ? '/exam-preparation/waec-papers/start' : '/exam-preparation/mocks',
        { goalId: id, requestKey: key, ...(paperId && { paperId }) },
      )
      setKey(randomUUID())
      open(made.id)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }

  const failed = goals.error ?? jamb.error ?? papers.error
  const done = past.data?.filter((p) => p.goalId === id && p.status !== 'IN_PROGRESS') ?? []
  return (
    <Screen>
      <T kind="display">Sit it like the real thing.</T>
      <T tone="muted">
        Once you start, the clock keeps running even if you close the app. You need the internet.
      </T>
      {failed && (
        <Notice
          retry={() => {
            void goals.reload()
            void jamb.reload()
            void papers.reload()
          }}
        >
          {failed}
        </Notice>
      )}
      {!!error && <Notice>{error}</Notice>}
      {!jamb.data && !papers.data && !failed && <Loading rows={2} />}

      {jamb.data && (
        <Paper
          title={jamb.data.template?.title ?? `JAMB ${goal?.year ?? ''} mock`}
          minutes={jamb.data.template?.durationMinutes}
          instructions={jamb.data.template?.instructions}
          ready={jamb.data.ready}
          active={jamb.data.active?.id}
          short={jamb.data.subjects
            .filter((s) => !s.required || s.available < s.required)
            .map((s) => s.name)}
          busy={busy === 'jamb'}
          start={() => void start()}
          open={open}
        />
      )}
      {papers.data?.map((p) => (
        <Paper
          key={p.id}
          subject={`${p.subject} · ${p.paperCode}`}
          title={p.title}
          minutes={p.durationMinutes}
          instructions={p.instructions}
          ready={p.ready}
          active={p.active?.id}
          short={p.coverage.filter((s) => s.available < s.required).map((s) => s.title)}
          busy={busy === p.id}
          start={() => void start(p.id)}
          open={open}
        />
      ))}
      {papers.data?.length === 0 && (
        <Card tint>
          <T kind="strong">No papers yet</T>
          <T kind="small" tone="muted">
            Nothing is published for your subjects and year. You can still practise each subject.
          </T>
        </Card>
      )}
      <LeavesOut format={jamb.data?.format ?? papers.data?.[0]?.format} />

      {done.length > 0 && <T kind="heading">Your past mocks</T>}
      {done.map((p) => (
        <Card
          key={p.id}
          onPress={() => open(p.id)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <View style={{ flex: 1 }}>
            <T kind="strong">
              {p.result?.practiceScore != null
                ? `${p.result.practiceScore} out of 400`
                : p.result?.percentage != null
                  ? `${p.result.percentage}%`
                  : 'Being marked'}
            </T>
            <T kind="small" tone="muted">
              {new Date(p.startedAt).toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              })}
            </T>
          </View>
          <Icon name="chevron-forward" size={18} />
        </Card>
      ))}
    </Screen>
  )
}

function Paper({
  subject,
  title,
  minutes,
  instructions,
  ready,
  active,
  short,
  busy,
  start,
  open,
}: {
  subject?: string
  title: string
  minutes?: number
  instructions?: string
  ready: boolean
  active?: string
  /** What still needs questions before this can be sat. */
  short: string[]
  busy: boolean
  start: () => void
  open: (id: string) => void
}) {
  return (
    <Card style={{ gap: 10 }}>
      {subject && (
        <T kind="label" tone="accent">
          {subject}
        </T>
      )}
      <T kind="title">{title}</T>
      {!!minutes && <Badge label={`${minutes} minutes`} />}
      {!!instructions && (
        <T kind="small" tone="muted">
          {instructions}
        </T>
      )}
      {active ? (
        <Button label="Continue where you stopped" icon="play" onPress={() => open(active)} />
      ) : ready ? (
        <Button label="Start the clock" icon="timer-outline" busy={busy} onPress={start} />
      ) : (
        <Notice tone="warn">
          {minutes
            ? `Not ready yet. Teachers are still adding questions for ${short.join(', ')}.`
            : 'Not ready yet. This year’s mock hasn’t been published.'}
        </Notice>
      )}
    </Card>
  )
}
