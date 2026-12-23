import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router } from 'expo-router'
import { Button, Card, Field, Icon, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { parseCourse } from '@/lib/course-name'
import { useColors } from '@/lib/theme'
import type { Course, Profile, Semester } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

interface Suggestion {
  courseCode?: string
  title: string
  creditUnits?: number
  level: number | null
  semester: Semester | null
}

export default function NewCourse() {
  const c = useColors()
  const profile = useLoad<Profile>('/users/me/profile').data
  const [name, setName] = useState('')
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null)
  const [picked, setPicked] = useState<number[]>([])
  const [busy, setBusy] = useState<'add' | 'suggest' | 'many' | null>(null)
  const [error, setError] = useState('')
  const canSuggest = !!profile?.programme && !!profile.currentLevel

  async function run(kind: NonNullable<typeof busy>, work: () => Promise<void>) {
    setBusy(kind)
    setError('')
    try {
      await work()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(null)
    }
  }
  const add = () =>
    run('add', async () => {
      const course = await api.post<Course>('/courses', {
        ...parseCourse(name),
        ...(profile?.currentLevel && { level: profile.currentLevel }),
        ...(profile?.currentSemester && { semester: profile.currentSemester }),
      })
      router.dismissTo('/courses')
      router.push({ pathname: '/courses/[id]', params: { id: course.id } })
    })
  const suggest = () =>
    run('suggest', async () => {
      const { courses } = await api.post<{ courses: Suggestion[] }>('/study/course-suggestions')
      setSuggestions(courses)
      setPicked([])
      if (!courses.length)
        throw new Error('No suggestions this time. Type the course name instead.')
    })
  const addPicked = () =>
    run('many', async () => {
      const waiting = [...picked]
      // One at a time: if a later one fails, those already added are not added twice on retry
      while (waiting.length) {
        const s = suggestions![waiting[0]!]!
        await api.post('/courses', {
          title: s.title,
          ...(s.courseCode && { courseCode: s.courseCode }),
          ...(s.creditUnits !== undefined && { creditUnits: s.creditUnits }),
          ...(s.level && { level: s.level }),
          ...(s.semester && { semester: s.semester }),
        })
        waiting.shift()
        setPicked([...waiting])
      }
      router.dismissTo('/courses')
    })

  return (
    <Screen
      footer={
        suggestions?.length ? (
          <Button
            label={
              picked.length
                ? `Add ${picked.length} course${picked.length === 1 ? '' : 's'}`
                : 'Choose your courses'
            }
            disabled={!picked.length}
            busy={busy === 'many'}
            onPress={() => void addPicked()}
          />
        ) : undefined
      }
    >
      {!!error && <Notice>{error}</Notice>}
      {!suggestions?.length && (
        <>
          <Field
            label="Course name or code"
            placeholder="e.g. BIO 223 Biostatistics"
            hint="No notes or syllabus needed."
            value={name}
            onChangeText={setName}
            autoCorrect={false}
            maxLength={100}
            returnKeyType="done"
          />
          <Button
            label="Add course"
            onPress={() => void add()}
            disabled={name.trim().length < 2}
            busy={busy === 'add'}
          />
          <Card tint style={{ marginTop: 12 }}>
            <T kind="strong">Not sure what to add?</T>
            <T kind="small" tone="muted">
              {canSuggest
                ? `See courses usually taken in ${profile.currentLevel} level ${profile.programme}.`
                : 'Tell us your programme and we’ll suggest the usual courses.'}
            </T>
            <Button
              label={canSuggest ? 'Suggest my courses' : 'Add my programme'}
              kind="secondary"
              icon="sparkles-outline"
              busy={busy === 'suggest'}
              onPress={() => (canSuggest ? void suggest() : router.push('/profile'))}
            />
          </Card>
        </>
      )}
      {!!suggestions?.length && (
        <>
          <T tone="muted">
            Tick the ones you’re taking. Check them against your department’s list.
          </T>
          {suggestions.map((s, i) => {
            const on = picked.includes(i)
            return (
              <Pressable
                key={`${s.courseCode}-${s.title}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                disabled={!!busy}
                onPress={() => setPicked(on ? picked.filter((p) => p !== i) : [...picked, i])}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                  padding: 16,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: on ? c.accent : c.line,
                  backgroundColor: on ? c.tint : c.surface,
                }}
              >
                <Icon name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} />
                <View style={{ flex: 1 }}>
                  {s.courseCode && (
                    <T kind="label" tone="accent">
                      {s.courseCode}
                    </T>
                  )}
                  <T kind="strong">{s.title}</T>
                </View>
              </Pressable>
            )
          })}
          <Button label="Type a course instead" kind="quiet" onPress={() => setSuggestions(null)} />
        </>
      )}
    </Screen>
  )
}
