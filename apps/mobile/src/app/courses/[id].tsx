import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { AddTopics } from '@/components/AddTopics'
import { CourseDownload } from '@/components/CourseDownload'
import { CourseNotes } from '@/components/CourseNotes'
import { Badge, Bar, Button, Card, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { useColors } from '@/lib/theme'
import type { Course, Readiness, Topic } from '@/lib/types'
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
  const data = course.data
  const topics = data?.topics ?? []
  const main = topics.filter((t) => !t.parentTopicId)
  const status = new Map(readiness.data?.topics.map((t) => [t.topicId, t.status]))
  const reload = () => {
    void course.reload()
    void readiness.reload()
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
                accessibilityLabel="Edit course"
                onPress={() => router.push({ pathname: '/courses/edit', params: { id } })}
                hitSlop={10}
                style={{ padding: 6 }}
              >
                <Icon name="create-outline" size={21} />
              </Pressable>
            ) : null,
        }}
      />
      {course.error && <Notice retry={reload}>{course.error}</Notice>}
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
          {main.length > 0 && <CourseDownload courseId={id} title={data.title} />}
          <CourseNotes courseId={id} onTopicsAdded={reload} />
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
