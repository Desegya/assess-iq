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
/** Study that was missed and given a new day; `to` is null when the plan has no room left. */
export interface MovedSession {
  id: string
  topic: Named
  course: CourseRef
  from: string
  to: string | null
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
export interface Speech {
  /** `onPage` is the part to highlight, when a long one is read in pieces */
  blocks: { id: string; title: string; sentences: string[]; onPage?: string }[]
  voice: { available: boolean; premium: boolean; readyBlocks: string[] }
}
export interface LessonResponse {
  topic: { id: string; name: string; courseId: string; courseTitle: string; subtopics: string[] }
  hasMaterial: boolean
  versions?: { id: string; version: number; mode: LessonMode; createdAt: string }[]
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
/** The quiz the server chose for a lesson. */
export interface QuizPlan {
  difficulty: Difficulty
  count: number
  mix: { type: QuestionType; count: number }[]
  minutes: number
  parts: number | null
}
export interface QuizHistory {
  attempts: { difficulty: Difficulty }[]
  plan?: QuizPlan
}
export interface QuizResult {
  attemptId: string | null
  scorePercent: number | null
  gradingFailed: boolean
  mistakes: number
  isWeak: boolean
  recommendedDifficulty: Difficulty
  planMessage: string | null
  /** This quiz ticked the topic off today's plan. */
  sessionDone?: boolean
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
export interface CourseFile {
  id: string
  fileName: string
  fileSizeBytes: number | null
  /** UPLOADING, PROCESSING, READY or FAILED */
  status: string
  materialReviewStatus?: string
  materialReviewReason?: string | null
  createdAt: string
}
/** How an uploaded file lines up with the course outline. */
export interface FileMap {
  documentId: string
  fileName: string
  covered: { topicId: string; name: string; passages: number }[]
  newTopics: { name: string; description?: string }[]
}
export interface PlanSettings {
  startDay: 'TODAY' | 'TOMORROW'
  courses: { courseId: string; difficulty?: number }[]
  schedulingStyle: 'DAILY' | 'TIMED'
  weeklyHours: number
  maxCoursesPerDay: number
  dailyMinutes: number
  weeks: number
  studyDays: number[]
  timeZone: string
  autoAdjust: boolean
  startTime: string
  endTime: string
}
export interface Timetable {
  id: string
  settings: PlanSettings
  courses: { id: string; title: string; weeklyMinutes: number | null }[]
  lastChange: string
}
export interface PlanPreview {
  canApply: boolean
  warnings: string[]
  courses: { courseId: string; title: string; weeklyMinutes: number; reason: string }[]
  days: {
    date: string
    sessions: {
      courseId: string
      courseTitle: string
      topicName: string
      estimatedMinutes: number
      startTime: string | null
      endTime: string | null
    }[]
  }[]
}
export interface PlannedSession {
  id: string
  scheduledDate: string
  startTime: string | null
  endTime: string | null
  estimatedMinutes: number
  status: string
  kind: 'LEARN' | 'REVIEW' | 'REVISION'
  topic: Named | null
}
/** What the server sends for a course saved on the phone. */
export interface CourseContents {
  course: Omit<Course, 'topics' | 'description'>
  topics: {
    id: string
    name: string
    description: string | null
    parentTopicId: string | null
    order: number
  }[]
  lessons: { id: string; topicId: string; version: number; pictures: number; approxBytes: number }[]
  approxBytes: number
  flashcards: {
    id: string
    topicId: string | null
    front: string
    back: string
    dueDate: string
    intervalDays: number
    easeFactor: number
    repetitions: number
    lastReviewedAt: string | null
  }[]
  sessions: (Omit<StudySession, 'topic' | 'course'> & {
    topicId: string | null
    scheduledDate: string
    completedAt: string | null
  })[]
  quizzes: {
    topicId: string
    lessonId: string
    questions: (QuizQuestion & {
      correctAnswer: string
      explanation: string | null
      difficulty: Difficulty
    })[]
  }[]
  explainers: { id: string; lessonId: string; sectionIndex: number; visual: LessonVisual }[]
  generatedAt: string
}
export interface GradeEntry {
  id: string
  level: number
  semester: Semester
  courseTitle: string
  creditUnits: number
  grade: string
  scale: 'FIVE' | 'FOUR'
  gradePoint: number
}
export interface AskedQuestion {
  id: string
  question: string
  selectedText: string | null
  answer: string
  createdAt: string
  topic: Named | null
}
export type ExamFamily = 'JAMB' | 'WAEC'
export interface ExamGoal {
  id: string
  exam: ExamFamily
  year: number
  series: string
  subjects: { subjectKey: string; name: string; courseId: string }[]
}
export interface ExamDates {
  calendar: {
    title: string
    startDate: string
    endDate: string | null
    daysUntilStart: number
    fileUrl: string | null
    sourceNote: string
  } | null
  papers: {
    subject: string
    paperCode: string
    title: string
    date: string
    startTime?: string
    endTime?: string
    notes?: string
  }[]
  deadlines: { courseId: string; subject: string; date: string | null }[]
  note: string
}
export interface ExamObjective {
  id: string
  code: string
  title: string
  description: string
  reviewedQuestions: number
  topicId: string | null
  studied: boolean
  /** Null until enough different questions have been answered to mean something. */
  practiceAccuracy: number | null
  evidence?: { distinctQuestions: number }
}
export interface ExamCoverage {
  syllabus: {
    title: string
    provenance: string
    sourceUrl: string | null
    sourceNote: string
  } | null
  objectives: ExamObjective[]
  summary: { total: number; studied: number }
  note: string
}
export interface ExamNotes {
  id: string
  title: string
  topic: string
  body: string
  sourceNote: string
}
export interface ExamPractice {
  topicId: string
  actualCount: number
  requestedCount: number
  questions: QuizQuestion[]
}
/** What a mock leaves out, so nobody mistakes it for the full paper. */
export interface ExamFormat {
  summary: string
  notIncluded: string[]
}
export interface MockAvailability {
  ready: boolean
  format: ExamFormat
  template: { title: string; instructions: string; durationMinutes: number } | null
  subjects: { name: string; available: number; required: number | null }[]
  active: { id: string } | null
}
export interface WaecPaper {
  id: string
  title: string
  subject: string
  paperCode: string
  instructions: string
  durationMinutes: number
  ready: boolean
  format: ExamFormat
  active: { id: string } | null
  coverage: { title: string; available: number; required: number }[]
}
export interface MockSection {
  id: string
  title: string
  count: number
  choose: number
  marks: number
}
export interface MockQuestion {
  id: string
  subjectKey: string
  subject: string
  topic: string
  questionText: string
  options: { key: string; text: string }[]
  questionType?: QuestionType
  sectionId?: string
  marks?: number
  correctAnswer?: string
  explanation?: string
}
export interface MockAttempt {
  id: string
  /** IN_PROGRESS, SUBMITTED while written answers are marked, then GRADED */
  status: string
  version: number
  answers: Record<string, string>
  flags: string[]
  selectedQuestions: string[]
  expiresAt: string
  serverTime: string
  submissionReason: string | null
  questions: MockQuestion[]
  specification: {
    title: string
    instructions: string
    durationMinutes: number
    sections?: MockSection[]
    format?: ExamFormat
  }
  result: {
    scoringNote: string
    /** JAMB, out of 400 */
    practiceScore?: number
    subjects?: {
      subjectKey: string
      subject: string
      correct: number
      total: number
      unanswered: number
      practiceScore: number
    }[]
    /** WAEC */
    exam?: string
    percentage?: number | null
    pending?: boolean
    gradingFailed?: boolean
    earnedMarks?: number
    maxMarks?: number
    ungradedMarks?: number
    results?: {
      questionId: string
      score: number | null
      maxScore: number
      feedback: string | null
      missingPoints: string[]
    }[]
  } | null
}
export interface MockSummary {
  id: string
  goalId: string
  status: string
  startedAt: string
  result: { practiceScore?: number; percentage?: number | null } | null
}
