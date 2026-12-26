import { useState } from 'react'
import { router } from 'expo-router'
import { CourseCard } from '@/components/CourseCard'
import { Button, Empty, Field, Loading, Notice, Screen, T } from '@/components/ui'
import { Grid } from '@/components/Wide'
import type { Course, Progress } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, '')

export default function Courses() {
  const courses = useLoad<Course[]>('/courses')
  const progress = useLoad<Progress>('/study/progress')
  const [search, setSearch] = useState('')
  const byCourse = new Map(progress.data?.courses.map((p) => [p.courseId, p]))
  const sorted = [...(courses.data ?? [])].sort((a, b) =>
    (a.courseCode || `~${a.title}`).localeCompare(b.courseCode || `~${b.title}`, undefined, {
      numeric: true,
    }),
  )
  const visible = sorted.filter((course) =>
    squash(`${course.courseCode ?? ''}${course.title}`).includes(squash(search)),
  )

  return (
    <Screen
      top
      wide
      refresh={() => {
        void courses.refresh()
        void progress.reload()
      }}
      refreshing={courses.refreshing}
    >
      <T kind="display">Courses</T>
      {courses.error && <Notice retry={() => void courses.reload()}>{courses.error}</Notice>}
      {!courses.data && !courses.error && <Loading />}
      {courses.data?.length === 0 && (
        <Empty
          icon="book"
          title="No courses yet"
          body="A title is enough. We can suggest the topics for you."
          action={
            <Button label="Add a course" icon="add" onPress={() => router.push('/courses/new')} />
          }
        />
      )}
      {!!courses.data?.length && (
        <>
          <Button
            label="Add a course"
            icon="add"
            kind="secondary"
            onPress={() => router.push('/courses/new')}
          />
          {courses.data.length > 5 && (
            <Field
              label="Search"
              value={search}
              onChangeText={setSearch}
              placeholder="Course code or title"
              autoCorrect={false}
            />
          )}
          <Grid>
            {visible.map((course) => (
              <CourseCard key={course.id} course={course} progress={byCourse.get(course.id)} />
            ))}
          </Grid>
          {!visible.length && <T tone="muted">Nothing matches “{search}”.</T>}
        </>
      )}
    </Screen>
  )
}
