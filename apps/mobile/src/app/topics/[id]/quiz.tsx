import { useState } from 'react'
import { Alert, Pressable, useWindowDimensions, View } from 'react-native'
import * as Haptics from 'expo-haptics'
import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router'
import QuestionDom from '@/components/dom/QuestionDom'
import { FullWidth } from '@/components/FullWidth'
import { Rich } from '@/components/Rich'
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
import { api, messageOf, record, timeZone } from '@/lib/api'
import { refreshCourse } from '@/lib/download'
import { box, offlineState } from '@/lib/offline'
import { markQuiz } from '@/lib/offline-core'
import { hasMath, plain } from '@/lib/text'
import { useColors } from '@/lib/theme'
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
const written = (type: QuestionType) => type === 'SHORT_ANSWER' || type === 'THEORY'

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
            ? 'There’s no quiz for this lesson on this phone. Connect to the internet to write one.'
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
        topicId={id}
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

function Taking({
  questions,
  answers,
  answer,
  submit,
  busy,
  error,
}: {
  questions: QuizQuestion[]
  answers: Record<string, string>
  answer: (id: string, value: string) => void
  submit: () => void
  busy: boolean
  error: string
}) {
  const c = useColors()
  const { fontScale } = useWindowDimensions()
  const navigation = useNavigation()
  const [index, setIndex] = useState(0)
  const q = questions[index]!
  const given = answers[q.id]
  const last = index === questions.length - 1
  const blank = questions.filter((x) => !answers[x.id]?.trim()).length
  const started = blank < questions.length
  const options = q.options ?? []
  const drawn = hasMath(q.questionText) || options.some((o) => hasMath(o.text))

  // Swiping back should not throw away answers without asking
  usePreventRemove(started, ({ data }) =>
    Alert.alert('Leave this quiz?', 'Your answers won’t be saved.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]),
  )
  function finish() {
    if (!blank) return submit()
    Alert.alert(
      `${blank} question${blank === 1 ? ' is' : 's are'} blank`,
      'Blank answers score zero.',
      [
        { text: 'Go back', style: 'cancel' },
        { text: 'Submit anyway', onPress: submit },
      ],
    )
  }

  return (
    <Screen
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {index > 0 && (
            <Button
              label="Back"
              kind="secondary"
              disabled={busy}
              onPress={() => setIndex(index - 1)}
            />
          )}
          <Button
            label={last ? (busy ? 'Marking…' : 'Submit') : 'Next'}
            style={{ flex: 1 }}
            busy={busy}
            disabled={last && !started}
            onPress={() => (last ? finish() : setIndex(index + 1))}
          />
        </View>
      }
    >
      <View style={{ gap: 8 }}>
        <T kind="label" tone="muted">
          Question {index + 1} of {questions.length}
        </T>
        <Bar percent={((index + 1) / questions.length) * 100} />
      </View>
      {!!error && <Notice>{error}</Notice>}
      {drawn && !written(q.questionType) ? (
        <FullWidth key={q.id}>
          {(width) => (
            <QuestionDom
              width={width}
              text={q.questionText}
              options={options}
              selected={given ?? null}
              colors={c}
              scale={Math.min(2, fontScale) * 0.95}
              select={async (key) => answer(q.id, key)}
              dom={{
                matchContents: true,
                scrollEnabled: false,
                style: { backgroundColor: 'transparent' },
              }}
            />
          )}
        </FullWidth>
      ) : (
        <>
          {drawn ? (
            <Rich key={q.id} kind="strong">
              {q.questionText}
            </Rich>
          ) : (
            <T kind="heading" style={{ fontSize: 19, lineHeight: 27 }}>
              {q.questionText}
            </T>
          )}
          {written(q.questionType) ? (
            <Field
              key={q.id}
              label="Your answer"
              value={given ?? ''}
              onChangeText={(value) => answer(q.id, value)}
              multiline
              maxLength={6000}
              style={q.questionType === 'THEORY' && { minHeight: 220 }}
            />
          ) : (
            <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
              {options.map((option) => {
                const on = given === option.key
                return (
                  <Pressable
                    key={option.key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    onPress={() => answer(q.id, option.key)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      minHeight: 56,
                      padding: 14,
                      borderRadius: 16,
                      borderWidth: 1.5,
                      borderColor: on ? c.accent : c.line,
                      backgroundColor: on ? c.tint : c.surface,
                    }}
                  >
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: on ? c.button : c.soft,
                      }}
                    >
                      <T kind="label" tone={on ? 'onButton' : 'muted'} maxFontSizeMultiplier={1.2}>
                        {option.key}
                      </T>
                    </View>
                    <T style={{ flex: 1 }}>{option.text}</T>
                  </Pressable>
                )
              })}
            </View>
          )}
        </>
      )}
    </Screen>
  )
}

