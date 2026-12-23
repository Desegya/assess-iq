import type { LessonMode } from './types'

export const MODES: { value: LessonMode; label: string }[] = [
  { value: 'COMBINED', label: 'My notes + AI' },
  { value: 'MATERIAL', label: 'Only my notes' },
  { value: 'AI', label: 'AI only' },
]
