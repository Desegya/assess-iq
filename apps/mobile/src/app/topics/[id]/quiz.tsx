import { useState } from 'react'
import { View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams } from 'expo-router'
import { Results, Taking, written } from '@/components/Questions'
import { Button, Card, Icon, Loading, Notice, Screen, T, type IconName } from '@/components/ui'
import { ReminderInvite } from '@/components/ReminderInvite'
import { api, messageOf, record, timeZone } from '@/lib/api'
import { refreshCourse } from '@/lib/download'
import { box, offlineState } from '@/lib/offline'
import { markQuiz } from '@/lib/offline-core'
import { refreshReminders } from '@/lib/reminders'
import { useColors } from '@/lib/theme'
import type {
  Difficulty,
  NextStep,
  QuestionType,
  QuizHistory,
  QuizQuestion,
  QuizResult,
} from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const LEVELS: Difficulty[] = ['EASY', 'MEDIUM', 'HARD']
const TYPES: Record<QuestionType, { icon: IconName; one: string; many: string }> = {
  MCQ: {
    icon: 'list-outline',
    one: 'multiple choice question',
    many: 'multiple choice questions',
  },
  TRUE_FALSE: {
    icon: 'swap-horizontal-outline',
    one: 'true or false question',
    many: 'true or false questions',
  },
  SHORT_ANSWER: { icon: 'pencil-outline', one: 'short answer', many: 'short answers' },
  THEORY: {
    icon: 'document-text-outline',
    one: 'longer written answer',
    many: 'longer written answers',
  },
}
/** Without internet there is no plan to go by, only the questions on the phone. */
const SAVED_COUNT = 10

/** Why this quiz, in a sentence. The student does not choose it, so they should know what it rests on. */
function reason({ attempts, plan }: QuizHistory) {
  const last = attempts[0]
  const step = last && plan ? LEVELS.indexOf(plan.difficulty) - LEVELS.indexOf(last.difficulty) : 0
  if (step > 0) return 'A step harder than last time, because you did well.'
  if (step < 0) return 'A little gentler than last time, so you can build back up.'
  return plan?.parts
    ? `Chosen from your lesson, to check all ${plan.parts} parts of it.`
    : 'Chosen to check how well you understand this topic.'
}

export default function Quiz() {
  const c = useColors()
  const { id } = useLocalSearchParams<{ id: string }>()
  const history = useLoad<QuizHistory>(`/study/topics/${id}/quiz/history`).data
  const plan = history?.plan
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null)
  /** Set when these questions came from this phone, which marks them itself. */
  const [saved, setSaved] = useState<ReturnType<NonNullable<typeof box>['quiz']>>(null)
  const [result, setResult] = useState<QuizResult | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  function begin(made: QuizQuestion[], own: typeof saved) {
    setAnswers({})
    setResult(null)
    setSaved(own)
    setQuestions(made)
  }
  async function start() {
    setBusy(true)
    setError('')
    try {
      // The server picks the questions that suit the lesson and the last score
      begin(await api.post<QuizQuestion[]>(`/study/topics/${id}/quiz/generate`), null)
    } catch (err) {
      const ready = offlineState().offline ? box?.quiz(id) : null
      if (ready) {
        const some = [...ready].sort(() => Math.random() - 0.5).slice(0, SAVED_COUNT)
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
      // As the server does online: a quiz that was really attempted finishes today's session
      const open = box?.openSessions(id) ?? []
      const tried = saved.filter((q) => answers[q.id]).length * 2 >= saved.length
      if (tried)
        for (const s of open) record({ type: 'session.complete', sessionId: s.id, topicId: id })
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      return setResult({ ...markQuiz(saved, answers), sessionDone: tried && open.length > 0 })
    }
    setBusy(true)
    setError('')
    try {
      const marked = await api.post<QuizResult>(
        `/study/topics/${id}/quiz/submit?timeZone=${timeZone()}`,
        {
          answers: questions.map((q) =>
            written(q.questionType)
              ? { questionId: q.id, textAnswer: answers[q.id] ?? '' }
              : { questionId: q.id, ...(answers[q.id] && { selectedAnswer: answers[q.id] }) },
          ),
        },
      )
      if (marked.sessionDone) void refreshReminders(true)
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
            <WhatsNext topicId={id} weak={result.isWeak} ticked={!!result.sessionDone} />
            <ReminderInvite />
          </>
        }
        questions={questions}
        answers={answers}
        result={result}
        again={() => void start()}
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
      <Card style={{ gap: 14 }}>
        <View style={{ gap: 4 }}>
          <T kind="title">{plan ? `${plan.count} questions for you` : 'Your quiz'}</T>
          <T tone="muted">
            {history ? reason(history) : 'Chosen to check how well you understand this topic.'}
          </T>
        </View>
        {plan?.mix.map(({ type, count }) => (
          <View key={type} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name={TYPES[type].icon} size={20} color={c.accent} />
            <T style={{ flex: 1 }}>
              {count} {count === 1 ? TYPES[type].one : TYPES[type].many}
            </T>
          </View>
        ))}
        {plan && (
          <T kind="small" tone="muted">
            About {plan.minutes} minutes. Written answers are marked by AI, with feedback.
          </T>
        )}
      </Card>
    </Screen>
  )
}

/** One clear recommendation, so a finished quiz is never a dead end. */
function WhatsNext({
  topicId,
  weak,
  ticked,
}: {
  topicId: string
  weak: boolean
  /** The quiz already finished today's session. */
  ticked: boolean
}) {
  const c = useColors()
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
      {ticked && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="checkmark-circle" size={20} color={c.good} />
          <T kind="label" tone="good">
            Ticked off your study plan
          </T>
        </View>
      )}
      {!ticked && !weak && (data?.session || done === 'yes') && (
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
