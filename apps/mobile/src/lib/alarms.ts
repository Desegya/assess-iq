/**
 * Waiting that still works with the screen locked. Android stops ordinary timers once the app is out
 * of sight, but the audio player keeps reporting, so its reports are used as the clock as well.
 */
export class Alarms {
  private readonly pending = new Set<{ at: number; ring: () => void }>()
  private readonly now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  wait(ms: number) {
    return new Promise<void>((resolve) => {
      const alarm = {
        at: this.now() + ms,
        ring: () => {
          clearTimeout(timer)
          this.pending.delete(alarm)
          resolve()
        },
      }
      const timer = setTimeout(alarm.ring, ms)
      this.pending.add(alarm)
    })
  }

  /** Rings everything that is due. */
  tick() {
    const now = this.now()
    for (const alarm of [...this.pending]) if (alarm.at <= now) alarm.ring()
  }
}
