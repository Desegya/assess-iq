import { Pressable, StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { CourseCard } from '@/components/CourseCard'
import { ExamCard, NoExam } from '@/components/ExamCard'
import {
  Badge,
  Button,
  Card,
  Empty,
  Icon,
  Loading,
  Notice,
  Screen,
  T,
  type IconName,
} from '@/components/ui'
import { Grid, Split, useWide } from '@/components/Wide'
import { timeZone } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { useColors } from '@/lib/theme'
import type {
  Course,
  ExamGoal,
  Flashcard,
  Profile,
  Progress,
  StudySession,
  WeakTopic,
} from '@/lib/types'
import { useLoad } from '@/lib/use-load'

function greeting(hour: number) {
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 22) return 'Good evening'
  return 'Burning the midnight oil'
}

export default function Home() {
  const c = useColors()
  const wide = useWide()
  const { user } = useAuth()
  const profile = useLoad<Profile>('/users/me/profile')
  const courses = useLoad<Course[]>('/courses')
  const progress = useLoad<Progress>('/study/progress')
  const today = useLoad<StudySession[]>(`/study/sessions/today?timeZone=${timeZone()}`)
  const due = useLoad<Flashcard[]>('/study/flashcards/due')
  const weak = useLoad<WeakTopic[]>('/study/topics/weak')

  const exams = profile.data?.studyPathway === 'EXAM_PREPARATION'
  const goals = useLoad<ExamGoal[]>(exams ? '/exam-preparation/goals' : null)

  const name = user?.name.split(' ')[0] ?? 'there'
  const left =
    today.data?.filter((s) => s.status === 'NOT_STARTED' || s.status === 'IN_PROGRESS') ?? []
  const next = left[0]
  const streak = progress.data?.currentStreak ?? 0
  const byCourse = new Map(progress.data?.courses.map((p) => [p.courseId, p]))
  const needsProfile = profile.data && !profile.data.profileCompletedAt
  const refreshAll = () => {
    void courses.refresh()
    for (const part of [profile, progress, today, due, weak, goals]) void part.reload()
  }

  return (
    <Screen top wide refresh={refreshAll} refreshing={courses.refreshing}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <T kind="small" tone="muted">
            {greeting(new Date().getHours())}
          </T>
          <T kind="display">{name}</T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Account and settings"
          onPress={() => router.push('/account')}
          style={[styles.avatar, { backgroundColor: c.tintStrong }]}
        >
          <T kind="strong" tone="accent" maxFontSizeMultiplier={1.2}>
            {name[0]?.toUpperCase()}
          </T>
        </Pressable>
      </View>

      {courses.error && <Notice retry={refreshAll}>{courses.error}</Notice>}
      {!courses.data && !courses.error && <Loading />}

      {needsProfile && (
        <Card tint onPress={() => router.push('/profile')}>
          <T kind="strong">Tell us what you study</T>
          <T kind="small" tone="muted">
            Add your programme and level, and we can suggest your courses.
          </T>
        </Card>
      )}

      {exams && goals.data?.length === 0 && <NoExam />}
      {exams && goals.data?.map((goal) => <ExamCard key={goal.id} goal={goal} subjects={false} />)}

      {courses.data?.length === 0 && profile.data && !exams && (
        <Empty
          icon="book"
          title="Build your semester"
          body="Add one course to begin. You don’t need notes or a syllabus."
          action={
            <Button label="Add a course" icon="add" onPress={() => router.push('/courses/new')} />
          }
        />
      )}

      {!!courses.data?.length && (
        <>
          <Split>
            {next ? (
              <View
                style={[
                  styles.hero,
                  { backgroundColor: c.button },
                  wide && { flex: 1, justifyContent: 'center', padding: 28 },
                ]}
              >
                <T kind="label" tone="onButton" style={{ opacity: 0.85 }}>
                  Next up · about {next.estimatedMinutes} min
                </T>
                <T kind="title" tone="onButton">
                  {next.topic?.name ?? next.course.title}
                </T>
                {next.topic && (
                  <T kind="small" tone="onButton" style={{ opacity: 0.85 }}>
                    {next.course.title}
                  </T>
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    next.topic
                      ? router.push({ pathname: '/topics/[id]', params: { id: next.topic.id } })
                      : router.push({ pathname: '/courses/[id]', params: { id: next.course.id } })
                  }
                  style={({ pressed }) => [styles.heroButton, pressed && { opacity: 0.8 }]}
                >
                  <T kind="strong" style={{ color: '#5b32ac' }}>
                    {next.kind === 'LEARN' ? 'Start studying' : 'Start revising'}
                  </T>
                  <Icon name="arrow-forward" size={18} color="#5b32ac" />
                </Pressable>
                {left.length > 1 && (
                  <T
                    kind="small"
                    tone="onButton"
                    style={{ opacity: 0.85 }}
                    onPress={() => router.push('/today')}
                  >
                    {left.length - 1} more on your plan today
                  </T>
                )}
              </View>
            ) : (
              !!today.data?.length && (
                <Card tint>
                  <T kind="title">Done for today.</T>
                  <T kind="small" tone="muted">
                    You finished everything on your plan. Rest, or go through a few flashcards.
                  </T>
                </Card>
              )
            )}

            <View style={{ gap: 16 }}>
              <Card>
                <View style={styles.between}>
                  <T kind="strong">{streak ? `${streak}-day streak` : 'This week'}</T>
                  {streak > 0 && <Badge label="Keep it going" tone="warn" />}
                </View>
                <Week days={progress.data?.last30Days.slice(-7) ?? []} />
              </Card>

              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Stat
                  icon="albums"
                  value={due.data?.length}
                  label={due.data?.length === 1 ? 'card due' : 'cards due'}
                  onPress={() => router.push('/cards')}
                />
                <Stat
                  icon="locate"
                  value={weak.data?.length}
                  label={weak.data?.length === 1 ? 'weak spot' : 'weak spots'}
                  onPress={() => router.push('/weak')}
                />
              </View>
            </View>
          </Split>

          <View style={styles.between}>
            <T kind="heading">{exams ? 'Your subjects' : 'Your courses'}</T>
            <T
              kind="label"
              tone="accent"
              accessibilityRole="link"
              onPress={() => router.push('/courses')}
              suppressHighlighting
            >
              See all
            </T>
          </View>
          <Grid>
            {courses.data.slice(0, wide ? 6 : 3).map((course) => (
              <CourseCard key={course.id} course={course} progress={byCourse.get(course.id)} />
            ))}
          </Grid>
          {!exams && (
            <Button
              label="My grades and GPA"
              icon="stats-chart-outline"
              kind="secondary"
              style={wide && { alignSelf: 'flex-start' }}
              onPress={() => router.push('/gpa')}
            />
          )}
        </>
      )}
    </Screen>
  )
}

function Week({ days }: { days: Progress['last30Days'] }) {
  const c = useColors()
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
      {days.map((day, i) => {
        const date = new Date(`${day.date}T12:00:00`)
        const done = day.completedCount > 0
        return (
          <View
            key={day.date}
            accessible
            accessibilityLabel={`${date.toLocaleDateString('en-GB', { weekday: 'long' })}: ${done ? 'studied' : 'no study yet'}`}
            style={{ alignItems: 'center', gap: 6 }}
          >
            <View
              style={[
                styles.day,
                { backgroundColor: done ? c.button : c.soft },
                i === days.length - 1 && !done && { borderWidth: 1.5, borderColor: c.accent },
              ]}
            >
              {done && <Icon name="checkmark" size={17} color={c.onButton} />}
            </View>
            <T kind="small" tone="muted" maxFontSizeMultiplier={1.2} style={{ fontSize: 12 }}>
              {date.toLocaleDateString('en-GB', { weekday: 'short' }).slice(0, 2)}
            </T>
          </View>
        )
      })}
    </View>
  )
}

function Stat({
  icon,
  value,
  label,
  onPress,
}: {
  icon: IconName
  value?: number
  label: string
  onPress: () => void
}) {
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${value ?? 0} ${label}`}
      style={{ flex: 1, gap: 4 }}
    >
      <Icon name={icon} size={20} />
      <T kind="title">{value ?? '–'}</T>
      <T kind="small" tone="muted">
        {label}
      </T>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hero: { borderRadius: 24, padding: 22, gap: 8 },
  heroButton: {
    marginTop: 8,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  day: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
})
