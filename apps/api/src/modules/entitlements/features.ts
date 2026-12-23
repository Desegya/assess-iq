import { BadRequestException } from '@nestjs/common'

export const FEATURES = {
  courses: { label: 'Personal courses', unit: 'courses', period: 'capacity' },
  subjects: { label: 'WAEC / JAMB subjects', unit: 'subjects', period: 'capacity' },
  documents: { label: 'Uploaded files', unit: 'files', period: 'capacity' },
  documentsPerCourse: { label: 'Files per course', unit: 'files', period: 'capacity' },
  storageBytes: { label: 'Total material storage', unit: 'bytes', period: 'capacity' },
  uploadBytes: { label: 'Maximum file size', unit: 'bytes', period: 'capacity' },
  offlineCourses: { label: 'Courses saved on the phone', unit: 'courses', period: 'capacity' },
  lessons: { label: 'Generated lessons and notes', unit: 'generations', period: 'day' },
  quizzes: { label: 'Generated quizzes', unit: 'generations', period: 'day' },
  flashcards: { label: 'Generated flashcard sets', unit: 'generations', period: 'day' },
  chat: { label: 'Tutor messages', unit: 'messages', period: 'day' },
  studyPlans: { label: 'Study plan generation', unit: 'generations', period: 'day' },
  mocks: { label: 'New mock exams', unit: 'attempts', period: 'day' },
  visuals: { label: 'New lesson pictures', unit: 'pictures', period: 'day' },
  diagramsPerLesson: { label: 'Animated diagrams in a new lesson', unit: 'diagrams', period: 'capacity' },
  explainers: { label: 'Explain visually', unit: 'explanations', period: 'day' },
  voiceLessons: { label: 'Lessons recorded in the Nigerian voice', unit: 'lessons', period: 'month' },
} as const
export type Feature = keyof typeof FEATURES
export type Limits = Record<Feature, number | null>
export function validateLimits(value: unknown): Limits {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Provide feature limits')
  const limits = value as Record<string, unknown>
  if (
    Object.keys(limits).length !== Object.keys(FEATURES).length ||
    Object.keys(limits).some((k) => !Object.prototype.hasOwnProperty.call(FEATURES, k))
  )
    throw new BadRequestException('Provide exactly the supported feature limits')
  for (const [key, limit] of Object.entries(limits)) {
    if (
      limit !== null &&
      (typeof limit !== 'number' ||
        !Number.isSafeInteger(limit) ||
        limit < 0 ||
        limit > 2_000_000_000)
    )
      throw new BadRequestException(`Invalid limit for ${key}`)
    if (key === 'uploadBytes' && (limit === null || Number(limit) > 20 * 1024 * 1024))
      throw new BadRequestException('Maximum file size must be at most 20 MB')
  }
  return limits as Limits
}
/**
 * Limits saved before a feature existed (published plans, paid passes) have no entry for it.
 * Fill the gap with the current default, so adding a feature never breaks someone's plan.
 */
export function storedLimits(value: unknown, defaults: Limits): Limits {
  // The voice used to be sold by the character. Off stays off; anything else gets the lesson limit.
  const { voiceChars, ...stored } = (value ?? {}) as Record<string, unknown>
  const voice = voiceChars === 0 || voiceChars === null ? { voiceLessons: voiceChars } : {}
  return validateLimits({ ...defaults, ...voice, ...stored })
}
export function windowStart(feature: Feature, now = new Date()) {
  return new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      FEATURES[feature].period === 'month' ? 1 : now.getUTCDate(),
    ),
  )
}
