import { createHash } from 'crypto'
import katex from 'katex'
import type { LessonVisual } from '@assessiq/types'
import type { LessonContent } from '../ai/ai.service'

/**
 * Turns a stored lesson into what is read aloud. The phone voice and the premium
 * voice both speak exactly these words: citations are dropped, formulas become
 * words, and phonetic symbols (which voices cannot pronounce) are named instead.
 * Bump SCRIPT_VERSION when the wording changes, so stored audio is remade.
 */
export const SCRIPT_VERSION = 'speech/2026-12-10.1'

export interface SpeechBlock {
  /** Matches data-speech-block on the lesson page, for highlighting */
  id: string
  title: string
  sentences: string[]
  /** The part of the page to highlight, when it is not the id: long parts are read in pieces */
  onPage?: string
}
export interface SpeechScript {
  version: string
  blocks: SpeechBlock[]
}

// ─── Maths ──────────────────────────────────────────────────────────────────

type Sre = {
  setupEngine: (o: Record<string, string>) => Promise<void>
  engineReady: () => Promise<void>
  toSpeech: (mathml: string) => string
}
let sre: Promise<Sre | null> | null = null

/** Loads the maths-to-speech engine once. If it fails, formulas fall back to a plain reading. */
export function speechEngine(): Promise<Sre | null> {
  sre ??= (async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const engine = require('speech-rule-engine') as Sre
      await engine.setupEngine({ locale: 'en', domain: 'clearspeak', modality: 'speech', markup: 'none' })
      await engine.engineReady()
      return engine
    } catch {
      return null
    }
  })()
  return sre
}

const GREEK_CAPITALS: Record<string, string> = {
  Delta: 'delta', Omega: 'omega', Sigma: 'capital sigma', Pi: 'capital pi', Theta: 'capital theta',
  Phi: 'capital phi', Lambda: 'capital lambda', Gamma: 'capital gamma', Psi: 'capital psi',
}

/** Chemical formulas such as H_2SO_4 read better as "H 2 S O 4" than "H sub 2 of S O sub 4". */
function chemistry(body: string) {
  const plain = body.replace(/[_^]\{?([0-9+\-]+)\}?/g, ' $1 ').replace(/[{}\s]+/g, ' ')
  return plain.replace(/([A-Z][a-z]?)/g, ' $1 ').replace(/\s+/g, ' ').trim()
}

function prepareLatex(latex: string) {
  return (
    latex
      .replace(/\\ce\{([^{}]*)\}/g, (_, b: string) => `\\text{${chemistry(b)}}`)
      // \mathrm{H_2O}: element symbols with numeric subscripts are chemistry
      .replace(/\\mathrm\{((?:[A-Z][a-z]?(?:_\{?\d+\}?)?|[()])+(?:\^\{?[0-9]*[+\-]\}?)?)\}/g, (m, b: string) =>
        /[A-Z]/.test(b) && /_/.test(b) ? `\\text{${chemistry(b)}}` : m,
      )
      // Units and words written upright: read as words, not letter by letter
      .replace(/\\mathrm\{([A-Za-z ,./]+)\}/g, '\\text{$1}')
      .replace(/\^\s*\{?\\circ\}?/g, '\\text{ degrees}')
      .replace(/\\vec\{([^{}]+)\}/g, '\\text{vector }$1')
      .replace(/\\(Delta|Omega|Sigma|Pi|Theta|Phi|Lambda|Gamma|Psi)\b/g, (_, g: string) => `\\text{ ${GREEK_CAPITALS[g]} }`)
  )
}

function tidySpeech(s: string) {
  return s
    .replace(/\bnormal\s+/g, '')
    .replace(/\bcap\s+/g, '')
    .replace(/percent sign/g, 'percent')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Plain-language fallback when the speech engine is unavailable. */
function roughSpeech(latex: string) {
  return latex
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1 over $2')
    .replace(/\\sqrt\{([^{}]*)\}/g, 'the square root of $1')
    .replace(/\^2\b|\^\{2\}/g, ' squared')
    .replace(/\^\{?([^{}\s]+)\}?/g, ' to the power $1')
    .replace(/_\{?([^{}\s]+)\}?/g, ' $1')
    .replace(/\\times/g, ' times ')
    .replace(/\\pm/g, ' plus or minus ')
    .replace(/\\(?:le|leq)\b/g, ' less than or equal to ')
    .replace(/\\(?:ge|geq)\b/g, ' greater than or equal to ')
    .replace(/\\([a-zA-Z]+)/g, ' $1 ')
    .replace(/=/g, ' equals ')
    .replace(/\+/g, ' plus ')
    .replace(/(?<=\s|^)-(?=\s|\w)/g, ' minus ')
    .replace(/[{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function mathToSpeech(latex: string, engine: Sre | null) {
  const prepared = prepareLatex(latex)
  if (engine) {
    try {
      const html = katex.renderToString(prepared, { output: 'mathml', throwOnError: true, strict: 'ignore' })
      const mathml = html.match(/<math[\s\S]*<\/math>/)?.[0].replace(/<annotation[\s\S]*?<\/annotation>/, '')
      if (mathml) {
        const spoken = tidySpeech(engine.toSpeech(mathml))
        if (spoken) return spoken
      }
    } catch {
      /* fall through to the rough reading */
    }
  }
  return roughSpeech(latex)
}

// ─── Text ───────────────────────────────────────────────────────────────────

// Same rules as the on-screen renderer (lib/math.ts in the apps)
const MATH = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d)/g

// Letters only found in phonetic transcription; plain words in slashes stay readable
const IPA = /[ɐ-ʯˈˌːˑ̃θðŋʃʒʤʧæɑɒɔəɛɜɪʊʌ]/
const IPA_SPAN = /\/[^/\n]{1,40}\/|\[[^\]\n]{1,40}\]/g

export function speakableText(text: string, engine: Sre | null) {
  let out = text.replace(MATH, (_m, d1, d2, i1, i2) => ` ${mathToSpeech((d1 ?? d2 ?? i1 ?? i2 ?? '').trim(), engine)} `)
  out = out
    .replace(/\[S\d+\]/g, '') // citations
    .replace(IPA_SPAN, (span) => (IPA.test(span) ? ' the symbol on screen ' : span))
    .replace(/\b(the|a|an)\s+the symbol on screen/gi, (_m, article: string) =>
      `${article[0] === article[0]!.toUpperCase() ? 'The' : 'the'} symbol on screen`)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // links keep their text
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|\*|_)(?=\S)([^*_\n]+?)(?<=\S)\1/g, '$2')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[ \t]+/g, ' ')
  return out.replace(/\s*\n\s*/g, '\n').trim()
}

