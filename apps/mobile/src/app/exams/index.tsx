import { router } from 'expo-router'
import { ExamCard, NoExam } from '@/components/ExamCard'
import { Button, Empty, Loading, Notice, Screen, T } from '@/components/ui'
import type { ExamGoal } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function Exams() {
  const access = useLoad<{ available: boolean; message: string | null }>('/exam-preparation/access')
  const open = access.data?.available
  const goals = useLoad<ExamGoal[]>(open ? '/exam-preparation/goals' : null)
  const error = access.error ?? goals.error
  const reload = () => {
    void access.reload()
    void goals.reload()
  }
  if (access.data && !open)
    return (
      <Screen>
        <Empty
          icon="school"
          title="Not open to you yet"
          body={access.data.message ?? 'WAEC and JAMB preparation isn’t on your account yet.'}
        />
      </Screen>
    )
  return (
    <Screen refresh={() => void goals.refresh()} refreshing={goals.refreshing}>
      {error && <Notice retry={reload}>{error}</Notice>}
      {!goals.data && !error && <Loading />}
      {goals.data?.length === 0 && <NoExam />}
      {goals.data?.map((goal) => (
        <GoalPart key={goal.id} goal={goal} />
      ))}
      {!!goals.data?.length && (
        <Button
          label="Add another exam"
          icon="add"
          kind="secondary"
          onPress={() => router.push('/exams/edit')}
        />
      )}
    </Screen>
  )
}

function GoalPart({ goal }: { goal: ExamGoal }) {
  return (
    <>
      <ExamCard goal={goal} />
      <T
        kind="label"
        tone="accent"
        center
        accessibilityRole="button"
        suppressHighlighting
        style={{ paddingVertical: 8 }}
        onPress={() => router.push({ pathname: '/exams/edit', params: { goal: goal.id } })}
      >
        Change {goal.exam} subjects
      </T>
    </>
  )
}
