import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { subjectName } from '@/components/ExamCard'
import { Results, Taking, written } from '@/components/Questions'
import { openLink, Rich } from '@/components/Rich'
import {
  Badge,
  Bar,
  Button,
  Card,
  Choice,
  Field,
  Icon,
  Loading,
  Notice,
  Screen,
  T,
} from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import type {
  ExamCoverage,
  ExamGoal,
  ExamNotes,
  ExamObjective,
  ExamPractice,
  QuizResult,
} from '@/lib/types'
import { useLoad } from '@/lib/use-load'

interface Focus {
  objectiveId?: string
  topic?: string
}

export default function Subject() {
  const params = useLocalSearchParams<{ goal: string; subject: string; topic?: string }>()
  const base = `/exam-preparation/goals/${params.goal}/subjects/${encodeURIComponent(params.subject)}`
  const goals = useLoad<ExamGoal[]>('/exam-preparation/goals')
  const coverage = useLoad<ExamCoverage>(`${base}/coverage`)
  const notes = useLoad<ExamNotes[]>(`${base}/materials`)
  const goal = goals.data?.find((g) => g.id === params.goal)
  const subject = goal?.subjects.find((s) => s.subjectKey === params.subject)
  const name = goal && subject ? subjectName(goal, subject) : ''

  const [count, setCount] = useState(10)
  const [topic, setTopic] = useState(params.topic ?? '')
  const [focus, setFocus] = useState<Focus>({})
  const [practice, setPractice] = useState<ExamPractice | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [result, setResult] = useState<QuizResult | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function run(what: string, work: () => Promise<void>) {
    setBusy(what)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }
  const start = (next: Focus) =>
    run(next.objectiveId ?? 'practice', async () => {
      const made = await api.post<ExamPractice>('/exam-preparation/practice', {
        goalId: params.goal,
        subjectKey: params.subject,
        count,
        ...(next.objectiveId && { objectiveId: next.objectiveId }),
        ...(next.topic && { topic: next.topic }),
      })
      setFocus(next)
      setAnswers({})
      setResult(null)
      setPractice(made)
    })
  const submit = () =>
    run('submit', async () => {
      setResult(
        await api.post<QuizResult>(`/study/topics/${practice!.topicId}/quiz/submit`, {
          answers: practice!.questions.map((q) => ({
            questionId: q.id,
            [written(q.questionType) ? 'textAnswer' : 'selectedAnswer']: answers[q.id] ?? '',
          })),
        }),
      )
    })
  const study = (objective: ExamObjective) =>
    run(objective.id, async () => {
      const { topicId } = await api.post<{ topicId: string }>(
        '/exam-preparation/objectives/study',
        { goalId: params.goal, objectiveId: objective.id },
      )
      router.push({ pathname: '/topics/[id]', params: { id: topicId } })
    })
  function finish() {
    setPractice(null)
    setResult(null)
    void coverage.reload()
  }

  const title = <Stack.Screen options={{ title: name }} />
  if (practice && result) {
    const objective = coverage.data?.objectives.find((o) => o.id === focus.objectiveId)
    const low = (result.scorePercent ?? 100) < 60
    return (
      <>
        {title}
        <Results
          next={
            <Card tint style={{ gap: 10 }}>
              <T kind="label" tone="accent">
                What’s next
              </T>
              <T kind="title">
                {low
                  ? objective
                    ? `Study ${objective.title}`
                    : 'Look at what you missed'
                  : 'Keep that going'}
              </T>
              <T kind="small" tone="muted">
                {low
                  ? 'Open each question below to see why, then try again.'
                  : 'Pick another topic, or test yourself with a timed mock.'}
              </T>
              {low && objective ? (
                <Button
                  label="Open the lesson"
                  icon="arrow-forward"
                  busy={busy === objective.id}
                  onPress={() => void study(objective)}
                />
              ) : (
                <Button label={`Back to ${name}`} icon="arrow-forward" onPress={finish} />
              )}
            </Card>
          }
          questions={practice.questions}
          answers={answers}
          result={result}
          again={() => void start(focus)}
          busy={busy === (focus.objectiveId ?? 'practice')}
          error={error}
        />
      </>
    )
  }
  if (practice)
    return (
      <>
        {title}
        <Taking
          questions={practice.questions}
          answers={answers}
          answer={(key, value) => setAnswers((all) => ({ ...all, [key]: value }))}
          submit={() => void submit()}
          busy={busy === 'submit'}
          error={error}
        />
      </>
    )

  const data = coverage.data
  const loadError = goals.error ?? coverage.error
  const weak = (data?.objectives ?? [])
    .filter((o) => o.practiceAccuracy !== null && o.practiceAccuracy < 60)
    .sort((a, b) => a.practiceAccuracy! - b.practiceAccuracy!)
    .slice(0, 3)
  return (
    <Screen refresh={() => void coverage.refresh()} refreshing={coverage.refreshing}>
      {title}
      {loadError && (
        <Notice
          retry={() => {
            void goals.reload()
            void coverage.reload()
            void notes.reload()
          }}
        >
          {loadError}
        </Notice>
      )}
      {!!error && <Notice>{error}</Notice>}
      <Card tint style={{ gap: 14 }}>
        <T kind="title">Practise now</T>
        <T kind="small" tone="muted">
          Questions checked by teachers. No timer.
        </T>
        <Choice
          label="How many?"
          value={count}
          options={[5, 10, 20].map((value) => ({ value, label: String(value) }))}
          onChange={setCount}
        />
        {(data && !data.syllabus) || !!topic ? (
          <Field
            label="Topic (optional)"
            value={topic}
            onChangeText={setTopic}
            maxLength={150}
            placeholder="Leave empty for a mix"
          />
        ) : null}
        <Button
          label="Start practice"
          icon="create-outline"
          busy={busy === 'practice'}
          disabled={!!busy}
          onPress={() => void start(topic.trim() ? { topic: topic.trim() } : {})}
        />
      </Card>
      {subject && (
        <Card
          onPress={() =>
            router.push({ pathname: '/courses/[id]', params: { id: subject.courseId } })
          }
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <Icon name="book-outline" size={22} />
          <View style={{ flex: 1 }}>
            <T kind="strong">Lessons and my notes</T>
            <T kind="small" tone="muted">
              Learn any topic, or upload your own notes
            </T>
          </View>
          <Icon name="chevron-forward" size={18} />
        </Card>
      )}

      {weak.length > 0 && <T kind="heading">Revise these first</T>}
      {weak.map((o) => (
        <Objective key={o.id} objective={o} busy={busy} study={study} practise={start} open />
      ))}

      {!data && !loadError && <Loading rows={2} />}
      {data?.syllabus && (
        <View style={{ gap: 8, marginTop: 8 }}>
          <T kind="heading">Syllabus</T>
          <Bar percent={(data.summary.studied / Math.max(1, data.summary.total)) * 100} />
          <T kind="small" tone="muted">
            {data.summary.studied} of {data.summary.total} studied ·{' '}
            {data.syllabus.provenance === 'OFFICIAL'
              ? 'From the official syllabus'
              : 'Put together by teachers'}
          </T>
        </View>
      )}
      {data?.objectives
        .filter((o) => !weak.includes(o))
        .map((o) => (
          <Objective key={o.id} objective={o} busy={busy} study={study} practise={start} />
        ))}
      {data && !data.syllabus && (
        <T kind="small" tone="muted">
          {data.note}
        </T>
      )}
      {data?.syllabus?.sourceUrl && (
        <Button
          label="See the syllabus source"
          icon="open-outline"
          kind="quiet"
          onPress={() => void openLink(data.syllabus!.sourceUrl!)}
        />
      )}

      {!!notes.data?.length && (
        <T kind="heading" style={{ marginTop: 8 }}>
          Teachers’ notes
        </T>
      )}
      {notes.data?.map((n) => (
        <Notes key={n.id} notes={n} />
      ))}
    </Screen>
  )
}

