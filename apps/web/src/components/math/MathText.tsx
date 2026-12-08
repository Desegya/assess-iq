'use client'

import { Fragment, useMemo } from 'react'
import katex from 'katex'
import { splitMath } from '@/lib/math'

function renderMath(value: string, display: boolean) {
  // trust:false blocks \href, \includegraphics and similar; errors render the source in red
  // instead of throwing, so a malformed formula never breaks the page.
  return katex.renderToString(value, {
    displayMode: display,
    throwOnError: false,
    trust: false,
    strict: 'ignore',
    output: 'htmlAndMathml',
  })
}

/**
 * Plain text with formulas. Use for question stems, options, answers,
 * explanations and flashcards, where Markdown would misread "*" or "1.".
 */
export function hasMath(text: string | null | undefined) {
  return !!text && splitMath(text).some((s) => s.kind === 'math')
}

export function MathText({
  children,
  className,
}: {
  children: string | null | undefined
  className?: string
}) {
  const segments = useMemo(() => splitMath(children ?? ''), [children])
  return (
    <span className={className ?? 'whitespace-pre-wrap'}>
      {segments.map((s, i) =>
        s.kind === 'text' ? (
          <Fragment key={i}>{s.value}</Fragment>
        ) : (
          <span
            key={i}
            className={
              s.display
                ? 'my-2 block overflow-x-auto'
                : 'inline-block max-w-full overflow-x-auto align-middle'
            }
            // KaTeX output with trust disabled contains no scripts or links.
            dangerouslySetInnerHTML={{ __html: renderMath(s.value, s.display) }}
          />
        ),
      )}
    </span>
  )
}

/**
 * Shows how typed text will look once its formulas are rendered. Renders
 * nothing until the text contains a formula, so plain questions stay uncluttered.
 */
export function MathPreview({ text, className }: { text: string | null | undefined; className?: string }) {
  if (!hasMath(text)) return null
  return (
    <div
      className={`mt-2 rounded-xl border border-violet-100 bg-violet-50/50 px-3 py-2 text-sm text-slate-800 ${className ?? ''}`}
      aria-live="polite"
    >
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-violet-700">Preview</span>
      <MathText>{text}</MathText>
    </div>
  )
}

/** One-line reminder of how to type formulas. */
export function MathHint() {
  return (
    <p className="mt-1.5 text-xs text-slate-500">
      For formulas, wrap LaTeX in dollar signs: <code className="font-mono">{'$x^2 + \\frac{1}{2}$'}</code> inline,
      or <code className="font-mono">{'$$…$$'}</code> on its own line.
    </p>
  )
}
