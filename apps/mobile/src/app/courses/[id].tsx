import { useState } from 'react'
import { Alert, Pressable, View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { Badge, Bar, Button, Card, Field, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { useColors } from '@/lib/theme'
import type { Course, Readiness, Topic, TopicSource } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const STATUS = {
  strong: { label: 'Strong', tone: 'good', icon: 'checkmark-circle' },
  ok: { label: 'OK', tone: 'accent', icon: 'checkmark-circle-outline' },
  weak: { label: 'Weak', tone: 'bad', icon: 'alert-circle' },
  'not-quizzed': { label: 'Not quizzed', tone: 'muted', icon: 'ellipse-outline' },
  'not-started': { label: '', tone: 'muted', icon: 'ellipse-outline' },
} as const

export default function CourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const c = useColors()
  const course = useLoad<Course>(`/courses/${id}`)
  const readiness = useLoad<Readiness>(`/study/courses/${id}/readiness`)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const data = course.data
  const topics = data?.topics ?? []
  const main = topics.filter((t) => !t.parentTopicId)
  const status = new Map(readiness.data?.topics.map((t) => [t.topicId, t.status]))
  const reload = () => {
    void course.reload()
    void readiness.reload()
  }

  function remove() {
    Alert.alert(
      `Delete ${data?.title}?`,
      'Its topics, lessons, quizzes and cards go with it. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () =>
            api.del(`/courses/${id}`).then(
              () => router.back(),
              (err) => setError(messageOf(err)),
            ),
        },
      ],
    )
  }

  return (
    <Screen
      refresh={() => {
        void course.refresh()
        void readiness.reload()
      }}
      refreshing={course.refreshing}
    >
      <Stack.Screen
        options={{
          title: data?.courseCode ?? '',
          headerRight: () =>
            data ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Delete course"
                onPress={remove}
                hitSlop={10}
                style={{ padding: 6 }}
              >
                <Icon name="trash-outline" size={21} />
              </Pressable>
            ) : null,
        }}
      />
      {(course.error || error) && (
        <Notice retry={course.error ? reload : undefined}>{error || course.error}</Notice>
      )}
      {!data && !course.error && <Loading />}
      {data && (
        <>
          <T kind="display">{data.title}</T>
          {main.length > 0 && readiness.data && (
            <Card tint>
              <View
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <T kind="strong" style={{ flex: 1 }}>
                  Exam readiness
                </T>
                <T kind="title" tone="accent">
                  {readiness.data.score}%
                </T>
              </View>
              <Bar percent={readiness.data.score} />
              <T kind="small" tone="muted">
                {readiness.data.label}
                {readiness.data.daysToExam !== null && readiness.data.daysToExam >= 0
                  ? ` · ${readiness.data.daysToExam} days to your exam`
                  : ''}
              </T>
            </Card>
          )}
          {main.length > 0 && !adding && (
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <T kind="heading">Topics</T>
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => setAdding(true)}
                style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}
              >
                <Icon name="add" size={18} />
                <T kind="label" tone="accent">
                  Add topics
                </T>
              </Pressable>
            </View>
          )}
          {(adding || !main.length) && (
            <AddTopics
              courseId={id}
              first={!main.length}
              onCancel={() => setAdding(false)}
              onAdded={() => {
                setAdding(false)
                reload()
              }}
            />
          )}
          {main.length > 0 && (
            <View
              style={{
                borderRadius: 20,
                borderWidth: 1,
                borderColor: c.line,
                backgroundColor: c.surface,
                overflow: 'hidden',
              }}
            >
              {main.map((topic, i) => (
                <TopicRow
                  key={topic.id}
                  topic={topic}
                  subtopics={topics.filter((t) => t.parentTopicId === topic.id)}
                  status={status.get(topic.id)}
                  first={i === 0}
                />
              ))}
            </View>
          )}
          {main.length > 0 && (
            <Button
              label="Ask about this course"
              icon="chatbubble-ellipses-outline"
              kind="secondary"
              onPress={() =>
                router.push({ pathname: '/ask', params: { courseId: id, about: data.title } })
              }
            />
          )}
        </>
      )}
    </Screen>
  )
}

function TopicRow({
  topic,
  subtopics,
  status = 'not-started',
  first,
}: {
  topic: Topic
  subtopics: Topic[]
  status?: keyof typeof STATUS
  first: boolean
}) {
  const c = useColors()
  const look = STATUS[status]
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[topic.name, look.label].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/topics/[id]', params: { id: topic.id } })}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 13,
        padding: 16,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
        backgroundColor: pressed ? c.tint : 'transparent',
      })}
    >
      <Icon name={look.icon} size={22} color={c[look.tone]} />
      <View style={{ flex: 1, gap: 2 }}>
        <T kind="strong">{topic.name}</T>
        {subtopics.length > 0 && (
          <T kind="small" tone="muted" numberOfLines={2}>
            {subtopics.map((s) => s.name).join(' · ')}
          </T>
        )}
      </View>
      {!!look.label && <Badge label={look.label} tone={look.tone} />}
    </Pressable>
  )
}

