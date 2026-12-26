import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import { AddTopics } from '@/components/AddTopics'
import { CourseDownload } from '@/components/CourseDownload'
import { CourseNotes } from '@/components/CourseNotes'
import { Group, Row, Segments } from '@/components/Settings'
import { Badge, Bar, Button, Card, Choice, Icon, Loading, Notice, Screen, T } from '@/components/ui'
import { Split, useWide } from '@/components/Wide'
import { firstOf, nextTopic, pickTopics, type Filter, type Status } from '@/lib/course-topics'
import { font, useColors } from '@/lib/theme'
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
  const course = useLoad<Course>(`/courses/${id}`)
  const readiness = useLoad<Readiness>(`/study/courses/${id}/readiness`)
  const [adding, setAdding] = useState(false)
  const data = course.data
  const topics = data?.topics ?? []
  const main = topics.filter((t) => !t.parentTopicId)
  const status = new Map(readiness.data?.topics.map((t) => [t.topicId, t.status]))
  const wide = useWide()
  const next = nextTopic(topics, status)
  const [tab, setTab] = useState<'topics' | 'notes' | 'offline'>('topics')
  const [notes, setNotes] = useState({ count: 0, waiting: false })
  const noted = useCallback((count: number, waiting: boolean) => setNotes({ count, waiting }), [])
  const reload = () => {
    void course.reload()
    void readiness.reload()
  }

  return (
    <Screen
      wide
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
              <View style={{ flexDirection: 'row' }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Ask about this course"
                  onPress={() =>
                    router.push({ pathname: '/ask', params: { courseId: id, about: data.title } })
                  }
                  hitSlop={6}
                  style={{ padding: 8 }}
                >
                  <Icon name="chatbubble-ellipses-outline" size={21} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit course"
                  onPress={() => router.push({ pathname: '/courses/edit', params: { id } })}
                  hitSlop={6}
                  style={{ padding: 8 }}
                >
                  <Icon name="create-outline" size={21} />
                </Pressable>
              </View>
            ) : null,
        }}
      />
      {course.error && <Notice retry={reload}>{course.error}</Notice>}
      {!data && !course.error && <Loading />}
      {data && (
        <>
          <View style={{ gap: 8 }}>
            <T kind="display">{data.title}</T>
            {main.length > 0 && readiness.data && (
              <>
                <Bar percent={readiness.data.score} />
                <T kind="small" tone="muted">
                  <T kind="small" tone="accent" style={{ fontFamily: font.bold }}>
                    {readiness.data.score}% ready
                  </T>
                  {readiness.data.daysToExam !== null && readiness.data.daysToExam >= 0
                    ? ` · ${readiness.data.daysToExam} days to your exam`
                    : ''}
                </T>
              </>
            )}
          </View>
          <Split sizes={[1.5, 1]}>
            <View style={{ gap: 16 }}>
              {next && !adding && (
                <Card
                  onPress={() =>
                    router.push({ pathname: '/topics/[id]', params: { id: next.topic.id } })
                  }
                  accessibilityLabel={`Next up, ${next.topic.name}. ${next.why}`}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <T kind="label" tone="accent">
                        Next up
                      </T>
                      <T kind="strong">{next.topic.name}</T>
                      <T kind="small" tone="muted">
                        {next.why}
                      </T>
                    </View>
                    <Icon name="arrow-forward-circle" size={34} />
                  </View>
                </Card>
              )}
              {main.length > 0 && !wide && (
                <Group>
                  <Segments
                    label="Parts of this course"
                    value={tab}
                    onChange={setTab}
                    options={[
                      { value: 'topics', label: `Topics · ${main.length}` },
                      {
                        value: 'notes',
                        label: notes.count ? `Notes · ${notes.count}` : 'Notes',
                        dot: notes.waiting,
                      },
                      { value: 'offline', label: 'Offline' },
                    ]}
                  />
                </Group>
              )}
              {(wide || tab === 'topics') && (
                <>
                  {adding || !main.length ? (
                    <AddTopics
                      courseId={id}
                      first={!main.length}
                      onCancel={() => setAdding(false)}
                      onAdded={() => {
                        setAdding(false)
                        reload()
                      }}
                    />
                  ) : (
                    <TopicList
                      key={id}
                      topics={topics}
                      main={main}
                      status={status}
                      onAdd={() => setAdding(true)}
                    />
                  )}
                </>
              )}
            </View>
            <View
              style={[
                { gap: 16 },
                tab === 'topics' && !wide && !!main.length && { display: 'none' },
              ]}
            >
              {/* Stays in place while hidden, so an upload carries on */}
              <View
                style={[
                  { gap: 12 },
                  main.length > 0 && !wide && tab !== 'notes' && { display: 'none' },
                ]}
              >
                {wide && <T kind="heading">Your notes</T>}
                <CourseNotes courseId={id} onTopicsAdded={reload} onChange={noted} />
              </View>
              {(wide || tab === 'offline') && main.length > 0 && (
                <>
                  {wide && <T kind="heading">Offline</T>}
                  <T kind="small" tone="muted">
                    Save this course to read its lessons and review its cards with no internet.
                  </T>
                  <CourseDownload courseId={id} title={data.title} />
                </>
              )}
            </View>
          </Split>
        </>
      )}
    </Screen>
  )
}

