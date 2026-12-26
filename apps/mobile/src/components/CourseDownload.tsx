import { useCallback, useState } from 'react'
import { Alert, View } from 'react-native'
import { getNetworkStateAsync, NetworkStateType } from 'expo-network'
import { router } from 'expo-router'
import { useOnFocus } from '@/lib/use-focus'
import { api, messageOf } from '@/lib/api'
import {
  download,
  lessonCount,
  megabytes,
  refreshCourse,
  release,
  reserve,
  type SavedList,
} from '@/lib/download'
import { box, setOffline, tidyAudio, useOffline } from '@/lib/offline'
import { ApiError } from '@/lib/session'
import type { CourseContents } from '@/lib/types'
import { Bar, Button, Card, Icon, Notice, T } from './ui'

export function CourseDownload({ courseId, title }: { courseId: string; title: string }) {
  'use no memo' // Reads the saved courses directly, which the compiler cannot see changing
  const { saving, offline } = useOffline()
  const [busy, setBusy] = useState(false)
  const [quizzes, setQuizzes] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState('')
  const [full, setFull] = useState(false)
  const pack = box?.packs[courseId]
  const progress = saving[courseId]

  useOnFocus(
    useCallback(() => {
      refreshCourse(courseId).catch(() => undefined)
    }, [courseId]),
  )

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError('')
    setFull(false)
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
      setFull(err instanceof ApiError && err.code === 'FEATURE_LIMIT')
    } finally {
      setBusy(false)
    }
  }
  const fetchAll = (contents: CourseContents) => run(() => download(contents))
  const start = () =>
    run(async () => {
      const already = (await api.get<SavedList>('/offline/courses')).courses.some(
        (c) => c.id === courseId,
      )
      const contents = await reserve(courseId)
      const missing = pack ? (box?.missing(courseId) ?? contents.lessons) : contents.lessons
      const size = missing.reduce((sum, lesson) => sum + lesson.approxBytes, 0)
      const cellular = (await getNetworkStateAsync()).type === NetworkStateType.CELLULAR
      if (!cellular && size < 5_000_000) return download(contents)
      Alert.alert(
        `Save about ${megabytes(size)}?`,
        cellular ? 'You’re on mobile data, so this will use your bundle.' : undefined,
        [
          {
            text: 'Not now',
            style: 'cancel',
            onPress: () => {
              if (!already) release(courseId).catch(() => undefined)
            },
          },
          { text: 'Save', onPress: () => void fetchAll(contents) },
        ],
      )
    })
  const remove = () =>
    Alert.alert(`Remove ${title} from this device?`, 'Your progress stays on your account.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await release(courseId)
            box?.drop(courseId)
            tidyAudio()
            setOffline()
          }),
      },
    ])

  // Only questions already written can be saved, so offer to write the missing ones while online
  const unready = pack?.ready
    ? Object.keys(pack.lessons).filter((topicId) => !box?.quiz(topicId))
    : []
  const prepare = () =>
    run(async () => {
      try {
        for (const [i, topicId] of unready.entries()) {
          setQuizzes({ done: i, total: unready.length })
          await api.post(`/study/topics/${topicId}/quiz/generate`, {
            count: 5,
            difficulty: 'MEDIUM',
            types: ['MCQ', 'TRUE_FALSE'],
          })
        }
      } finally {
        setQuizzes(null)
        await refreshCourse(courseId).catch(() => undefined)
      }
    })

  if (progress)
    return (
      <Card tint>
        <T kind="strong">Saving to this device…</T>
        <Bar percent={progress.total ? (progress.done / progress.total) * 100 : 5} />
        <T kind="small" tone="muted">
          {progress.done} of {lessonCount(progress.total)}. Keep the app open.
        </T>
      </Card>
    )
  if (!pack?.ready)
    return (
      <View style={{ gap: 10 }}>
        <Button
          label={pack ? 'Finish saving this course' : 'Save for offline study'}
          icon="arrow-down-circle-outline"
          kind="secondary"
          busy={busy}
          onPress={() => void start()}
        />
        {!!error && <Notice>{error}</Notice>}
        {full && (
          <Button
            label="See saved courses"
            kind="quiet"
            onPress={() => router.push('/downloads')}
          />
        )}
      </View>
    )

  const updates = box?.missing(courseId).length ?? 0
  const count = Object.keys(pack.lessons).length
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Icon name="cloud-done-outline" size={22} />
        <View style={{ flex: 1 }}>
          <T kind="strong">Saved on this device</T>
          <T kind="small" tone="muted">
            {count
              ? `${lessonCount(count)} · ${megabytes(pack.bytes)}`
              : 'No lessons yet. Open a topic once while online to create its lesson.'}
          </T>
        </View>
        <Button label="Remove" kind="quiet" disabled={busy || offline} onPress={remove} />
      </View>
      {!!error && <Notice>{error}</Notice>}
      {updates > 0 && !offline && (
        <Button
          label={`Get ${lessonCount(updates)} more`}
          icon="arrow-down-circle-outline"
          kind="secondary"
          busy={busy && !quizzes}
          disabled={busy}
          onPress={() => void start()}
        />
      )}
      {unready.length > 0 && !offline && (
        <>
          <T kind="small" tone="muted">
            {lessonCount(unready.length)} can’t be quizzed offline yet. Writing questions uses your
            daily quizzes.
          </T>
          <Button
            label={
              quizzes
                ? `Writing quiz ${quizzes.done + 1} of ${quizzes.total}…`
                : 'Prepare offline quizzes'
            }
            icon="checkmark-done-outline"
            kind="secondary"
            busy={!!quizzes}
            disabled={busy}
            onPress={() => void prepare()}
          />
        </>
      )}
    </Card>
  )
}
