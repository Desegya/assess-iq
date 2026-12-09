'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'

interface Block {
  id: string
  title: string
  sentences: string[]
  chars: number
}
interface Speech {
  blocks: Block[]
  voice: {
    available: boolean
    reason: string | null
    message: string | null
    premium: boolean
    monthlyChars: number
    remainingChars: number
    readyBlocks: string[]
  }
}
type BlockAudio =
  | { status: 'ready'; url: string }
  | { status: 'pending' }
  | { status: 'missing' }
  | { status: 'unavailable'; reason: string; message: string }

type VoiceMode = 'nigerian' | 'phone'
const SPEEDS = [0.8, 1, 1.25, 1.5]
const POLL_MS = 3000
const MAX_WAIT_MS = 2 * 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The phone's best English voice, preferring a Nigerian one. */
function pickVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices()
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
  const by = (lang: string) => english.find((v) => v.lang.replace('_', '-').toLowerCase() === lang)
  return by('en-ng') ?? by('en-gb') ?? english.find((v) => v.localService) ?? english[0] ?? null
}

/**
 * Reads the lesson aloud, one part at a time, highlighting the part being read.
 * Uses the Nigerian voice when the learner has allowance and the service is up;
 * otherwise, or the moment it fails, it carries on with the phone's own voice.
 */
