import { useEffect, useRef, useState } from 'react'
import { Alert, Modal, Pressable, ScrollView, View } from 'react-native'
import { useKeepAwake } from 'expo-keep-awake'
import { router, Stack, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { LeavesOut } from '@/components/LeavesOut'
import { Ask, Review } from '@/components/Questions'
import { ReportQuestion } from '@/components/ReportQuestion'
import { Bar, Button, Card, Choice, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { answered, canAnswer, clock, isChoice, sectionOf, weakestTopic } from '@/lib/mock'
import type { SaveStatus } from '@/lib/mock-autosave'
import { font, useColors } from '@/lib/theme'
import type { MockAttempt } from '@/lib/types'
import { useMock } from '@/lib/use-mock'

export default function Mock() {
  const { id, goal } = useLocalSearchParams<{ id: string; goal?: string }>()
  const mock = useMock(id)
  if (!mock.attempt)
    return (
      <Screen>
        {mock.error ? (
          <Notice retry={() => void mock.load()}>{mock.error}</Notice>
        ) : (
          <Loading rows={2} />
        )}
      </Screen>
    )
  return mock.attempt.status === 'IN_PROGRESS' ? (
    <Sitting mock={mock} attempt={mock.attempt} />
  ) : (
    <Result attempt={mock.attempt} error={mock.error} goal={goal} />
  )
}

type MockState = ReturnType<typeof useMock>

function Sitting({ mock, attempt }: { mock: MockState; attempt: MockAttempt }) {
  useKeepAwake()
  const navigation = useNavigation()
  const [index, setIndex] = useState(0)
  const [sheet, setSheet] = useState(false)
  const { answers, flags, picked, busy } = mock
  const q = attempt.questions[index]!
  const section = sectionOf(attempt, q)
  const choice = isChoice(section)
  const open = canAnswer(attempt, q, picked)
  const inSection = section
    ? attempt.questions.filter((x) => x.sectionId === section.id && picked.includes(x.id)).length
    : 0
  const isPicked = picked.includes(q.id)

  usePreventRemove(true, ({ data }) =>
    Alert.alert('Leave the mock?', 'Your answers are kept, but the clock keeps running.', [
      { text: 'Stay', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]),
  )
  function answer(value: string) {
    // Starting to answer an optional question is choosing it
    if (choice && !isPicked && value.trim()) mock.pick([...picked, q.id])
    mock.answer(q.id, value)
  }

  return (
    <Screen
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button
            label="Back"
            kind="secondary"
            disabled={index === 0}
            onPress={() => setIndex(index - 1)}
          />
          {index < attempt.questions.length - 1 ? (
            <Button label="Next" style={{ flex: 1 }} onPress={() => setIndex(index + 1)} />
          ) : (
            <Button label="Finish" style={{ flex: 1 }} onPress={() => setSheet(true)} />
          )}
        </View>
      }
    >
      <Stack.Screen
        options={{
          title: 'Mock',
          headerTitle: () => <Clock endsAt={mock.endsAt} onEnd={mock.timeUp} />,
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="All questions, and finish"
              hitSlop={10}
              onPress={() => setSheet(true)}
              style={{ padding: 6 }}
            >
              <Icon name="grid-outline" size={22} />
            </Pressable>
          ),
        }}
      />
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <T kind="label" tone="muted" style={{ flex: 1 }}>
            {q.subject} · {index + 1} of {attempt.questions.length}
          </T>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: flags.includes(q.id) }}
            accessibilityLabel={
              flags.includes(q.id) ? 'Remove flag' : 'Flag this question to come back to'
            }
            hitSlop={10}
            onPress={() => mock.flag(q.id)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
          >
            <Icon name={flags.includes(q.id) ? 'flag' : 'flag-outline'} size={18} />
            <T kind="label" tone="accent">
              {flags.includes(q.id) ? 'Flagged' : 'Flag'}
            </T>
          </Pressable>
        </View>
        <Bar percent={((index + 1) / attempt.questions.length) * 100} />
        <Saving status={mock.status} />
      </View>
      {!!mock.error && <Notice>{mock.error}</Notice>}
      {section && (
        <Card tint style={{ gap: 8 }}>
          <T kind="strong">{section.title}</T>
          <T kind="small" tone="muted">
            {choice
              ? `Answer ${section.choose} of these ${section.count}. You’ve picked ${inSection}.`
              : 'Answer every question here.'}{' '}
            {q.marks} mark{q.marks === 1 ? '' : 's'} each.
          </T>
          {choice && isPicked && (
            <Button
              label="Don’t count this one"
              kind="quiet"
              onPress={() => mock.pick(picked.filter((p) => p !== q.id))}
            />
          )}
          {!open && (
            <T kind="small" tone="warn">
              To answer this one, go back to one you picked and tap “Don’t count this one”.
            </T>
          )}
        </Card>
      )}
      <Ask
        key={q.id}
        question={{ ...q, questionType: q.questionType ?? 'MCQ' }}
        value={answers[q.id] ?? ''}
        onChange={answer}
        disabled={!open || busy}
      />
      {!!answers[q.id] && (q.questionType ?? 'MCQ') === 'MCQ' && (
        <Button label="Clear my answer" kind="quiet" onPress={() => mock.answer(q.id, '')} />
      )}
      <Sheet
        shown={sheet}
        close={() => setSheet(false)}
        go={(to) => {
          setIndex(to)
          setSheet(false)
        }}
        mock={mock}
        attempt={attempt}
        current={index}
      />
    </Screen>
  )
}

