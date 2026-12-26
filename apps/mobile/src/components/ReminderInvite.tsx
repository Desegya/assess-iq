import { useState } from 'react'
import { View } from 'react-native'
import { box } from '@/lib/offline'
import { reminderSetting, setReminder } from '@/lib/reminders'
import { PickDate } from './PickDate'
import { Button, Card, Notice, T } from './ui'

const ASKED = 'reminder-asked'
/**
 * Offers a daily reminder once, right after a student finishes something: phones only let an app ask
 * for permission properly one time, so it should be when the point of it is clear.
 */
export function ReminderInvite() {
  const [state, setState] = useState<'ask' | 'on' | 'refused' | 'hidden'>(() =>
    !box || reminderSetting().on || box.noted<boolean>(ASKED) ? 'hidden' : 'ask',
  )
  const [time, setTime] = useState(() => reminderSetting().time)
  const [busy, setBusy] = useState(false)

  async function accept() {
    setBusy(true)
    const allowed = await setReminder({ on: true, time }).catch(() => false)
    box?.note(ASKED, true)
    setBusy(false)
    setState(allowed ? 'on' : 'refused')
  }

  if (state === 'hidden') return null
  if (state === 'on')
    return (
      <Notice tone="good">
        {`Done. We’ll remind you at ${time}. You can change it on your account page.`}
      </Notice>
    )
  if (state === 'refused')
    return (
      <Notice tone="warn">
        Your device is blocking notifications. Allow them for NightKlass in its settings, then turn
        reminders on from your account page.
      </Notice>
    )
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 4 }}>
        <T kind="strong">Want a reminder tomorrow?</T>
        <T kind="small" tone="muted">
          We’ll tell you what’s due, and warn you before a streak ends. Never more than two a day.
        </T>
      </View>
      <PickDate label="Remind me at" mode="time" value={time} onChange={setTime} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button label="Remind me" busy={busy} style={{ flex: 1 }} onPress={() => void accept()} />
        <Button
          label="Not now"
          kind="quiet"
          disabled={busy}
          onPress={() => {
            box?.note(ASKED, true)
            setState('hidden')
          }}
        />
      </View>
    </Card>
  )
}
