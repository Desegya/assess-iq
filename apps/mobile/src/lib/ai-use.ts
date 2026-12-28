/** Requests the server answers by sending a student's study to its AI provider. */
const AI_WORK = [
  /^\/study\/course-suggestions$/,
  /^\/study\/topic-order$/,
  /^\/study\/courses\/[^/]+\/(chat|outline\/.+|topics\/suggest)$/,
  /^\/study\/topics\/[^/]+\/(quiz|flashcards)\/generate$/,
  /^\/learning\/topics\/[^/]+\/lesson\/generate$/,
  /^\/learning\/lessons\/[^/]+\/sections\/[^/]+\/explain$/,
  /^\/learning\/documents\/[^/]+\/map$/,
  // Files are checked against the course, and indexed, as they arrive
  /^\/documents\/(upload|[^/]+\/approve-course-material)$/,
  // Written papers are marked by AI once they are handed in
  /^\/exam-preparation\/waec-papers\/start$/,
]
const QUIZ_ANSWERS = /^\/study\/topics\/[^/]+\/quiz\/submit$/

export function usesAi(method: string, path: string, body?: unknown) {
  if (method !== 'POST') return false
  path = path.split('?')[0]!
  // Multiple choice is marked without AI
  if (QUIZ_ANSWERS.test(path))
    return !!(body as { answers?: object[] }).answers?.some((a) => 'textAnswer' in a)
  return AI_WORK.some((work) => work.test(path))
}
