import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Badge, Button, Card, Choice, Field, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { MODES } from '@/lib/lesson-modes'
import type { LessonMode, LessonResponse } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

/** Other versions of a lesson, reporting a mistake, and writing it again. */
export default function LessonOptions() {
  const { id, lessonId } = useLocalSearchParams<{ id: string; lessonId: string }>()
  const { data, error, reload } = useLoad<LessonResponse>(`/learning/topics/${id}/lesson`)
  const [wrong, setWrong] = useState('')
  const [reported, setReported] = useState(false)
  const [chosen, setMode] = useState<LessonMode | null>(null)
  const [busy, setBusy] = useState<'report' | 'write' | null>(null)
  const [failed, setFailed] = useState('')
  const versions = data?.versions ?? []
  const mode = chosen ?? data?.lesson?.mode ?? 'COMBINED'
  const feedback = wrong.trim()
  const show = (version?: string) =>
    router.dismissTo({
      pathname: '/topics/[id]',
      params: { id, ...(version && { version }) },
    })

  async function run(what: 'report' | 'write', work: () => Promise<unknown>) {
    setBusy(what)
    setFailed('')
    try {
      await work()
    } catch (err) {
      setFailed(messageOf(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Screen>
      {error && <Notice retry={() => void reload()}>{error}</Notice>}
      {!data && !error && <Loading />}
      {data && (
        <>
          {versions.length > 1 && (
            <>
              <T kind="heading">Versions</T>
              <Card style={{ gap: 0 }}>
                {versions.map((v, i) => (
                  <Pressable
                    key={v.id}
                    accessibilityRole="button"
                    onPress={() => show(i ? v.id : undefined)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54 }}
                  >
                    <View style={{ flex: 1 }}>
                      <T kind="strong">
                        Version {v.version}
                        {i ? '' : ' (latest)'}
                      </T>
                      <T kind="small" tone="muted">
                        {MODES.find((m) => m.value === v.mode)?.label} ·{' '}
                        {new Date(v.createdAt).toLocaleDateString('en-GB', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </T>
                    </View>
                    {v.id === lessonId && <Badge label="Reading now" />}
                  </Pressable>
                ))}
              </Card>
            </>
          )}
          <T kind="heading">Something wrong?</T>
          <Field
            label="Tell us what’s wrong or missing"
            value={wrong}
            onChangeText={(text) => {
              setWrong(text)
              setReported(false)
            }}
            multiline
            maxLength={1000}
            placeholder="The formula in part 2 is wrong…"
          />
          {reported ? (
            <Notice tone="good">
              Thanks, we’ll look into it. You can also write the lesson again below. It will use
              what you told us.
            </Notice>
          ) : (
            <Button
              label="Report a mistake"
              icon="flag-outline"
              kind="secondary"
              busy={busy === 'report'}
              disabled={busy !== null || feedback.length < 5}
              onPress={() =>
                void run('report', async () => {
                  await api.post(`/learning/lessons/${lessonId}/report`, { reason: feedback })
                  setReported(true)
                })
              }
            />
          )}
          <T kind="heading">Write it again</T>
          <T kind="small" tone="muted">
            You’ll get a new version. This one stays, so you can come back to it.
          </T>
          {data.hasMaterial && (
            <Choice label="Build it from" value={mode} options={MODES} onChange={setMode} />
          )}
          {!!failed && <Notice>{failed}</Notice>}
          <Button
            label={busy === 'write' ? 'Writing. This can take a minute…' : 'Write a new version'}
            icon="sparkles-outline"
            busy={busy === 'write'}
            disabled={busy !== null}
            onPress={() =>
              void run('write', async () => {
                await api.post(`/learning/topics/${id}/lesson/generate`, {
                  mode: data.hasMaterial ? mode : 'AI',
                  ...(feedback && { feedback }),
                })
                show()
              })
            }
          />
        </>
      )}
    </Screen>
  )
}
