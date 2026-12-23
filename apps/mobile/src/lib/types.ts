import type { LessonVisual } from '@assessiq/types'
export type { LessonVisual }

export interface Named {
  id: string
  name: string
}
export interface CourseRef {
  id: string
  title: string
}
export type Semester = 'FIRST' | 'SECOND'
export interface Profile {
  studyPathway: 'TERTIARY' | 'EXAM_PREPARATION'
  secondaryStage: string | null
  name: string
  country: string | null
  institutionType: string | null
  institution: string | null
  faculty: string | null
  academicSession: string | null
  graduationYear: number | null
  programme: string | null
  currentLevel: number | null
  currentSemester: Semester | null
  profileCompletedAt: string | null
}
export interface Course {
  id: string
  title: string
  courseCode: string | null
  description: string | null
  level: number | null
  semester: Semester | null
  creditUnits?: number | null
  targetExamDate?: string | null
  topics?: Topic[]
}
export type TopicSource = 'OUTLINE' | 'MATERIAL' | 'AI_SUGGESTED' | 'AI_EXPANDED' | 'STUDENT'
export interface Topic extends Named {
  description: string | null
  order: number
  parentTopicId: string | null
  source: TopicSource
}
export interface Progress {
  currentStreak: number
  longestStreak: number
  last30Days: { date: string; completedCount: number }[]
  courses: { courseId: string; topicsTotal: number; topicsCompleted: number; percent: number }[]
}
export interface StudySession {
  id: string
  startTime: string | null
  endTime: string | null
  estimatedMinutes: number
  status: string
  kind: 'LEARN' | 'REVIEW' | 'REVISION'
  note: string | null
  topic: Named | null
  course: CourseRef
}
export interface Flashcard {
  id: string
  front: string
  back: string
  topic: Named | null
  course: CourseRef | null
}
export interface WeakTopic {
  id: string
  topicId: string
  masteryScore: number
  quizAverage: number | null
  topic: { id: string; name: string; courseId: string }
}
export interface Readiness {
  score: number
  label: string
  daysToExam: number | null
  topics: { topicId: string; status: 'strong' | 'ok' | 'weak' | 'not-quizzed' | 'not-started' }[]
}
export type LessonMode = 'COMBINED' | 'MATERIAL' | 'AI'
export interface Lesson {
  id: string
  version: number
  mode: LessonMode
  explainers?: LessonVisual[]
  sources: { marker: string; documentName: string; excerpt: string | null }[]
  content: {
    objectives: string[]
    introduction: string
    sections: { heading: string; body: string }[]
    keyTerms: { term: string; definition: string }[]
    workedExamples: { title: string; problem: string; steps: string[]; answer: string }[]
    applications: string[]
    diagramIdeas: string[]
    visuals?: LessonVisual[]
    summary: string[]
    examQuestions: { question: string; type: string }[]
  }
}
export interface LessonResponse {
  topic: { id: string; name: string; courseId: string; courseTitle: string; subtopics: string[] }
  hasMaterial: boolean
  lesson: Lesson | null
}
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'
export type QuestionType = 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'THEORY'
export interface QuizQuestion {
  id: string
  questionText: string
  questionType: QuestionType
  options: { key: string; text: string }[] | null
}
export interface QuizResult {
  attemptId: string | null
  scorePercent: number | null
  gradingFailed: boolean
  mistakes: number
  isWeak: boolean
  recommendedDifficulty: Difficulty
  planMessage: string | null
  results: {
    questionId: string
    isCorrect: boolean | null
    score: number | null
    maxScore: number | null
    correctAnswer: string | null
    explanation: string | null
    feedback?: string | null
    missingPoints?: string[]
  }[]
}
export interface NextStep {
  course: CourseRef
  session: { id: string } | null
  next: { reason: 'PLAN' | 'NEXT_TOPIC' | 'WEAK'; topic: Named; course: CourseRef } | null
}
