import { View } from 'react-native'
import { router } from 'expo-router'
import type { Course, Progress } from '@/lib/types'
import { Bar, Card, Icon, T } from './ui'

export function CourseCard({
  course,
  progress,
}: {
  course: Course
  progress?: Progress['courses'][number]
}) {
  const total = progress?.topicsTotal ?? 0
  return (
    <Card
      style={{ flexGrow: 1 }} // As tall as its neighbours in a grid
      onPress={() => router.push({ pathname: '/courses/[id]', params: { id: course.id } })}
      accessibilityLabel={`${course.title}, ${total ? `${progress!.topicsCompleted} of ${total} topics studied` : 'no topics yet'}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          {course.courseCode && (
            <T kind="label" tone="accent">
              {course.courseCode}
            </T>
          )}
          <T kind="strong">{course.title}</T>
        </View>
        <Icon name="chevron-forward" size={18} />
      </View>
      {total > 0 && <Bar percent={progress!.percent} />}
      <T kind="small" tone="muted">
        {total ? `${progress!.topicsCompleted} of ${total} topics studied` : 'Add topics to begin'}
      </T>
    </Card>
  )
}
