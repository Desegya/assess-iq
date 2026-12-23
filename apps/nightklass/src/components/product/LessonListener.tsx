'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'
import { claimSpeaker, onSpeakerClaimed, pickVoice, unlockSound } from '@/lib/phone-voice'

interface Block {
  id: string
  title: string
  sentences: string[]
  /** The part of the page being read, when a long one is read in pieces */
  onPage?: string
}
interface Speech {
  blocks: Block[]
  voice: {
    available: boolean
    reason: string | null
    message: string | null
    premium: boolean
    lessonsLimit: number | null
    lessonsLeft: number | null
    readyBlocks: string[]
  }
}
type BlockAudio =
  | { status: 'ready'; url: string }
  | { status: 'pending' }
  | { status: 'missing' }
  | { status: 'unavailable'; reason: string; message: string }

type VoiceMode = 'nigerian' | 'phone'
/** Where the learner stopped, kept on this device per lesson version */
interface Saved {
  index: number
  sentence: number
  time: number
  total: number
  title: string
  at: number
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]
const POLL_MS = 2000
// How long to wait for a recording before the phone reads that part instead: the first may be
// starting from nothing, while the rest are being recorded as the learner listens
const FIRST_WAIT_MS = 20_000
const NEXT_WAIT_MS = 5000
// Links to recordings last an hour
const LINK_MS = 50 * 60_000
const SKIP_SECONDS = 10
const SAVED_DAYS = 60
const savedKey = (lessonId: string) => `nk:listen:${lessonId}`
const SPEED_KEY = 'nk:listen:speed'

const indexOf = (place: Saved | null, data: Speech) =>
  place && place.total === data.blocks.length && place.index < data.blocks.length ? place.index : 0

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const clock = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return '0:00'
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}

function readSaved(lessonId: string): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(savedKey(lessonId)) ?? 'null') as Saved | null
    if (!saved || Date.now() - saved.at > SAVED_DAYS * 86_400_000) return null
    return saved
  } catch {
    return null
  }
}

