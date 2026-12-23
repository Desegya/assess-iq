'use dom'

import type { DOMProps } from 'expo/dom'
import type { Colors } from '../../lib/theme'
import { Md, Page } from './base'

const CSS = `
.q{font-size:1.12em;line-height:1.5;font-weight:600;margin-bottom:18px}
.o{display:flex;gap:12px;align-items:center;width:100%;min-height:54px;text-align:left;margin:0 0 10px;padding:12px 14px;border-radius:16px;border:1.5px solid var(--line);background:var(--surface)}
.o p{margin:0}.o[aria-checked=true]{border-color:var(--button);background:var(--tint)}
.k{flex:none;width:30px;height:30px;border-radius:10px;display:grid;place-items:center;font-weight:600;font-size:14px;background:var(--soft);color:var(--muted)}
.o[aria-checked=true] .k{background:var(--button);color:var(--onButton)}
.t{min-width:0;flex:1;overflow-x:auto}
`

/** A question with formulas. Drawn as one piece so each option is not its own web page. */
export default function QuestionDom({
  text,
  options,
  selected,
  colors,
  scale,
  width,
  select,
}: {
  text: string
  options: { key: string; text: string }[]
  selected: string | null
  colors: Colors
  scale: number
  width: number
  select: (key: string) => Promise<void>
  dom?: DOMProps
}) {
  return (
    <Page colors={colors} scale={scale} width={width} css={CSS}>
      <div className="q" id="question">
        <Md>{text}</Md>
      </div>
      <div role="radiogroup" aria-labelledby="question">
        {options.map((option) => (
          <button
            key={option.key}
            type="button"
            role="radio"
            aria-checked={selected === option.key}
            className="o"
            onClick={() => void select(option.key)}
          >
            <span className="k">{option.key}</span>
            <span className="t">
              <Md>{option.text}</Md>
            </span>
          </button>
        ))}
      </div>
    </Page>
  )
}
