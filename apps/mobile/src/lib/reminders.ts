import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { api } from './api'
import { box } from './offline'
import { planPath } from './offline-core'
import { planNotes, type Destination } from './reminder-plan'
import type { ExamGoal, Profile, Timetable } from './types'

export interface Reminder {
  on: boolean
  /** HH:MM on the phone's own clock. */
  time: string
}
export const reminderSetting = (): Reminder =>
  box?.noted<Reminder>('reminder') ?? { on: false, time: '19:00' }

/** Asks the phone for permission when turning on. False if the student said no. */
export async function setReminder(reminder: Reminder) {
  if (reminder.on && !(await Notifications.requestPermissionsAsync()).granted) return false
  box?.note('reminder', reminder)
  await planReminders()
  if (reminder.on) void refreshReminders(true)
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
  const { on, time } = reminderSetting()
  if (!box || !on) return
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('study', {
      name: 'Study reminders',
      importance: Notifications.AndroidImportance.DEFAULT,
    })
  for (const { at, title, body, to } of planNotes(box.reminderFacts(), time, new Date()))
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: { to } },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: at,
        channelId: 'study',
      },
    })
}

const FRESH_MS = 10 * 60_000
let asked = { by: box, at: 0 }
/** Asks the server for what reminders need, then writes them again. Uses saved answers offline. */
export async function refreshReminders(now = false) {
  await planReminders()
  const mine = box
  if (!mine || !reminderSetting().on) return
  if (!now && asked.by === mine && Date.now() - asked.at < FRESH_MS) return
  asked = { by: mine, at: Date.now() }
  // Every answer is remembered on the phone, which is where the facts are read from
  const quiet = <T>(path: string) => api.get<T>(path).catch(() => null)
  const [timetable, profile] = await Promise.all([
    quiet<Timetable>('/study/timetables/current'),
    quiet<Profile>('/users/me/profile'),
    quiet('/study/progress'),
    quiet('/study/flashcards/due'),
    quiet('/courses'),
  ])
  await Promise.all((timetable?.courses ?? []).map(({ id }) => quiet(planPath(id))))
  if (profile?.studyPathway === 'EXAM_PREPARATION') {
    const goals = (await quiet<ExamGoal[]>('/exam-preparation/goals')) ?? []
    await Promise.all(goals.map(({ id }) => quiet(`/exam-preparation/goals/${id}/calendar`)))
  }
  if (mine === box) await planReminders()
}

const DESTINATIONS: Destination[] = ['/today', '/cards', '/courses']
/** The screen a tapped reminder is about. */
export function destinationOf(response: Notifications.NotificationResponse | null | undefined) {
  const to = response?.notification.request.content.data?.to
  return DESTINATIONS.find((d) => d === to) ?? '/today'
}
