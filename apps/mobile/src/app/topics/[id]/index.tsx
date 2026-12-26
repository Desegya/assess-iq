import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pressable, useWindowDimensions, View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useOnFocus } from '@/lib/use-focus'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import LessonDom from '@/components/dom/LessonDom'
import { LessonPlayer } from '@/components/LessonPlayer'
import { openLink } from '@/components/Rich'
import { Button, Card, Choice, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { Centered } from '@/components/Wide'
import { api, messageOf } from '@/lib/api'
import { MODES } from '@/lib/lesson-modes'
import { listening, showing, useListening } from '@/lib/listening'
import { Narrator } from '@/lib/narrator'
import { useColors } from '@/lib/theme'
import type { Lesson, LessonMode, LessonResponse, LessonVisual } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function LessonScreen() {
  const { id, version } = useLocalSearchParams<{ id: string; version?: string }>()
  const { data, error, reload } = useLoad<LessonResponse>(`/learning/topics/${id}/lesson`)
  const older = useLoad<Lesson>(version ? `/learning/lessons/${version}` : null)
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

  const lesson = version ? older.data : data?.lesson
  const shownId = lesson?.id
  useOnFocus(useCallback(() => showing(shownId ?? null), [shownId]))
  if (data && lesson)
    return <Reader key={lesson.id} topic={data.topic} lesson={lesson} version={version} />
  return (
    <Screen>
      <Stack.Screen options={{ title: data?.topic.courseTitle ?? '' }} />
      {error && <Notice retry={() => void reload()}>{error}</Notice>}
      {version && older.error && <Notice retry={() => void older.reload()}>{older.error}</Notice>}
      {!error && !older.error && (!data || version) && <Loading />}
      {data && !version && (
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

function Reader({
  topic,
  lesson,
  version,
}: {
  topic: LessonResponse['topic']
  lesson: Lesson
  version?: string
}) {
  const c = useColors()
  const inset = useSafeAreaInsets()
  const { fontScale } = useWindowDimensions()
  // For diagrams. The whole lesson has its own voice, which outlives this screen
  const [narrator] = useState(() => new Narrator(lesson.id))
  const highlight = useRef('')
  const [hasHighlight, setHasHighlight] = useState(false)
  const heard = useListening()
  const now = heard?.lessonId === lesson.id ? heard : null
  const part = now?.playing ? now.blocks?.[now.index] : undefined

  useEffect(() => () => void narrator.hush(), [narrator])
  // Opening another screen should not leave a diagram talking underneath
  useOnFocus(useCallback(() => () => void narrator.hush(), [narrator]))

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
      say: (speechId: string | null, index: number, text: string) => {
        listening.pause()
        return narrator.say(speechId, index, text)
      },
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
      <Stack.Screen
        options={{
          title: topic.courseTitle,
          headerRight: () => (
            <View style={{ flexDirection: 'row' }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={now ? 'Stop listening' : 'Listen to this lesson'}
                onPress={() =>
                  now
                    ? listening.stop()
                    : listening.start({
                        lessonId: lesson.id,
                        topicId: topic.id,
                        title: topic.name,
                        version,
                      })
                }
                hitSlop={6}
                style={{ padding: 8 }}
              >
                <Icon name={now ? 'headset' : 'headset-outline'} size={22} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Versions and reporting a mistake"
                onPress={() =>
                  router.push({
                    pathname: '/topics/[id]/options',
                    params: { id: topic.id, lessonId: lesson.id },
                  })
                }
                hitSlop={6}
                style={{ padding: 8 }}
              >
                <Icon name="ellipsis-horizontal" size={22} />
              </Pressable>
            </View>
          ),
        }}
      />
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
          speaking={part ? (part.onPage ?? part.id) : null}
          dom={{ style: { flex: 1, backgroundColor: c.page }, containerStyle: { flex: 1 } }}
        />
      </View>
      {now && <LessonPlayer now={now} />}
      <View
        style={{
          paddingHorizontal: 16,
          paddingTop: 10,
          paddingBottom: Math.max(10, inset.bottom),
          borderTopWidth: 1,
          borderTopColor: c.line,
          backgroundColor: c.surface,
        }}
      >
        <Centered style={{ flexDirection: 'row', gap: 10 }}>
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
        </Centered>
      </View>
    </View>
  )
}
