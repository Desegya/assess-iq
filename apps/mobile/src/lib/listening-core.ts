import type { Speech } from './types'

type Blocks = Speech['blocks']
/** Where to pick up inside one part: a sentence for the phone's voice, seconds for recorded audio. */
export interface Place {
  sentence: number
  time: number
}
interface Saved extends Place {
  index: number
  total?: number
}
export interface Track {
  lessonId: string
  topicId: string
  title: string
  /** Set when this is not the topic's current lesson, so the right one is reopened. */
  version?: string
}
export interface Listening extends Track {
  blocks: Blocks | null
  index: number
  playing: boolean
  /** A recording is on its way. */
  waiting: boolean
  speed: number
  problem: string
}

interface Voice {
  readonly place: Place
  onWaiting(tell: ((waiting: boolean) => void) | null): void
  setRate(rate: number): void
  blocks(): Promise<Blocks | null>
  say(index: number, from: Place): Promise<boolean>
  hush(): Promise<void>
}
interface Controls {
  onPlay: (() => void) | null
  onPause: (() => void) | null
  onNext: (() => void) | null
  onPrevious: (() => void) | null
  play(title: string): Promise<void>
  pause(): void
  setTitle(title: string): void
  close(): void
}
interface Notes {
  read<T>(name: string): T | null | undefined
  write(name: string, value: unknown): void
}

export const SPEEDS = [0.75, 1, 1.25, 1.5]
const START: Place = { sentence: 0, time: 0 }

/** Reads one lesson aloud whichever screen is open, and remembers where the student stopped. */
export class ListeningPlayer {
  now: Listening | null = null
  private voice: Voice | null = null
  private from: Place = START
  /** Goes up whenever what is being read is cut off, so an older read stops there. */
  private run = 0
  private readonly watchers = new Set<() => void>()
  private readonly voiceFor: (lessonId: string) => Voice
  private readonly controls: Controls
  private readonly notes: Notes

  constructor(voiceFor: (lessonId: string) => Voice, controls: Controls, notes: Notes) {
    this.voiceFor = voiceFor
    this.controls = controls
    this.notes = notes
    controls.onPause = () => this.pause()
    controls.onPlay = () => this.resume()
    controls.onNext = () => this.now && this.go(this.now.index + 1)
    // On the first part, back means from its start
    controls.onPrevious = () => this.now && this.go(Math.max(0, this.now.index - 1))
  }

  watch = (changed: () => void) => {
    this.watchers.add(changed)
    return () => void this.watchers.delete(changed)
  }

  /** Starts a lesson where the student last stopped. Any other lesson being read ends. */
  start(track: Track) {
    this.stop()
    const voice = this.voiceFor(track.lessonId)
    this.voice = voice
    voice.onWaiting((waiting) => this.voice === voice && this.set({ waiting }))
    const speed = this.notes.read<number>('listen-speed') ?? 1
    voice.setRate(speed)
    this.now = {
      ...track,
      blocks: null,
      index: 0,
      playing: false,
      waiting: false,
      speed,
      problem: '',
    }
    this.tell()
    void this.load(voice)
  }

  private async load(voice: Voice) {
    const blocks = await voice.blocks()
    if (this.voice !== voice || !this.now) return
    if (!blocks?.length)
      return this.set({ problem: 'Read-aloud needs the internet the first time you use it.' })
    const last = this.notes.read<Saved>(`listen-${this.now.lessonId}`)
    // A different number of parts means the saved one is no longer the same place
    const start = last && last.total === blocks.length ? last : null
    this.from = start ? { sentence: start.sentence, time: start.time } : START
    this.set({ blocks, index: start?.index ?? 0 })
    // Something else, such as a quiz, may have asked for quiet while this was loading
    if (!this.quiet) void this.read()
  }

  private quiet = false
  /** Stops the voice while a quiz or mock is open. The student presses play afterwards. */
  hold(quiet: boolean) {
    this.quiet = quiet
    if (quiet) this.pause()
  }

  private async read() {
    const { voice } = this
    const blocks = this.now?.blocks
    if (!voice || !this.now || !blocks) return
    const mine = ++this.run
    const start = this.now.index
    void this.controls.play(blocks[start]!.title)
    for (let index = start; index < blocks.length; index++) {
      if (index !== start) this.from = START
      this.set({ index, playing: true, problem: '' })
      this.controls.setTitle(blocks[index]!.title)
      this.save()
      const heard = await voice.say(index, this.from)
      if (mine !== this.run) return
      if (!heard) {
        this.controls.pause()
        return this.set({
          playing: false,
          problem: 'Your device couldn’t read this aloud. Check that it has a voice installed.',
        })
      }
    }
    // Finished: the next listen starts from the top
    this.controls.pause()
    this.from = START
    this.set({ index: 0, playing: false })
    this.save()
  }

  resume = () => {
    if (!this.quiet && this.now && !this.now.playing) void this.read()
  }

  pause = () => {
    if (!this.voice || !this.now?.playing) return
    this.from = { ...this.voice.place }
    this.run++ // before the voice stops, so the next part does not start
    this.controls.pause()
    void this.voice.hush()
    this.set({ playing: false, waiting: false })
    this.save()
  }

  go(to: number) {
    if (!this.now?.blocks || to < 0 || to >= this.now.blocks.length) return
    this.from = START
    this.set({ index: to })
    this.controls.setTitle(this.now.blocks[to]!.title)
    if (this.now.playing) return void this.read()
    this.save()
  }

  nextSpeed() {
    if (!this.now) return
    const speed = SPEEDS[(SPEEDS.indexOf(this.now.speed) + 1) % SPEEDS.length]!
    this.voice?.setRate(speed)
    this.notes.write('listen-speed', speed)
    this.set({ speed })
  }

  stop = () => {
    if (!this.voice) return
    this.pause()
    this.run++
    this.voice.onWaiting(null)
    void this.voice.hush()
    this.voice = null
    this.now = null
    this.controls.close()
    this.tell()
  }

  private save() {
    if (!this.now?.blocks) return
    this.notes.write(`listen-${this.now.lessonId}`, {
      index: this.now.index,
      total: this.now.blocks.length,
      ...this.from,
    } satisfies Saved)
  }

  private set(change: Partial<Listening>) {
    if (!this.now) return
    this.now = { ...this.now, ...change }
    this.tell()
  }

  private tell() {
    for (const changed of this.watchers) changed()
  }
}