export function LessonListener({
  lessonId,
  containerRef,
}: {
  lessonId: string
  containerRef: React.RefObject<HTMLDivElement | null>
}) {
  const api = useApi()
  const [open, setOpen] = useState(false)
  const [speech, setSpeech] = useState<Speech | null>(null)
  const [loadError, setLoadError] = useState('')
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [mode, setMode] = useState<VoiceMode>('phone')
  const [speed, setSpeed] = useState(1)
  const [note, setNote] = useState('')
  const [phoneSupported, setPhoneSupported] = useState(true)

  // Each start bumps the run; callbacks from an older run are ignored
  const run = useRef(0)
  const audio = useRef<HTMLAudioElement | null>(null)
  const sentence = useRef(0)
  const speedRef = useRef(speed)
  speedRef.current = speed

  useEffect(() => {
    setPhoneSupported(typeof window !== 'undefined' && 'speechSynthesis' in window)
  }, [])

  const highlight = useCallback(
    (blockId: string | null) => {
      const root = containerRef.current
      if (!root) return
      root.querySelectorAll('[data-speech-block].is-speaking').forEach((el) => el.classList.remove('is-speaking'))
      if (!blockId) return
      const el = root.querySelector(`[data-speech-block="${blockId}"]`)
      if (!el) return
      el.classList.add('is-speaking')
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    },
    [containerRef],
  )

  const stopSound = useCallback(() => {
    run.current++
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
    if (audio.current) {
      audio.current.pause()
      audio.current.src = ''
      audio.current = null
    }
    setPreparing(false)
  }, [])

  const stop = useCallback(() => {
    stopSound()
    setPlaying(false)
    highlight(null)
  }, [highlight, stopSound])

  // Stop when leaving the page or switching lesson version
  useEffect(() => {
    setSpeech(null)
    setIndex(0)
    sentence.current = 0
    return () => stop()
  }, [lessonId, stop])

  async function load() {
    setLoadError('')
    try {
      const data = await api.get<Speech>(`/learning/lessons/${lessonId}/speech`)
      setSpeech(data)
      const canUseNigerian = data.voice.available && (data.voice.premium || data.voice.remainingChars > 0)
      // Start in the Nigerian voice whenever it can be used; it falls back by itself when it can't
      setMode(canUseNigerian ? 'nigerian' : 'phone')
      if (!canUseNigerian && data.voice.message && data.voice.reason !== 'not_configured') setNote(data.voice.message)
      return data
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load read-aloud')
      return null
    }
  }

  async function toggleOpen() {
    if (open) {
      stop()
      setOpen(false)
      return
    }
    setOpen(true)
    if (!speech) await load()
  }

  // ─── Playing ──────────────────────────────────────────────────────────────

  function speakPhone(blocks: Block[], i: number, token: number) {
    const synth = window.speechSynthesis
    const block = blocks[i]!
    const voice = pickVoice()
    const next = () => {
      if (run.current !== token) return
      sentence.current++
      if (sentence.current < block.sentences.length) say()
      else advance(blocks, i, token)
    }
    const say = () => {
      const u = new SpeechSynthesisUtterance(block.sentences[sentence.current])
      if (voice) {
        u.voice = voice
        u.lang = voice.lang
      } else u.lang = 'en-NG'
      u.rate = speedRef.current
      u.onend = next
      u.onerror = (e) => {
        if (run.current !== token || e.error === 'interrupted' || e.error === 'canceled') return
        next()
      }
      synth.speak(u)
    }
    synth.cancel()
    say()
  }

  async function nigerianAudio(blockId: string, ready: boolean, token: number): Promise<BlockAudio> {
    const path = `/learning/lessons/${lessonId}/speech/${blockId}/audio`
    let result = ready ? await api.get<BlockAudio>(path) : await api.post<BlockAudio>(path, {})
    if (result.status === 'missing') result = await api.post<BlockAudio>(path, {})
    const started = Date.now()
    while (result.status === 'pending' && run.current === token) {
      setPreparing(true)
      if (Date.now() - started > MAX_WAIT_MS)
        return { status: 'unavailable', reason: 'down', message: 'The Nigerian voice is taking too long.' }
      await sleep(POLL_MS)
      if (run.current !== token) break
      result = await api.get<BlockAudio>(path)
    }
    return result
  }

  async function playBlock(blocks: Block[], i: number, token: number, voiceMode: VoiceMode) {
    const block = blocks[i]!
    setIndex(i)
    highlight(block.id)

    if (voiceMode === 'nigerian') {
      try {
        const result = await nigerianAudio(block.id, !!speech?.voice.readyBlocks.includes(block.id), token)
        if (run.current !== token) return
        setPreparing(false)
        if (result.status === 'ready') {
          const el = new Audio(result.url)
          el.playbackRate = speedRef.current
          audio.current = el
          el.onended = () => advance(blocks, i, token)
          el.onerror = () => {
            if (run.current !== token) return
            setNote('The Nigerian voice could not play this part, so your phone is reading it.')
            sentence.current = 0
            if (phoneSupported) speakPhone(blocks, i, token)
          }
          setSpeech((s) =>
            s && !s.voice.readyBlocks.includes(block.id)
              ? { ...s, voice: { ...s.voice, readyBlocks: [...s.voice.readyBlocks, block.id] } }
              : s,
          )
          await el.play()
          return
        }
        if (result.status === 'unavailable') {
          setNote(`${result.message} Your phone is reading instead.`)
          // A single part that failed does not switch the voice off for the rest
          if (result.reason !== 'failed') setMode('phone')
        }
      } catch {
        if (run.current !== token) return
        setPreparing(false)
        setNote('The Nigerian voice is not responding, so your phone is reading instead.')
      }
    }
    if (!phoneSupported) {
      setNote('This browser cannot read aloud. Try Chrome or Safari.')
      setPlaying(false)
      return
    }
    sentence.current = 0
    speakPhone(blocks, i, token)
  }

  function advance(blocks: Block[], i: number, token: number) {
    if (run.current !== token) return
    sentence.current = 0
    if (i + 1 < blocks.length) {
      void playBlock(blocks, i + 1, token, modeRef.current)
    } else {
      setPlaying(false)
      setIndex(0)
      highlight(null)
    }
  }

  const modeRef = useRef(mode)
  modeRef.current = mode

  function start(i: number, voiceMode = mode, resumeSentence = false) {
    if (!speech) return
    stopSound()
    const token = run.current
    setPlaying(true)
    if (resumeSentence && voiceMode === 'phone' && phoneSupported) {
      setIndex(i)
      highlight(speech.blocks[i]!.id)
      speakPhone(speech.blocks, i, token)
      return
    }
    sentence.current = 0
    void playBlock(speech.blocks, i, token, voiceMode)
  }

  // Pausing cancels and remembers the sentence: Android cannot resume a paused voice
  function togglePlay() {
    if (playing) {
      if (audio.current) {
        audio.current.pause()
        run.current++
        setPlaying(false)
        return
      }
      stopSound()
      setPlaying(false)
      return
    }
    if (audio.current && audio.current.src) {
      const token = ++run.current
      const el = audio.current
      const blocks = speech!.blocks
      el.onended = () => advance(blocks, index, token)
      setPlaying(true)
      void el.play()
      return
    }
    start(index, mode, true)
  }

  function chooseMode(next: VoiceMode) {
    setMode(next)
    setNote('')
    if (playing) start(index, next)
  }

  function chooseSpeed(next: number) {
    setSpeed(next)
    if (audio.current) audio.current.playbackRate = next
    // The phone voice picks up the new speed from the next sentence
  }

  const voice = speech?.voice
  const nigerianUsable = !!voice?.available && (voice.premium || voice.remainingChars > 0 || voice.readyBlocks.length > 0)
  const current = speech?.blocks[index]

  return (
    <div data-focus-distraction className="rounded-2xl border border-[#eae6ef] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => void toggleOpen()} aria-expanded={open} className="btn-secondary !min-h-11">
          <span aria-hidden="true">🔊</span> {open ? 'Close read-aloud' : 'Listen to this lesson'}
        </button>
        {open && voice && !voice.premium && (
          <Link href="/premium" className="text-xs font-medium text-violet-700 hover:underline">
            Get the Nigerian voice with Premium
          </Link>
        )}
      </div>

      {open && (
        <div className="mt-4 space-y-3">
          {loadError && (
            <p role="alert" className="text-sm text-red-700">
              {loadError}{' '}
              <button type="button" onClick={() => void load()} className="underline">
                Try again
              </button>
            </p>
          )}
          {!speech && !loadError && <p className="text-sm text-slate-500">Getting the lesson ready to read…</p>}

          {speech && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => start(Math.max(0, index - 1))}
                  disabled={index === 0}
                  className="btn-secondary !min-h-11 !px-3"
                  aria-label="Previous part"
                >
                  ⏮
                </button>
                <button type="button" onClick={togglePlay} className="btn-primary !min-h-11 min-w-28">
                  {playing ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => start(Math.min(speech.blocks.length - 1, index + 1))}
                  disabled={index >= speech.blocks.length - 1}
                  className="btn-secondary !min-h-11 !px-3"
                  aria-label="Next part"
                >
                  ⏭
                </button>
                <label className="ml-auto flex items-center gap-2 text-xs text-slate-500">
                  Speed
                  <select
                    value={speed}
                    onChange={(e) => chooseSpeed(Number(e.target.value))}
                    className="input-base !w-auto !py-1 text-xs"
                  >
                    {SPEEDS.map((s) => (
                      <option key={s} value={s}>
                        {s}×
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <p className="text-sm text-slate-700" aria-live="polite">
                {preparing ? 'Preparing the Nigerian voice for this part…' : current ? `Part ${index + 1} of ${speech.blocks.length}: ${current.title}` : ''}
              </p>

              <fieldset className="flex flex-wrap gap-2 text-xs">
                <legend className="sr-only">Voice</legend>
                <label
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 ${mode === 'nigerian' ? 'border-violet-400 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600'} ${nigerianUsable ? '' : 'cursor-not-allowed opacity-50'}`}
                >
                  <input
                    type="radio"
                    name="voice"
                    className="sr-only"
                    checked={mode === 'nigerian'}
                    disabled={!nigerianUsable}
                    onChange={() => chooseMode('nigerian')}
                  />
                  Nigerian voice{voice && !voice.premium ? ' (free taste)' : ''}
                </label>
                <label
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 ${mode === 'phone' ? 'border-violet-400 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600'}`}
                >
                  <input type="radio" name="voice" className="sr-only" checked={mode === 'phone'} onChange={() => chooseMode('phone')} />
                  Phone voice (free)
                </label>
              </fieldset>

              {voice?.available && (
                <p className="text-xs text-slate-500">
                  Nigerian voice this month: about {Math.floor(voice.remainingChars / 900)} of{' '}
                  {Math.floor(voice.monthlyChars / 900)} minutes left. Parts already voiced replay free.
                </p>
              )}
              {note && (
                <p role="status" className="text-xs text-amber-700">
                  {note}
                  {!voice?.premium && /allowance/.test(note) && (
                    <>
                      {' '}
                      <Link href="/premium" className="font-medium underline">
                        See Premium
                      </Link>
                    </>
                  )}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
