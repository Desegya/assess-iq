import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { daysAway } from '@/lib/mock'
import type { ExamDates, ExamGoal } from '@/lib/types'
import { useLoad } from '@/lib/use-load'
import { Button, Card, Empty, Icon, T } from './ui'

/** One exam: how long is left, a timed mock, and each subject. */
export function ExamCard({ goal, subjects = true }: { goal: ExamGoal; subjects?: boolean }) {
  const dates = useLoad<ExamDates>(`/exam-preparation/goals/${goal.id}/calendar`).data
  const params = { goal: goal.id }
  return (
    <Card tint style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${goal.exam} ${goal.year} dates`}
        onPress={() => router.push({ pathname: '/exams/dates', params })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <View style={{ flex: 1 }}>
          <T kind="title">
            {goal.exam} {goal.year}
          </T>
          <T kind="small" tone="muted">
            {dates?.calendar
              ? daysAway(dates.calendar.daysUntilStart)
              : dates
                ? 'Dates aren’t published yet'
                : ' '}
          </T>
        </View>
        <Icon name="calendar-outline" size={22} />
      </Pressable>
      <Button
        label={goal.exam === 'WAEC' ? 'Take a timed paper' : 'Take a timed mock'}
        icon="timer-outline"
        onPress={() => router.push({ pathname: '/exams/mocks', params })}
      />
      {subjects ? (
        <View>
          {goal.subjects.map((s) => (
            <Pressable
              key={s.subjectKey}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: '/exams/subject',
                  params: { ...params, subject: s.subjectKey },
                })
              }
              style={({ pressed }) => ({
                minHeight: 50,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                opacity: pressed ? 0.55 : 1,
              })}
            >
              <T kind="strong" style={{ flex: 1 }}>
                {subjectName(goal, s)}
              </T>
              <Icon name="chevron-forward" size={18} />
            </Pressable>
          ))}
        </View>
      ) : (
        <Button
          label="Practise a subject"
          icon="create-outline"
          kind="secondary"
          onPress={() => router.push('/exams')}
        />
      )}
    </Card>
  )
}

export const subjectName = (goal: ExamGoal, s: ExamGoal['subjects'][number]) =>
  goal.exam === 'JAMB' && s.subjectKey === 'english' ? 'Use of English' : s.name

export function NoExam() {
  return (
    <Empty
      icon="school"
      title="Which exam is next?"
      body="Pick WAEC or JAMB and your subjects. You’ll get practice questions, timed mocks and lessons for each one."
      action={
        <Button label="Choose my subjects" icon="add" onPress={() => router.push('/exams/edit')} />
      }
    />
  )
}
