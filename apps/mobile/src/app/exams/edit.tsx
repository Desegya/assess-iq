import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Button, Choice, Field, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { useColors } from '@/lib/theme'
import type { ExamFamily, ExamGoal } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

// The same shortcuts the website offers. Any other subject can be typed in.
const SUBJECTS = [
  'English Language',
  'Mathematics',
  'Biology',
  'Chemistry',
  'Physics',
  'Literature in English',
  'Government',
  'Economics',
  'Commerce',
  'Financial Accounting',
  'Geography',
  'History',
  'Christian Religious Studies',
  'Islamic Studies',
  'Agricultural Science',
  'Civic Education',
  'Further Mathematics',
  'French',
  'Yoruba',
  'Igbo',
  'Hausa',
]
const ENGLISH = SUBJECTS[0]!

export default function EditExam() {
  const { goal: id } = useLocalSearchParams<{ goal?: string }>()
  const goals = useLoad<ExamGoal[]>('/exam-preparation/goals')
  if (goals.error && !goals.data)
    return (
      <Screen>
        <Notice retry={() => void goals.reload()}>{goals.error}</Notice>
      </Screen>
    )
  if (!goals.data)
    return (
      <Screen>
        <Loading />
      </Screen>
    )
  return <ExamForm goals={goals.data} goal={goals.data.find((g) => g.id === id)} />
}

function ExamForm({ goals, goal }: { goals: ExamGoal[]; goal?: ExamGoal }) {
  const c = useColors()
  const thisYear = new Date().getFullYear()
  const [exam, setExam] = useState<ExamFamily>(
    goal?.exam ?? (goals.some((g) => g.exam === 'JAMB') ? 'WAEC' : 'JAMB'),
  )
  const [year, setYear] = useState(goal?.year ?? thisYear + 1)
  // One exam and year is one goal. Choosing it again continues from the subjects it already has
  const saved = goal ?? goals.find((g) => g.exam === exam && g.year === year)
  const [series, setSeries] = useState(saved?.exam === 'WAEC' ? saved.series : 'SCHOOL')
  const [subjects, setSubjects] = useState(saved?.subjects.map((s) => s.name) ?? [ENGLISH])
  const [other, setOther] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const jamb = exam === 'JAMB'
  const full = jamb && subjects.length >= 4
  const extra = subjects.filter((s) => !SUBJECTS.includes(s))
  // JAMB needs English and three more; the server checks this again
  const ready = jamb ? subjects.length === 4 && subjects.includes(ENGLISH) : subjects.length > 0

  function choose(nextExam: ExamFamily, nextYear: number) {
    setExam(nextExam)
    setYear(nextYear)
    const found = goals.find((g) => g.exam === nextExam && g.year === nextYear)
    if (found) {
      setSubjects(found.subjects.map((s) => s.name))
      if (nextExam === 'WAEC') setSeries(found.series)
    } else if (nextExam !== exam || saved) setSubjects([ENGLISH])
  }
  const toggle = (name: string) =>
    setSubjects((all) => (all.includes(name) ? all.filter((s) => s !== name) : [...all, name]))
  function addOther() {
    const name = other.trim().replace(/\s+/g, ' ')
    const known = SUBJECTS.find((s) => s.toLowerCase() === name.toLowerCase()) ?? name
    if (!subjects.some((s) => s.toLowerCase() === name.toLowerCase()))
      setSubjects((all) => [...all, known])
    setOther('')
  }
  async function save() {
    setBusy(true)
    setError('')
    try {
      await api.put('/exam-preparation/goals', {
        exam,
        year,
        subjects,
        series: jamb ? 'GENERAL' : series,
      })
      router.back()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Screen
      footer={
        <>
          {!!error && <Notice>{error}</Notice>}
          <Button
            label={
              jamb && !ready ? `Pick ${Math.max(1, 4 - subjects.length)} more` : 'Save my subjects'
            }
            disabled={!ready}
            busy={busy}
            onPress={() => void save()}
          />
        </>
      }
    >
      {goal ? (
        <T kind="title">
          {goal.exam} {goal.year}
        </T>
      ) : (
        <>
          <Choice
            label="Exam"
            value={exam}
            onChange={(next) => choose(next, year)}
            options={[
              { value: 'JAMB', label: 'JAMB' },
              { value: 'WAEC', label: 'WAEC' },
            ]}
          />
          <Choice
            label="Year"
            value={year}
            onChange={(next) => choose(exam, next)}
            options={[thisYear, thisYear + 1, thisYear + 2].map((value) => ({
              value,
              label: String(value),
            }))}
          />
        </>
      )}
      {!jamb && (
        <Choice
          label="How are you writing it?"
          value={series}
          onChange={setSeries}
          options={[
            { value: 'SCHOOL', label: 'Through my school' },
            { value: 'PRIVATE_FIRST', label: 'Private, first series' },
            { value: 'PRIVATE_SECOND', label: 'Private, second series' },
          ]}
        />
      )}
      {!goal && saved && (
        <Notice tone="warn">
          You already have {exam} {year}. These are its subjects, and you can change them here.
        </Notice>
      )}
      <View style={{ gap: 8 }}>
        <T kind="label">Subjects</T>
        <T kind="small" tone="muted">
          {jamb
            ? `English and three others. Check that they match the course you want to study.${full ? ' To swap one, tap it to remove it first.' : ''}`
            : 'Pick every subject you’re writing.'}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[...SUBJECTS, ...extra].map((name) => {
            const on = subjects.includes(name)
            const fixed = jamb && name === ENGLISH && on
            const off = fixed || (full && !on)
            return (
              <Pressable
                key={name}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: off }}
                disabled={off}
                onPress={() => toggle(name)}
                style={{
                  minHeight: 44,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 14,
                  justifyContent: 'center',
                  backgroundColor: on ? c.button : c.surface,
                  borderColor: on ? c.button : c.lineStrong,
                  opacity: full && !on ? 0.45 : 1,
                }}
              >
                <T kind="label" tone={on ? 'onButton' : 'ink'}>
                  {jamb && name === ENGLISH ? 'Use of English' : name}
                </T>
              </Pressable>
            )
          })}
        </View>
      </View>
      {!full && (
        <>
          <Field
            label="Another subject"
            value={other}
            onChangeText={setOther}
            autoCapitalize="words"
            maxLength={100}
            returnKeyType="done"
            onSubmitEditing={() => other.trim().length > 1 && addOther()}
          />
          {other.trim().length > 1 && (
            <Button label={`Add ${other.trim()}`} icon="add" kind="secondary" onPress={addOther} />
          )}
        </>
      )}
    </Screen>
  )
}
