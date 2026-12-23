'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useApi } from '@/hooks/use-api'
import { claimSpeaker, onSpeakerClaimed, readingMs, saySentence, unlockSound } from '@/lib/phone-voice'

interface Narration {
  blocks: { id: string; sentences: string[] }[]
  voice: { available: boolean; premium: boolean; readyBlocks: string[] }
}
type StepAudio = { status: 'ready'; url: string } | { status: 'pending' | 'missing' } | { status: 'unavailable'; reason: string }

const POLL_MS = 1500
// Past this the picture should not keep waiting; the phone reads the step instead
const VOICE_WAIT_MS = 12_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Plays a diagram like a short video: each step appears while it is read aloud, in the
 * Nigerian voice when there is one and the phone's voice otherwise. With no sound at all
 * the steps still move at reading pace.
 *
 * `step` is null when nothing is playing and the whole diagram is shown.
 */
export function useDiagramPlayer({
  lessonId,
  speechId,
  texts,
}: {
  lessonId: string
  speechId?: string
  /** What each step says on screen, used for pacing and if narration cannot load */
  texts: string[]
}) {
  const api = useApi()
  const me = useId()
  const [step, setStep] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [muted, setMuted] = useState(false)
  const [note, setNote] = useState<'' | 'tap' | 'allowance'>('')
  const run = useRef(0)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  // One element for the whole diagram: phones let it keep playing after the first tap
  const audio = useRef<HTMLAudioElement | null>(null)
  const narration = useRef<Promise<Narration | null> | null>(null)
  const clips = useRef(new Map<number, Promise<string | null>>())
  const count = texts.length

  const silence = useCallback(() => {
    run.current++
    audio.current?.pause()
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    setPreparing(false)
    setPlaying(false)
  }, [])
  useEffect(() => onSpeakerClaimed(me, silence), [me, silence])
  useEffect(() => silence, [silence])

  function loadNarration() {
    narration.current ??= speechId
      ? api.get<Narration>(`/learning/lessons/${lessonId}/visuals/${speechId}/narration`).catch(() => {
          narration.current = null // try again next time
          return null
        })
      : Promise.resolve(null)
    return narration.current
  }

  /** The Nigerian recording of one step, or null when the phone should read it. */
  function clip(data: Narration, index: number): Promise<string | null> {
    const block = data.blocks[index]
    if (!block) return Promise.resolve(null)
    let found = clips.current.get(index)
    if (!found) {
      found = (async () => {
        const path = `/learning/lessons/${lessonId}/speech/${block.id}/audio`
        const until = Date.now() + VOICE_WAIT_MS
        let result = data.voice.readyBlocks.includes(block.id)
          ? await api.get<StepAudio>(path)
          : await api.post<StepAudio>(path, {})
        while (result.status === 'pending' && Date.now() < until) {
          await sleep(POLL_MS)
          result = await api.get<StepAudio>(path)
        }
        if (result.status === 'unavailable' && result.reason === 'allowance' && !data.voice.premium) setNote('allowance')
        return result.status === 'ready' ? result.url : null
      })().catch(() => null)
      clips.current.set(index, found)
      // A step that was not ready may be by the next time it is played
      void found.then((url) => url ?? clips.current.delete(index))
    }
    return found
  }

  async function playClip(url: string) {
    const el = (audio.current ??= new Audio())
    await new Promise<void>((resolve, reject) => {
      el.onended = () => resolve()
      el.onpause = () => resolve()
      el.onerror = () => reject(new Error('Audio failed'))
      el.src = url
      el.play().catch(reject)
    })
  }

  async function speak(data: Narration | null, index: number, current: () => boolean) {
    const sentences = data?.blocks[index]?.sentences ?? [texts[index]!]
    if (data && data.voice.available) {
      const waiting = setTimeout(() => current() && setPreparing(true), 400)
      const url = await clip(data, index)
      clearTimeout(waiting)
      if (!current()) return
      setPreparing(false)
      if (index + 1 < count) void clip(data, index + 1)
      if (url) {
        try {
          return await playClip(url)
        } catch (err) {
          if (!current()) return
          clips.current.delete(index) // the link may have expired
          if (err instanceof DOMException && err.name === 'NotAllowedError') {
            setNote('tap')
            return silence()
          }
        }
      }
    }
    for (const sentence of sentences) {
      if (!current()) return
      if ('speechSynthesis' in window) await saySentence(sentence)
      else await sleep(readingMs(sentence))
    }
  }

  async function play(from = 0) {
    silence()
    claimSpeaker(me)
    if (!mutedRef.current) unlockSound((audio.current ??= new Audio()))
    const token = run.current
    const current = () => run.current === token
    setNote('')
    setPlaying(true)
    if (from === 0) {
      // Clear the finished drawing first, so the opening step is seen being drawn
      setStep(-1)
      await sleep(80)
    }
    const data = mutedRef.current ? null : await loadNarration()
    for (let i = from; i < count; i++) {
      if (!current()) return
      setStep(i)
      if (mutedRef.current) await sleep(readingMs(texts[i]!))
      else await speak(data, i, current)
      if (current()) await sleep(350)
    }
    if (!current()) return
    setStep(null)
    setPlaying(false)
  }

  /** Move by hand; stepping past the end shows the whole diagram again. */
  function go(to: number) {
    silence()
    setNote('')
    setStep(to >= count ? null : Math.max(0, to))
  }

  return {
    step,
    playing,
    preparing,
    muted,
    note,
    toggle: () => (playing ? silence() : void play(step === null || step < 0 ? 0 : step)),
    go,
    setMuted: (value: boolean) => {
      mutedRef.current = value
      setMuted(value)
      if (playing) void play(Math.max(0, step ?? 0))
    },
  }
}
