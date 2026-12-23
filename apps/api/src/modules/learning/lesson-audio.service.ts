import { EntitlementsService } from '../entitlements/entitlements.service'
import { Injectable, Logger, NotFoundException } from '@nestjs/common'
import { Prisma } from '@assessiq/db'
import { AuthUser, type LessonVisual } from '@assessiq/types'
import { PrismaService } from '../prisma/prisma.service'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'
import { StorageService } from '../storage/storage.service'
import { isPremium } from '../billing/premium'
import type { LessonContent } from '../ai/ai.service'
import { LessonsService } from './lessons.service'
import { isDrawn } from './lesson-visuals'
import { blockHash, buildNarration, buildSpeechScript, SCRIPT_VERSION, type SpeechBlock, type SpeechScript } from './lesson-speech'
import { YarnGptClient, YarnGptError, type VoiceOutage } from './yarngpt.client'

const PROVIDER = 'yarngpt'
// A job still unfinished after this long is treated as failed, so it can be retried
const PENDING_TIMEOUT_MS = 10 * 60_000
const URL_SECONDS = 60 * 60
// Namespaces the advisory lock that serialises one user's voice requests
const VOICE_LOCK = 610101301

export type Unavailable = VoiceOutage | 'paused' | 'allowance' | 'failed'
export type BlockAudio =
  | { status: 'ready'; url: string }
  | { status: 'pending' }
  | { status: 'missing' }
  | { status: 'unavailable'; reason: Unavailable; message: string }

const MESSAGES: Record<Unavailable, string> = {
  not_configured: 'The Nigerian voice is not switched on yet.',
  down: 'The Nigerian voice is not responding right now.',
  out_of_credit: 'The Nigerian voice is resting for today.',
  paused: 'The Nigerian voice is paused for now.',
  allowance: 'You have used this month’s Nigerian voice allowance.',
  failed: 'This part could not be voiced.',
}
const unavailable = (reason: Unavailable): BlockAudio => ({ status: 'unavailable', reason, message: MESSAGES[reason] })

const monthStart = (now = new Date()) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))

/**
 * Premium read-aloud. Each lesson part is voiced on demand once, stored, and then
 * replayed for every learner of that lesson at no further cost. Learners spend a
 * monthly character allowance (bigger with premium); whenever the voice cannot be
 * used the page reads with the phone's own voice instead.
 */
@Injectable()
export class LessonAudioService {
  private readonly logger = new Logger(LessonAudioService.name)
  private readonly scripts = new Map<string, SpeechScript>()
  private readonly finishing = new Set<string>()

  constructor(
    private readonly prisma: PrismaService,
    private readonly lessons: LessonsService,
    private readonly settings: RuntimeSettingsService,
    private readonly storage: StorageService,
    private readonly yarn: YarnGptClient,
    private readonly entitlements?: EntitlementsService,
  ) {}

  /** Lesson versions never change, so a script is built once per version. */
  private async script(lessonId: string, user: AuthUser) {
    const lesson = await this.lessons.readableLesson(lessonId, user)
    let script = this.scripts.get(lesson.id)
    if (!script) {
      script = await buildSpeechScript(lesson.content as unknown as LessonContent)
      if (this.scripts.size >= 200) this.scripts.delete(this.scripts.keys().next().value!)
      this.scripts.set(lesson.id, script)
    }
    return script
  }

  /** Steps of one diagram: "visual-2" came with the lesson, "explainer-<id>" was asked for later. */
  private async narrationBlocks(lessonId: string, speechId: string, user: AuthUser): Promise<SpeechBlock[]> {
    const [, kind, key] = /^(visual|explainer)-([a-z0-9]+)$/.exec(speechId) ?? []
    const lesson = await this.lessons.readableLesson(lessonId, user)
    const visual =
      kind === 'visual'
        ? (lesson.content as { visuals?: LessonVisual[] }).visuals?.[Number(key)]
        : kind === 'explainer'
          ? ((await this.prisma.lessonExplainer.findFirst({ where: { id: key, lessonId } }))?.visual as unknown as
              | LessonVisual
              | undefined)
          : undefined
    if (!visual || !isDrawn(visual)) throw new NotFoundException('That diagram was not found')
    return buildNarration(speechId, visual)
  }

