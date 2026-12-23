const DAY = 86_400_000

/** Calendar days are handled as YYYY-MM-DD keys in UTC so they never shift with the device timezone. */
const toDate = (key: string) => new Date(`${key}T00:00:00Z`)
const toKey = (date: Date) => date.toISOString().slice(0, 10)

export const addDays = (key: string, days: number) => toKey(new Date(+toDate(key) + days * DAY))

/** The Monday-to-Sunday week containing a day. */
export function weekOf(key: string): string[] {
  const monday = addDays(key, -((toDate(key).getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index))
}

export const formatDay = (key: string, options: Intl.DateTimeFormatOptions) =>
  toDate(key).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' })

export function relativeDay(key: string, today: string) {
  if (key === today) return 'Today'
  if (key === addDays(today, 1)) return 'Tomorrow'
  if (key === addDays(today, -1)) return 'Yesterday'
  return formatDay(key, { weekday: 'long', day: 'numeric', month: 'short' })
}

export function formatMinutes(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest} min`
  return rest ? `${hours}h ${rest}m` : `${hours}h`
}