/**
 * Reads the lesson aloud like a podcast player: one part at a time, highlighting
 * the part being read, remembering where the learner stopped. Opening it has the whole
 * lesson recorded in the Nigerian voice; the phone reads any part that is not ready.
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
  const [sentenceShown, setSentenceShown] = useState(0)
  const [position, setPosition] = useState({ time: 0, duration: 0 })
  const [playing, setPlaying] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [mode, setMode] = useState<VoiceMode>('phone')
  const [speed, setSpeed] = useState(1)
  const [note, setNote] = useState('')
  const [phoneSupported, setPhoneSupported] = useState(true)
  const [saved, setSaved] = useState<Saved | null>(null)

  // Each start bumps the run; callbacks from an older run are ignored
  const run = useRef(0)
  /** The recording being played, or null when the phone's voice is reading. */
  const audio = useRef<HTMLAudioElement | null>(null)
  /** One player for every part: phones let it keep going once a tap has started it. */
  const player = useRef<HTMLAudioElement | null>(null)
  const links = useRef(new Map<string, { url: string; at: number; warm: HTMLAudioElement }>())
  const sentence = useRef(0)
  const seekTo = useRef(0)
  const lastSave = useRef(0)
  const speedRef = useRef(speed)
  speedRef.current = speed
  const modeRef = useRef(mode)
  modeRef.current = mode
  const indexRef = useRef(index)
  indexRef.current = index
  const speechRef = useRef(speech)
  speechRef.current = speech

  useEffect(() => {
    setPhoneSupported('speechSynthesis' in window)
    // Phones load their voice list late; ask early so the first play has it
    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices()
      window.speechSynthesis.addEventListener?.('voiceschanged', () => window.speechSynthesis.getVoices())
    }
    const s = Number(localStorage.getItem(SPEED_KEY))
    if (SPEEDS.includes(s)) setSpeed(s)
  }, [])

  // ─── Remembering the place ──────────────────────────────────────────────

  const savePlace = useCallback(
    (force = false) => {
      const blocks = speechRef.current?.blocks
      if (!blocks?.length) return
      if (!force && Date.now() - lastSave.current < 3000) return
      lastSave.current = Date.now()
      const i = indexRef.current
      const place: Saved = {
        index: i,
        sentence: sentence.current,
        time: audio.current ? audio.current.currentTime : 0,
        total: blocks.length,
        title: blocks[i]?.title ?? '',
        at: Date.now(),
      }
      try {
        localStorage.setItem(savedKey(lessonId), JSON.stringify(place))
      } catch {
        // Private browsing or full storage: listening still works, just not resuming
      }
      setSaved(place)
    },
    [lessonId],
  )

  const forgetPlace = useCallback(() => {
    try {
      localStorage.removeItem(savedKey(lessonId))
    } catch {
      /* ignore */
    }
    setSaved(null)
  }, [lessonId])

  // ─── Sound control ──────────────────────────────────────────────────────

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
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' })
    },
    [containerRef],
  )

  const stopSound = useCallback(() => {
    run.current++
    if ('speechSynthesis' in window) window.speechSynthesis.cancel()
    if (audio.current) {
      audio.current.pause()
      audio.current.removeAttribute('src')
      audio.current = null
    }
    setPreparing(false)
  }, [])

  const stop = useCallback(() => {
    stopSound()
    setPlaying(false)
    highlight(null)
  }, [highlight, stopSound])

  // Only one thing talks at a time: a diagram that starts playing pauses the lesson
  useEffect(
    () =>
      onSpeakerClaimed('lesson', () => {
        if (!speechRef.current) return
        savePlace(true)
        stop()
      }),
    [savePlace, stop],
  )

  // New lesson version: forget the old script, offer the saved place
  useEffect(() => {
    setSpeech(null)
    links.current.clear()
    setIndex(0)
    sentence.current = 0
    setSaved(readSaved(lessonId))
    return () => {
      if (speechRef.current) savePlace(true)
      stop()
    }
  }, [lessonId, stop, savePlace])

  // Save when the tab is hidden or closed, since unmount does not run then
  useEffect(() => {
    const onHide = () => {
      if (speechRef.current && document.visibilityState === 'hidden') savePlace(true)
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', onHide)
    }
  }, [savePlace])

  async function load() {
    setLoadError('')
    try {
      const data = await api.get<Speech>(`/learning/lessons/${lessonId}/speech`)
      setSpeech(data)
      speechRef.current = data
      const canUseNigerian = data.voice.available
      // Start in the Nigerian voice whenever it can be used; it falls back by itself when it can't
      setMode(canUseNigerian ? 'nigerian' : 'phone')
      if (data.voice.message && data.voice.reason !== 'not_configured') setNote(data.voice.message)
      const place = readSaved(lessonId)
      // A different number of parts means the saved one is no longer the same place
      const at = indexOf(place, data)
      if (place && place.total === data.blocks.length) {
        setIndex(at)
        sentence.current = Math.min(place.sentence, data.blocks[at]!.sentences.length - 1)
        setSentenceShown(sentence.current)
        seekTo.current = place.time
      } else if (place) forgetPlace()
      // Recording starts now, so it is under way before play is pressed
      if (canUseNigerian) void ask(data.blocks[at]!.id, data).catch(() => undefined)
      return data
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Could not load read-aloud')
      return null
    }
  }

  async function toggleOpen() {
    if (open) {
      if (speech) savePlace(true)
      stop()
      setOpen(false)
      return
    }
    setOpen(true)
    if (!speech) await load()
  }

  // ─── Playing ────────────────────────────────────────────────────────────

  function speakPhone(blocks: Block[], i: number, token: number) {
    const synth = window.speechSynthesis
    const block = blocks[i]!
    let voice = pickVoice()
    let failures = 0
    const say = () => {
      if (run.current !== token) return
      setSentenceShown(sentence.current)
      savePlace()
      const u = new SpeechSynthesisUtterance(block.sentences[sentence.current])
      // Without a known voice, leave the language to the phone: asking for one it lacks is silent
      if (voice) {
        u.voice = voice
        u.lang = voice.lang
      }
      u.rate = speedRef.current
      let started = false
      u.onstart = () => {
        started = true
        failures = 0
      }
      u.onend = next
      u.onerror = (e) => {
        if (run.current !== token || e.error === 'interrupted' || e.error === 'canceled') return
        failures++
        if (failures === 1) {
          // Try the same sentence once more with the phone's default voice
          voice = null
          return void setTimeout(say, 50)
        }
        setPlaying(false)
        setNote('Your phone could not read this aloud. Check that it has a text-to-speech voice installed.')
      }
      const sentenceAt = sentence.current
      synth.speak(u)
      // Some phones stay silent with no error (for example an iPhone on silent mode)
      window.setTimeout(() => {
        if (run.current === token && !started && !synth.speaking && sentence.current === sentenceAt) {
          setNote('Nothing to hear? Turn your volume up and switch off silent mode, then press play again.')
        }
      }, 2500)
    }
    const next = () => {
      if (run.current !== token) return
      sentence.current++
      if (sentence.current < block.sentences.length) say()
      else advance(blocks, i, token)
    }
    synth.resume() // Chrome can be left paused, which silences everything after
    if (synth.speaking || synth.pending) {
      // Chrome drops speech queued straight after cancel; give it a moment
      synth.cancel()
      window.setTimeout(say, 120)
    } else say()
  }

  /** One question about a part's recording, asking for it to be made if there is none. */
  async function ask(blockId: string, data: Speech): Promise<BlockAudio> {
    const known = links.current.get(blockId)
    if (known && Date.now() - known.at < LINK_MS) return { status: 'ready', url: known.url }
    const path = `/learning/lessons/${lessonId}/speech/${blockId}/audio`
    const result = data.voice.readyBlocks.includes(blockId)
      ? await api.get<BlockAudio>(path)
      : await api.post<BlockAudio>(path, {})
    if (result.status === 'ready') {
      // Fetch the sound itself too, so parts follow each other without a gap
      const warm = new Audio()
      warm.preload = 'auto'
      warm.src = result.url
      links.current.set(blockId, { url: result.url, at: Date.now(), warm })
    }
    return result
  }

  async function nigerianAudio(blockId: string, token: number, patience: number): Promise<BlockAudio> {
    const until = Date.now() + patience
    const showWaiting = window.setTimeout(() => run.current === token && setPreparing(true), 400)
    try {
      let result = await ask(blockId, speechRef.current!)
      while (result.status === 'pending' && run.current === token && Date.now() < until) {
        await sleep(POLL_MS)
        if (run.current !== token) break
        result = await ask(blockId, speechRef.current!)
      }
      return result
    } finally {
      window.clearTimeout(showWaiting)
      if (run.current === token) setPreparing(false)
    }
  }

  function playAudio(el: HTMLAudioElement, blocks: Block[], i: number, token: number) {
    el.playbackRate = speedRef.current
    el.ontimeupdate = () => {
      if (run.current !== token) return
      setPosition({ time: el.currentTime, duration: el.duration || 0 })
      savePlace()
    }
    el.onloadedmetadata = () => {
      if (seekTo.current > 0 && seekTo.current < el.duration) el.currentTime = seekTo.current
      seekTo.current = 0
      setPosition({ time: el.currentTime, duration: el.duration || 0 })
    }
    el.onended = () => advance(blocks, i, token)
    el.onerror = () => {
      if (run.current !== token) return
      setNote('The Nigerian voice could not play this part, so your phone is reading it.')
      audio.current = null
      links.current.delete(blocks[i]!.id)
      sentence.current = 0
      if (phoneSupported) speakPhone(blocks, i, token)
    }
    return el.play()
  }

  async function playBlock(blocks: Block[], i: number, token: number, voiceMode: VoiceMode, first = false) {
    const block = blocks[i]!
    setIndex(i)
    indexRef.current = i
    setPosition({ time: 0, duration: 0 })
    highlight(block.onPage ?? block.id)
    updateMediaSession(block, blocks.length, i)

    if (voiceMode === 'nigerian') {
      try {
        const result = await nigerianAudio(block.id, token, first ? FIRST_WAIT_MS : NEXT_WAIT_MS)
        if (run.current !== token) return
        if (result.status === 'ready') {
          const el = (player.current ??= new Audio())
          el.src = result.url
          audio.current = el
          setNote('')
          const next = blocks[i + 1]
          if (next) void ask(next.id, speechRef.current!).catch(() => undefined)
          setSpeech((s) =>
            s && !s.voice.readyBlocks.includes(block.id)
              ? { ...s, voice: { ...s.voice, readyBlocks: [...s.voice.readyBlocks, block.id] } }
              : s,
          )
          try {
            await playAudio(el, blocks, i, token)
          } catch (err) {
            if (run.current !== token) return
            // The browser wants a fresh tap before it plays sound that took a while to prepare
            if (err instanceof DOMException && err.name === 'NotAllowedError') {
              setPlaying(false)
              setNote('The Nigerian voice is ready. Tap play to listen.')
              return
            }
            audio.current = null
            links.current.delete(block.id)
            setNote('The Nigerian voice could not play this part, so your phone is reading it.')
            if (phoneSupported) speakPhone(blocks, i, token)
          }
          return
        }
        if (result.status === 'unavailable') {
          setNote(`${result.message} Your phone is reading instead.`)
          // Other parts may be recorded already, so only give up when none are
          if (result.reason !== 'failed' && !speechRef.current?.voice.readyBlocks.length) setMode('phone')
        } else setNote('The Nigerian voice is still being recorded. Your phone is reading until it is ready.')
      } catch {
        if (run.current !== token) return
        setNote('The Nigerian voice is not responding, so your phone is reading instead.')
      }
    }
    if (!phoneSupported) {
      setNote('This browser cannot read aloud. Try Chrome or Safari.')
      setPlaying(false)
      return
    }
    speakPhone(blocks, i, token)
  }

  function advance(blocks: Block[], i: number, token: number) {
    if (run.current !== token) return
    sentence.current = 0
    seekTo.current = 0
    audio.current = null
    if (i + 1 < blocks.length) {
      void playBlock(blocks, i + 1, token, modeRef.current)
    } else {
      // Finished: next time starts from the top
      setPlaying(false)
      setIndex(0)
      setSentenceShown(0)
      highlight(null)
      forgetPlace()
      setNote('You have listened to the whole lesson.')
    }
  }

  /** Starts part i; keepPlace resumes at the remembered sentence or second. */
  function start(i: number, voiceMode = mode, keepPlace = false) {
    const blocks = speechRef.current?.blocks
    if (!blocks?.length) return
    claimSpeaker('lesson')
    stopSound()
    const token = run.current
    if (!keepPlace) {
      sentence.current = 0
      seekTo.current = 0
    }
    setSentenceShown(sentence.current)
    setPlaying(true)
    setNote('')
    unlockSound((player.current ??= new Audio()))
    void playBlock(blocks, Math.max(0, Math.min(i, blocks.length - 1)), token, voiceMode, true)
  }

  // Pausing the phone voice cancels and remembers the sentence: Android cannot resume a paused voice
  function togglePlay() {
    if (playing) {
      if (audio.current) audio.current.pause()
      else if ('speechSynthesis' in window) {
        run.current++
        window.speechSynthesis.cancel()
      }
      setPlaying(false)
      savePlace(true)
      return
    }
    if (audio.current && audio.current.src) {
      claimSpeaker('lesson')
      setPlaying(true)
      void audio.current.play()
      return
    }
    start(index, mode, true)
  }

  /** Back or forward: seconds in the Nigerian voice, a sentence in the phone voice. */
  function skip(direction: -1 | 1) {
    const el = audio.current
    if (el && el.src) {
      el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.5, el.currentTime + direction * SKIP_SECONDS))
      setPosition({ time: el.currentTime, duration: el.duration || 0 })
      return
    }
    const block = speechRef.current?.blocks[index]
    if (!block) return
    const next = sentence.current + direction
    if (next < 0) return direction < 0 && index > 0 ? start(index - 1) : undefined
    if (next >= block.sentences.length) return start(index + 1)
    seekSentence(next)
  }

  function seekSentence(n: number) {
    sentence.current = n
    setSentenceShown(n)
    if (playing) start(index, 'phone', true)
    else savePlace(true)
  }

  function scrub(value: number) {
    const el = audio.current
    if (el && el.src) {
      el.currentTime = value
      setPosition({ time: value, duration: el.duration || 0 })
      savePlace(true)
    } else seekSentence(value)
  }

  function chooseMode(next: VoiceMode) {
    setMode(next)
    setNote('')
    // Drop any clip from the other voice, so Play uses the voice just chosen
    if (playing) start(index, next)
    else {
      stopSound()
      seekTo.current = 0
    }
  }

  function chooseSpeed(next: number) {
    setSpeed(next)
    localStorage.setItem(SPEED_KEY, String(next))
    if (audio.current) audio.current.playbackRate = next
    // The phone voice picks up the new speed from the next sentence
  }

  function startOver() {
    forgetPlace()
    sentence.current = 0
    seekTo.current = 0
    start(0)
  }

  // ─── Lock-screen and headphone controls ─────────────────────────────────

  const actions = useRef({ togglePlay, skip, start, index })
  actions.current = { togglePlay, skip, start, index }

  function updateMediaSession(block: Block, total: number, i: number) {
    if (!('mediaSession' in navigator)) return
    navigator.mediaSession.metadata = new MediaMetadata({
      title: block.title,
      artist: `Part ${i + 1} of ${total}`,
      album: 'Nightklass lesson',
    })
  }

  useEffect(() => {
    if (!open || !('mediaSession' in navigator)) return
    const set = (action: MediaSessionAction, fn: () => void) => {
      try {
        navigator.mediaSession.setActionHandler(action, fn)
      } catch {
        /* unsupported action */
      }
    }
    set('play', () => actions.current.togglePlay())
    set('pause', () => actions.current.togglePlay())
    set('seekbackward', () => actions.current.skip(-1))
    set('seekforward', () => actions.current.skip(1))
    set('previoustrack', () => actions.current.start(actions.current.index - 1))
    set('nexttrack', () => actions.current.start(actions.current.index + 1))
    return () => {
      for (const a of ['play', 'pause', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack'] as MediaSessionAction[])
        set(a, null as unknown as () => void)
    }
  }, [open])

  useEffect(() => {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : open ? 'paused' : 'none'
  }, [playing, open])

  // ─── View ───────────────────────────────────────────────────────────────

  const voice = speech?.voice
  const nigerianUsable = !!voice?.available
  const blocks = speech?.blocks ?? []
  const current = blocks[index]
  const onAudio = !!audio.current?.src && position.duration > 0
  const resumable = saved && !playing && (saved.index > 0 || saved.sentence > 0 || saved.time > 1)

  return (
    <div
      data-focus-distraction
      className={`rounded-2xl border border-nk-line bg-white/95 p-4 backdrop-blur ${open ? 'sticky top-2 z-30 shadow-sm' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={() => void toggleOpen()} aria-expanded={open} className="btn-secondary !min-h-11">
          <span aria-hidden="true">🔊</span>{' '}
          {open
            ? 'Close player'
            : saved && saved.total > 0
              ? `Continue listening (Part ${saved.index + 1} of ${saved.total})`
              : 'Listen to this lesson'}
        </button>
        {open && voice && !voice.premium && (
          <Link href="/premium" className="text-xs font-medium text-violet-700 hover:underline">
            Get more Nigerian voice with Premium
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

          {speech && current && (
            <>
              <div className="flex items-baseline justify-between gap-3">
                <p className="min-w-0 truncate text-sm font-semibold text-slate-900" aria-live="polite">
                  {preparing ? 'Preparing the Nigerian voice…' : current.title}
                </p>
                <p className="shrink-0 text-xs text-slate-500">
                  Part {index + 1} of {blocks.length}
                </p>
              </div>

              {/* Progress within this part: seconds for audio, sentences for the phone voice */}
              <div className="flex items-center gap-3 text-xs tabular-nums text-slate-500">
                <span className="w-10 text-right">
                  {onAudio ? clock(position.time) : `${sentenceShown + 1}`}
                </span>
                <input
                  type="range"
                  min={0}
                  max={onAudio ? Math.floor(position.duration) : Math.max(0, current.sentences.length - 1)}
                  step={1}
                  value={onAudio ? Math.floor(position.time) : sentenceShown}
                  onChange={(e) => scrub(Number(e.target.value))}
                  className="min-w-0 flex-1 accent-violet-700"
                  aria-label={onAudio ? 'Position in this part' : 'Sentence in this part'}
                  aria-valuetext={
                    onAudio
                      ? `${clock(position.time)} of ${clock(position.duration)}`
                      : `Sentence ${sentenceShown + 1} of ${current.sentences.length}`
                  }
                />
                <span className="w-10">{onAudio ? clock(position.duration) : `${current.sentences.length}`}</span>
              </div>

              <div className="flex items-center justify-center gap-1 sm:gap-2">
                <button
                  type="button"
                  onClick={() => start(index - 1)}
                  disabled={index === 0}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  aria-label="Previous part"
                >
                  ⏮
                </button>
                <button
                  type="button"
                  onClick={() => skip(-1)}
                  className="flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  aria-label={onAudio ? `Back ${SKIP_SECONDS} seconds` : 'Previous sentence'}
                >
                  ↺ {onAudio ? SKIP_SECONDS : ''}
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="mx-1 flex h-14 w-14 items-center justify-center rounded-full bg-violet-700 text-xl text-white shadow hover:bg-violet-800"
                  aria-label={playing ? 'Pause' : 'Play'}
                >
                  {playing ? '❚❚' : '▶'}
                </button>
                <button
                  type="button"
                  onClick={() => skip(1)}
                  className="flex h-11 min-w-11 items-center justify-center rounded-full px-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  aria-label={onAudio ? `Forward ${SKIP_SECONDS} seconds` : 'Next sentence'}
                >
                  {onAudio ? SKIP_SECONDS : ''} ↻
                </button>
                <button
                  type="button"
                  onClick={() => start(index + 1)}
                  disabled={index >= blocks.length - 1}
                  className="flex h-11 w-11 items-center justify-center rounded-full text-lg text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  aria-label="Next part"
                >
                  ⏭
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <label className="flex min-w-0 flex-1 items-center gap-2 text-slate-500">
                  <span className="sr-only sm:not-sr-only">Part</span>
                  <select
                    value={index}
                    onChange={(e) => start(Number(e.target.value))}
                    className="input-base !w-full min-w-0 !py-1 text-xs"
                    aria-label="Jump to part"
                  >
                    {blocks.map((b, i) => (
                      <option key={b.id} value={i}>
                        {i + 1}. {b.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-2 text-slate-500">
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

              {resumable && (
                <p className="text-xs text-slate-500">
                  Picking up where you stopped: Part {saved.index + 1}.{' '}
                  <button type="button" onClick={startOver} className="font-medium text-violet-700 underline">
                    Start from the beginning
                  </button>
                </p>
              )}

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
                  Nigerian voice
                </label>
                <label
                  className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 ${mode === 'phone' ? 'border-violet-400 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600'}`}
                >
                  <input type="radio" name="voice" className="sr-only" checked={mode === 'phone'} onChange={() => chooseMode('phone')} />
                  Phone voice (free)
                </label>
              </fieldset>

              {voice?.available && voice.lessonsLeft !== null && !!voice.lessonsLimit && (
                <p className="text-xs text-slate-500">
                  {voice.lessonsLeft} of {voice.lessonsLimit} new Nigerian voice{' '}
                  {voice.lessonsLimit === 1 ? 'lesson' : 'lessons'} left this month. Lessons already recorded replay free.
                </p>
              )}
              {note && (
                <p role="status" className="text-xs text-amber-700">
                  {note}
                  {!voice?.premium && /Premium|this month’s/.test(note) && (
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
