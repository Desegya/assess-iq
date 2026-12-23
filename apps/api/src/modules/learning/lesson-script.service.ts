import { Injectable, NotFoundException } from '@nestjs/common'
import { type LessonVisual } from '@assessiq/types'
import type { LessonContent } from '../ai/ai.service'
import { PrismaService } from '../prisma/prisma.service'
import { blockHash, buildNarration, buildSpeechScript, SCRIPT_VERSION, type SpeechBlock, type SpeechScript } from './lesson-speech'
import { isDrawn } from './lesson-visuals'

/** A step of a diagram: "visual-2-0" came with the lesson, "explainer-<id>-0" was asked for later. */
const STEP = /^((?:visual|explainer)-[a-z0-9]+)-\d+$/

type Lesson = { id: string; content: unknown }

/** The exact words read aloud for a lesson or one of its diagrams. Knows nothing about who may listen. */
@Injectable()
export class LessonScriptService {
  // Lesson versions never change, so a script is built once per version
  private readonly built = new Map<string, SpeechScript>()

  constructor(private readonly prisma: PrismaService) {}

  async whole(lesson: Lesson) {
    let script = this.built.get(lesson.id)
    if (!script) {
      script = await buildSpeechScript(lesson.content as LessonContent)
      if (this.built.size >= 200) this.built.delete(this.built.keys().next().value!)
      this.built.set(lesson.id, script)
    }
    return script
  }

  async diagram(lesson: Lesson, speechId: string): Promise<SpeechScript> {
    const [, kind, key] = /^(visual|explainer)-([a-z0-9]+)$/.exec(speechId) ?? []
    const visual =
      kind === 'visual'
        ? (lesson.content as { visuals?: LessonVisual[] }).visuals?.[Number(key)]
        : kind === 'explainer'
          ? ((await this.prisma.lessonExplainer.findFirst({ where: { id: key, lessonId: lesson.id } }))
              ?.visual as unknown as LessonVisual | undefined)
          : undefined
    if (!visual || !isDrawn(visual)) throw new NotFoundException('That diagram was not found')
    return { version: SCRIPT_VERSION, blocks: await buildNarration(speechId, visual) }
  }

  /** Everything recorded together with one part: its whole lesson, or its whole diagram. */
  async around(lesson: Lesson, blockId: string): Promise<SpeechBlock[]> {
    const step = STEP.exec(blockId)
    const { blocks } = step ? await this.diagram(lesson, step[1]!) : await this.whole(lesson)
    if (!blocks.some((b) => b.id === blockId))
      throw new NotFoundException('That part of the lesson has nothing to read')
    return blocks
  }

  /** The words of a queued part, or null when they are no longer what was asked for. */
  async textOf(clip: { lessonId: string; blockId: string; textHash: string; voice: string }) {
    const lesson = await this.prisma.topicLesson.findUnique({
      where: { id: clip.lessonId },
      select: { id: true, content: true },
    })
    if (!lesson) return null
    try {
      const block = (await this.around(lesson, clip.blockId)).find((b) => b.id === clip.blockId)!
      return blockHash(block, clip.voice) === clip.textHash ? spoken(block) : null
    } catch (error) {
      if (error instanceof NotFoundException) return null
      throw error
    }
  }
}

export const spoken = (block: SpeechBlock) => block.sentences.join(' ')
