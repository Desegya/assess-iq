import { useState } from 'react'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { Results, Taking, written } from '@/components/Questions'
import { Button, Card, Choice, Loading, Notice, Screen, T } from '@/components/ui'
import { ReminderInvite } from '@/components/ReminderInvite'
import { api, messageOf, record, timeZone } from '@/lib/api'
import { refreshCourse } from '@/lib/download'
import { box, offlineState } from '@/lib/offline'
import { markQuiz } from '@/lib/offline-core'
import { refreshReminders } from '@/lib/reminders'
import type { Difficulty, NextStep, QuestionType, QuizQuestion, QuizResult } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const LEVELS: { value: Difficulty; label: string }[] = [
  { value: 'EASY', label: 'Basic' },
  { value: 'MEDIUM', label: 'Intermediate' },
  { value: 'HARD', label: 'Advanced' },
]
const FORMATS: { value: string; label: string; types: QuestionType[] }[] = [
  { value: 'objective', label: 'Multiple choice', types: ['MCQ', 'TRUE_FALSE'] },
  { value: 'short', label: 'Short answers', types: ['SHORT_ANSWER'] },
  { value: 'theory', label: 'Essay', types: ['THEORY'] },
]

export default function Quiz() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const history = useLoad<{ recommendedDifficulty: Difficulty }>(
    `/study/topics/${id}/quiz/history`,
  ).data
  const [chosen, setLevel] = useState<Difficulty | null>(null)
  const [format, setFormat] = useState('objective')
  const [count, setCount] = useState(5)
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null)
  /** Set when these questions came from this phone, which marks them itself. */
  const [saved, setSaved] = useState<ReturnType<NonNullable<typeof box>['quiz']>>(null)
  const [result, setResult] = useState<QuizResult | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const level = chosen ?? history?.recommendedDifficulty ?? 'MEDIUM'

  function begin(made: QuizQuestion[], own: typeof saved) {
    setAnswers({})
    setResult(null)
    setSaved(own)
    setQuestions(made)
  }
  async function start(difficulty = level) {
    setBusy(true)
    setError('')
    setLevel(difficulty)
    try {
      const made = await api.post<QuizQuestion[]>(`/study/topics/${id}/quiz/generate`, {
        count,
        difficulty,
        types: FORMATS.find((f) => f.value === format)!.types,
      })
      begin(made, null)
    } catch (err) {
      const ready = offlineState().offline ? box?.quiz(id) : null
      if (ready) {
        const some = [...ready].sort(() => Math.random() - 0.5).slice(0, count)
        begin(some, some)
      } else
        setError(
          offlineState().offline
            ? 'There’s no quiz for this lesson on this device. Connect to the internet to write one.'
            : messageOf(err),
        )
    } finally {
      setBusy(false)
    }
  }
  async function submit() {
    if (!questions) return
    if (saved) {
      record({
        type: 'quiz.submit',
        topicId: id,
        answers: saved.map((q) => ({
          questionId: q.id,
          ...(answers[q.id] && { selectedAnswer: answers[q.id] }),
        })),
      })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      return setResult(markQuiz(saved, answers))
    }
    setBusy(true)
    setError('')
    try {
      const marked = await api.post<QuizResult>(`/study/topics/${id}/quiz/submit`, {
        answers: questions.map((q) =>
          written(q.questionType)
            ? { questionId: q.id, textAnswer: answers[q.id] ?? '' }
            : { questionId: q.id, ...(answers[q.id] && { selectedAnswer: answers[q.id] }) },
        ),
      })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      setResult(marked)
      // Keep these questions for studying offline too
      const course = Object.values(box?.packs ?? {}).find((p) => p.lessons[id])
      if (course) refreshCourse(course.data.course.id).catch(() => undefined)
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }

  if (questions && result)
    return (
      <Results
        next={
          <>
            <WhatsNext topicId={id} weak={result.isWeak} />
            <ReminderInvite />
          </>
        }
        questions={questions}
        answers={answers}
        result={result}
        again={() => void start(result.recommendedDifficulty)}
        busy={busy}
        error={error}
      />
    )
  if (questions)
    return (
      <Taking
        questions={questions}
        answers={answers}
        answer={(key, value) => setAnswers((all) => ({ ...all, [key]: value }))}
        submit={() => void submit()}
        busy={busy}
        error={error}
      />
    )
  return (
    <Screen
      footer={
        <Button
          label={busy ? 'Writing your questions…' : 'Start the quiz'}
          busy={busy}
          onPress={() => void start()}
        />
      }
    >
      <T kind="display">See what you know.</T>
      <T tone="muted">Questions come only from what your lesson taught.</T>
      {!!error && <Notice>{error}</Notice>}
      <Choice label="Level" value={level} options={LEVELS} onChange={setLevel} />
      <Choice label="Type" value={format} options={FORMATS} onChange={setFormat} />
      <Choice
        label="How many?"
        value={count}
        options={[3, 5, 10].map((value) => ({ value, label: String(value) }))}
        onChange={setCount}
      />
    </Screen>
  )
}

/** One clear recommendation, so a finished quiz is never a dead end. */
function WhatsNext({ topicId, weak }: { topicId: string; weak: boolean }) {
  const { data, error } = useLoad<NextStep>(`/study/topics/${topicId}/next?timeZone=${timeZone()}`)
  const [done, setDone] = useState<'idle' | 'busy' | 'yes' | 'failed'>('idle')
  if (!data && !error) return <Loading rows={1} />
  const next = data?.next
  const openTopic = (id: string) => router.dismissTo({ pathname: '/topics/[id]', params: { id } })
  const advice = weak
    ? {
        title: 'Go over this lesson once more',
        reason:
          'A second read now, while the questions are fresh, is the quickest way to fix the gaps.',
        label: 'Reread the lesson',
        go: () => openTopic(topicId),
      }
    : next
      ? {
          title: next.topic.name,
          reason: {
            PLAN: `Next on your plan today · ${next.course.title}`,
            NEXT_TOPIC: `The next topic in ${next.course.title}`,
            WEAK: `You’ve studied everything in ${next.course.title}. This one needs another look.`,
          }[next.reason],
          label: next.reason === 'WEAK' ? 'Revise this topic' : 'Start this topic',
          go: () => openTopic(next.topic.id),
        }
      : {
          title: data ? `You’ve studied every topic in ${data.course.title}` : 'Keep going',
          reason: data
            ? 'Keep it fresh with a few flashcards.'
            : 'See what else is on your plan today.',
          label: data ? 'Go to my cards' : 'Open today’s plan',
          go: () => router.dismissTo(data ? '/cards' : '/today'),
        }

  async function markDone() {
    setDone('busy')
    try {
      await api.post(`/study/sessions/${data!.session!.id}/complete`)
      void refreshReminders(true)
      setDone('yes')
    } catch {
      setDone('failed')
    }
  }
  return (
    <Card tint style={{ gap: 10 }}>
      <T kind="label" tone="accent">
        What’s next
      </T>
      <T kind="title">{advice.title}</T>
      <T kind="small" tone="muted">
        {advice.reason}
      </T>
      <Button label={advice.label} icon="arrow-forward" onPress={advice.go} />
      {!weak && (data?.session || done === 'yes') && (
        <Button
          label={
            done === 'yes'
              ? 'Today’s session is done'
              : done === 'failed'
                ? 'That didn’t save. Try again'
                : 'Mark today’s session done'
          }
          icon="checkmark"
          kind="secondary"
          busy={done === 'busy'}
          disabled={done === 'yes'}
          onPress={() => void markDone()}
        />
      )}
    </Card>
  )
}
