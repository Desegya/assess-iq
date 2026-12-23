import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { box } from './offline'

export interface Reminder {
  on: boolean
  /** HH:MM on the phone's own clock. */
  time: string
}
const DAYS_AHEAD = 14
export const reminderSetting = (): Reminder =>
  box?.noted<Reminder>('reminder') ?? { on: false, time: '19:00' }

/** Asks the phone for permission when turning on. False if the student said no. */
export async function setReminder(reminder: Reminder) {
  if (reminder.on && !(await Notifications.requestPermissionsAsync()).granted) return false
  box?.note('reminder', reminder)
  await planReminders()
  return true
}

let planning: Promise<void> = Promise.resolve()
/**
 * Writes the next two weeks of reminders. A repeating one could not say what is due each day, so
 * these are replaced whenever the app opens or work is finished.
 */
export function planReminders() {
  planning = planning.then(plan).catch(() => undefined)
  return planning
}
async function plan() {
  await Notifications.cancelAllScheduledNotificationsAsync()
  const mine = box
  const { on, time } = reminderSetting()
  if (!mine || !on) return
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('study', {
      name: 'Study reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    })
  const [hour, minute] = time.split(':').map(Number)
  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const at = new Date()
    at.setDate(at.getDate() + ahead)
    at.setHours(hour!, minute!, 0, 0)
    const body = at > new Date() ? mine.reminder(at) : null
    if (!body) continue
    await Notifications.scheduleNotificationAsync({
      content: { title: 'Time to study', body },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: 'study',
      },
    })
  }
}
