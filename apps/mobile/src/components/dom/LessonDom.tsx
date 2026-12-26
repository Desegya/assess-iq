'use dom'

import { useEffect, useMemo, useState } from 'react'
import type { DOMProps } from 'expo/dom'
import type { LessonVisual } from '@assessiq/types'
import type { Colors } from '../../lib/theme'
import type { Lesson } from '../../lib/types'
import { Md as BaseMd, Page } from './base'
import { Diagram, DIAGRAM_CSS, type Speaker } from './Diagram'

const CSS = `
html,body{background:var(--p)}
.nk{width:100%}
.page{box-sizing:border-box;padding:18px 20px 40px;max-width:760px;margin:0 auto}
h1{font-family:"Instrument Serif",Georgia,serif;font-weight:400;font-size:2.2em;line-height:1.1;margin:0 0 .35em}
.from{font-size:.82em;line-height:1.5;color:var(--muted);margin-bottom:18px}
section.s{padding:26px 0;border-top:1px solid var(--line)}section.s:first-of-type{border-top:0;padding-top:8px}
details.toc{background:var(--surface);border:1px solid var(--line);border-radius:16px;margin-bottom:14px}
.toc summary{padding:14px 16px;font-weight:600;font-size:.94em}.toc button{display:block;width:100%;text-align:left;background:none;border:0;border-top:1px solid var(--line);padding:12px 16px;color:var(--accent);font-size:.92em;line-height:1.4}
.ex{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:14px}
.ans{background:var(--goodSoft);color:var(--good);border-radius:12px;padding:10px 12px;font-weight:600;margin-top:10px}.ans p{margin:0}
dl{margin:0}dt{font-weight:600}dt p{margin:0!important}dd{margin:2px 0 16px;color:var(--muted)}
.cite{border:0;border-radius:7px;background:var(--goodSoft);color:var(--good)!important;font-size:.72em!important;font-weight:600;padding:4px 7px;margin:0 2px;vertical-align:middle}
.see{display:inline-flex;align-items:center;min-height:46px;margin-top:8px;padding:0 16px;border-radius:13px;border:1px solid var(--lineTint);background:var(--tint);color:var(--accent)!important;font-weight:600;font-size:.92em!important}
.see:disabled{opacity:.7}.err{font-size:.88em;color:var(--bad);margin-top:8px}
.kind{color:var(--muted);font-size:.8em}
.speaking{box-shadow:-12px 0 0 var(--page),-15px 0 0 var(--accent)}
.veil{position:fixed;inset:0;background:rgba(10,6,18,.5);display:flex;align-items:flex-end;z-index:9}
.sheet{background:var(--surface);width:100%;max-height:78vh;overflow-y:auto;border-radius:24px 24px 0 0;padding:22px 20px 34px}
.sheet button{float:right;min-height:44px;border:0;background:none;color:var(--accent);font-weight:600}
.sheet p{white-space:pre-wrap;font-size:.95em}
`

export interface LessonDomProps {
  title: string
  lesson: Lesson
  colors: Colors
  scale: number
  /** Draws a section; an error comes back as words to show. */
  explain: (section: number) => Promise<{ visual?: LessonVisual; error?: string }>
  say: Speaker['say']
  hush: Speaker['hush']
  /** The words the student has highlighted, used when they ask a question. */
  highlighted: (text: string) => Promise<void>
  open: (url: string) => Promise<void>
  /** The part being read aloud. */
  speaking: string | null
  dom?: DOMProps
}

const KINDS: Record<string, string> = {
  short: 'Short answer',
  structured: 'Structured',
  essay: 'Essay',
  calculation: 'Calculation',
}
const FROM = {
  COMBINED:
    'Built from your notes, with AI filling the gaps. Tap a green tag to see the passage it came from.',
  MATERIAL: 'Built only from your notes. Tap a green tag to see the passage it came from.',
  AI: 'Written by AI from general university knowledge, not from your notes.',
}

/** Read-aloud part names that differ from the places on this page. */
const PART: Record<string, string> = {
  intro: 's-start',
  terms: 's-terms',
  practice: 's-practice',
  summary: 's-summary',
}

