'use client'

import { useId, useState } from 'react'
import type { LessonVisual as Visual } from '@assessiq/types'
import { useApi } from '@/hooks/use-api'
import { AnimatedDiagram } from './AnimatedDiagram'
import { MathText } from './MathText'

const KIND: Record<Visual['kind'], string> = {
  process: 'Step by step',
  cycle: 'A cycle',
  timeline: 'Timeline',
  worked: 'Worked out',
  graph: 'Graph',
  illustration: 'Concept illustration',
}

/** Diagram labels stay as real text, including formulas and IPA. */
export function LessonVisual({
  visual,
  lessonId,
  reloadVisuals,
}: {
  visual: Visual
  lessonId: string
  reloadVisuals?: () => Promise<Visual[]>
}) {
  const titleId = useId()
  const api = useApi()
  const [url, setUrl] = useState(visual.url)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)

  async function reload() {
    setLoading(true)
    try {
      const visuals = reloadVisuals
        ? await reloadVisuals()
        : (await api.get<{ content: { visuals?: Visual[] } }>(`/learning/lessons/${lessonId}`))
            .content.visuals
      const updated = visuals?.find(
        (v) =>
          v.kind === visual.kind &&
          v.sectionIndex === visual.sectionIndex &&
          v.title === visual.title,
      )
      if (updated?.url) {
        setUrl(updated.url)
        setFailed(false)
      }
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <figure
      aria-labelledby={titleId}
      className="my-5 overflow-hidden rounded-2xl border border-violet-100 bg-violet-50/40"
    >
      <div className="border-b border-violet-100 px-4 py-3 sm:px-5">
        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-violet-600">
          {KIND[visual.kind] ?? 'Diagram'}
        </p>
        <h3 id={titleId} className="font-semibold text-slate-900">
          <MathText>{visual.title}</MathText>
        </h3>
      </div>
      {visual.kind !== 'illustration' ? (
        <AnimatedDiagram visual={visual} lessonId={lessonId} />
      ) : url && !failed ? (
        // Private signed storage URLs are refreshed only through the authorized lesson API.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={visual.alt}
          width={1024}
          height={1024}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="max-h-[480px] w-full bg-white object-contain"
        />
      ) : (
        <div className="space-y-2 p-5 text-sm text-slate-600">
          <p>{visual.alt}</p>
          <button
            type="button"
            onClick={() => void reload()}
            disabled={loading}
            className="min-h-11 font-medium text-violet-700 underline disabled:opacity-50"
          >
            {loading ? 'Loading illustration…' : 'Reload illustration'}
          </button>
        </div>
      )}
      <figcaption className="border-t border-violet-100 bg-white/70 px-4 py-3 text-sm leading-relaxed text-slate-600 sm:px-5">
        <MathText>{visual.caption}</MathText>
      </figcaption>
    </figure>
  )
}
