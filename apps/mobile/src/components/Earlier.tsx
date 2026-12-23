import { useState } from 'react'
import { Alert, View } from 'react-native'
import { api, messageOf } from '@/lib/api'
import { useOffline } from '@/lib/offline'
import type { AskedQuestion } from '@/lib/types'
import { useLoad } from '@/lib/use-load'
import { Rich } from './Rich'
import { Button, Card, Icon, Notice, T } from './ui'

/** Questions asked before, newest first. Tap one to read its answer again, even offline. */
export function Earlier({ courseId, topicId }: { courseId: string; topicId?: string }) {
  const { offline } = useOffline()
  const { data, setData } = useLoad<AskedQuestion[]>(
    `/study/courses/${courseId}/questions${topicId ? `?topicId=${topicId}` : ''}`,
  )
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const [error, setError] = useState('')
  if (!data?.length) return null

  const remove = (id: string) =>
    Alert.alert('Delete this question?', 'Its answer goes too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setError('')
          api.del(`/study/questions/${id}`).then(
            () => setData(data.filter((q) => q.id !== id)),
            (err) => setError(messageOf(err)),
          )
        },
      },
    ])
  return (
    <View style={{ gap: 12, marginTop: 8 }}>
      <T kind="heading">You asked before</T>
      {!!error && <Notice>{error}</Notice>}
      {(all ? data : data.slice(0, 5)).map((q) => {
        const shown = open === q.id
        return (
          <Card key={q.id} onPress={() => setOpen(shown ? null : q.id)}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T kind="strong" numberOfLines={shown ? undefined : 2}>
                  {q.question}
                </T>
                <T kind="small" tone="muted">
                  {[
                    !topicId && q.topic?.name,
                    new Date(q.createdAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                    }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </T>
              </View>
              <Icon name={shown ? 'chevron-up' : 'chevron-down'} size={18} />
            </View>
            {shown && (
              <View style={{ gap: 10, marginTop: 6 }}>
                {!!q.selectedText && (
                  <T kind="small" tone="muted" numberOfLines={4}>
                    “{q.selectedText}”
                  </T>
                )}
                <Rich>{q.answer}</Rich>
                {!offline && <Button label="Delete" kind="quiet" onPress={() => remove(q.id)} />}
              </View>
            )}
          </Card>
        )
      })}
      {!all && data.length > 5 && (
        <Button label={`Show all ${data.length}`} kind="quiet" onPress={() => setAll(true)} />
      )}
    </View>
  )
}
