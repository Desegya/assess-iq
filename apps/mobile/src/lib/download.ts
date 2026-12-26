import { File, Paths } from 'expo-file-system'
import { api } from './api'
import { PREMIUM_EXTRAS } from './config'
import { audioFile, box, offlineState, setOffline, tidyAudio } from './offline'
import type { SavedLesson } from './offline-core'
import type { CourseContents, LessonResponse, LessonVisual, Speech } from './types'

const DAY_MS = 86_400_000

export interface SavedList {
  /** How many courses the student's plan allows. Null means no limit. */
  limit: number | null
  courses: { id: string; title: string; savedAt: string }[]
}

/** Takes a place on the student's plan and returns what there is to fetch. */
export const reserve = (courseId: string) => api.put<CourseContents>(`/offline/courses/${courseId}`)
export const release = (courseId: string) => api.del(`/offline/courses/${courseId}`)

/** Picture links expire, so the picture itself goes into the saved lesson. */
async function embed(visual: LessonVisual): Promise<LessonVisual> {
  if (!visual.url) return visual
  const reply = await fetch(visual.url)
  if (!reply.ok) return { ...visual, url: undefined } // gone for good; the words still teach
  const file = new File(Paths.cache, `picture-${Math.random().toString(36).slice(2)}`)
  try {
    file.writeSync(new Uint8Array(await reply.arrayBuffer()))
    const type = reply.headers.get('content-type')?.split(';')[0] || 'image/png'
    return { ...visual, url: `data:${type};base64,${await file.base64()}` }
  } finally {
    if (file.exists) file.delete()
  }
}

async function fetchLesson(topicId: string): Promise<SavedLesson> {
  const reply = await api.get<LessonResponse>(`/learning/topics/${topicId}/lesson`)
  if (!reply.lesson) return reply
  const { content, explainers } = reply.lesson
  const speech = await api.get<Speech>(`/learning/lessons/${reply.lesson.id}/speech`)
  return {
    ...reply,
    speech,
    lesson: {
      ...reply.lesson,
      content: { ...content, visuals: await each(content.visuals ?? []) },
      explainers: await each(explainers ?? []),
    },
  }
}
async function each(visuals: LessonVisual[]) {
  const done: LessonVisual[] = []
  for (const visual of visuals) done.push(await embed(visual))
  return done
}

/** Premium keeps the Nigerian voice too, for parts already voiced. Listening works without it. */
async function fetchAudio(lessonId: string, speech: Speech | undefined) {
  if (!PREMIUM_EXTRAS || !speech?.voice.premium) return 0
  let bytes = 0
  for (const blockId of speech.voice.readyBlocks) {
    const file = audioFile(lessonId, blockId)
    if (!file || file.exists) continue
    try {
      const clip = await api.get<{ status: string; url?: string }>(
        `/learning/lessons/${lessonId}/speech/${blockId}/audio`,
      )
      if (!clip.url) continue
      const reply = await fetch(clip.url)
      if (!reply.ok) continue
      const sound = new Uint8Array(await reply.arrayBuffer())
      file.writeSync(sound)
      bytes += sound.length
    } catch {
      return bytes // the phone's own voice reads what is missing
    }
  }
  return bytes
}

const running = new Map<string, Promise<void>>()
/** Fetches lessons this phone lacks, one at a time. Stopping halfway keeps what has arrived. */
export function download(contents: CourseContents): Promise<void> {
  const id = contents.course.id
  const existing = running.get(id)
  if (existing) return existing
  const mine = box
  const progress = (value: { done: number; total: number } | null) => {
    const { [id]: _, ...others } = offlineState().saving
    setOffline({
      saving: value ? { ...others, [id]: value } : others,
      version: offlineState().version + 1,
    })
  }
  const job = (async () => {
    if (!mine) return
    if (Paths.availableDiskSpace < contents.approxBytes * 1.5 + 20_000_000)
      throw new Error('Your device is almost full. Free up some space and try again.')
    mine.put(contents)
    const missing = mine.missing(id)
    progress({ done: 0, total: missing.length })
    for (const [i, lesson] of missing.entries()) {
      const reply = await fetchLesson(lesson.topicId)
      if (mine !== box || !mine.packs[id]) return // signed out, or removed while downloading
      if (reply.lesson?.id !== lesson.id && offlineState().offline)
        throw new Error('The connection dropped. Continue when you’re back online.')
      mine.putLesson(id, reply)
      if (reply.lesson) mine.packs[id]!.bytes += await fetchAudio(reply.lesson.id, reply.speech)
      progress({ done: i + 1, total: missing.length })
    }
    mine.finish(id)
    tidyAudio()
  })().finally(() => {
    running.delete(id)
    if (mine === box) progress(null)
  })
  running.set(id, job)
  return job
}

/** Brings cards, plan and quizzes up to date. New lesson versions wait for the student to accept. */
export async function refreshCourse(courseId: string) {
  const mine = box
  if (!mine?.packs[courseId] || running.has(courseId)) return
  const contents = await api.get<CourseContents>(`/offline/courses/${courseId}`)
  if (mine !== box || !mine.packs[courseId]) return
  mine.put(contents)
  setOffline()
}

/** Quiet upkeep when the app opens. Anything missed is picked up next time. */
export async function refreshOld() {
  for (const [id, pack] of Object.entries(box?.packs ?? {})) {
    if (Date.now() - new Date(pack.refreshedAt).getTime() < DAY_MS / 4) continue
    try {
      await refreshCourse(id)
    } catch {
      if (offlineState().offline) return
    }
  }
}

export const megabytes = (bytes: number) =>
  bytes < 100_000 ? 'under 0.1 MB' : `${(bytes / 1_000_000).toFixed(bytes < 10_000_000 ? 1 : 0)} MB`
export const lessonCount = (n: number) => `${n} lesson${n === 1 ? '' : 's'}`
