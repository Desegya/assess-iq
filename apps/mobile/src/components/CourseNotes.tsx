import { useEffect, useRef, useState } from 'react'
import { Alert, Linking, Pressable, View } from 'react-native'
import { needAi } from '@/lib/ai-permission'
import { api, messageOf } from '@/lib/api'
import { useColors } from '@/lib/theme'
import type { CourseFile, FileMap } from '@/lib/types'
import { useOffline } from '@/lib/offline'
import { mapNote, needsCheck, pickNotes, sendNote, type Picked } from '@/lib/upload'
import { firstOf } from '@/lib/course-topics'
import { useLoad } from '@/lib/use-load'
import { Button, Card, Icon, Notice, T } from './ui'

interface Job {
  key: number
  name: string
  /** Missing once the file is on the server, so trying again only repeats the matching. */
  file?: Picked
  documentId?: string
  step: 'waiting' | 'sending' | 'matching' | 'failed'
  error?: string
}
const STEP = {
  waiting: 'Waiting…',
  sending: 'Uploading and reading…',
  matching: 'Matching to your topics…',
  failed: '',
}
let nextKey = 0

export function CourseNotes({
  courseId,
  onTopicsAdded,
  onChange,
}: {
  courseId: string
  onTopicsAdded: () => void
  /** How many files there are, and whether any needs an answer from the student. */
  onChange: (count: number, waiting: boolean) => void
}) {
  const c = useColors()
  const { offline } = useOffline()
  const files = useLoad<CourseFile[]>(`/documents?courseId=${courseId}`)
  const [jobs, setJobs] = useState<Job[]>([])
  const [maps, setMaps] = useState<FileMap[]>([])
  const [acting, setActing] = useState<string | null>(null)
  const [error, setError] = useState('')
  // One file at a time: phones on slow networks fail when several go up together
  const queue = useRef<Promise<void>>(Promise.resolve())
  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => void (here.current = false)
  }, [])

  const update = (key: number, change: Partial<Job>) =>
    setJobs((all) => all.map((job) => (job.key === key ? { ...job, ...change } : job)))

  async function work(job: Job) {
    let documentId = job.documentId
    try {
      if (!documentId) {
        update(job.key, { step: 'sending', error: undefined })
        const doc = await sendNote(courseId, job.file!)
        if (here.current) void files.reload()
        if (needsCheck(doc)) {
          setJobs((all) => all.filter((j) => j.key !== job.key))
          return
        }
        documentId = doc.id
      }
      update(job.key, { step: 'matching', documentId, error: undefined })
      const map = await mapNote(documentId)
      setMaps((all) => [...all.filter((m) => m.documentId !== map.documentId), map])
      setJobs((all) => all.filter((j) => j.key !== job.key))
    } catch (err) {
      update(job.key, { step: 'failed', documentId, error: messageOf(err) })
    }
  }
  const enqueue = (list: Job[]) => {
    for (const job of list) queue.current = queue.current.then(() => work(job))
  }

  async function choose() {
    setError('')
    try {
      await needAi() // once, before choosing, not once for each file
      const list = (await pickNotes()).map(
        (file): Job => ({
          key: ++nextKey,
          name: file.name,
          file,
          step: 'waiting',
        }),
      )
      setJobs((all) => [...all, ...list])
      enqueue(list)
    } catch (err) {
      setError(messageOf(err))
    }
  }

  async function act(id: string, run: () => Promise<unknown>) {
    setActing(id)
    setError('')
    try {
      await run()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setActing(null)
    }
  }
  const confirm = (file: CourseFile) =>
    act(file.id, async () => {
      await api.post(`/documents/${file.id}/approve-course-material`)
      void files.reload()
      const job: Job = { key: ++nextKey, name: file.fileName, documentId: file.id, step: 'waiting' }
      setJobs((all) => [...all, job])
      enqueue([job])
    })
  const open = (file: CourseFile) =>
    act(file.id, async () => {
      const { url } = await api.get<{ url: string }>(`/documents/${file.id}/download-url`)
      await Linking.openURL(url)
    })
  const remove = (file: CourseFile) =>
    Alert.alert(`Remove ${file.fileName}?`, 'New lessons will no longer use it.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () =>
          void act(file.id, async () => {
            await api.del(`/documents/${file.id}`)
            setMaps((all) => all.filter((m) => m.documentId !== file.id))
            await files.reload()
          }),
      },
    ])

  const list = files.data ?? []
  const sure = list.filter((file) => !needsCheck(file))
  const waiting =
    sure.length < list.length || maps.length > 0 || jobs.some((job) => job.step === 'failed')
  useEffect(() => onChange(list.length, waiting), [list.length, waiting, onChange])
  const [all, setAll] = useState(false)
  if (offline && !jobs.length && !maps.length)
    return (
      <T kind="small" tone="muted">
        Connect to the internet to add or open notes.
      </T>
    )
  return (
    <View style={{ gap: 12 }}>
      <Button
        label="Add notes"
        icon="cloud-upload-outline"
        kind="secondary"
        onPress={() => void choose()}
      />
      <T kind="small" tone="muted">
        Lessons and quizzes use what your lecturer gave you. PDF, Word, PowerPoint or text, up to 20
        MB each.
      </T>
      {!!(error || files.error) && (
        <Notice retry={error ? undefined : () => void files.reload()}>
          {error || files.error}
        </Notice>
      )}

      {jobs.map((job) => (
        <Card key={job.key}>
          <T kind="strong" numberOfLines={2}>
            {job.name}
          </T>
          {job.step === 'failed' ? (
            <>
              <Notice>{job.error}</Notice>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button
                  label="Try again"
                  kind="secondary"
                  style={{ flex: 1 }}
                  onPress={() => {
                    update(job.key, { step: 'waiting', error: undefined })
                    enqueue([job])
                  }}
                />
                <Button
                  label="Dismiss"
                  kind="quiet"
                  onPress={() => setJobs((all) => all.filter((j) => j.key !== job.key))}
                />
              </View>
            </>
          ) : (
            <T kind="small" tone="accent" accessibilityLiveRegion="polite">
              {STEP[job.step]}
            </T>
          )}
        </Card>
      ))}

      {maps.map((map) => (
        <MapResult
          key={map.documentId}
          map={map}
          courseId={courseId}
          onDone={(added) => {
            setMaps((all) => all.filter((m) => m.documentId !== map.documentId))
            if (added) onTopicsAdded()
          }}
        />
      ))}

      {list.filter(needsCheck).map((file) => (
        <Card key={file.id} style={{ backgroundColor: c.warnSoft, borderColor: c.lineStrong }}>
          <T kind="strong">Is this file for this course?</T>
          <T kind="small">{file.fileName}</T>
          {!!file.materialReviewReason && (
            <T kind="small" tone="muted">
              {file.materialReviewReason}
            </T>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            <Button
              label="Yes, use it"
              style={{ flexGrow: 1 }}
              busy={acting === file.id}
              disabled={acting !== null || file.status !== 'READY'}
              onPress={() => void confirm(file)}
            />
            <Button
              label="No, remove it"
              kind="secondary"
              style={{ flexGrow: 1 }}
              disabled={acting !== null}
              onPress={() => remove(file)}
            />
          </View>
        </Card>
      ))}

      {(all ? sure : firstOf(sure)).map((file) => (
        <View key={file.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${file.fileName}`}
            disabled={acting !== null || file.status !== 'READY'}
            onPress={() => void open(file)}
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              minHeight: 48,
              opacity: acting === file.id ? 0.5 : 1,
            }}
          >
            <Icon name="document-text-outline" size={22} />
            <View style={{ flex: 1 }}>
              <T numberOfLines={2}>{file.fileName}</T>
              {file.status === 'FAILED' && (
                <T kind="small" tone="bad">
                  We couldn’t read this file.
                </T>
              )}
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Remove ${file.fileName}`}
            disabled={acting !== null}
            onPress={() => remove(file)}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="trash-outline" size={19} color={c.muted} />
          </Pressable>
        </View>
      ))}
      {!all && sure.length > firstOf(sure).length && (
        <Button label={`Show all ${sure.length} notes`} kind="quiet" onPress={() => setAll(true)} />
      )}
    </View>
  )
}

function MapResult({
  map,
  courseId,
  onDone,
}: {
  map: FileMap
  courseId: string
  onDone: (added: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const covered = map.covered.length
  async function add() {
    setBusy(true)
    setError('')
    try {
      await api.post(`/courses/${courseId}/topics/bulk`, {
        source: 'MATERIAL',
        topics: map.newTopics.map(({ name, description }) => ({
          name: name.slice(0, 200),
          ...(description && { description }),
        })),
      })
      onDone(true)
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }
  return (
    <Card tint>
      <T kind="strong">{map.fileName} is ready</T>
      <T kind="small" tone="muted">
        {covered
          ? `It covers ${covered} of your topics: ${map.covered.map((t) => t.name).join(', ')}.`
          : 'It didn’t match any of your topics closely.'}
      </T>
      {map.newTopics.length > 0 && (
        <T kind="small">
          Also in this file, but not in your topics: {map.newTopics.map((t) => t.name).join(', ')}.
        </T>
      )}
      {!!error && <Notice>{error}</Notice>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        {map.newTopics.length > 0 && (
          <Button
            label={map.newTopics.length === 1 ? 'Add this topic' : 'Add these topics'}
            style={{ flexGrow: 1 }}
            busy={busy}
            onPress={() => void add()}
          />
        )}
        <Button
          label={map.newTopics.length ? 'Not now' : 'OK'}
          kind="quiet"
          disabled={busy}
          onPress={() => onDone(false)}
        />
      </View>
    </Card>
  )
}
