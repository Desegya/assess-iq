import { useState } from 'react'
import { Alert, Pressable, View } from 'react-native'
import { Button, Card, Field, Icon, Notice, T } from '@/components/ui'
import { needAi } from '@/lib/ai-permission'
import { api, messageOf } from '@/lib/api'
import { useColors } from '@/lib/theme'
import type { TopicSource } from '@/lib/types'
import { fileForm, pickNotes, pickPhoto, sendNote } from '@/lib/upload'

interface Proposal {
  name: string
  description?: string
  subtopics?: string[]
}

export function AddTopics({
  courseId,
  first,
  onAdded,
  onCancel,
}: {
  courseId: string
  first: boolean
  onAdded: () => void
  onCancel: () => void
}) {
  const c = useColors()
  const [way, setWay] = useState<'choose' | 'paste'>('choose')
  const [text, setText] = useState('')
  const [proposed, setProposed] = useState<{
    source: TopicSource
    topics: Proposal[]
    rough: boolean
  } | null>(null)
  const [skipped, setSkipped] = useState<number[]>([])
  const [doing, setDoing] = useState<'suggest' | 'photo' | 'file' | 'save' | null>(null)
  const busy = doing !== null
  const [error, setError] = useState('')
  const kept = proposed?.topics.filter((_, i) => !skipped.includes(i)) ?? []

  async function run(what: NonNullable<typeof doing>, work: () => Promise<void>) {
    setDoing(what)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setDoing(null)
    }
  }
  const find = async (path: string, body: unknown, source: TopicSource) => {
    const { proposals, source: from } = await api.post<{ source: string; proposals: Proposal[] }>(
      `/study/courses/${courseId}/${path}`,
      body,
    )
    if (!proposals.length)
      throw new Error('No topics found. Try again, or paste more of the outline.')
    setSkipped([])
    setProposed({ source, topics: proposals.slice(0, 40), rough: from === 'fallback' })
  }
  const propose = (path: string, body: unknown, source: TopicSource) =>
    run('suggest', () => find(path, body, source))
  const fromPhoto = (from: 'camera' | 'library') =>
    run('photo', async () => {
      await needAi()
      const photo = await pickPhoto(from)
      if (photo) await find('outline/photo', await fileForm(photo), 'OUTLINE')
    })
  const askPhoto = () =>
    Alert.alert('Photo of your outline', 'Get the whole page in, in good light.', [
      { text: 'Take a photo', onPress: () => void fromPhoto('camera') },
      { text: 'Choose a photo', onPress: () => void fromPhoto('library') },
      { text: 'Cancel', style: 'cancel' },
    ])
  const fromFile = () =>
    run('file', async () => {
      await needAi()
      const [file] = await pickNotes(false)
      if (!file) return
      const doc = await sendNote(courseId, file)
      await find(`outline/document/${doc.id}`, {}, 'OUTLINE')
    })
  const save = () =>
    run('save', async () => {
      await api.post(`/courses/${courseId}/topics/bulk`, {
        source: proposed!.source,
        topics: kept.map((t) => ({
          name: t.name.slice(0, 200),
          ...(t.description && { description: t.description }),
          ...(t.subtopics?.length && {
            subtopics: t.subtopics.slice(0, 20).map((name) => ({ name: name.slice(0, 200) })),
          }),
        })),
      })
      onAdded()
    })

  if (proposed)
    return (
      <Card style={{ gap: 12 }}>
        <T kind="heading">Look right?</T>
        <T kind="small" tone="muted">
          Tap a topic to leave it out.
        </T>
        {proposed.rough && (
          <Notice tone="warn">
            AI couldn’t read this outline just now, so we split it roughly. Start again for a better
            list.
          </Notice>
        )}
        {proposed.topics.map((topic, i) => {
          const on = !skipped.includes(i)
          return (
            <Pressable
              key={i}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              onPress={() => setSkipped(on ? [...skipped, i] : skipped.filter((s) => s !== i))}
              style={{ flexDirection: 'row', gap: 12, paddingVertical: 8, opacity: on ? 1 : 0.5 }}
            >
              <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} />
              <View style={{ flex: 1 }}>
                <T kind="strong">{topic.name}</T>
                {!!topic.subtopics?.length && (
                  <T kind="small" tone="muted">
                    {topic.subtopics.join(' · ')}
                  </T>
                )}
              </View>
            </Pressable>
          )
        })}
        {!!error && <Notice>{error}</Notice>}
        <Button
          label={`Add ${kept.length} topic${kept.length === 1 ? '' : 's'}`}
          disabled={!kept.length}
          busy={busy}
          onPress={() => void save()}
        />
        <Button
          label="Start again"
          kind="quiet"
          disabled={busy}
          onPress={() => setProposed(null)}
        />
      </Card>
    )

  return (
    <Card tint style={{ gap: 12 }}>
      <T kind={first ? 'title' : 'heading'}>
        {first ? 'What does this course cover?' : 'Add topics'}
      </T>
      {!!error && <Notice>{error}</Notice>}
      {way === 'choose' ? (
        <>
          <T kind="small" tone="muted">
            Use your lecturer’s outline if you have it. If not, we’ll suggest the usual topics.
          </T>
          <Button
            label="Paste my outline"
            icon="clipboard-outline"
            disabled={busy}
            onPress={() => setWay('paste')}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <Button
              label={doing === 'photo' ? 'Reading…' : 'Photo'}
              accessibilityLabel="Use a photo of my outline"
              icon="camera-outline"
              kind="secondary"
              style={{ flexGrow: 1 }}
              busy={doing === 'photo'}
              disabled={busy}
              onPress={askPhoto}
            />
            <Button
              label={doing === 'file' ? 'Reading…' : 'File'}
              accessibilityLabel="Use a file of my outline"
              icon="document-outline"
              kind="secondary"
              style={{ flexGrow: 1 }}
              busy={doing === 'file'}
              disabled={busy}
              onPress={() => void fromFile()}
            />
          </View>
          <Button
            label={doing === 'suggest' ? 'Working out the topics…' : 'Suggest topics for me'}
            icon="sparkles-outline"
            kind="secondary"
            busy={doing === 'suggest'}
            disabled={busy}
            onPress={() => void propose('topics/suggest', {}, 'AI_SUGGESTED')}
          />
        </>
      ) : (
        <>
          <Field
            label="Course outline"
            value={text}
            onChangeText={setText}
            multiline
            maxLength={30000}
            placeholder={'Week 1: Introduction…\nWeek 2: …'}
            style={{ backgroundColor: c.surface, maxHeight: 260 }}
          />
          <Button
            label="Find the topics"
            disabled={text.trim().length < 20}
            busy={busy}
            onPress={() => void propose('outline/text', { text: text.trim() }, 'OUTLINE')}
          />
          <Button label="Back" kind="quiet" disabled={busy} onPress={() => setWay('choose')} />
        </>
      )}
      {!first && way === 'choose' && (
        <Button label="Cancel" kind="quiet" disabled={busy} onPress={onCancel} />
      )}
    </Card>
  )
}
