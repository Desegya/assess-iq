import { useState } from 'react'
import { Alert, View } from 'react-native'
import { router } from 'expo-router'
import { Button, Card, Empty, Notice, Screen, T } from '@/components/ui'
import { messageOf, sendWork } from '@/lib/api'
import { lessonCount, megabytes, release, type SavedList } from '@/lib/download'
import { box, setOffline, tidyAudio, useOffline } from '@/lib/offline'
import { useLoad } from '@/lib/use-load'

export default function Downloads() {
  'use no memo' // Reads the saved courses directly, which the compiler cannot see changing
  const { pending, offline } = useOffline()
  const list = useLoad<SavedList>('/offline/courses')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const here = Object.values(box?.packs ?? {})
  const elsewhere = list.data?.courses.filter((c) => !box?.packs[c.id]) ?? []
  const limit = list.data?.limit

  async function run(name: string, work: () => Promise<unknown>) {
    setBusy(name)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }
  const remove = (id: string, title: string) =>
    Alert.alert(`Remove ${title}?`, 'Your progress stays on your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void run(id, async () => {
            await release(id)
            box?.drop(id)
            tidyAudio()
            setOffline()
            await list.reload()
          }),
      },
    ])

  return (
    <Screen refresh={() => void list.refresh()} refreshing={list.refreshing}>
      <T kind="display">Offline study</T>
      {limit != null && (
        <T tone="muted">
          Your plan keeps {limit} course{limit === 1 ? '' : 's'} on your device. Remove one to make
          room for another.
        </T>
      )}
      {!!error && <Notice>{error}</Notice>}
      {pending > 0 && (
        <Card tint>
          <T kind="strong">
            {pending} finished {pending === 1 ? 'thing' : 'things'} to send
          </T>
          <T kind="small" tone="muted">
            Safe on this device. It sends itself when you’re online.
          </T>
          <Button
            label="Send now"
            kind="secondary"
            busy={busy === 'send'}
            disabled={busy !== null}
            onPress={() => void run('send', sendWork)}
          />
        </Card>
      )}
      {!here.length && !elsewhere.length && (
        <Empty
          icon="cloud-download-outline"
          title="Study without data"
          body="Open a course and save it. Its lessons, cards and quizzes will work with no internet."
          action={<Button label="Go to my courses" onPress={() => router.dismissTo('/courses')} />}
        />
      )}
      {here.map((pack) => (
        <Row
          key={pack.data.course.id}
          title={pack.data.course.title}
          detail={`${lessonCount(Object.keys(pack.lessons).length)} · ${megabytes(pack.bytes)}${pack.ready ? '' : ' · not finished'}`}
          busy={busy === pack.data.course.id}
          disabled={busy !== null || offline}
          onRemove={() => remove(pack.data.course.id, pack.data.course.title)}
        />
      ))}
      {elsewhere.map((c) => (
        <Row
          key={c.id}
          title={c.title}
          detail="Saved on another device"
          busy={busy === c.id}
          disabled={busy !== null || offline}
          onRemove={() => remove(c.id, c.title)}
        />
      ))}
    </Screen>
  )
}

function Row({
  title,
  detail,
  busy,
  disabled,
  onRemove,
}: {
  title: string
  detail: string
  busy: boolean
  disabled: boolean
  onRemove: () => void
}) {
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T kind="strong">{title}</T>
          <T kind="small" tone="muted">
            {detail}
          </T>
        </View>
        <Button
          label="Remove"
          accessibilityLabel={`Remove ${title}`}
          kind="quiet"
          busy={busy}
          disabled={disabled}
          onPress={onRemove}
        />
      </View>
    </Card>
  )
}
