import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { Prisma } from '@assessiq/db'
import { AuthUser } from '@assessiq/types'
import { EntitlementsService } from '../entitlements/entitlements.service'
import { PrismaService } from '../prisma/prisma.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { StorageService } from '../storage/storage.service'
import { LessonRecorderService } from './lesson-recorder.service'
import { LessonScriptService, spoken } from './lesson-script.service'
import { blockHash, type SpeechBlock, type SpeechScript } from './lesson-speech'
import { LessonsService } from './lessons.service'
import { YarnGptClient, type VoiceOutage } from './yarngpt.client'

const PROVIDER = 'yarngpt'
const URL_SECONDS = 60 * 60
// A part that failed is left alone this long before a student's tap tries it again
const RETRY_FAILED_MS = 10 * 60_000
// Namespaces the advisory lock that serialises one user's voice requests
const VOICE_LOCK = 610101301

export type Unavailable = VoiceOutage | 'paused' | 'allowance' | 'shared_limit' | 'failed'
export type BlockAudio =
  | { status: 'ready'; url: string }
  | { status: 'pending' }
  | { status: 'missing' }
  | { status: 'unavailable'; reason: Unavailable; message: string }

const MESSAGES: Record<Unavailable, string> = {
  not_configured: 'The Nigerian voice is not switched on yet.',
  down: 'The Nigerian voice is having trouble right now.',
  busy: 'The Nigerian voice has done all it can today. It will be back tomorrow.',
  out_of_credit: 'The Nigerian voice is resting for now.',
  shared_limit: 'The Nigerian voice has no more new recordings this month.',
  paused: 'The Nigerian voice is paused for now.',
  allowance: 'You have used this month’s Nigerian voice lessons.',
  failed: 'This part could not be recorded.',
}
const NOT_INCLUDED = 'New lessons in the Nigerian voice come with Premium.'
const unavailable = (reason: Unavailable, message = MESSAGES[reason]): BlockAudio => ({ status: 'unavailable', reason, message })

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
type DB = Prisma.TransactionClient

/**
 * Premium read-aloud. The first listener has the whole lesson recorded in the background; the
 * recording is stored and replayed for everyone who can read that lesson at no further cost.
 * Learners are limited by lessons a month. Whatever is not recorded, the phone's own voice reads.
 */
@Injectable()
export class LessonAudioService {
  private readonly logger = new Logger(LessonAudioService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly lessons: LessonsService,
    private readonly settings: RuntimeSettingsService,
    private readonly storage: StorageService,
    private readonly yarn: YarnGptClient,
    private readonly entitlements: EntitlementsService,
    private readonly scripts: LessonScriptService,
    private readonly recorder: LessonRecorderService,
  ) {}

  private async voiceBlocked(): Promise<Unavailable | null> {
    if (await this.settings.get<boolean>('voice.paused')) return 'paused'
    return this.yarn.outage()
  }

  /** Whether this learner may have this lesson recorded. Once begun, a lesson stays theirs. */
  private async allowance(userId: string, lessonId: string, db: DB = this.prisma) {
    const [{ limits, tier }, used, begun] = await Promise.all([
      this.entitlements.resolve(userId, db),
      this.entitlements.voiceLessonsUsed(userId, db),
      db.lessonAudioClip.count({ where: { lessonId, requestedById: userId, status: { not: 'FAILED' } } }),
    ])
    const limit = limits.voiceLessons
    const left = limit === null ? null : Math.max(0, limit - used)
    return { premium: tier === 'PREMIUM', limit, left, allowed: limit !== 0 && (begun > 0 || left === null || left > 0) }
  }

  /** The words to read, plus which parts have a Nigerian recording and whether more can be made. */
  async overview(lessonId: string, user: AuthUser) {
    const lesson = await this.lessons.readableLesson(lessonId, user)
    return this.describe(lessonId, await this.scripts.whole(lesson), user)
  }

  /** The same, for the steps of one animated diagram. */
  async narration(lessonId: string, speechId: string, user: AuthUser) {
    const lesson = await this.lessons.readableLesson(lessonId, user)
    return this.describe(lessonId, await this.scripts.diagram(lesson, speechId), user)
  }

  private async clips(lessonId: string, blocks: SpeechBlock[], voice: string, db: DB = this.prisma) {
    return db.lessonAudioClip.findMany({
      where: { lessonId, voice, textHash: { in: blocks.map((b) => blockHash(b, voice)) } },
    })
  }

  private async describe(lessonId: string, script: SpeechScript, user: AuthUser) {
    const voice = await this.settings.get<string>('voice.name')
    const [clips, mine, blocked] = await Promise.all([
      this.clips(lessonId, script.blocks, voice),
      this.allowance(user.id, lessonId),
      this.voiceBlocked(),
    ])
    const readyBlocks = clips.filter((c) => c.status === 'READY').map((c) => c.blockId)
    const allReady = readyBlocks.length === script.blocks.length
    const reason: Unavailable | null = allReady ? null : (blocked ?? (mine.allowed ? null : 'allowance'))
    return {
      version: script.version,
      blocks: script.blocks,
      voice: {
        /** True when any of this can be heard in the Nigerian voice, now or once recorded. */
        available: !reason || readyBlocks.length > 0,
        reason,
        message: reason === 'allowance' && mine.limit === 0 ? NOT_INCLUDED : reason && MESSAGES[reason],
        premium: mine.premium,
        lessonsLimit: mine.limit,
        lessonsLeft: mine.left,
        readyBlocks,
      },
    }
  }