/** Ticks by itself so the rest of the screen does not redraw every second. */
function Clock({ endsAt, onEnd }: { endsAt: number; onEnd: () => Promise<boolean> }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
  const end = useRef(onEnd)
  useEffect(() => {
    end.current = onEnd
  })
  useEffect(() => {
    let asking = false
    let next = 0
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))
      setLeft(seconds)
      if (seconds || asking || Date.now() < next) return
      asking = true
      void end.current().finally(() => {
        asking = false
        next = Date.now() + 4000
      })
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [endsAt])
  return (
    <T
      accessibilityRole="timer"
      accessibilityLabel={`${Math.floor(left / 60)} minutes left`}
      tone={left <= 300 ? 'bad' : 'ink'}
      maxFontSizeMultiplier={1.3}
      style={{ fontFamily: font.bold, fontSize: 18, fontVariant: ['tabular-nums'] }}
    >
      {left ? clock(left) : 'Time’s up'}
    </T>
  )
}

/** Quiet when all is well, clear when it is not. */
function Saving({ status }: { status: SaveStatus | null }) {
  const bad = status && ['retrying', 'error', 'ended'].includes(status.kind)
  const text =
    status?.kind === 'retrying'
      ? 'Not saved yet. Your answers are on this device and we’ll keep trying.'
      : status?.kind === 'error'
        ? `Not saved: ${status.message}`
        : status?.kind === 'saving' || status?.kind === 'unsaved'
          ? 'Saving…'
          : 'Answers saved'
  return (
    <T kind="label" tone={bad ? 'warn' : 'muted'} accessibilityLiveRegion={bad ? 'polite' : 'none'}>
      {text}
    </T>
  )
}

