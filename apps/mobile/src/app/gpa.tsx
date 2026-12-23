import { useState } from 'react'
import { Alert, View } from 'react-native'
import { Bar, Button, Card, Choice, Field, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import { average, degreeClass, GRADES, type Scale } from '@/lib/grades'
import { useOffline } from '@/lib/offline'
import type { GradeEntry, Semester } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

const SEMESTERS = [
  { value: 'FIRST' as const, label: 'First semester' },
  { value: 'SECOND' as const, label: 'Second semester' },
]
const options = <V extends string | number>(values: V[]) =>
  values.map((value) => ({ value, label: String(value) }))

export default function Gpa() {
  const { offline } = useOffline()
  const { data, error, reload, refresh, refreshing, setData } = useLoad<GradeEntry[]>('/gpa')
  const [pickedScale, setScale] = useState<Scale | null>(null)
  const [adding, setAdding] = useState(false)
  const [failed, setFailed] = useState('')
  const last = data?.at(-1)
  const scale = pickedScale ?? last?.scale ?? 'FIVE'
  const entries = data?.filter((e) => e.scale === scale) ?? []
  const others = (data?.length ?? 0) - entries.length
  const top = scale === 'FIVE' ? 5 : 4
  const cgpa = average(entries)
  const terms = [...new Set(entries.map((e) => `${e.level}-${e.semester}`))]

  const remove = (entry: GradeEntry) =>
    Alert.alert(`Remove ${entry.courseTitle}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          setFailed('')
          api.del(`/gpa/${entry.id}`).then(
            () => setData((data ?? []).filter((e) => e.id !== entry.id)),
            (err) => setFailed(messageOf(err)),
          )
        },
      },
    ])

  return (
    <Screen refresh={() => void refresh()} refreshing={refreshing}>
      {(error || !!failed) && (
        <Notice retry={error ? () => void reload() : undefined}>{failed || error}</Notice>
      )}
      {!data && !error && <Loading />}
      {data && (
        <>
          <Choice
            label="Your school’s scale"
            value={scale}
            options={[
              { value: 'FIVE', label: '5.0' },
              { value: 'FOUR', label: '4.0' },
            ]}
            onChange={setScale}
          />
          {entries.length > 0 && (
            <Card tint>
              <T kind="label" tone="muted">
                CGPA
              </T>
              <T kind="display" tone="accent" style={{ fontSize: 56, lineHeight: 62 }}>
                {cgpa.toFixed(2)}
              </T>
              <Bar percent={(cgpa / top) * 100} />
              <T kind="small" tone="muted">
                {scale === 'FIVE' ? `${degreeClass(cgpa)} · out of 5.0` : 'Out of 4.0'}
                {others > 0 ? ` · ${others} on the other scale not counted` : ''}
              </T>
            </Card>
          )}
          {!entries.length && (
            <T tone="muted">Add the courses you’ve finished, and we’ll work out your GPA.</T>
          )}
          {adding ? (
            <AddGrade
              scale={scale}
              level={last?.level ?? 100}
              semester={last?.semester ?? 'FIRST'}
              onAdded={(entry) => setData([...data, entry])}
              onClose={() => setAdding(false)}
            />
          ) : offline ? (
            <T kind="small" tone="muted">
              Connect to the internet to add or remove grades.
            </T>
          ) : (
            <Button label="Add a grade" icon="add" onPress={() => setAdding(true)} />
          )}
          {terms.map((term) => {
            const list = entries.filter((e) => `${e.level}-${e.semester}` === term)
            return (
              <Card key={term}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <T kind="strong" style={{ flex: 1 }}>
                    {list[0]!.level} level,{' '}
                    {list[0]!.semester === 'FIRST' ? 'first semester' : 'second semester'}
                  </T>
                  <T kind="strong" tone="accent">
                    {average(list).toFixed(2)}
                  </T>
                </View>
                {list.map((entry) => (
                  <View
                    key={entry.id}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                  >
                    <View style={{ flex: 1 }}>
                      <T>{entry.courseTitle}</T>
                      <T kind="small" tone="muted">
                        {entry.creditUnits} unit{entry.creditUnits === 1 ? '' : 's'}
                      </T>
                    </View>
                    <T kind="heading">{entry.grade}</T>
                    <Button
                      label="Remove"
                      accessibilityLabel={`Remove ${entry.courseTitle}`}
                      kind="quiet"
                      disabled={offline}
                      onPress={() => remove(entry)}
                    />
                  </View>
                ))}
              </Card>
            )
          })}
        </>
      )}
    </Screen>
  )
}

function AddGrade({
  scale,
  level: firstLevel,
  semester: firstSemester,
  onAdded,
  onClose,
}: {
  scale: Scale
  level: number
  semester: Semester
  onAdded: (entry: GradeEntry) => void
  onClose: () => void
}) {
  const [level, setLevel] = useState(firstLevel)
  const [semester, setSemester] = useState(firstSemester)
  const [courseTitle, setTitle] = useState('')
  const [creditUnits, setUnits] = useState(3)
  const [picked, setGrade] = useState('A')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const grade = GRADES[scale].includes(picked) ? picked : 'A'

  async function add() {
    setBusy(true)
    setError('')
    try {
      onAdded(
        await api.post<GradeEntry>('/gpa', {
          level,
          semester,
          courseTitle: courseTitle.trim(),
          creditUnits,
          grade,
          scale,
        }),
      )
      setTitle('') // stays open, since grades usually come several at a time
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card style={{ gap: 14 }}>
      <Field
        label="Course"
        value={courseTitle}
        onChangeText={setTitle}
        maxLength={120}
        placeholder="BCH 201 General Biochemistry"
      />
      <Choice label="Grade" value={grade} options={options(GRADES[scale])} onChange={setGrade} />
      <Choice
        label="Credit units"
        value={creditUnits}
        options={options([1, 2, 3, 4, 5, 6, 8, 12])}
        onChange={setUnits}
      />
      <Choice
        label="Level"
        value={level}
        options={options([100, 200, 300, 400, 500, 600])}
        onChange={setLevel}
      />
      <Choice label="Semester" value={semester} options={SEMESTERS} onChange={setSemester} />
      {!!error && <Notice>{error}</Notice>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button
          label="Add"
          style={{ flex: 1 }}
          busy={busy}
          disabled={!courseTitle.trim()}
          onPress={() => void add()}
        />
        <Button label="Done" kind="quiet" disabled={busy} onPress={onClose} />
      </View>
    </Card>
  )
}
