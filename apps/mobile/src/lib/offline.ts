import { useSyncExternalStore } from 'react'
import { randomUUID } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import { Offline, type Disk } from './offline-core'

interface State {
  offline: boolean
  /** Finished work the server has not confirmed yet. */
  pending: number
  /** Lessons fetched so far, for courses being saved right now. */
  saving: Record<string, { done: number; total: number }>
  /** Changes whenever a saved course does, so screens redraw. */
  version: number
}
let state: State = { offline: false, pending: 0, saving: {}, version: 0 }
const listeners = new Set<() => void>()
export function setOffline(change: Partial<State> = {}) {
  const next = {
    ...state,
    pending: box?.queue.length ?? 0,
    version: state.version + ('offline' in change ? 0 : 1),
    ...change,
  }
  if (
    next.offline === state.offline &&
    next.pending === state.pending &&
    next.version === state.version
  )
    return
  state = next
  listeners.forEach((listener) => listener())
}
export const offlineState = () => state
export const useOffline = () =>
  useSyncExternalStore((listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }, offlineState)

/** The signed-in student's saved study. Each account has its own folder, so none sees another's. */
export let box: Offline | null = null
let folder: Directory | null = null

function diskIn(dir: Directory): Disk {
  return {
    read(name) {
      const file = new File(dir, name)
      return file.exists ? file.textSync() : null
    },
    write(name, text) {
      // Written beside the old file, then moved over it: a dead battery leaves one or the other
      const draft = new File(dir, `${name}.new`)
      draft.writeSync(text)
      draft.moveSync(new File(dir, name), { overwrite: true })
    },
    remove(name) {
      const file = new File(dir, name)
      if (file.exists) file.delete()
    },
  }
}

export function openBox(userId: string) {
  folder = new Directory(Paths.document, 'offline', userId)
  folder.create({ intermediates: true, idempotent: true })
  box = new Offline(diskIn(folder), () => randomUUID())
  setOffline({ offline: false, saving: {}, version: state.version + 1 })
}
/** Nigerian-voice audio for one part of a saved lesson, or where it would go. */
export const audioFile = (lessonId: string, blockId: string) =>
  folder && new File(folder, `audio-${lessonId}-${blockId}.mp3`)
/** Removes audio whose lesson is no longer on this phone. */
export function tidyAudio() {
  if (!folder?.exists) return
  for (const item of folder.list()) {
    const lessonId = /^audio-([^-]+)-/.exec(item.name)?.[1]
    if (lessonId && !box?.topicOf(lessonId)) item.delete()
  }
}

/** Small notes kept with this student's saved study, so signing out clears them too. */
export const jotter = {
  getItem: (key: string) => (folder ? diskIn(folder).read(jotFile(key)) : null),
  setItem: (key: string, text: string) => {
    if (folder) diskIn(folder).write(jotFile(key), text)
  },
  removeItem: (key: string) => {
    if (folder) diskIn(folder).remove(jotFile(key))
  },
}
const jotFile = (key: string) => `jot-${encodeURIComponent(key)}.json`

/** Closing keeps the files, for a session that ended by itself. Wiping is for signing out. */
export function closeBox(wipe: boolean) {
  if (wipe && folder?.exists) folder.delete()
  box = null
  folder = null
  setOffline({ offline: false, saving: {}, version: state.version + 1 })
}