function Sheet({
  shown,
  close,
  go,
  mock,
  attempt,
  current,
}: {
  shown: boolean
  close: () => void
  go: (index: number) => void
  mock: MockState
  attempt: MockAttempt
  current: number
}) {
  const c = useColors()
  const inset = useSafeAreaInsets()
  const { answers, flags, picked } = mock
  const { done, of } = answered(attempt, answers, picked)
  const blank = of - done
  // One group per subject, or per section of a WAEC paper
  const groups = new Map<string, number[]>()
  attempt.questions.forEach((q, i) => {
    const name = sectionOf(attempt, q)?.title ?? q.subject
    groups.set(name, [...(groups.get(name) ?? []), i])
  })
  async function submit(anyway = false) {
    const unsaved = await mock.submit(anyway)
    if (unsaved)
      Alert.alert(
        `${unsaved} ${unsaved === 1 ? 'change isn’t' : 'changes aren’t'} saved yet`,
        'Only saved answers can be marked. Check your internet and try again.',
        [
          { text: 'Keep working', style: 'cancel' },
          { text: 'Try again', onPress: () => void submit() },
          { text: 'Hand in without them', style: 'destructive', onPress: () => void submit(true) },
        ],
      )
  }
  const askSubmit = () =>
    Alert.alert(
      'Hand in your mock?',
      blank
        ? `${blank} ${blank === 1 ? 'question is' : 'questions are'} still blank. You can’t change anything after this.`
        : 'You can’t change anything after this.',
      [
        { text: 'Keep working', style: 'cancel' },
        { text: 'Hand in', onPress: () => void submit() },
      ],
    )
  return (
    <Modal
      visible={shown}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <View style={{ flex: 1, backgroundColor: c.page }}>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <T kind="title">
                {done} of {of} answered
              </T>
              <T kind="small" tone="muted">
                {flags.length ? `${flags.length} flagged. ` : ''}Tap a number to go there.
              </T>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={12}
              onPress={close}
            >
              <Icon name="close" size={24} />
            </Pressable>
          </View>
          {[...groups].map(([name, items]) => (
            <View key={name} style={{ gap: 10 }}>
              <T kind="label">{name}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {items.map((i) => {
                  const q = attempt.questions[i]!
                  const has = !!answers[q.id]?.trim()
                  const flagged = flags.includes(q.id)
                  return (
                    <Pressable
                      key={q.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Question ${i + 1}, ${has ? 'answered' : 'blank'}${flagged ? ', flagged' : ''}`}
                      onPress={() => go(i)}
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 12,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: i === current ? 2 : 1,
                        borderColor: i === current ? c.accent : c.lineStrong,
                        backgroundColor: has ? c.tintStrong : c.surface,
                      }}
                    >
                      <T kind="label" tone={has ? 'accent' : 'muted'} maxFontSizeMultiplier={1.2}>
                        {i + 1}
                      </T>
                      {flagged && (
                        <View style={{ position: 'absolute', top: 3, right: 3 }}>
                          <Icon name="flag" size={10} />
                        </View>
                      )}
                    </Pressable>
                  )
                })}
              </View>
            </View>
          ))}
        </ScrollView>
        <View
          style={{
            padding: 20,
            paddingBottom: Math.max(20, inset.bottom),
            gap: 10,
            borderTopWidth: 1,
            borderTopColor: c.line,
            backgroundColor: c.surface,
          }}
        >
          {!!mock.error && <Notice>{mock.error}</Notice>}
          <Button label="Hand in my mock" busy={mock.busy} onPress={askSubmit} />
        </View>
      </View>
    </Modal>
  )
}

function Result({ attempt, error, goal }: { attempt: MockAttempt; error: string; goal?: string }) {
  const { result, answers } = attempt
  const waec = result?.exam === 'WAEC'
  const [show, setShow] = useState<'missed' | 'all'>('missed')
  const subjects = [...new Set(attempt.questions.map((q) => q.subject))]
  const [subject, setSubject] = useState(subjects[0]!)
  const marks = new Map(result?.results?.map((r) => [r.questionId, r]))
  const weak = result && !result.pending ? weakestTopic(attempt) : null
  const rows = attempt.questions
    .map((q, i) => {
      const own = marks.get(q.id)
      const mcq = (q.questionType ?? 'MCQ') === 'MCQ'
      return {
        q,
        number: i + 1,
        // A question the student was allowed to skip was never marked
        skipped: waec && !own,
        mark: {
          ...(own ?? {}),
          ...(mcq && (!waec || own) && { isCorrect: answers[q.id] === q.correctAnswer }),
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
        },
      }
    })
    .filter((r) => r.q.subject === subject)
  const missed = rows.filter(
    (r) =>
      !r.skipped &&
      (r.mark.isCorrect === false ||
        (r.mark.isCorrect === undefined &&
          r.mark.score != null &&
          r.mark.score < (r.mark.maxScore ?? 0) * 0.7)),
  )
  const list = show === 'missed' ? missed : rows

  return (
    <Screen>
      <Stack.Screen options={{ headerTitle: 'Your result', headerRight: () => null }} />
      {!!error && <Notice tone="warn">{error}</Notice>}
      <View style={{ alignItems: 'center', gap: 6, paddingVertical: 12 }}>
        {result?.pending ? (
          <>
            <T kind="title" center>
              Marking your written answers…
            </T>
            <T kind="small" tone="muted" center>
              This takes a minute or two. You can leave, and find it under your past mocks.
            </T>
          </>
        ) : (
          <>
            <T kind="display" tone="accent" style={{ fontSize: 68, lineHeight: 74 }}>
              {waec
                ? result.percentage != null
                  ? `${result.percentage}%`
                  : (result.earnedMarks ?? 0)
                : (result?.practiceScore ?? 0)}
            </T>
            <T kind="title" center>
              {waec ? `${result.earnedMarks} of ${result.maxMarks} marks` : 'out of 400'}
            </T>
          </>
        )}
        {attempt.submissionReason === 'TIME_EXPIRED' && (
          <T kind="small" tone="muted" center>
            Time ran out, so we marked what was saved.
          </T>
        )}
        {!result?.pending && !!result?.ungradedMarks && (
          <T kind="small" tone="muted" center>
            {result.ungradedMarks} marks couldn’t be marked. Compare those with the model answers.
          </T>
        )}
      </View>
      {result?.subjects?.map((s) => (
        <View key={s.subjectKey} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <T kind="strong" style={{ flex: 1 }}>
              {s.subject}
            </T>
            <T kind="strong">{s.practiceScore}</T>
          </View>
          <Bar percent={s.practiceScore} />
          <T kind="small" tone="muted">
            {s.correct} of {s.total} right{s.unanswered ? `, ${s.unanswered} blank` : ''}
          </T>
        </View>
      ))}
      {goal && !result?.pending && (
        <Card tint style={{ gap: 10 }}>
          <T kind="label" tone="accent">
            What’s next
          </T>
          <T kind="title">{weak ? `Work on ${weak.topic}` : 'You’re in good shape'}</T>
          <T kind="small" tone="muted">
            {weak
              ? 'This topic cost you the most marks.'
              : 'Keep it up with a little practice in each subject.'}
          </T>
          <Button
            label={weak ? 'Practise this topic' : 'Back to my exams'}
            icon="arrow-forward"
            onPress={() =>
              weak
                ? router.push({
                    pathname: '/exams/subject',
                    params: { goal, subject: weak.subjectKey, topic: weak.topic },
                  })
                : router.dismissTo('/exams')
            }
          />
        </Card>
      )}
      {!!result && (
        <T kind="small" tone="muted">
          {result.scoringNote}
        </T>
      )}
      <LeavesOut format={attempt.specification.format} />

      <T kind="heading" style={{ marginTop: 8 }}>
        Go through your answers
      </T>
      {subjects.length > 1 && (
        <Choice
          label="Subject"
          value={subject}
          onChange={setSubject}
          options={subjects.map((value) => ({ value, label: value }))}
        />
      )}
      <Choice
        label="Show"
        value={show}
        onChange={setShow}
        options={[
          { value: 'missed', label: `Missed (${missed.length})` },
          { value: 'all', label: `All (${rows.length})` },
        ]}
      />
      {list.length === 0 && <Notice tone="good">Nothing missed here.</Notice>}
      {list.map((r) => (
        <Review
          key={r.q.id}
          number={r.number}
          question={{ ...r.q, questionType: r.q.questionType ?? 'MCQ' }}
          answer={answers[r.q.id]}
          mark={r.mark}
        >
          <ReportQuestion questionId={r.q.id} attemptId={attempt.id} />
        </Review>
      ))}
    </Screen>
  )
}