/** A long course shows its first topics, with search and filters to reach the rest. */
function TopicList({
  topics,
  main,
  status,
  onAdd,
}: {
  topics: Topic[]
  main: Topic[]
  status: Map<string, Status>
  onAdd: () => void
}) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [all, setAll] = useState(false)
  const c = useColors()
  const long = firstOf(main).length < main.length
  const found = pickTopics(topics, status, filter, search)
  const shown = all || search.trim() ? found : firstOf(found)
  const count = (is: Filter) => pickTopics(topics, status, is, '').length
  return (
    <>
      {long && (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View
              style={[styles.search, { backgroundColor: c.surface, borderColor: c.lineStrong }]}
            >
              <Icon name="search" size={18} color={c.muted} />
              <TextInput
                accessibilityLabel="Find a topic"
                placeholder="Find a topic"
                placeholderTextColor={c.muted}
                maxFontSizeMultiplier={1.6}
                value={search}
                onChangeText={setSearch}
                autoCorrect={false}
                returnKeyType="search"
                clearButtonMode="while-editing"
                style={{
                  flex: 1,
                  paddingVertical: 11,
                  color: c.ink,
                  fontFamily: font.regular,
                  fontSize: 16,
                }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add topics"
              onPress={onAdd}
              style={({ pressed }) => [
                styles.add,
                { backgroundColor: c.tintStrong, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Icon name="add" size={24} />
            </Pressable>
          </View>
          <Choice
            label="Show"
            bare
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'new', label: `Not started · ${count('new')}` },
              { value: 'weak', label: `Weak · ${count('weak')}` },
            ]}
          />
        </>
      )}
      {shown.length > 0 ? (
        <Group>
          {shown.map((topic) => (
            <TopicRow
              key={topic.id}
              topic={topic}
              subtopics={topics.filter((t) => t.parentTopicId === topic.id)}
              status={status.get(topic.id)}
            />
          ))}
          {!long && <Row icon="add" label="Add topics" end={null} onPress={onAdd} />}
        </Group>
      ) : (
        <T tone="muted" center>
          {search.trim() ? 'No topic matches that.' : 'Nothing here right now.'}
        </T>
      )}
      {shown.length < found.length && (
        <Button
          label={`Show all ${found.length} topics`}
          kind="quiet"
          onPress={() => setAll(true)}
        />
      )}
    </>
  )
}

function TopicRow({
  topic,
  subtopics,
  status = 'not-started',
}: {
  topic: Topic
  subtopics: Topic[]
  status?: Status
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
        paddingHorizontal: 16,
        paddingVertical: 13,
        backgroundColor: pressed ? c.tint : 'transparent',
      })}
    >
      <Icon name={look.icon} size={22} color={c[look.tone]} />
      <View style={{ flex: 1, gap: 2 }}>
        <T kind="strong">{topic.name}</T>
        {subtopics.length > 0 && (
          <T kind="small" tone="muted" numberOfLines={1}>
            {subtopics.map((s) => s.name).join(' · ')}
          </T>
        )}
      </View>
      {!!look.label && <Badge label={look.label} tone={look.tone} />}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  search: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 13,
  },
  add: { width: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
})