  /**
   * The recording of one part, or how it is coming along. With start, has everything around it
   * recorded too, beginning with this part because someone is waiting to hear it.
   */
  async blockAudio(lessonId: string, blockId: string, user: AuthUser, start: boolean): Promise<BlockAudio> {
    const lesson = await this.lessons.readableLesson(lessonId, user)
    const blocks = await this.scripts.around(lesson, blockId)
    const block = blocks.find((b) => b.id === blockId)
    if (!block) throw new NotFoundException('That part of the lesson has nothing to read')
    const voice = await this.settings.get<string>('voice.name')
    const key = { lessonId, blockId, textHash: blockHash(block, voice), voice }
    const clip = await this.prisma.lessonAudioClip.findUnique({ where: { lessonId_blockId_textHash_voice: key } })

    if (clip?.status === 'READY' && clip.storageKey)
      return { status: 'ready', url: await this.storage.getSignedDownloadUrl(clip.storageKey, URL_SECONDS) }
    const blocked = await this.voiceBlocked()
    if (blocked) return unavailable(blocked)
    if (clip?.status === 'FAILED' && (!start || Date.now() - clip.updatedAt.getTime() < RETRY_FAILED_MS))
      return unavailable('failed')
    if (!start) return { status: clip ? 'pending' : 'missing' }
    if (clip?.status === 'PENDING')
      await this.prisma.lessonAudioClip.updateMany({ where: { id: clip.id, jobId: null }, data: { wantedAt: new Date() } })

    const refused = await this.queue(lessonId, blocks, blockId, voice, user.id)
    // Someone else may already have this part under way even when this learner cannot ask for more
    if (refused && clip?.status !== 'PENDING')
      return refused === 'not_included' ? unavailable('allowance', NOT_INCLUDED) : unavailable(refused)
    this.recorder.wake()
    return { status: 'pending' }
  }

  /** Queues every part that has no recording, all or none. Returns why not, or null. */
  private async queue(lessonId: string, blocks: SpeechBlock[], first: string, voice: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      // Checking limits and queueing happen in one step, so parallel taps cannot overspend
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${VOICE_LOCK}::int, hashtext(${userId}))`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(610101305::bigint)`
      const clips = await this.clips(lessonId, blocks, voice, tx)
      const settled = (id: string) =>
        clips.some(
          (c) => c.blockId === id && (c.status !== 'FAILED' || Date.now() - c.updatedAt.getTime() < RETRY_FAILED_MS),
        )
      const missing = blocks.filter((b) => !settled(b.id))
      if (!missing.length) return null

      const mine = await this.allowance(userId, lessonId, tx)
      if (!mine.allowed) return mine.limit === 0 ? ('not_included' as const) : ('allowance' as const)
      const chars = missing.reduce((n, b) => n + spoken(b).length, 0)
      const [month, most] = await Promise.all([
        tx.lessonAudioClip.aggregate({
          where: { status: { not: 'FAILED' }, createdAt: { gte: monthStart() } },
          _sum: { chars: true },
        }),
        this.settings.get<number>('voice.globalMonthlyChars'),
      ])
      if ((month._sum.chars ?? 0) + chars > most) return 'shared_limit' as const

      const again = clips.filter((c) => c.status === 'FAILED' && missing.some((b) => b.id === c.blockId))
      if (again.length) await tx.lessonAudioClip.deleteMany({ where: { id: { in: again.map((c) => c.id) } } })
      const now = Date.now()
      await tx.lessonAudioClip.createMany({
        data: missing.map((b) => ({
          lessonId,
          blockId: b.id,
          textHash: blockHash(b, voice),
          voice,
          provider: PROVIDER,
          chars: spoken(b).length,
          requestedById: userId,
          position: blocks.indexOf(b),
          wantedAt: new Date(b.id === first ? now + 1 : now),
        })),
      })
      this.logger.log(`event=voice_queued lesson=${lessonId} parts=${missing.length} chars=${chars} user=${userId}`)
      return null
    })
  }

  /** For the owner: what was recorded, what is waiting, and why anything failed. */
  async health() {
    const day = new Date(Date.now() - 86_400_000)
    const [month, limit, lessons, waiting, failed, reasons, lately] = await Promise.all([
      this.prisma.lessonAudioClip.aggregate({
        where: { status: { not: 'FAILED' }, createdAt: { gte: monthStart() } },
        _sum: { chars: true },
      }),
      this.settings.get<number>('voice.globalMonthlyChars'),
      this.prisma.lessonAudioClip.groupBy({ by: ['lessonId'], where: { status: { not: 'FAILED' }, createdAt: { gte: monthStart() } } }),
      this.prisma.lessonAudioClip.count({ where: { status: 'PENDING' } }),
      this.prisma.lessonAudioClip.count({ where: { status: 'FAILED', updatedAt: { gt: day } } }),
      this.prisma.lessonAudioClip.groupBy({
        by: ['error'],
        where: { error: { not: null }, updatedAt: { gt: day } },
        _count: true,
        orderBy: { _count: { error: 'desc' } },
        take: 5,
      }),
      this.prisma.lessonAudioClip.findMany({
        where: { status: 'READY', jobStartedAt: { not: null } },
        orderBy: { updatedAt: 'desc' },
        take: 20,
        select: { jobStartedAt: true, updatedAt: true },
      }),
    ])
    const seconds = lately.map((c) => (c.updatedAt.getTime() - c.jobStartedAt!.getTime()) / 1000).sort((a, b) => a - b)
    const state = await this.voiceBlocked()
    return {
      state,
      message: state && MESSAGES[state],
      month: { chars: month._sum.chars ?? 0, limit, lessons: lessons.length },
      waiting,
      failedLast24h: failed,
      problems: reasons.map((r) => ({ reason: r.error, parts: r._count })),
      typicalSeconds: seconds.length ? Math.round(seconds[Math.floor(seconds.length / 2)]!) : null,
    }
  }
}
