import { describe, expect, it } from 'vitest'
import { cleanGeneratedQuestions, coverageExcerpt, mentionsSource, mixOptions, stripSourceReferences } from './question-quality'

describe('stripSourceReferences', () => {
  it.each([
    ['According to the notes, what is osmosis?', 'What is osmosis?'],
    ['Based on the lecture notes, define entropy.', 'Define entropy.'],
    ['From the provided text, which organelle makes ATP?', 'Which organelle makes ATP?'],
    ['Which gas is released, as stated in the notes?', 'Which gas is released?'],
    ['Photosynthesis (as discussed in the lecture) needs light.', 'Photosynthesis needs light.'],
    ['As described in the material, an image is a function f(x, y).', 'An image is a function f(x, y).'],
  ])('%s', (input, expected) => expect(stripSourceReferences(input)).toBe(expected))

  it('leaves ordinary questions alone', () => {
    for (const q of ['What is the text field in HTML forms used for?', 'Explain how a material’s Young modulus is measured.'])
      expect(stripSourceReferences(q)).toBe(q)
  })
})

describe('mentionsSource', () => {
  it('catches leftover references, not subject words', () => {
    expect(mentionsSource('What do the lecture notes say about mitosis?')).toBe(true)
    expect(mentionsSource('Which example does the lecturer give?')).toBe(true)
    expect(mentionsSource('In the passage, what does the author argue?')).toBe(true)
    expect(mentionsSource('Which material has the highest tensile strength?')).toBe(false)
    expect(mentionsSource('What does a text editor do?')).toBe(false)
  })
})

describe('cleanGeneratedQuestions', () => {
  it('cleans phrasing and drops questions that still lean on the notes', () => {
    const { kept, dropped } = cleanGeneratedQuestions([
      { type: 'MCQ', questionText: 'According to the notes, what is 2 + 2?', options: [{ key: 'A', text: '4' }], correctAnswer: 'A', explanation: 'As stated in the notes, 2 + 2 = 4.' },
      { type: 'SHORT_ANSWER', questionText: 'What example do the class notes use for perspective?', correctAnswer: 'A tree' },
    ])
    expect(dropped).toBe(1)
    expect(kept[0]).toMatchObject({ questionText: 'What is 2 + 2?', explanation: '2 + 2 = 4.' })
  })
})

describe('answers that give themselves away', () => {
  const mcq = (texts: string[], correctAnswer = 'A', explanation = 'Because.') => ({
    type: 'MCQ' as const,
    questionText: 'Which?',
    options: texts.map((text, i) => ({ key: 'ABCD'[i]!, text, mistake: 'Mixes up two ideas' })),
    correctAnswer,
    explanation,
  })
  const even = ['one', 'two', 'three', 'four']

  it('sets aside a right answer far longer than the others', () => {
    const long = mcq(['Entering a system without any lawful permission to do so', 'Saving a file', 'Charging', 'Typing'])
    const { kept, guessable, dropped } = cleanGeneratedQuestions([long, mcq(even)])
    expect([kept.length, guessable.length, dropped]).toEqual([1, 1, 1])
  })
  it('never shows a student the reason an option is wrong', () =>
    expect(JSON.stringify(cleanGeneratedQuestions([mcq(even)]).kept)).not.toContain('Mixes up'))
  it('spreads the right answer evenly over the letters and keeps it right', () => {
    const mixed = mixOptions(Array.from({ length: 8 }, () => mcq(even)))
    expect(mixed.map((q) => q.correctAnswer).sort().join('')).toBe('AABBCCDD')
    for (const q of mixed) {
      expect(q.options!.find((o) => o.key === q.correctAnswer)!.text).toBe('one')
      expect(q.options!.map((o) => o.key).join('')).toBe('ABCD')
      expect(q.options!.map((o) => o.text).sort()).toEqual([...even].sort())
    }
  })
  it('leaves a question alone when its explanation names a letter', () => {
    const q = mcq(even, 'A', 'Option B is wrong because it is two.')
    expect(mixOptions([q])[0]).toBe(q)
  })
})

describe('coverageExcerpt', () => {
  it('keeps short material whole and samples long material from start to end', () => {
    expect(coverageExcerpt('short notes', 100)).toBe('short notes')
    const long = Array.from({ length: 400 }, (_, i) => `Paragraph ${i} explains a concept.`).join('\n\n')
    const excerpt = coverageExcerpt(long, 3000)
    expect(excerpt.length).toBeLessThanOrEqual(3000)
    expect(excerpt).toContain('Paragraph 0 ')
    expect(excerpt).toMatch(/Paragraph 39\d /)
    expect(excerpt.split('[…]')).toHaveLength(6)
  })
})
