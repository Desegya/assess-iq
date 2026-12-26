import { useSyncExternalStore } from 'react'
import { ListeningPlayer } from './listening-core'
import { LockScreen } from './lock-screen'
import { Narrator, WHOLE_LESSON } from './narrator'
import { box } from './offline'

/** A lesson being read aloud. It belongs to the app, so it carries on between screens. */
export const listening = new ListeningPlayer(
  (lessonId) => {
    const narrator = new Narrator(lessonId)
    return {
      get place() {
        return narrator.place
      },
      onWaiting: (tell) => void (narrator.onWaiting = tell),
      setRate: (rate) => narrator.setRate(rate),
      blocks: async () => (await narrator.script(WHOLE_LESSON))?.blocks ?? null,
      say: (index, from) => narrator.say(WHOLE_LESSON, index, '', from),
      hush: () => narrator.hush(),
    }
  },
  new LockScreen(),
  {
    read: (name) => box?.noted(name),
    write: (name, value) => box?.note(name, value),
  },
)

export const useListening = () => useSyncExternalStore(listening.watch, () => listening.now)

/** The lesson open on screen. It has the full controls, so the small player stays away from it. */
let shown: string | null = null
const watchers = new Set<() => void>()
export function showing(lessonId: string | null) {
  const tell = (id: string | null) => {
    shown = id
    for (const changed of watchers) changed()
  }
  tell(lessonId)
  return () => tell(null)
}
export const useShown = () =>
  useSyncExternalStore(
    (changed) => {
      watchers.add(changed)
      return () => void watchers.delete(changed)
    },
    () => shown,
  )
