import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common'
import { randomUUID } from 'crypto'
import { PrismaService } from '../prisma/prisma.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { StorageService } from '../storage/storage.service'
import { LessonScriptService } from './lesson-script.service'
import { YarnGptClient, YarnGptError } from './yarngpt.client'

const TICK_MS = 1500
// With nothing to record, look this often in case another server or a restart left work
const IDLE_MS = 20_000
const JOBS_AT_ONCE = 4
// Longer than any single step below, so a server that stops mid-step frees its work
const CLAIM_MS = 3 * 60_000
const JOB_TIMEOUT_MS = 10 * 60_000
const MAX_ATTEMPTS = 5
// Something nobody could record for this long gives the student their allowance back
const GIVE_UP_MS = 24 * 3_600_000

type Clip = {
  id: string
  lessonId: string
  blockId: string
  textHash: string
  voice: string
  jobId: string | null
  jobKey: string | null
  jobStartedAt: Date | null
  attempts: number
  createdAt: Date
}

/** Records queued lesson parts in the background, whether or not anyone is still listening. */
@Injectable()
export class LessonRecorderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LessonRecorderService.name)
  private timer?: ReturnType<typeof setTimeout>
  private running = false
  private stopped = false

  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: RuntimeSettingsService,
    private readonly storage: StorageService,
    private readonly scripts: LessonScriptService,
    private readonly yarn: YarnGptClient,
  ) {}

  onModuleInit() {
    this.schedule(IDLE_MS)
  }
  onModuleDestroy() {
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
  }
  private schedule(ms: number) {
    if (this.stopped) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.tick(), ms)
    this.timer.unref()
  }
  /** Called when something new is queued, so it starts at once. */
  wake() {
    if (!this.running) this.schedule(0)
  }

  private async tick() {
    if (this.running) return
    this.running = true
    let busy = false
    try {
      busy = await this.run()
    } catch (error) {
      this.logger.error(`event=voice_recorder_failed error=${error instanceof Error ? error.message : error}`)
    } finally {
      this.running = false
      this.schedule(busy ? TICK_MS : IDLE_MS)
    }
  }

  /** One round: check running jobs, then start new ones. True while there is more to do. */
  async run(): Promise<boolean> {
    if (this.yarn.outage() === 'not_configured') return false
    const now = new Date()
    await this.prisma.lessonAudioClip.updateMany({
      where: { status: 'PENDING', createdAt: { lt: new Date(now.getTime() - GIVE_UP_MS) } },
      data: { status: 'FAILED', error: 'Could not be recorded within a day' },
    })
    const paused = await this.settings.get<boolean>('voice.paused')
    if (!this.yarn.resting()) {
      const inHand = await this.prisma.lessonAudioClip.findMany({
        where: { status: 'PENDING', jobId: { not: null }, nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: 'asc' },
        take: JOBS_AT_ONCE * 2,
      })
      await Promise.all(inHand.map((clip) => this.step(clip, () => this.check(clip))))
      const open = JOBS_AT_ONCE - (await this.prisma.lessonAudioClip.count({ where: { status: 'PENDING', jobId: { not: null } } }))
      if (open > 0 && !paused) {
        const waiting = await this.prisma.lessonAudioClip.findMany({
          where: { status: 'PENDING', jobId: null, nextAttemptAt: { lte: now } },
          // What someone is waiting to hear now, then the rest in reading order
          orderBy: [{ wantedAt: 'desc' }, { position: 'asc' }],
          take: open,
        })
        await Promise.all(waiting.map((clip) => this.step(clip, () => this.begin(clip))))
      }
    }
    return (await this.prisma.lessonAudioClip.count({ where: { status: 'PENDING' } })) > 0
  }

  /** Claims a part so two servers never work on it together, then tries one step. */
  private async step(clip: Clip, work: () => Promise<void>) {
    const now = new Date()
    const claim = await this.prisma.lessonAudioClip.updateMany({
      where: { id: clip.id, status: 'PENDING', nextAttemptAt: { lte: now } },
      data: { nextAttemptAt: new Date(now.getTime() + CLAIM_MS) },
    })
    if (!claim.count) return
    try {
      await work()
    } catch (error) {
      await this.setBack(clip, error)
    }
  }

  private save(id: string, data: object) {
    return this.prisma.lessonAudioClip.updateMany({ where: { id, status: 'PENDING' }, data })
  }

  private async begin(clip: Clip) {
    const text = await this.scripts.textOf(clip)
    if (!text) throw new YarnGptError('The words of this part have changed', false)
    const jobId = await this.yarn.createJob(text, clip.voice, clip.jobKey ?? clip.id)
    await this.save(clip.id, { jobId, jobStartedAt: new Date(), nextAttemptAt: new Date(Date.now() + 2000) })
    this.logger.log(`event=voice_job_started clip=${clip.id} chars=${text.length}`)
  }

  private async check(clip: Clip) {
    const age = Date.now() - (clip.jobStartedAt ?? clip.createdAt).getTime()
    const job = await this.yarn.jobState(clip.jobId!)
    if (job.state === 'running') {
      if (age > JOB_TIMEOUT_MS) return this.startAgain(clip, 'The voice service took too long')
      // Ask often at first, then ease off: every question counts towards the service's limits
      await this.save(clip.id, { nextAttemptAt: new Date(Date.now() + Math.min(10_000, 2000 + age / 6)) })
      return
    }
    if (job.state === 'failed') return this.startAgain(clip, job.message)
    const audio = await this.yarn.download(job.audioUrl)
    const storageKey = `lesson-audio/${clip.lessonId}/${clip.id}.mp3`
    await this.storage.uploadBuffer(storageKey, audio, 'audio/mpeg')
    await this.save(clip.id, { status: 'READY', storageKey, error: null })
    this.logger.log(`event=voice_job_ready clip=${clip.id} seconds=${Math.round(age / 1000)}`)
  }

  /** The job itself is lost, so the next try needs a new one. */
  private async startAgain(clip: Clip, reason: string) {
    await this.setBack(clip, new YarnGptError(reason, true), { jobId: null, jobStartedAt: null, jobKey: randomUUID() })
  }

  private async setBack(clip: Clip, error: unknown, extra: object = {}) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500)
    const known = error instanceof YarnGptError ? error : null
    // Waiting out a limit or an outage is not this part's fault, so it does not use up a try
    const waiting = !!known?.retry && (known.waitMs > 0 || this.yarn.resting())
    const attempts = clip.attempts + (waiting ? 0 : 1)
    if ((known && !known.retry) || attempts >= MAX_ATTEMPTS) {
      this.logger.error(`event=voice_job_failed clip=${clip.id} attempts=${attempts} error=${message}`)
      await this.save(clip.id, { status: 'FAILED', attempts, error: message })
      return
    }
    const wait = Math.max(known?.waitMs ?? 0, Math.min(120_000, 5000 * 2 ** Math.max(0, attempts - 1)))
    await this.save(clip.id, { ...extra, attempts, error: message, nextAttemptAt: new Date(Date.now() + Math.min(wait, 30 * 60_000)) })
  }
}
