/** Diagrams the app draws and animates itself, one step at a time. */
export const DRAWN_KINDS = ['process', 'cycle', 'timeline', 'worked', 'graph'] as const
export type DrawnKind = (typeof DRAWN_KINDS)[number]

/** A sketch graph on a 0-100 grid. Each part appears at its step (counted from zero). */
export interface VisualGraph {
  xLabel: string
  yLabel: string
  lines: { label: string; fromStep: number; points: { x: number; y: number }[] }[]
  markers: { label: string; fromStep: number; x: number; y: number }[]
}

interface VisualBase {
  kind: DrawnKind | 'illustration'
  sectionIndex: number
  title: string
  caption: string
  alt: string
  steps: { label: string; detail: string }[]
  graph?: VisualGraph
}

/** Stored with a lesson version; URLs are added only after authorizing a read. */
export interface LessonVisual extends VisualBase {
  storageKey?: string
  /** Picture size, used to tell students how big a download is */
  bytes?: number
  url?: string
  /** Names this diagram's narration; added on read */
  speechId?: string
}

/** Model output. Storage keys and download URLs are never supplied by the model. */
export interface LessonVisualPlan extends VisualBase {
  imagePrompt: string
}