const MAX_SENTENCE = 220

/** Short sentences keep phone voices reliable (Chrome stops long utterances). */
export function toSentences(text: string): string[] {
  const out: string[] = []
  for (const line of text.split('\n')) {
    const parts = line.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)
    for (let part of parts) {
      part = part.trim()
      if (!part) continue
      while (part.length > MAX_SENTENCE) {
        const window = part.slice(0, MAX_SENTENCE)
        const cut = Math.max(window.lastIndexOf('; '), window.lastIndexOf(', '), window.lastIndexOf(' '))
        const at = cut > 60 ? cut + 1 : MAX_SENTENCE
        out.push(part.slice(0, at).trim())
        part = part.slice(at).trim()
      }
      if (part) out.push(/[.!?:]$/.test(part) ? part : `${part}.`)
    }
  }
  return out
}

// Recordings are made piece by piece. A short first piece means sound starts soon; longer ones
// after it keep the number of requests to the voice service down.
const FIRST_PIECE = 500
const PIECE = 1500

/** Splits long blocks between sentences. The first piece keeps the block's own id. */
export function inPieces(blocks: SpeechBlock[]): SpeechBlock[] {
  return blocks.flatMap((block, at) => {
    const pieces: string[][] = [[]]
    let size = 0
    for (const sentence of block.sentences) {
      const most = at === 0 && pieces.length === 1 ? FIRST_PIECE : PIECE
      if (size && size + sentence.length > most) {
        pieces.push([])
        size = 0
      }
      pieces.at(-1)!.push(sentence)
      size += sentence.length + 1
    }
    if (pieces.length === 1) return [block]
    return pieces.map((sentences, i) => ({
      id: i ? `${block.id}-p${i + 1}` : block.id,
      title: `${block.title} (${i + 1} of ${pieces.length})`,
      sentences,
      onPage: block.id,
    }))
  })
}

// ─── Lesson ─────────────────────────────────────────────────────────────────

export async function buildSpeechScript(content: LessonContent): Promise<SpeechScript> {
  const engine = await speechEngine()
  const say = (t: string | undefined | null) => (t ? speakableText(t, engine) : '')
  const blocks: SpeechBlock[] = []
  const add = (id: string, title: string, parts: string[]) => {
    const sentences = toSentences(parts.filter(Boolean).join('\n'))
    if (sentences.length) blocks.push({ id, title, sentences })
  }

  add('intro', 'What you’ll learn', [
    content.objectives?.length ? `In this lesson you will learn to: ${content.objectives.map(say).join('; ')}` : '',
    say(content.introduction),
  ])
  content.sections?.forEach((s, i) => add(`section-${i}`, `${i + 1}. ${s.heading}`, [`${say(s.heading)}.`, say(s.body)]))
  content.workedExamples?.forEach((w, i) =>
    add(`example-${i}`, `Worked example: ${w.title}`, [
      `Worked example: ${say(w.title)}.`,
      say(w.problem),
      ...w.steps.map((step, j) => `Step ${j + 1}: ${say(step)}`),
      `Answer: ${say(w.answer)}`,
    ]),
  )
  if (content.keyTerms?.length)
    add('terms', 'Key terms', ['Key terms.', ...content.keyTerms.map((k) => `${say(k.term)}: ${say(k.definition)}`)])
  if (content.applications?.length) add('practice', 'In practice', ['In practice.', ...content.applications.map(say)])
  if (content.summary?.length) add('summary', 'Summary', ['Summary.', ...content.summary.map(say)])

  return { version: SCRIPT_VERSION, blocks: inPieces(blocks) }
}

/** One block per step, so the picture and the voice move together. */
export async function buildNarration(speechId: string, visual: LessonVisual): Promise<SpeechBlock[]> {
  const engine = await speechEngine()
  const say = (t: string) => speakableText(t, engine)
  return visual.steps.map((step, i) => ({
    id: `${speechId}-${i}`,
    title: step.label,
    sentences: toSentences(
      [
        i === 0 ? say(visual.title) : '',
        say(step.label),
        say(step.detail),
        i === visual.steps.length - 1 ? say(visual.caption) : '',
      ]
        .filter(Boolean)
        .join('\n'),
    ),
  }))
}

/** Identifies the exact words of one block, so stored audio is reused only for identical text. */
export function blockHash(block: SpeechBlock, voice: string) {
  return createHash('sha256').update(`${SCRIPT_VERSION}\n${voice}\n${block.sentences.join('\n')}`).digest('hex')
}
