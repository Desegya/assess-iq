import { useState } from 'react'
import { View } from 'react-native'
import { api, messageOf } from '@/lib/api'
import { Button, Choice, Field, Notice } from './ui'

const REASONS = [
  { value: 'WRONG_ANSWER', label: 'The answer is wrong' },
  { value: 'AMBIGUOUS', label: 'More than one is right' },
  { value: 'TYPO', label: 'Spelling or wording' },
  { value: 'OUT_OF_SYLLABUS', label: 'Not in my syllabus' },
  { value: 'MISSING_CONTEXT', label: 'Something is missing' },
  { value: 'OTHER', label: 'Something else' },
]

/** Sends a doubtful question to the teachers who look after the bank. */
export function ReportQuestion({
  questionId,
  attemptId,
}: {
  questionId: string
  attemptId?: string
}) {
  const [state, setState] = useState<'closed' | 'open' | 'busy' | 'sent'>('closed')
  const [reason, setReason] = useState(REASONS[0]!.value)
  const [details, setDetails] = useState('')
  const [error, setError] = useState('')
  async function send() {
    setState('busy')
    setError('')
    try {
      await api.post('/exam-preparation/question-reports', {
        questionId,
        attemptId,
        reason,
        details: details.trim(),
      })
      setState('sent')
    } catch (err) {
      setError(messageOf(err))
      setState('open')
    }
  }
  if (state === 'sent') return <Notice tone="good">Thank you. A teacher will check it.</Notice>
  if (state === 'closed')
    return (
      <Button
        label="Something wrong with this question?"
        kind="quiet"
        onPress={() => setState('open')}
      />
    )
  return (
    <View style={{ gap: 14 }}>
      <Choice label="What’s wrong?" value={reason} options={REASONS} onChange={setReason} />
      <Field
        label="Tell us more"
        value={details}
        onChangeText={setDetails}
        multiline
        maxLength={2000}
        style={{ minHeight: 80 }}
      />
      {!!error && <Notice>{error}</Notice>}
      <Button
        label="Send to a teacher"
        busy={state === 'busy'}
        disabled={details.trim().length < 5}
        onPress={() => void send()}
      />
    </View>
  )
}
