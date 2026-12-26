import type { RawGeneratedQuestion } from './ai.service'

/**
 * Questions go into real tests, so they must read like an examiner wrote them,
 * never like a summary of someone's notes. The prompt asks for that; this is the
 * safety net for the phrasing that still slips through.
 */

const SOURCE = String.raw`(?:(?:lecture|course|class|study|provided|given|above|following|uploaded)\s+)?(?:notes?|text|passage|material|materials|document|excerpts?|handout|slides?|reading|lecture|content)`
const OWNER = String.raw`(?:the|these|this|your|our|my)`
const VERBS = String.raw`(?:stated|described|explained|discussed|mentioned|noted|shown|outlined|defined|presented|taught|covered|highlighted|indicated|given)`

// "According to the notes, ..." / "Based on the lecture material, ..." at the start
const LEADING = new RegExp(
  String.raw`^\s*(?:according\s+to|based\s+on|as\s+${VERBS}\s+in|as\s+per|per|from|in|using)\s+${OWNER}\s+${SOURCE}(?:\s+(?:provided|given|above))?\s*,?\s*`,
  'i',
)
// ", as stated in the notes" / "(as discussed in the lecture)" anywhere
const INLINE = new RegExp(
  String.raw`\s*[,(]?\s*(?:as\s+(?:${VERBS}\s+)?(?:in|by)|according\s+to|based\s+on)\s+${OWNER}\s+${SOURCE}(?:\s+(?:provided|given|above))?\s*[,)]?`,
  'gi',
)
// What must never remain in a question or its options
const FLAGGED = new RegExp(
  [
    String.raw`\b(?:lecture|course|class|study)\s+notes\b`,
    String.raw`\b(?:the|these|this|your|our)\s+notes?\b`,
    String.raw`\bthe\s+(?:handout|excerpts?|lecturer|lecture\s+material|course\s+material)\b`,
    String.raw`\bthe\s+(?:provided|given|above|following|uploaded)\s+(?:text|passage|material|document|content)\b`,
    String.raw`\b(?:in|from|according\s+to|based\s+on)\s+the\s+(?:text|passage|document|material|lecture|slides?)\b`,
  ].join('|'),
  'i',
)

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Removes "according to the notes"-style phrasing, keeping the sentence grammatical. */
export function stripSourceReferences(text: string) {
  const before = text
  let out = text.replace(LEADING, '')
  out = out.replace(INLINE, ' ')
  out = out
    .replace(/\s+([,.;:?!)])/g, '$1')
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return out === before ? text : capitalize(out)
}

export function mentionsSource(text: string | undefined | null) {
  return !!text && FLAGGED.test(text)
}

/**
 * Cleans what can be cleaned and reports questions that still talk about the
 * notes, so the caller can replace them.
 */
export function cleanGeneratedQuestions(questions: RawGeneratedQuestion[]) {
  const kept: RawGeneratedQuestion[] = []
  /** Sound, but the right option stands out. Worth replacing, and usable if that fails. */
  const guessable: RawGeneratedQuestion[] = []
  let dropped = 0
  for (const q of questions) {
    const cleaned: RawGeneratedQuestion = {
      ...q,
      questionText: stripSourceReferences(q.questionText ?? ''),
      options: q.options?.map((o) => ({ key: o.key, text: stripSourceReferences(o.text ?? '') })), // drops the writer's own remarks,
      correctAnswer: typeof q.correctAnswer === 'string' ? stripSourceReferences(q.correctAnswer) : q.correctAnswer,
      explanation: q.explanation ? stripSourceReferences(q.explanation) : q.explanation,
    }
    const visible = [cleaned.questionText, ...(cleaned.options?.map((o) => o.text) ?? [])]
    if (!cleaned.questionText || visible.some(mentionsSource)) {
      dropped++
      continue
    }
    if (standsOut(cleaned)) {
      dropped++
      guessable.push(cleaned)
    } else kept.push(cleaned)
  }
  return { kept, dropped, guessable }
}

/** A right answer much longer than every wrong one can be picked without knowing anything. */
function standsOut({ type, options, correctAnswer }: RawGeneratedQuestion) {
  if (type !== 'MCQ' || !options) return false
  const right = options.find((o) => o.key === correctAnswer)?.text.length ?? 0
  const longest = Math.max(...options.filter((o) => o.key !== correctAnswer).map((o) => o.text.length), 1)
  return right > 30 && right > longest * 1.4
}

const NAMES_A_LETTER = /\b(?:[Oo]ptions?|[Aa]nswers?|[Cc]hoices?)\s+\(?[A-D]\b|\([A-D]\)|\b[A-D]\s+(?:is|are|was)\s+(?:in)?correct\b/

/**
 * Writers put the right option first far too often, so the places are dealt out evenly here.
 * An explanation that names a letter would become wrong, so that question is left as it is.
 */
export function mixOptions(questions: RawGeneratedQuestion[], random = Math.random) {
  const shuffle = <T>(list: T[]) => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[out[i], out[j]] = [out[j]!, out[i]!]
    }
    return out
  }
  let places: number[] = []
  return questions.map((q) => {
    const right = q.options?.find((o) => o.key === q.correctAnswer)
    if (q.type !== 'MCQ' || q.options?.length !== 4 || !right || NAMES_A_LETTER.test(q.explanation ?? '')) return q
    if (!places.length) places = shuffle([0, 1, 2, 3])
    const place = places.pop()!
    const texts = shuffle(q.options.filter((o) => o !== right)).map((o) => o.text)
    texts.splice(place, 0, right.text)
    return { ...q, options: texts.map((text, i) => ({ key: 'ABCD'[i]!, text })), correctAnswer: 'ABCD'[place]! }
  })
}

/**
 * Long notes are sampled evenly from start to end, so questions cover the whole
 * material instead of only its opening pages (often course administration).
 */
export function coverageExcerpt(text: string, budget: number, windows = 6) {
  const body = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (body.length <= budget) return body
  const size = Math.floor((budget - (windows - 1) * 8) / windows)
  const parts: string[] = []
  for (let w = 0; w < windows; w++) {
    let start = Math.floor(((body.length - size) * w) / (windows - 1))
    // Prefer to begin at a paragraph or sentence, not mid-word
    const paragraph = body.lastIndexOf('\n\n', start)
    if (paragraph >= 0 && start - paragraph < size / 4) start = paragraph + 2
    else {
      const sentence = body.lastIndexOf('. ', start)
      if (sentence >= 0 && start - sentence < size / 8) start = sentence + 2
    }
    parts.push(body.slice(start, start + size).trim())
  }
  return parts.join('\n\n[…]\n\n')
}
