const MATH =
  /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?!\s)(?:\\\$|[^$\n])+?(?<!\s)\$(?!\d)/

/** Whether text needs the formula renderer. Prices like "$5 and $10" do not. */
export const hasMath = (text: string) => MATH.test(text)

/** remark-math reads $…$ and $$…$$; AI text sometimes uses \(…\) and \[…\]. */
export const normalizeMath = (text: string) =>
  text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `\n$$\n${m.trim()}\n$$\n`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => `$${m.trim()}$`)

const plainMath = (formula: string) =>
  formula
    .replace(/\\(?:text|mathrm|mathbf)\{([^}]*)\}/g, '$1')
    .replace(/_\{([^}]*)\}|_(\w)/g, '$1$2')
    .replace(/\^\{(-?\d+)\}|\^(\d)/g, (_, many: string, one: string) =>
      [...(many ?? one)].map((d) => (d === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d])).join(''),
    )
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$1/$2')
    .replace(/\\times/g, '×')

/** One-line version for list titles, where formulas and Markdown marks would be noise. */
export const plain = (text: string) =>
  text
    .replace(new RegExp(MATH.source, 'g'), plainMath)
    .replace(/\*\*|`|\\[()[\]]|\$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

export interface Span {
  text: string
  bold?: boolean
  code?: boolean
}
/** Bold and code inside a line; everything else stays as written. */
export function spans(line: string): Span[] {
  return line
    .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('**') && part.length > 4
        ? { text: part.slice(2, -2), bold: true }
        : part.startsWith('`') && part.length > 2
          ? { text: part.slice(1, -1), code: true }
          : { text: part },
    )
}