function Results({
  topicId,
  questions,
  answers,
  result,
  again,
  busy,
  error,
}: {
  topicId: string
  questions: QuizQuestion[]
  answers: Record<string, string>
  result: QuizResult
  again: () => void
  busy: boolean
  error: string
}) {
  const [open, setOpen] = useState<string | null>(null)
  const [cards, setCards] = useState<'idle' | 'busy' | number>('idle')
  const [cardError, setCardError] = useState('')
  const marks = new Map(result.results.map((r) => [r.questionId, r]))
  const score = result.scorePercent === null ? null : Math.round(result.scorePercent)

  async function makeCards() {
    setCards('busy')
    setCardError('')
    try {
      setCards(
        (await api.post<{ created: number }>(`/study/quiz-attempts/${result.attemptId}/flashcards`))
          .created,
      )
    } catch (err) {
      setCards('idle')
      setCardError(messageOf(err))
    }
  }

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 6, paddingVertical: 12 }}>
        {score !== null && (
          <T
            kind="display"
            tone={score >= 70 ? 'good' : score >= 50 ? 'accent' : 'bad'}
            style={{ fontSize: 68, lineHeight: 74 }}
          >
            {score}%
          </T>
        )}
        <T kind="title" center>
          {score === null
            ? 'Your answers are saved.'
            : score >= 70
              ? 'You’ve got this one.'
              : score >= 50
                ? 'Getting there.'
                : 'Not yet, and that’s fine.'}
        </T>
        {result.gradingFailed && (
          <T kind="small" tone="muted" center>
            We couldn’t mark every written answer this time. Compare yours with the model answers
            below.
          </T>
        )}
        {result.planMessage && (
          <T kind="small" tone="muted" center>
            {result.planMessage}
          </T>
        )}
      </View>
      {!!error && <Notice>{error}</Notice>}
      <WhatsNext topicId={topicId} weak={result.isWeak} />
      {result.mistakes > 0 && result.attemptId && (
        <>
          {typeof cards === 'number' ? (
            <Notice tone="good">
              {cards
                ? `${cards} card${cards === 1 ? '' : 's'} made. Find them under Cards.`
                : 'You already have cards for these.'}
            </Notice>
          ) : (
            <Button
              label="Turn my mistakes into cards"
              icon="albums-outline"
              kind="secondary"
              busy={cards === 'busy'}
              onPress={() => void makeCards()}
            />
          )}
          {!!cardError && <Notice>{cardError}</Notice>}
        </>
      )}
      <Button
        label="Try another quiz"
        icon="refresh"
        kind="secondary"
        busy={busy}
        onPress={again}
      />

      <T kind="heading" style={{ marginTop: 8 }}>
        Your answers
      </T>
      {questions.map((q, i) => {
        const mark = marks.get(q.id)
        const shown = open === q.id
        const right =
          mark?.isCorrect ??
          (mark?.score != null && mark.maxScore ? mark.score >= mark.maxScore * 0.7 : null)
        const text = (key?: string | null) =>
          q.options?.find((o) => o.key === key)?.text ?? key ?? ''
        return (
          <Card
            key={q.id}
            onPress={() => setOpen(shown ? null : q.id)}
            accessibilityLabel={`Question ${i + 1}, ${right ? 'right' : 'needs work'}. ${plain(q.questionText)}`}
          >
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <Mark right={right} />
              <T kind="strong" numberOfLines={shown ? undefined : 2} style={{ flex: 1 }}>
                {plain(q.questionText)}
              </T>
              <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={18} />
            </View>
            {shown && (
              <View style={{ gap: 10, marginTop: 6 }}>
                {hasMath(q.questionText) && <Rich kind="small">{q.questionText}</Rich>}
                {mark?.score != null && mark.maxScore != null && written(q.questionType) && (
                  <Badge label={`${mark.score} of ${mark.maxScore} marks`} />
                )}
                <Part label="You said">{text(answers[q.id]) || 'Nothing'}</Part>
                {!right && mark?.correctAnswer && (
                  <Part label={written(q.questionType) ? 'Model answer' : 'Right answer'}>
                    {text(mark.correctAnswer)}
                  </Part>
                )}
                {mark?.feedback && <Part label="Feedback">{mark.feedback}</Part>}
                {!!mark?.missingPoints?.length && (
                  <Part label="You left out">
                    {mark.missingPoints.map((p) => `- ${p}`).join('\n')}
                  </Part>
                )}
                {mark?.explanation && <Part label="Why">{mark.explanation}</Part>}
              </View>
            )}
          </Card>
        )
      })}
    </Screen>
  )
}

function Mark({ right }: { right: boolean | null }) {
  const c = useColors()
  return right === null ? (
    <Icon name="help-circle" color={c.muted} size={22} />
  ) : (
    <Icon
      name={right ? 'checkmark-circle' : 'close-circle'}
      color={right ? c.good : c.bad}
      size={22}
    />
  )
}
function Part({ label, children }: { label: string; children: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T kind="label" tone="muted">
        {label}
      </T>
      <Rich kind="small">{children}</Rich>
    </View>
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