/** Accuracy is only shown with how much it is based on. */
function evidence(o: ExamObjective) {
  const n = o.evidence?.distinctQuestions ?? 0
  if (!n) return 'Not practised yet'
  const from = `${n} question${n === 1 ? '' : 's'}`
  return o.practiceAccuracy === null
    ? `${from} so far, too early to tell`
    : `${o.practiceAccuracy}% right over ${from}`
}

function Objective({
  objective: o,
  busy,
  study,
  practise,
  open: startOpen = false,
}: {
  objective: ExamObjective
  busy: string | null
  study: (objective: ExamObjective) => Promise<void>
  practise: (focus: Focus) => Promise<void>
  open?: boolean
}) {
  const [open, setOpen] = useState(startOpen)
  return (
    <Card onPress={() => setOpen(!open)} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <T kind="strong" style={{ flex: 1 }}>
          {o.title}
        </T>
        {o.studied && <Badge label="Studied" tone="good" />}
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </View>
      <T kind="small" tone="muted">
        {evidence(o)}
      </T>
      {open && (
        <View style={{ gap: 12, marginTop: 4 }}>
          <Rich kind="small">{o.description}</Rich>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Button
              label="Study"
              icon="book-outline"
              kind="secondary"
              style={{ flexGrow: 1 }}
              busy={busy === o.id}
              disabled={!!busy}
              onPress={() => void study(o)}
            />
            {o.reviewedQuestions > 0 && (
              <Button
                label="Practise"
                icon="create-outline"
                kind="secondary"
                style={{ flexGrow: 1 }}
                disabled={!!busy}
                onPress={() => void practise({ objectiveId: o.id })}
              />
            )}
          </View>
        </View>
      )}
    </Card>
  )
}

function Notes({ notes: n }: { notes: ExamNotes }) {
  const [open, setOpen] = useState(false)
  return (
    <Card onPress={open ? undefined : () => setOpen(true)} style={{ gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}
      >
        <T kind="strong" style={{ flex: 1 }}>
          {n.title}
        </T>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </Pressable>
      <T kind="small" tone="muted">
        {n.topic}
      </T>
      {open && (
        <View style={{ gap: 12, marginTop: 6 }}>
          <Rich>{n.body}</Rich>
          <T kind="small" tone="muted">
            Source: {n.sourceNote}
          </T>
          <Button label="Close" kind="quiet" onPress={() => setOpen(false)} />
        </View>
      )}
    </Card>
  )
}
