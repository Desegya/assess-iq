import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import LessonDom from '@/components/dom/LessonDom'
import { openLink } from '@/components/Rich'
import { Button, Card, Choice, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { Narrator } from '@/lib/narrator'
import { useColors } from '@/lib/theme'
import type { Lesson, LessonMode, LessonResponse, LessonVisual } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const MODES: { value: LessonMode; label: string }[] = [
  { value: 'COMBINED', label: 'My notes + AI' },
  { value: 'MATERIAL', label: 'Only my notes' },
  { value: 'AI', label: 'AI only' },
]

export default function LessonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { data, error, reload } = useLoad<LessonResponse>(`/learning/topics/${id}/lesson`)
  const [mode, setMode] = useState<LessonMode>('COMBINED')
  const [writing, setWriting] = useState(false)
  const [failed, setFailed] = useState('')

  async function write() {
    setWriting(true)
    setFailed('')
    try {
      await api.post(`/learning/topics/${id}/lesson/generate`, {
        mode: data?.hasMaterial ? mode : 'AI',
      })
      await reload()
    } catch (err) {
      setFailed(messageOf(err))
    } finally {
      setWriting(false)
    }
  }

  if (data?.lesson) return <Reader key={data.lesson.id} topic={data.topic} lesson={data.lesson} />
  return (
    <Screen>
      <Stack.Screen options={{ title: data?.topic.courseTitle ?? '' }} />
      {error && <Notice retry={() => void reload()}>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <T kind="display">{data.topic.name}</T>
          {data.topic.subtopics.length > 0 && (
            <T tone="muted">{data.topic.subtopics.join(' · ')}</T>
          )}
          <Card tint style={{ gap: 14 }}>
            <T kind="title">{writing ? 'Writing your lesson…' : 'Ready when you are.'}</T>
            <T tone="muted">
              {writing
                ? 'This can take a minute or two. Keep this screen open.'
                : 'You’ll get clear explanations, diagrams, worked examples and likely exam questions.'}
            </T>
            {data.hasMaterial && !writing && (
              <Choice label="Build it from" value={mode} options={MODES} onChange={setMode} />
            )}
            {!!failed && <Notice>{failed}</Notice>}
            <Button
              label={writing ? 'Writing…' : 'Write my lesson'}
              icon="sparkles-outline"
              busy={writing}
              onPress={() => void write()}
            />
          </Card>
        </>
      )}
    </Screen>
  )
}

function Reader({ topic, lesson }: { topic: LessonResponse['topic']; lesson: Lesson }) {
  const c = useColors()
  const inset = useSafeAreaInsets()
  const { fontScale } = useWindowDimensions()
  const [narrator] = useState(() => new Narrator(lesson.id))
  const highlight = useRef('')
  const [hasHighlight, setHasHighlight] = useState(false)

  useEffect(() => () => void narrator.hush(), [narrator])
  // Opening a quiz or question should not leave a voice talking underneath
  useFocusEffect(useCallback(() => () => void narrator.hush(), [narrator]))

  const actions = useMemo(
    () => ({
      explain: async (section: number) => {
        try {
          return {
            visual: await api.post<LessonVisual>(
              `/learning/lessons/${lesson.id}/sections/${section}/explain`,
            ),
          }
        } catch (err) {
          return { error: messageOf(err) }
        }
      },
      say: (speechId: string | null, index: number, text: string) =>
        narrator.say(speechId, index, text),
      hush: () => narrator.hush(),
      highlighted: async (text: string) => {
        // Tapping Ask clears the highlight in some web views, so the last one is kept briefly
        if (text) highlight.current = text
        else setTimeout(() => (highlight.current = ''), 1500)
        setHasHighlight(!!text)
      },
    }),
    [lesson.id, narrator],
  )

  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Stack.Screen options={{ title: topic.courseTitle }} />
      <View style={{ flex: 1 }}>
        <LessonDom
          title={topic.name}
          lesson={lesson}
          colors={c}
          scale={Math.min(2, fontScale)}
          explain={actions.explain}
          say={actions.say}
          hush={actions.hush}
          highlighted={actions.highlighted}
          open={openLink}
          dom={{ style: { flex: 1, backgroundColor: c.page }, containerStyle: { flex: 1 } }}
        />
      </View>
      <View
        style={{
          flexDirection: 'row',
          gap: 10,
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: Math.max(10, inset.bottom),
          borderTopWidth: 1,
          borderTopColor: c.line,
          backgroundColor: c.surface,
        }}
      >
        <Button
          label={hasHighlight ? 'Ask about this' : 'Ask'}
          icon="chatbubble-ellipses-outline"
          kind="secondary"
          onPress={() =>
            router.push({
              pathname: '/ask',
              params: {
                courseId: topic.courseId,
                topicId: topic.id,
                lessonId: lesson.id,
                about: topic.name,
                ...(highlight.current && { quote: highlight.current }),
              },
            })
          }
        />
        <Button
          label="Quiz me on this"
          icon="checkmark-done-outline"
          style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/topics/[id]/quiz', params: { id: topic.id } })}
        />
      </View>
    </View>
  )
}
