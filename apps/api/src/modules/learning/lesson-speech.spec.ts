import { describe, expect, it } from 'vitest'
import { blockHash, buildNarration, buildSpeechScript, inPieces, mathToSpeech, speakableText, speechEngine, toSentences } from './lesson-speech'

describe('lesson speech', () => {
  it('narrates a diagram one step at a time, opening with its title and closing with what to notice', async () => {
    const blocks = await buildNarration('visual-1', {
      kind: 'process', sectionIndex: 0, title: 'Finding frequency', caption: 'Shorter waves are more frequent.', alt: 'x',
      steps: [
        { label: 'Time one wave', detail: 'Record $T$ in seconds [S1].' },
        { label: 'Divide', detail: 'Turn it upside down.' },
      ],
    })
    expect(blocks.map((b) => b.id)).toEqual(['visual-1-0', 'visual-1-1'])
    expect(blocks[0]!.sentences[0]).toBe('Finding frequency.')
    expect(blocks[0]!.sentences.join(' ')).not.toMatch(/\$|S1/)
    expect(blocks[1]!.sentences.at(-1)).toBe('Shorter waves are more frequent.')
  })

  it('reads formulas as words', async () => {
    const engine = await speechEngine()
    expect(engine).not.toBeNull()
    expect(mathToSpeech('x^2 + 3x - 4 = 0', engine)).toBe('x squared plus 3 x minus 4 equals 0')
    expect(mathToSpeech('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}', engine)).toMatch(/square root of b squared minus 4 a c/)
    expect(mathToSpeech('\\mathrm{H_2SO_4}', engine)).toBe('H 2 S O 4')
    expect(mathToSpeech('\\Delta H', engine)).toBe('delta H')
    expect(mathToSpeech('45^\\circ', engine)).toBe('45 degrees')
    expect(mathToSpeech('\\vec{F} = m\\vec{a}', engine)).toBe('vector F equals m vector a')
  })

  it('falls back to a plain reading without the engine', () => {
    expect(mathToSpeech('\\frac{a}{b} = x^2', null)).toBe('a over b equals x squared')
  })

  it('drops citations and markdown, names phonetic symbols, keeps prices and plain slashes', async () => {
    const engine = await speechEngine()
    const text = speakableText(
      '**Photosynthesis** makes sugar [S1]. The /ʃ/ sound in *ship*. Speed is 60 km/h. It costs $5 and $10. See [notes](https://x.test).',
      engine,
    )
    expect(text).toBe(
      'Photosynthesis makes sugar . The symbol on screen sound in ship. Speed is 60 km/h. It costs $5 and $10. See notes.',
    )
  })

  it('splits long text into short sentences', () => {
    const long = `${'word '.repeat(80).trim()}. Next one`
    const sentences = toSentences(long)
    expect(sentences.every((s) => s.length <= 220)).toBe(true)
    expect(sentences.at(-1)).toBe('Next one.')
    expect(toSentences('The value is 3.5 kg. Then stop.')).toEqual(['The value is 3.5 kg.', 'Then stop.'])
  })

  it('builds blocks that match the lesson layout and hashes them by exact words', async () => {
    const script = await buildSpeechScript({
      objectives: ['Solve $x^2 = 4$'],
      introduction: 'Quadratics appear everywhere.',
      sections: [{ heading: 'Factorising', body: 'Write $x^2 - 4$ as a product.' }],
      keyTerms: [{ term: 'Root', definition: 'A value that makes it zero.' }],
      workedExamples: [{ title: 'Simple case', problem: 'Solve $x^2=9$.', steps: ['Take roots.'], answer: '$x=\\pm 3$' }],
      applications: [],
      diagramIdeas: ['Draw a parabola'],
      summary: ['Roots solve equations.'],
      examQuestions: [{ question: 'Solve it', type: 'short' }],
    } as never)
    expect(script.blocks.map((b) => b.id)).toEqual(['intro', 'section-0', 'example-0', 'terms', 'summary'])
    expect(script.blocks[0]!.sentences[0]).toBe('In this lesson you will learn to: Solve x squared equals 4.')
    expect(script.blocks[1]!.sentences).toEqual(['Factorising.', 'Write x squared minus 4 as a product.'])
    expect(blockHash(script.blocks[1]!, 'a')).not.toBe(blockHash(script.blocks[1]!, 'b'))
  })

  it('cuts long parts into pieces between sentences, with a short first one', () => {
    const sentences = Array.from({ length: 40 }, (_, i) => `Sentence ${i} ${'x'.repeat(85)}.`)
    const pieces = inPieces([
      { id: 'intro', title: 'Start', sentences },
      { id: 'summary', title: 'Summary', sentences: ['Short.'] },
    ])
    expect(pieces.map((p) => p.id)).toEqual(['intro', 'intro-p2', 'intro-p3', 'intro-p4', 'summary'])
    expect(pieces[0]!.sentences.join(' ').length).toBeLessThanOrEqual(500)
    expect(Math.max(...pieces.map((p) => p.sentences.join(' ').length))).toBeLessThanOrEqual(1500)
    expect(pieces.slice(0, 4).flatMap((p) => p.sentences)).toEqual(sentences)
    expect(pieces[1]).toMatchObject({ title: 'Start (2 of 4)', onPage: 'intro' })
  })
})
