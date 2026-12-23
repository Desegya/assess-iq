import { useState } from 'react'
import { router } from 'expo-router'
import { Button, Choice, Field, Loading, Notice, Screen, T } from '@/components/ui'
import { api, messageOf } from '@/lib/api'
import type { Profile, Semester } from '@/lib/types'
import { useLoad } from '@/lib/use-load'

export default function ProfileScreen() {
  const { data, error, reload } = useLoad<Profile>('/users/me/profile')
  if (error && !data)
    return (
      <Screen>
        <Notice retry={() => void reload()}>{error}</Notice>
      </Screen>
    )
  if (!data)
    return (
      <Screen>
        <Loading />
      </Screen>
    )
  return <ProfileForm profile={data} />
}

function ProfileForm({ profile }: { profile: Profile }) {
  const [exam, setExam] = useState(profile.studyPathway === 'EXAM_PREPARATION')
  const [stage, setStage] = useState(profile.secondaryStage)
  const [type, setType] = useState(
    profile.institutionType && profile.institutionType !== 'SECONDARY_SCHOOL'
      ? profile.institutionType
      : 'UNIVERSITY',
  )
  const [institution, setInstitution] = useState(profile.institution ?? '')
  const [programme, setProgramme] = useState(profile.programme ?? '')
  const [level, setLevel] = useState(profile.currentLevel)
  const [semester, setSemester] = useState<Semester | null>(profile.currentSemester)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const ready = exam ? !!stage : programme.trim().length >= 2 && !!level && !!semester

  async function save() {
    setBusy(true)
    setError('')
    try {
      await api.patch('/users/me/profile', {
        country: profile.country ?? 'Nigeria',
        ...(institution.trim() && { institution: institution.trim() }),
        ...(exam
          ? {
              studyPathway: 'EXAM_PREPARATION',
              secondaryStage: stage,
              institutionType: 'SECONDARY_SCHOOL',
            }
          : {
              studyPathway: 'TERTIARY',
              institutionType: type,
              programme: programme.trim(),
              currentLevel: level,
              currentSemester: semester,
              // Details only the website edits are sent back unchanged
              ...(profile.faculty && { faculty: profile.faculty }),
              ...(profile.academicSession && { academicSession: profile.academicSession }),
              ...(profile.graduationYear && { graduationYear: profile.graduationYear }),
            }),
      })
      router.back()
    } catch (err) {
      setError(messageOf(err))
      setBusy(false)
    }
  }

  return (
    <Screen>
      <T kind="title">What are you studying?</T>
      {exam ? (
        <Choice
          label="Where are you now?"
          value={stage}
          onChange={setStage}
          options={[
            { value: 'SS1', label: 'SS1' },
            { value: 'SS2', label: 'SS2' },
            { value: 'SS3', label: 'SS3' },
            { value: 'SCHOOL_LEAVER', label: 'Finished school' },
          ]}
        />
      ) : (
        <>
          <Field
            label="Programme"
            value={programme}
            onChangeText={setProgramme}
            placeholder="e.g. Biochemistry"
            autoCapitalize="words"
            maxLength={120}
          />
          <Choice
            label="Level"
            value={level}
            onChange={setLevel}
            options={[100, 200, 300, 400, 500, 600].map((value) => ({
              value,
              label: String(value),
            }))}
          />
          <Choice
            label="Semester"
            value={semester}
            onChange={setSemester}
            options={[
              { value: 'FIRST', label: 'First' },
              { value: 'SECOND', label: 'Second' },
            ]}
          />
          <Choice
            label="School type"
            value={type}
            onChange={setType}
            options={[
              { value: 'UNIVERSITY', label: 'University' },
              { value: 'POLYTECHNIC', label: 'Polytechnic' },
              { value: 'COLLEGE_OF_EDUCATION', label: 'College of education' },
              { value: 'OTHER', label: 'Other' },
            ]}
          />
        </>
      )}
      <Field
        label="School (optional)"
        value={institution}
        onChangeText={setInstitution}
        autoCapitalize="words"
        maxLength={120}
      />
      {!!error && <Notice>{error}</Notice>}
      <Button label="Save" onPress={() => void save()} disabled={!ready} busy={busy} />
      <Button
        label={exam ? 'I’m in a university or polytechnic' : 'Preparing for WAEC or JAMB instead?'}
        kind="quiet"
        onPress={() => setExam(!exam)}
      />
    </Screen>
  )
}