  private async allowance(userId: string) {
    const [premium, premiumChars, freeChars] = await Promise.all([
      isPremium(this.prisma, userId),
      this.settings.get<number>('voice.premiumMonthlyChars'),
      this.settings.get<number>('voice.freeMonthlyChars'),
    ])
    const used = await this.usedChars(this.prisma, { requestedById: userId })
    const limit = this.entitlements ? (await this.entitlements.resolve(userId)).limits.voiceChars ?? Number.MAX_SAFE_INTEGER : premium ? premiumChars : freeChars
    return { premium, limit, used, remaining: Math.max(0, limit - used) }
  }

  private async usedChars(db: Prisma.TransactionClient | PrismaService, where: Prisma.LessonAudioClipWhereInput) {
    const sum = await db.lessonAudioClip.aggregate({
      where: { ...where, status: { not: 'FAILED' }, createdAt: { gte: monthStart() } },
      _sum: { chars: true },
    })
    return sum._sum.chars ?? 0
  }

  private async voiceBlocked(): Promise<Unavailable | null> {
    if (await this.settings.get<boolean>('voice.paused')) return 'paused'
    return this.yarn.outage()
  }

  /** The words to read, plus whether the Nigerian voice can be used for them. */
  async overview(lessonId: string, user: AuthUser) {
    const script = await this.script(lessonId, user)
    return this.describe(lessonId, script, user)
  }

  /** The same, for the steps of one animated diagram. */
  async narration(lessonId: string, speechId: string, user: AuthUser) {
    const blocks = await this.narrationBlocks(lessonId, speechId, user)
    return this.describe(lessonId, { version: SCRIPT_VERSION, blocks }, user)
  }

  private async describe(lessonId: string, script: SpeechScript, user: AuthUser) {
    const voice = await this.settings.get<string>('voice.name')
    const hashes = script.blocks.map((b) => blockHash(b, voice))
    const [ready, allowance, blocked] = await Promise.all([
      this.prisma.lessonAudioClip.findMany({
        where: { lessonId, voice, status: 'READY', textHash: { in: hashes } },
        select: { blockId: true },
      }),
      this.allowance(user.id),
      this.voiceBlocked(),
    ])
    return {
      version: script.version,
      blocks: script.blocks.map((b) => ({ ...b, chars: b.sentences.join(' ').length })),
      voice: {
        available: !blocked,
        reason: blocked,
        message: blocked ? MESSAGES[blocked] : null,
        premium: allowance.premium,
        monthlyChars: allowance.limit,
        remainingChars: allowance.remaining,
        readyBlocks: ready.map((r) => r.blockId),
      },
    }
  }

