import { useMemo } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { normalizeMath } from '../../lib/text'
import type { Colors } from '../../lib/theme'
import { READER_CSS } from './reader-css.generated'

const BASE = `
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:transparent;overflow-wrap:break-word}
.nk{font-family:Geist,-apple-system,Roboto,sans-serif;font-size:calc(17px * var(--scale));line-height:1.65;color:var(--ink)}
.nk p{margin:0 0 .8em}.nk>p:last-child,.nk li>p:last-child,.nk dd p:last-child{margin-bottom:0}
.nk h2{font-family:"Instrument Serif",Georgia,serif;font-weight:400;font-size:1.65em;line-height:1.2;margin:0 0 .6em}
.nk h3,.nk h4{font-weight:600;font-size:1.05em;margin:1.1em 0 .35em}
.nk strong{font-weight:600}
.nk ul,.nk ol{margin:0 0 .9em;padding-left:1.35em}.nk li{margin:.35em 0}.nk li::marker{color:var(--accent)}
.nk code{font-size:.88em;background:var(--soft);border-radius:5px;padding:.1em .35em}
.nk pre{overflow-x:auto;background:var(--soft);border-radius:12px;padding:12px}.nk pre code{padding:0;background:none}
.nk a{color:var(--accent)}
.nk .scroll{overflow-x:auto;border:1px solid var(--line);border-radius:12px;margin:0 0 1em}
.nk table{border-collapse:collapse;width:100%;font-size:.9em;line-height:1.45}
.nk th{background:var(--tint);text-align:left;font-weight:600}.nk th,.nk td{padding:10px 12px;min-width:6.5rem;vertical-align:top;border-bottom:1px solid var(--line)}
.nk tr:last-child td{border-bottom:0}
.nk .katex-display{overflow-x:auto;overflow-y:hidden;padding:4px 0;margin:.8em 0}
.nk button{font:inherit;color:inherit}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`

/** Fonts, colours and base styles for every web-drawn part of the app. */
export function Page({
  colors,
  scale = 1,
  css = '',
  width,
  children,
}: {
  colors: Colors
  scale?: number
  css?: string
  /** For views sized to their contents; see FullWidth. */
  width?: number
  children: React.ReactNode
}) {
  const vars = useMemo(
    () => ({
      ...Object.fromEntries(Object.entries(colors).map(([k, v]) => [`--${k}`, String(v)])),
      '--scale': scale,
    }),
    [colors, scale],
  )
  return (
    <div
      className="nk"
      style={{ ...vars, width, colorScheme: colors.dark ? 'dark' : 'light' } as React.CSSProperties}
    >
      <style dangerouslySetInnerHTML={{ __html: READER_CSS + BASE + css }} />
      {children}
    </div>
  )
}

const components: Components = {
  table: ({ node: _node, ...props }) => (
    <div className="scroll">
      <table {...props} />
    </div>
  ),
}

/** Markdown and formulas. Raw HTML from the AI is shown as text, never run. */
export function Md({ children, a }: { children: string; a?: Components['a'] }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath, [remarkGfm, { singleTilde: false }]]}
      rehypePlugins={[[rehypeKatex, { throwOnError: false, trust: false, strict: 'ignore' }]]}
      components={a ? { ...components, a } : components}
    >
      {normalizeMath(children)}
    </ReactMarkdown>
  )
}
