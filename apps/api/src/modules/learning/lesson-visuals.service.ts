import { EntitlementsService } from '../entitlements/entitlements.service'
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { randomUUID } from 'crypto'
import type { LessonVisual, LessonVisualPlan } from '@assessiq/types'
import { AiService, type LessonContent } from '../ai/ai.service'
import { StorageService } from '../storage/storage.service'
import { LessonIllustrationsService } from './lesson-illustrations.service'
import { canGenerateLessonVisuals, isDrawn, sanitizeVisualPlans } from './lesson-visuals'
import { PrismaService } from '../prisma/prisma.service'
import { isPremium } from '../billing/premium'
import { RuntimeSettingsService } from '../operations/runtime-settings.service'

const MAX_DIAGRAMS = 6
type VisualContext = { userId: string; organizationId?: string; relatedEntityId: string }
const reasonOf = (err: unknown) => (err instanceof Error ? err.message.slice(0, 200) : 'unknown')

@Injectable()
export class LessonVisualsService {
  private readonly logger = new Logger(LessonVisualsService.name)
  constructor(
    private readonly config: ConfigService,
    private readonly illustrations: LessonIllustrationsService,
    private readonly ai: AiService,
    private readonly storage: StorageService,
    private readonly prisma?: PrismaService,
    private readonly settings?: RuntimeSettingsService,
    private readonly entitlements?: EntitlementsService,
  ) {}

  /** Owner setting premium.lessonVisuals: premium (default), all, allowlist or off. */
  async canGenerate(userId: string) {
    if (this.settings && await this.settings.get<string>('premium.lessonVisuals') === 'off') return false
    if (this.entitlements) return (await this.entitlements.resolve(userId)).limits.visuals !== 0
    const access = this.settings
      ? await this.settings.get<string>('premium.lessonVisuals')
      : this.config.get<string>('LESSON_VISUALS_ACCESS', 'premium')
    return canGenerateLessonVisuals(
      access,
      userId,
      this.config.get<string>('LESSON_VISUALS_ALLOWED_USER_IDS', ''),
      access === 'premium' && !!this.prisma && (await isPremium(this.prisma, userId)),
    )
  }

  /** What one new lesson may contain for this learner. */
  async allowance(userId: string): Promise<{ diagrams: number; pictures: boolean }> {
    if (this.settings && (await this.settings.get<string>('premium.lessonVisuals')) === 'off')
      return { diagrams: 0, pictures: false }
    if (!this.entitlements) {
      const allowed = await this.canGenerate(userId)
      return { diagrams: allowed ? MAX_DIAGRAMS : 0, pictures: allowed }
    }
    const { limits } = await this.entitlements.resolve(userId)
    return {
      diagrams: Math.min(MAX_DIAGRAMS, limits.diagramsPerLesson ?? MAX_DIAGRAMS),
      pictures: limits.visuals !== 0 && this.illustrations.isConfigured(),
    }
  }

  async create(content: LessonContent, context: VisualContext): Promise<LessonVisual[]> {
    const allowed = await this.allowance(context.userId)
    const plans = content.visualPlans ?? []
    const [diagrams, picture] = await Promise.all([
      this.checked(content.sections, plans.filter(isDrawn).slice(0, allowed.diagrams), context),
      allowed.pictures ? this.picture(content, plans.find((p) => p.kind === 'illustration'), context) : null,
    ])
    return picture ? [...diagrams, picture] : diagrams
  }

  /** Only diagrams that a second look agrees with reach a learner. */
  private async checked(
    sections: LessonContent['sections'],
    plans: LessonVisualPlan[],
    context: VisualContext,
  ): Promise<LessonVisual[]> {
    if (!plans.length) return []
    try {
      const approved = new Set(await this.ai.reviewDrawnVisuals(sections, plans, context))
      if (approved.size < plans.length)
        this.logger.warn(`event=lesson_diagram_rejected count=${plans.length - approved.size}`)
      return plans.filter((_, i) => approved.has(i)).map(({ imagePrompt: _, ...visual }) => visual)
    } catch (err) {
      this.logger.warn(`event=lesson_diagram_unchecked reason=${reasonOf(err)}`)
      return []
    }
  }

  private async picture(content: LessonContent, plan: LessonVisualPlan | undefined, context: VisualContext) {
    const section = plan && content.sections[plan.sectionIndex]
    if (!plan || !section || !this.illustrations.isConfigured()) return null
    const reservation = this.entitlements
      ? await this.entitlements.reserve(context.userId, 'visuals').catch(() => null)
      : null
    if (this.entitlements && !reservation) return null
    let saved = false
    try {
      const image = await this.illustrations.generate(plan.imagePrompt, context)
      if (!(await this.ai.reviewLessonIllustration(image, `${section.heading}\n${section.body}`, plan, context))) {
        this.logger.warn('event=lesson_illustration_rejected')
        return null
      }
      const storageKey = `lesson-visuals/${context.relatedEntityId}/${randomUUID()}.png`
      await this.storage.uploadBuffer(storageKey, image, 'image/png')
      saved = true
      const { imagePrompt: _, ...visual } = plan
      return { ...visual, storageKey, bytes: image.length }
    } catch (err) {
      // Optional media must never lose an otherwise complete lesson.
      this.logger.warn(`event=lesson_illustration_unavailable reason=${reasonOf(err)}`)
      return null
    } finally {
      if (reservation) await this.entitlements!.finish(reservation.id, saved)
    }
  }

  /** One diagram for a part the learner is stuck on, or null if none could be drawn and checked. */
  async explain(
    course: string,
    topicName: string,
    section: { heading: string; body: string },
    alreadyShown: string[],
    context: VisualContext,
  ): Promise<LessonVisual | null> {
    const raw = await this.ai.explainVisually(course, topicName, section, alreadyShown, context)
    const clean = (v: unknown) => (typeof v === 'string' ? v.replace(/\s*\[S\d+\]/g, '').trim() : '')
    const plan = sanitizeVisualPlans([{ ...(raw as object), sectionIndex: 0 }], 1, clean).filter(isDrawn)
    return (await this.checked([section], plan, context))[0] ?? null
  }

  /** Called after lesson authorization. Never persist expiring signed URLs. */
  async forRead(content: Record<string, unknown>) {
    const { visualPlans: _, ...rest } = content
    if (!Array.isArray(content.visuals)) return rest
    return {
      ...rest,
      visuals: await Promise.all(
        (content.visuals as LessonVisual[]).map(async (visual, index) => {
          const { storageKey, url: _oldUrl, ...stored } = visual
          const publicVisual = isDrawn(visual) ? { ...stored, speechId: `visual-${index}` } : stored
          if (visual.kind !== 'illustration' || !storageKey?.startsWith('lesson-visuals/'))
            return publicVisual
          try {
            return {
              ...publicVisual,
              url: await this.storage.getSignedDownloadUrl(storageKey, 3600),
            }
          } catch {
            return publicVisual
          }
        }),
      ),
    }
  }

  async discard(visuals: LessonVisual[]) {
    await Promise.allSettled(
      visuals.filter((v) => v.storageKey).map((v) => this.storage.delete(v.storageKey!)),
    )
  }
}
