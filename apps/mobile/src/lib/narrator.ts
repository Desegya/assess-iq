import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import * as Speech from 'expo-speech'
import { api } from './api'

interface Narration {
  blocks: { id: string; sentences: string[] }[]
  voice: { available: boolean; premium: boolean; remainingChars: number; readyBlocks: string[] }
}
type Clip = { status: 'ready'; url: string } | { status: 'pending' | 'missing' | 'unavailable' }

const POLL_MS = 1500
// Past this the picture should not keep waiting; the phone reads the step instead
const VOICE_WAIT_MS = 25_000
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Speaks diagram steps: the Nigerian voice when there is one, the phone's voice otherwise. */
export class Narrator {
  private readonly narrations = new Map<string, Promise<Narration | null>>()
  private readonly clips = new Map<string, Promise<string | null>>()
  private player: AudioPlayer | null = null
  private turn = 0
  private finish: (() => void) | null = null
  private readonly lessonId: string

  constructor(lessonId: string) {
    this.lessonId = lessonId
  }

  async hush() {
    this.turn++
    this.player?.remove()
    this.player = null
    this.finish?.()
    this.finish = null
    await Speech.stop()
  }

  private narration(speechId: string) {
    let found = this.narrations.get(speechId)
    if (!found) {
      found = api
        .get<Narration>(`/learning/lessons/${this.lessonId}/visuals/${speechId}/narration`)
        .catch(() => (this.narrations.delete(speechId), null))
      this.narrations.set(speechId, found)
    }
    return found
  }

  private clip(data: Narration, index: number) {
    const block = data.blocks[index]
    if (!block) return Promise.resolve(null)
    let found = this.clips.get(block.id)
    if (!found) {
      const path = `/learning/lessons/${this.lessonId}/speech/${block.id}/audio`
      found = (async () => {
        const until = Date.now() + VOICE_WAIT_MS
        let result = data.voice.readyBlocks.includes(block.id)
          ? await api.get<Clip>(path)
          : await api.post<Clip>(path)
        while (result.status === 'pending' && Date.now() < until) {
          await sleep(POLL_MS)
          result = await api.get<Clip>(path)
        }
        return result.status === 'ready' ? result.url : null
      })().catch(() => null)
      this.clips.set(block.id, found)
      void found.then((url) => url ?? this.clips.delete(block.id))
    }
    return found
  }

  async say(speechId: string | null, index: number, text: string): Promise<boolean> {
    const turn = ++this.turn
    const current = () => turn === this.turn
    const data = speechId ? await this.narration(speechId) : null
    if (!current()) return true
    if (data?.voice.available && (data.voice.premium || data.voice.remainingChars > 0)) {
      const url = await this.clip(data, index)
      if (!current()) return true
      void this.clip(data, index + 1)
      if (url && (await this.playClip(url))) return true
      const block = data.blocks[index]
      if (block) this.clips.delete(block.id) // the link may have expired
      if (!current()) return true
    }
    return this.phoneSays((data?.blocks[index]?.sentences ?? [text]).join(' '))
  }

  private async playClip(url: string) {
    // Heard even when the phone's silent switch is on, like any video
    await setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined)
    return new Promise<boolean>((resolve) => {
      const player = createAudioPlayer({ uri: url })
      this.player = player
      const done = (played: boolean) => {
        clearTimeout(slow)
        if (this.finish === stop) this.finish = null
        resolve(played)
      }
      const stop = () => done(true)
      const slow = setTimeout(() => (player.remove(), done(false)), 12_000)
      this.finish = stop
      player.addListener('playbackStatusUpdate', (status) => {
        if (status.playing) clearTimeout(slow)
        if (status.didJustFinish) {
          player.remove()
          if (this.player === player) this.player = null
          done(true)
        }
      })
      player.play()
    })
  }

  private phoneSays(text: string) {
    return new Promise<boolean>((resolve) => {
      this.finish = () => resolve(true)
      Speech.speak(text.slice(0, Speech.maxSpeechInputLength), {
        language: 'en-NG',
        onDone: () => resolve(true),
        onStopped: () => resolve(true),
        onError: () => resolve(false),
      })
    })
  }
}