interface Proposal {
  name: string
  description?: string
  subtopics?: string[]
}

function AddTopics({
  courseId,
  first,
  onAdded,
  onCancel,
}: {
  courseId: string
  first: boolean
  onAdded: () => void
  onCancel: () => void
}) {
  const c = useColors()
  const [way, setWay] = useState<'choose' | 'paste'>('choose')
  const [text, setText] = useState('')
  const [proposed, setProposed] = useState<{
    source: TopicSource
    topics: Proposal[]
    rough: boolean
  } | null>(null)
  const [skipped, setSkipped] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const kept = proposed?.topics.filter((_, i) => !skipped.includes(i)) ?? []

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  const propose = (path: string, body: unknown, source: TopicSource) =>
    run(async () => {
      const { proposals, source: from } = await api.post<{ source: string; proposals: Proposal[] }>(
        `/study/courses/${courseId}/${path}`,
        body,
      )
      if (!proposals.length)
        throw new Error('No topics found. Try again, or paste more of the outline.')
      setSkipped([])
      setProposed({ source, topics: proposals.slice(0, 40), rough: from === 'fallback' })
    })
  const save = () =>
    run(async () => {
      await api.post(`/courses/${courseId}/topics/bulk`, {
        source: proposed!.source,
        topics: kept.map((t) => ({
          name: t.name.slice(0, 200),
          ...(t.description && { description: t.description }),
          ...(t.subtopics?.length && {
            subtopics: t.subtopics.slice(0, 20).map((name) => ({ name: name.slice(0, 200) })),
          }),
        })),
      })
      onAdded()
    })

  if (proposed)
    return (
      <Card style={{ gap: 12 }}>
        <T kind="heading">Look right?</T>
        <T kind="small" tone="muted">
          Tap a topic to leave it out.
        </T>
        {proposed.rough && (
          <Notice tone="warn">
            AI couldn’t read this outline just now, so we split it roughly. Start again for a better
            list.
          </Notice>
        )}
        {proposed.topics.map((topic, i) => {
          const on = !skipped.includes(i)
          return (
            <Pressable
              key={i}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => setSkipped(on ? [...skipped, i] : skipped.filter((s) => s !== i))}
              style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, opacity: on ? 1 : 0.5 }}
            >
              <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} />
              <View style={{ flex: 1 }}>
                <T kind="strong">{topic.name}</T>
                {!!topic.subtopics?.length && (
                  <T kind="small" tone="muted">
                    {topic.subtopics.join(' · ')}
                  </T>
                )}
              </View>
            </Pressable>
          )
        })}
        {!!error && <Notice>{error}</Notice>}
        <Button
          label={`Add ${kept.length} topic${kept.length === 1 ? '' : 's'}`}
          disabled={!kept.length}
          busy={busy}
          onPress={() => void save()}
        />
        <Button
          label="Start again"
          kind="quiet"
          disabled={busy}
          onPress={() => setProposed(null)}
        />
      </Card>
    )

  return (
    <Card tint style={{ gap: 12 }}>
      <T kind={first ? 'title' : 'heading'}>
        {first ? 'What does this course cover?' : 'Add topics'}
      </T>
      {!!error && <Notice>{error}</Notice>}
      {way === 'choose' ? (
        <>
          <T kind="small" tone="muted">
            Use your lecturer’s outline if you have it. If not, we’ll suggest the usual topics.
          </T>
          <Button
            label="Paste my outline"
            icon="clipboard-outline"
            disabled={busy}
            onPress={() => setWay('paste')}
          />
          <Button
            label={busy ? 'Working out the topics…' : 'Suggest topics for me'}
            icon="sparkles-outline"
            kind="secondary"
            busy={busy}
            onPress={() => void propose('topics/suggest', {}, 'AI_SUGGESTED')}
          />
        </>
      ) : (
        <>
          <Field
            label="Course outline"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={30000}
            placeholder={'Week 1: Introduction…\nWeek 2: …'}
            style={{ backgroundColor: c.surface, maxHeight: 260 }}
          />
          <Button
            label="Find the topics"
            disabled={text.trim().length < 20}
            busy={busy}
            onPress={() => void propose('outline/text', { text: text.trim() }, 'OUTLINE')}
          />
          <Button label="Back" kind="quiet" disabled={busy} onPress={() => setWay('choose')} />
        </>
      )}
      {!first && way === 'choose' && (
        <Button label="Cancel" kind="quiet" disabled={busy} onPress={onCancel} />
      )}
    </Card>
  )
}