  /**
   * Returns the stored audio for one part, or its progress. With start, voices the
   * part if it has not been voiced yet, spending the learner's allowance.
   */
  async blockAudio(lessonId: string, blockId: string, user: AuthUser, start: boolean): Promise<BlockAudio> {
    const step = /^((?:visual|explainer)-[a-z0-9]+)-\d+$/.exec(blockId)
    const blocks = step
      ? await this.narrationBlocks(lessonId, step[1]!, user)
      : (await this.script(lessonId, user)).blocks
    const block = blocks.find((b) => b.id === blockId)
    if (!block) throw new NotFoundException('That part of the lesson has nothing to read')
    const voice = await this.settings.get<string>('voice.name')
    const key = { lessonId, blockId, textHash: blockHash(block, voice), voice }

    let clip = await this.prisma.lessonAudioClip.findUnique({ where: { lessonId_blockId_textHash_voice: key } })
    if (clip?.status === 'READY' && clip.storageKey)
      return { status: 'ready', url: await this.storage.getSignedDownloadUrl(clip.storageKey, URL_SECONDS) }
    if (clip?.status === 'PENDING') return this.progress(clip)
    if (!start) return clip ? unavailable('failed') : { status: 'missing' }

    const blocked = await this.voiceBlocked()
    if (blocked) return unavailable(blocked)

    const text = block.sentences.join(' ')
    const [premiumChars, freeChars, globalChars] = await Promise.all([
      this.settings.get<number>('voice.premiumMonthlyChars'),
      this.settings.get<number>('voice.freeMonthlyChars'),
      this.settings.get<number>('voice.globalMonthlyChars'),
    ])

    // Check the allowance and claim the part in one step, so parallel taps cannot overspend
    const claimed = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${VOICE_LOCK}::int, hashtext(${user.id}))`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(610101305::bigint)`
      const existing = await tx.lessonAudioClip.findUnique({ where: { lessonId_blockId_textHash_voice: key } })
      if (existing && existing.status !== 'FAILED') return { clip: existing, fresh: false as const }
      const limit = this.entitlements ? (await this.entitlements.resolve(user.id, tx)).limits.voiceChars ?? Number.MAX_SAFE_INTEGER : (await isPremium(tx, user.id)) ? premiumChars : freeChars
      const [mine, everyone] = await Promise.all([
        this.usedChars(tx, { requestedById: user.id }),
        this.usedChars(tx, {}),
      ])
      if (mine + text.length > limit) return { reason: 'allowance' as const }
      if (everyone + text.length > globalChars) return { reason: 'out_of_credit' as const }
      if (existing) await tx.lessonAudioClip.delete({ where: { id: existing.id } })
      const created = await tx.lessonAudioClip.create({
        data: { ...key, provider: PROVIDER, chars: text.length, requestedById: user.id },
      })
      return { clip: created, fresh: true as const }
    })
    if ('reason' in claimed) return unavailable(claimed.reason!)
    clip = claimed.clip
    if (!claimed.fresh) return clip.status === 'READY' ? this.blockAudio(lessonId, blockId, user, false) : this.progress(clip)

    try {
      // The clip id is the idempotency key: a retried request is billed once
      const jobId = await this.yarn.createJob(text, voice, clip.id)
      await this.prisma.lessonAudioClip.update({ where: { id: clip.id }, data: { jobId } })
      this.logger.log(`event=voice_job_started clip=${clip.id} chars=${text.length} user=${user.id}`)
      return { status: 'pending' }
    } catch (error) {
      await this.fail(clip.id, error)
      return unavailable(error instanceof YarnGptError && error.outage ? error.outage : 'failed')
    }
  }

  private async fail(clipId: string, error: unknown) {
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500)
    await this.prisma.lessonAudioClip.updateMany({ where: { id: clipId, status: 'PENDING' }, data: { status: 'FAILED', error: message } })
  }

  /** Checks an unfinished job and stores its audio once ready. */
  private async progress(clip: { id: string; lessonId: string; jobId: string | null; createdAt: Date }): Promise<BlockAudio> {
    if (Date.now() - clip.createdAt.getTime() > PENDING_TIMEOUT_MS) {
      await this.fail(clip.id, new Error('Timed out'))
      return unavailable('failed')
    }
    if (!clip.jobId || this.finishing.has(clip.id)) return { status: 'pending' }
    this.finishing.add(clip.id)
    try {
      const job = await this.yarn.jobState(clip.jobId)
      if (job.state === 'running') return { status: 'pending' }
      if (job.state === 'failed') {
        await this.fail(clip.id, new Error(job.message))
        return unavailable('failed')
      }
      const audio = await this.yarn.download(job.audioUrl)
      const storageKey = `lesson-audio/${clip.lessonId}/${clip.id}.mp3`
      await this.storage.uploadBuffer(storageKey, audio, 'audio/mpeg')
      await this.prisma.lessonAudioClip.updateMany({
        where: { id: clip.id, status: 'PENDING' },
        data: { status: 'READY', storageKey, error: null },
      })
      return { status: 'ready', url: await this.storage.getSignedDownloadUrl(storageKey, URL_SECONDS) }
    } catch (error) {
      // Outages leave the job pending to try again; a broken result fails the part
      if (error instanceof YarnGptError && error.outage) return { status: 'pending' }
      this.logger.error(`event=voice_job_failed clip=${clip.id} error=${error instanceof Error ? error.message : error}`)
      await this.fail(clip.id, error)
      return unavailable('failed')
    } finally {
      this.finishing.delete(clip.id)
    }
  }
}
