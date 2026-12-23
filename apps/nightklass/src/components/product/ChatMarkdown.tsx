'use client'

import ReactMarkdown, { type Components } from 'react-markdown'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { gfm, tableComponents } from './markdown-table'

// remark-math reads $…$ and $$…$$; AI replies sometimes use \(…\) and \[…\] instead
function normalizeMath(text: string) {
  return text
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, m: string) => `\n$$${m}$$\n`)
    .replace(/\\\(([\s\S]+?)\\\)/g, (_, m: string) => `$${m}$`)
}

// Defined once so re-renders keep the same elements, and any text the student has selected.
const CHAT_COMPONENTS: Components = {
  ...tableComponents,
  p: (props) => <p className="mb-2 last:mb-0" {...props} />,
  ul: (props) => <ul className="mb-2 list-disc space-y-1 pl-5" {...props} />,
  ol: (props) => <ol className="mb-2 list-decimal space-y-1 pl-5" {...props} />,
  strong: (props) => <strong className="font-semibold text-slate-900" {...props} />,
  h1: (props) => <p className="mb-1 mt-2 font-semibold text-slate-900" {...props} />,
  h2: (props) => <p className="mb-1 mt-2 font-semibold text-slate-900" {...props} />,
  h3: (props) => <p className="mb-1 mt-2 font-semibold text-slate-900" {...props} />,
  code: (props) => <code className="rounded bg-slate-100 px-1 py-0.5 text-[13px]" {...props} />,
  pre: (props) => (
    <pre className="mb-2 overflow-x-auto rounded-lg bg-slate-100 p-3 text-[13px]" {...props} />
  ),
  a: ({ href, children: label }) => (
    <a href={href} className="text-violet-700 underline" target="_blank" rel="noreferrer">
      {label}
    </a>
  ),
}

/**
 * Formats an AI chat reply: bold, lists, headings, tables and formulas instead of raw
 * asterisks and symbols. Raw HTML in the reply is shown as text, never run.
 */
export function ChatMarkdown({ children }: { children: string }) {
  return (
    <div className="study-prose text-sm leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkMath, gfm]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, trust: false, strict: 'ignore' }]]}
        components={CHAT_COMPONENTS}
      >
        {normalizeMath(children)}
      </ReactMarkdown>
    </div>
  )
}
