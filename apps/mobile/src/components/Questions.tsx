import { useState, type ReactNode } from 'react'
import { Alert, Pressable, useWindowDimensions, View } from 'react-native'
import { useNavigation, usePreventRemove } from 'expo-router'
import { api, messageOf } from '@/lib/api'
import { hasMath, plain } from '@/lib/text'
import { useColors } from '@/lib/theme'
import type { QuestionType, QuizQuestion, QuizResult } from '@/lib/types'
import QuestionDom from './dom/QuestionDom'
import { FullWidth } from './FullWidth'
import { Rich } from './Rich'
import { Badge, Bar, Button, Card, Field, Icon, Notice, Screen, T } from './ui'

type Question = Pick<QuizQuestion, 'questionText' | 'options'> & { questionType?: QuestionType }
export const written = (type?: QuestionType) => type === 'SHORT_ANSWER' || type === 'THEORY'
const optionsOf = (q: Question) =>
  q.options?.length || q.questionType !== 'TRUE_FALSE'
    ? (q.options ?? [])
    : [
        { key: 'true', text: 'True' },
        { key: 'false', text: 'False' },
      ]

/** One question and the place to answer it. */
export function Ask({
  question: q,
  value,
  onChange,
  disabled,
}: {
  question: Question
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  const c = useColors()
  const { fontScale } = useWindowDimensions()
  const options = optionsOf(q)
  const drawn = hasMath(q.questionText) || options.some((o) => hasMath(o.text))
  if (drawn && !written(q.questionType))
    return (
      <View pointerEvents={disabled ? 'none' : 'auto'}>
        <FullWidth>
          {(width) => (
            <QuestionDom
              width={width}
              text={q.questionText}
              options={options}
              selected={value || null}
              colors={c}
              scale={Math.min(2, fontScale) * 0.95}
              select={async (key) => onChange(key)}
              dom={{
                matchContents: true,
                scrollEnabled: false,
                style: { backgroundColor: 'transparent' },
              }}
            />
          )}
        </FullWidth>
      </View>
    )
  return (
    <>
      {drawn ? (
        <Rich kind="strong">{q.questionText}</Rich>
      ) : (
        <T kind="heading" style={{ fontSize: 19, lineHeight: 27 }}>
          {q.questionText}
        </T>
      )}
      {written(q.questionType) ? (
        <Field
          label="Your answer"
          value={value}
          onChangeText={onChange}
          editable={!disabled}
          multiline
          maxLength={6000}
          style={q.questionType === 'THEORY' && { minHeight: 220 }}
        />
      ) : (
        <View accessibilityRole="radiogroup" style={{ gap: 10 }}>
          {options.map((option) => {
            const on = value === option.key
            return (
              <Pressable
                key={option.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, disabled }}
                disabled={disabled}
                onPress={() => onChange(option.key)}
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
                    {option.key[0]?.toUpperCase()}
                  </T>
                </View>
                <T style={{ flex: 1 }}>{option.text}</T>
              </Pressable>
            )
          })}
        </View>
      )}
    </>
  )
}

/** One question at a time, with a warning before leaving or handing in blanks. */
export function Taking({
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
  const navigation = useNavigation()
  const [index, setIndex] = useState(0)
  const q = questions[index]!
  const given = answers[q.id]
  const last = index === questions.length - 1
  const blank = questions.filter((x) => !answers[x.id]?.trim()).length
  const started = blank < questions.length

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
      <Ask key={q.id} question={q} value={given ?? ''} onChange={(value) => answer(q.id, value)} />
    </Screen>
  )
}

export function Results({
  next,
  questions,
  answers,
  result,
  again,
  busy,
  error,
}: {
  /** What to do now. A finished quiz should never be a dead end. */
  next: ReactNode
  questions: QuizQuestion[]
  answers: Record<string, string>
  result: QuizResult
  again: () => void
  busy: boolean
  error: string
}) {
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
      {next}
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
      {questions.map((q, i) => (
        <Review
          key={q.id}
          number={i + 1}
          question={q}
          answer={answers[q.id]}
          mark={marks.get(q.id)}
        />
      ))}
    </Screen>
  )
}

type QuestionMark = Partial<QuizResult['results'][number]>
/** A marked question. Opens to show the answer, the reason and any feedback. */
export function Review({
  number,
  question: q,
  answer,
  mark,
  children,
}: {
  number: number
  question: Question
  answer?: string
  mark?: QuestionMark
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const right =
    mark?.isCorrect ??
    (mark?.score != null && mark.maxScore ? mark.score >= mark.maxScore * 0.7 : null)
  const text = (key?: string | null) => optionsOf(q).find((o) => o.key === key)?.text ?? key ?? ''
  return (
    <Card
      onPress={() => setOpen(!open)}
      accessibilityLabel={`Question ${number}, ${right === null ? 'not marked' : right ? 'right' : 'needs work'}. ${plain(q.questionText)}`}
    >
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <Mark right={right} />
        <T kind="strong" numberOfLines={open ? undefined : 2} style={{ flex: 1 }}>
          {plain(q.questionText)}
        </T>
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} />
      </View>
      {open && (
        <View style={{ gap: 10, marginTop: 6 }}>
          {hasMath(q.questionText) && <Rich kind="small">{q.questionText}</Rich>}
          {mark?.score != null && mark.maxScore != null && written(q.questionType) && (
            <Badge label={`${mark.score} of ${mark.maxScore} marks`} />
          )}
          <Part label="You said">{text(answer) || 'Nothing'}</Part>
          {!right && mark?.correctAnswer && (
            <Part label={written(q.questionType) ? 'Model answer' : 'Right answer'}>
              {text(mark.correctAnswer)}
            </Part>
          )}
          {mark?.feedback && <Part label="Feedback">{mark.feedback}</Part>}
          {!!mark?.missingPoints?.length && (
            <Part label="You left out">{mark.missingPoints.map((p) => `- ${p}`).join('\n')}</Part>
          )}
          {mark?.explanation && <Part label="Why">{mark.explanation}</Part>}
          {children}
        </View>
      )}
    </Card>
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