export default function LessonDom({
  title,
  lesson,
  colors,
  scale,
  explain,
  say,
  hush,
  highlighted,
  open,
  speaking,
}: LessonDomProps) {
  const c = lesson.content
  const [source, setSource] = useState<string | null>(null)
  const speaker = useMemo<Speaker>(() => ({ say, hush }), [say, hush])

  useEffect(() => {
    document.body.style.background = colors.page
  }, [colors])
  useEffect(() => {
    if (!speaking) return
    window.dispatchEvent(new CustomEvent('nk-play')) // a diagram must not talk over the lesson
    const part = document.getElementById(PART[speaking] ?? speaking.replace('section-', 's-'))
    if (!part) return
    part.classList.add('speaking')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    part.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' })
    return () => part.classList.remove('speaking')
  }, [speaking])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const changed = () => {
      clearTimeout(timer)
      timer = setTimeout(
        () => void highlighted((window.getSelection()?.toString() ?? '').trim().slice(0, 2000)),
        200,
      )
    }
    document.addEventListener('selectionchange', changed)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', changed)
    }
  }, [highlighted])

  const Md = ({ children }: { children: string }) => (
    <BaseMd
      a={({ href, children: label }) =>
        href?.startsWith('#source-') ? (
          <button
            type="button"
            className="cite"
            aria-label={`Read source ${href.slice(8)}`}
            onClick={() => setSource(href.slice(8))}
          >
            {label}
          </button>
        ) : (
          <a
            href={href}
            onClick={(event) => {
              event.preventDefault()
              if (href) void open(href)
            }}
          >
            {label}
          </a>
        )
      }
    >
      {children.replace(/\[(S\d+)\]/g, '[$1](#source-$1)')}
    </BaseMd>
  )
  // Built once per lesson: rebuilding it would wipe the student's highlight
  const body = useMemo(
    () => (
      <>
        <section className="s" id="s-start">
          <h2>What you’ll learn</h2>
          <ul>
            {c.objectives.map((o, i) => (
              <li key={i}>
                <Md>{o}</Md>
              </li>
            ))}
          </ul>
          <Md>{c.introduction}</Md>
        </section>
        {c.sections.map((s, i) => (
          <section className="s" id={`s-${i}`} key={i}>
            <h2>{s.heading}</h2>
            <Md>{s.body}</Md>
            {c.visuals
              ?.filter((v) => v.sectionIndex === i)
              .map((v, k) => (
                <Diagram key={k} visual={v} speaker={speaker} />
              ))}
            <Explain
              heading={s.heading}
              saved={lesson.explainers?.find((e) => e.sectionIndex === i)}
              ask={() => explain(i)}
              speaker={speaker}
            />
          </section>
        ))}
        {c.workedExamples.length > 0 && (
          <section className="s" id="s-examples">
            <h2>Worked examples</h2>
            {c.workedExamples.map((w, i) => (
              <div className="ex" id={`example-${i}`} key={i}>
                <h3 style={{ marginTop: 0 }}>{w.title}</h3>
                <Md>{w.problem}</Md>
                <ol>
                  {w.steps.map((step, k) => (
                    <li key={k}>
                      <Md>{step}</Md>
                    </li>
                  ))}
                </ol>
                <div className="ans">
                  <Md>{`Answer: ${w.answer}`}</Md>
                </div>
              </div>
            ))}
          </section>
        )}
        {c.keyTerms.length > 0 && (
          <section className="s" id="s-terms">
            <h2>Key terms</h2>
            <dl>
              {c.keyTerms.map((k, i) => (
                <div key={i}>
                  <dt>
                    <Md>{k.term}</Md>
                  </dt>
                  <dd>
                    <Md>{k.definition}</Md>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {c.applications.length > 0 && (
          <section className="s" id="s-practice">
            <h2>In practice</h2>
            <ul>
              {c.applications.map((a, i) => (
                <li key={i}>
                  <Md>{a}</Md>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="s" id="s-summary">
          <h2>Summary</h2>
          <ul>
            {c.summary.map((s, i) => (
              <li key={i}>
                <Md>{s}</Md>
              </li>
            ))}
          </ul>
        </section>
        {c.examQuestions.length > 0 && (
          <section className="s">
            <h2>Likely exam questions</h2>
            <ol>
              {c.examQuestions.map((q, i) => (
                <li key={i}>
                  <Md>{q.question}</Md>
                  <span className="kind">{KINDS[q.type] ?? q.type}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lesson],
  )
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' })
  const passage = lesson.sources.find((s) => s.marker === source)

  return (
    <Page colors={colors} scale={scale} css={CSS + DIAGRAM_CSS}>
      <main className="page">
        <h1>{title}</h1>
        <div className="from">{FROM[lesson.mode]}</div>
        <details className="toc">
          <summary>In this lesson · {c.sections.length} parts</summary>
          {c.sections.map((s, i) => (
            <button type="button" key={i} onClick={() => jump(`s-${i}`)}>
              {i + 1}. {s.heading}
            </button>
          ))}
          <button type="button" onClick={() => jump('s-summary')}>
            Summary
          </button>
        </details>
        {body}
      </main>
      {passage && (
        <div className="veil" onClick={() => setSource(null)}>
          <div
            className="sheet"
            role="dialog"
            aria-label="From your notes"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" onClick={() => setSource(null)}>
              Close
            </button>
            <h3 style={{ marginTop: 8 }}>{passage.documentName}</h3>
            <p>{passage.excerpt ?? 'This passage is no longer available.'}</p>
          </div>
        </div>
      )}
    </Page>
  )
}

/** For the part that will not click: draws it, then lets the student play it. */
function Explain({
  heading,
  saved,
  ask,
  speaker,
}: {
  heading: string
  saved?: LessonVisual
  ask: () => Promise<{ visual?: LessonVisual; error?: string }>
  speaker: Speaker
}) {
  const [visual, setVisual] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  if (visual) return <Diagram visual={visual} speaker={speaker} />
  return (
    <div>
      <button
        type="button"
        className="see"
        disabled={busy}
        aria-label={busy ? undefined : `Explain visually: ${heading}`}
        onClick={async () => {
          setBusy(true)
          setError(undefined)
          const reply = await ask().catch(
            () => ({ error: 'Could not draw this part. Try again.' }) as const,
          )
          setBusy(false)
          if ('visual' in reply && reply.visual) setVisual(reply.visual)
          else setError(reply.error)
        }}
      >
        {busy ? 'Drawing it out for you…' : '▶  Explain this visually'}
      </button>
      {error && (
        <div className="err" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
