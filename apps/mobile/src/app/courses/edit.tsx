import { useState } from 'react'
import { Alert, Pressable, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { PickDate } from '@/components/PickDate'
import {
  Button,
  Card,
  Field,
  Icon,
  Loading,
  Notice,
  Screen,
  T,
  type IconName,
} from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { box, setOffline, tidyAudio } from '@/lib/offline'
import { useColors } from '@/lib/theme'
import type { Course, Topic } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function EditCourse() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const course = useLoad<Course>(`/courses/${id}`)
  const archived = useLoad<Topic[]>(`/courses/${id}/topics/archived`)
  if (!course.data)
    return (
      <Screen>
        {course.error ? (
          <Notice retry={() => void course.reload()}>{course.error}</Notice>
        ) : (
          <Loading />
        )}
      </Screen>
    )
  return (
    <Editor
      course={course.data}
      archived={archived.data ?? []}
      reload={async () => {
        await Promise.all([course.reload(), archived.reload()])
      }}
    />
  )
}

function Editor({
  course,
  archived,
  reload,
}: {
  course: Course
  archived: Topic[]
  reload: () => Promise<void>
}) {
  const [title, setTitle] = useState(course.title)
  const [code, setCode] = useState(course.courseCode ?? '')
  const savedExam = course.targetExamDate?.slice(0, 10) ?? null
  const [exam, setExam] = useState(savedExam)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const [adding, setAdding] = useState('')
  const topics = course.topics ?? []
  const main = topics.filter((t) => !t.parentTopicId)
  const changed =
    title.trim() !== course.title || code.trim() !== (course.courseCode ?? '') || exam !== savedExam

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    setError('')
    try {
      await work()
      await reload()
      return true
    } catch (err) {
      setError(messageOf(err))
      return false
    } finally {
      setBusy(false)
    }
  }

  function removeTopic(topic: Topic) {
    Alert.alert(`Remove ${topic.name}?`, 'Topics you have already studied can be put back later.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => void run(() => api.del(`/topics/${topic.id}`)),
      },
    ])
  }
  function move(index: number, by: number) {
    const ids = main.map((t) => t.id)
    ids.splice(index + by, 0, ...ids.splice(index, 1))
    void run(() => api.post(`/courses/${course.id}/topics/reorder`, { topicIds: ids }))
  }
  function removeCourse() {
    Alert.alert(
      `Delete ${course.title}?`,
      'Its topics, lessons, quizzes and cards go with it. This can’t be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            setBusy(true)
            api.del(`/courses/${course.id}`).then(
              () => {
                box?.drop(course.id)
                tidyAudio()
                setOffline()
                router.dismissTo('/courses')
              },
              (err) => {
                setError(messageOf(err))
                setBusy(false)
              },
            )
          },
        },
      ],
    )
  }

  const row = (topic: Topic, index: number | null) =>
    editing?.id === topic.id ? (
      <View key={topic.id} style={{ gap: 8, paddingVertical: 8 }}>
        <Field
          label="Topic name"
          value={editing.name}
          maxLength={200}
          autoFocus
          onChangeText={(name) => setEditing({ id: topic.id, name })}
        />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button
            label="Save"
            style={{ flex: 1 }}
            busy={busy}
            disabled={!editing.name.trim()}
            onPress={() =>
              void run(() => api.patch(`/topics/${topic.id}`, { name: editing.name.trim() })).then(
                (ok) => ok && setEditing(null),
              )
            }
          />
          <Button label="Cancel" kind="quiet" disabled={busy} onPress={() => setEditing(null)} />
        </View>
      </View>
    ) : (
      <View
        key={topic.id}
        style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: index === null ? 18 : 0 }}
      >
        <T kind={index === null ? 'small' : 'body'} style={{ flex: 1, paddingVertical: 10 }}>
          {topic.name}
        </T>
        {index !== null && (
          <>
            <Tool
              icon="arrow-up"
              label={`Move ${topic.name} up`}
              disabled={busy || index === 0}
              onPress={() => move(index, -1)}
            />
            <Tool
              icon="arrow-down"
              label={`Move ${topic.name} down`}
              disabled={busy || index === main.length - 1}
              onPress={() => move(index, 1)}
            />
          </>
        )}
        <Tool
          icon="pencil"
          label={`Rename ${topic.name}`}
          disabled={busy}
          onPress={() => setEditing({ id: topic.id, name: topic.name })}
        />
        <Tool
          icon="trash-outline"
          label={`Remove ${topic.name}`}
          disabled={busy}
          onPress={() => removeTopic(topic)}
        />
      </View>
    )

  return (
    <Screen>
      {!!error && <Notice>{error}</Notice>}
      <Field label="Course title" value={title} onChangeText={setTitle} maxLength={200} />
      <Field
        label="Course code (optional)"
        value={code}
        onChangeText={setCode}
        maxLength={30}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <PickDate
        label="Exam date"
        mode="date"
        value={exam}
        minimum={new Date()}
        placeholder="Not known yet"
        onChange={setExam}
      />
      {exam && (
        <T kind="label" tone="accent" accessibilityRole="button" onPress={() => setExam(null)}>
          Clear exam date
        </T>
      )}
      {changed && (
        <Button
          label="Save changes"
          busy={busy}
          disabled={!title.trim()}
          onPress={() =>
            void run(() =>
              api.patch(`/courses/${course.id}`, {
                ...(title.trim() !== course.title && { title: title.trim() }),
                ...(code.trim() !== (course.courseCode ?? '') && { courseCode: code.trim() }),
                ...(exam !== savedExam && { targetExamDate: exam }),
              }),
            )
          }
        />
      )}

      <T kind="heading" style={{ marginTop: 8 }}>
        Topics
      </T>
      <Card style={{ gap: 2 }}>
        {main.map((topic, i) => (
          <View key={topic.id}>
            {row(topic, i)}
            {topics.filter((t) => t.parentTopicId === topic.id).map((t) => row(t, null))}
          </View>
        ))}
        <View style={{ gap: 8, marginTop: main.length ? 10 : 0 }}>
          <Field
            label="Add a topic"
            value={adding}
            onChangeText={setAdding}
            maxLength={200}
            placeholder="Topic name"
          />
          {!!adding.trim() && (
            <Button
              label="Add topic"
              kind="secondary"
              busy={busy}
              onPress={() =>
                void run(() =>
                  api.post(`/courses/${course.id}/topics`, { name: adding.trim() }),
                ).then((ok) => ok && setAdding(''))
              }
            />
          )}
        </View>
      </Card>

      {archived.length > 0 && (
        <>
          <T kind="heading">Removed topics</T>
          <Card style={{ gap: 2 }}>
            {archived.map((topic) => (
              <View key={topic.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T tone="muted" style={{ flex: 1 }}>
                  {topic.name}
                </T>
                <Button
                  label="Put back"
                  accessibilityLabel={`Put back ${topic.name}`}
                  kind="quiet"
                  disabled={busy}
                  onPress={() => void run(() => api.post(`/topics/${topic.id}/restore`))}
                />
              </View>
            ))}
          </Card>
        </>
      )}
      <Button
        label="Delete course"
        icon="trash-outline"
        kind="danger"
        disabled={busy}
        onPress={removeCourse}
        style={{ marginTop: 12 }}
      />
    </Screen>
  )
}

function Tool({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: IconName
  label: string
  disabled: boolean
  onPress: () => void
}) {
  const c = useColors()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={{
        width: 38,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.35 : 1,
      }}
    >
      <Icon name={icon} size={18} color={c.muted} />
    </Pressable>
  )
}
