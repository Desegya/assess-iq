import { createAudioPlayer, type AudioPlayer } from 'expo-audio'
import * as Speech from 'expo-speech'
import { api } from './api'
import { PREMIUM_EXTRAS } from './config'
import { alarms, prepareAudio } from './lock-screen'
import { audioFile, offlineState } from './offline'
import type { Place } from './listening-core'
import type { Speech as Script } from './types'

type Clip = { status: 'ready'; url: string } | { status: 'pending' | 'missing' | 'unavailable' }

const POLL_MS = 1500
// Past this the student should not keep waiting; the phone reads instead
const FIRST_WAIT_MS = 20_000
// Later parts are recorded while the earlier ones play
const NEXT_WAIT_MS = 5000
export const WHOLE_LESSON = 'lesson'

/** Speaks a lesson or a diagram: the Nigerian voice when there is one, the phone's otherwise. */
export class Narrator {
  /** The phone has one voice, so whoever spoke last is the only one that may stop it. */
  private static speaking: Narrator | null = null
  rate = 1
  place: Place = { sentence: 0, time: 0 }
  private readonly scripts = new Map<string, Promise<Script | null>>()
  private readonly clips = new Map<string, Promise<string | null>>()
  private player: AudioPlayer | null = null
  private turn = 0
  private finish: (() => void) | null = null
  private readonly lessonId: string
  private heard = false
  /** Told while a recording is being waited for, so the student is not left guessing. */
  onWaiting: ((waiting: boolean) => void) | null = null

  constructor(lessonId: string) {
    this.lessonId = lessonId
  }

  async hush() {
    this.turn++
    this.onWaiting?.(false)
    await this.silence()
  }

  private async silence() {
    this.player?.remove()
    this.player = null
    this.finish?.()
    this.finish = null
    if (Narrator.speaking === this) await Speech.stop()
  }

  setRate(rate: number) {
    this.rate = rate
    this.player?.setPlaybackRate(rate)
  }

  /** What is said, for the whole lesson or one diagram. Null when it cannot be fetched. */
  script(id: string) {
    let found = this.scripts.get(id)
    if (!found) {
      found = api
        .get<Script>(
          id === WHOLE_LESSON
            ? `/learning/lessons/${this.lessonId}/speech`
            : `/learning/lessons/${this.lessonId}/visuals/${id}/narration`,
        )
        .catch(() => (this.scripts.delete(id), null))
      this.scripts.set(id, found)
    }
    return found
  }

  private clip(data: Script, index: number, patience = NEXT_WAIT_MS) {
    const block = data.blocks[index]
    if (!block) return Promise.resolve(null)
    const saved = audioFile(this.lessonId, block.id)
    if (saved?.exists) return Promise.resolve(saved.uri)
    const { available, readyBlocks } = data.voice
    if (offlineState().offline || !available) return Promise.resolve(null)
    // Recordings already made are open to everyone; having new ones made is a Premium extra
    if (!PREMIUM_EXTRAS && !readyBlocks.includes(block.id)) return Promise.resolve(null)
    let found = this.clips.get(block.id)
    if (!found) {
      const path = `/learning/lessons/${this.lessonId}/speech/${block.id}/audio`
      found = (async () => {
        const until = Date.now() + patience
        let result = readyBlocks.includes(block.id)
          ? await api.get<Clip>(path)
          : await api.post<Clip>(path)
        while (result.status === 'pending' && Date.now() < until) {
          await alarms.wait(POLL_MS)
          result = await api.get<Clip>(path)
        }
        return result.status === 'ready' ? result.url : null
      })().catch(() => null)
      this.clips.set(block.id, found)
      void found.then((url) => url ?? this.clips.delete(block.id))
    }
    return found
  }

  /** Resolves when the part has been read, or stopped. False means no voice could read it. */
  async say(
    id: string | null,
    index: number,
    text: string,
    from: Place = { sentence: 0, time: 0 },
  ): Promise<boolean> {
    const turn = ++this.turn
    // Moving to another part while one is being read must cut the first one off
    const other = Narrator.speaking
    if (other && other !== this) await other.hush()
    if (this.finish) await this.silence()
    if (turn !== this.turn) return true
    Narrator.speaking = this
    const current = () => turn === this.turn
    this.place = { ...from }
    const data = id ? await this.script(id) : null
    if (!current()) return true
    if (data) {
      const waiting = setTimeout(() => current() && this.onWaiting?.(true), 400)
      const url = await this.clip(data, index, this.heard ? NEXT_WAIT_MS : FIRST_WAIT_MS)
      clearTimeout(waiting)
      if (!current()) return true
      this.onWaiting?.(false)
      this.heard = true
      if (url) void this.clip(data, index + 1)
      if (url && (await this.playClip(url, from.time))) return true
      const block = data.blocks[index]
      if (block) this.clips.delete(block.id) // the link may have expired
      if (!current()) return true
    }
    return this.phoneSays(data?.blocks[index]?.sentences ?? [text], from.sentence, current)
  }

  private async playClip(uri: string, from: number) {
    const turn = this.turn
    await prepareAudio()
    if (turn !== this.turn) return true
    return new Promise<boolean>((resolve) => {
      const player = createAudioPlayer({ uri }, { keepAudioSessionActive: true })
      this.player = player
      let started = false
      const done = (played: boolean) => {
        if (this.finish === stop) this.finish = null
        resolve(played)
      }
      const stop = () => done(true)
      this.finish = stop
      void alarms.wait(12_000).then(() => {
        if (started || this.finish !== stop) return
        player.remove()
        if (this.player === player) this.player = null
        done(false)
      })
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.playing) {
          if (!started) {
            started = true
            player.setPlaybackRate(this.rate)
            if (from > 0) void player.seekTo(from)
          }
          this.place.time = status.currentTime
        }
        if (status.didJustFinish) {
          player.remove()
          if (this.player === player) this.player = null
          done(true)
        }
      })
      player.play()
    })
  }

  /** One sentence at a time: phones cut long text short, and stopping can then remember the place. */
  private async phoneSays(sentences: string[], from: number, current: () => boolean) {
    for (let i = from; i < sentences.length; i++) {
      if (!current()) return true
      this.place.sentence = i
      const said = await new Promise<boolean>((resolve) => {
        this.finish = () => resolve(true)
        Speech.speak(sentences[i]!.slice(0, Speech.maxSpeechInputLength), {
          language: 'en-NG',
          rate: this.rate,
          onDone: () => resolve(true),
          onStopped: () => resolve(true),
          onError: () => resolve(false),
        })
      })
      if (!said) return false
    }
    return true
  }
}
