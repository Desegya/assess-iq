import { View } from 'react-native'
import { router } from 'expo-router'
import { Badge, Button, Card, Empty, Loading, Notice, Screen, T } from '@/components/ui'
import { Grid } from '@/components/Wide'
import type { Course, WeakTopic } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function Weak() {
  const weak = useLoad<WeakTopic[]>('/study/topics/weak')
  const courses = useLoad<Course[]>('/courses')
  const titles = new Map(courses.data?.map((c) => [c.id, c.title]))
  return (
    <Screen top wide refresh={() => void weak.refresh()} refreshing={weak.refreshing}>
      <T kind="display">Weak spots</T>
      {weak.error && <Notice retry={() => void weak.reload()}>{weak.error}</Notice>}
      {!weak.data && !weak.error && <Loading />}
      {weak.data?.length === 0 && (
        <Empty
          icon="locate"
          title="Nothing weak right now"
          body="Topics you score low on in quizzes show up here, so you know what to revise."
        />
      )}
      {!!weak.data?.length && <T tone="muted">Reread the lesson, then try the quiz again.</T>}
      <Grid min={360}>
        {weak.data?.map((w) => (
          <Card key={w.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
              <T kind="heading" style={{ flex: 1 }}>
                {w.topic.name}
              </T>
              {w.quizAverage !== null && (
                <Badge label={`${Math.round(w.quizAverage)}% in quizzes`} tone="bad" />
              )}
            </View>
            {titles.has(w.topic.courseId) && (
              <T kind="small" tone="muted">
                {titles.get(w.topic.courseId)}
              </T>
            )}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Button
                label="Reread"
                style={{ flex: 1 }}
                accessibilityLabel={`Reread ${w.topic.name}`}
                onPress={() =>
                  router.push({ pathname: '/topics/[id]', params: { id: w.topic.id } })
                }
              />
              <Button
                label="Quiz me"
                kind="secondary"
                style={{ flex: 1 }}
                accessibilityLabel={`Quiz me on ${w.topic.name}`}
                onPress={() =>
                  router.push({ pathname: '/topics/[id]/quiz', params: { id: w.topic.id } })
                }
              />
            </View>
          </Card>
        ))}
      </Grid>
    </Screen>
  )
}
