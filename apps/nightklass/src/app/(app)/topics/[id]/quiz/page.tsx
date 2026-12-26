'use client'

import { MathText } from '@/components/product/MathText'
import { useState, use as usePromise, useEffect } from 'react'
import Link from 'next/link'
import { NextStep, NextStepFooter, useNextStep } from '@/components/product/NextStep'
import { PageHeader } from '@/components/product/PageHeader'
import { Icon } from '@/components/product/Icon'
import { useApi } from '@/hooks/use-api'
import { ProgressRing } from '@/components/ui/ProgressRing'
import { celebrate } from '@/lib/celebrate'

type QuestionType = 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'THEORY'
type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'

interface QuizOption {
  key: string
  text: string
}

interface QuizQuestion {
  id: string
  questionText: string
  questionType: QuestionType
  options: QuizOption[] | null
  marks: number | null
  isAiGenerated: boolean
}

interface QuizResult {
  questionId: string
  isCorrect: boolean | null
  score: number | null
  maxScore: number | null
  correctAnswer: string | null
  explanation: string | null
  feedback?: string | null
  missingPoints?: string[]
}

interface SubmitResponse {
  attemptId: string | null
  scorePercent: number | null
  results: QuizResult[]
  gradingFailed: boolean
  mistakes: number
  isWeak: boolean
  recommendedDifficulty: Difficulty
  planMessage: string | null
  /** This quiz ticked the topic off today's plan */
  sessionDone?: boolean
}

interface QuizPlan {
  difficulty: Difficulty
  count: number
  mix: { type: QuestionType; count: number }[]
  minutes: number
  parts: number | null
}
interface History {
  attempts: { difficulty: Difficulty }[]
  plan?: QuizPlan
}

const LEVELS: Difficulty[] = ['EASY', 'MEDIUM', 'HARD']
const TYPE_NAMES: Record<QuestionType, [one: string, many: string]> = {
  MCQ: ['multiple choice question', 'multiple choice questions'],
  TRUE_FALSE: ['true or false question', 'true or false questions'],
  SHORT_ANSWER: ['short answer', 'short answers'],
  THEORY: ['longer written answer', 'longer written answers'],
}

/** Why this quiz, in a sentence. The student does not choose it, so they should know what it rests on. */
function reason({ attempts, plan }: History) {
  const last = attempts[0]
  const step = last && plan ? LEVELS.indexOf(plan.difficulty) - LEVELS.indexOf(last.difficulty) : 0
  if (step > 0) return 'A step harder than last time, because you did well.'
  if (step < 0) return 'A little gentler than last time, so you can build back up.'
  return plan?.parts
    ? `Chosen from your lesson, to check all ${plan.parts} parts of it.`
    : 'Chosen to check how well you understand this topic.'
}

const isWritten = (t: QuestionType) => t === 'SHORT_ANSWER' || t === 'THEORY'

export default function QuizPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = usePromise(params)
  const api = useApi()

  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [result, setResult] = useState<SubmitResponse | null>(null)
  const [history, setHistory] = useState<History | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cardsMade, setCardsMade] = useState<number | null>(null)
  const step = useNextStep(id, !!result)

  useEffect(() => {
    api
      .get<History>(`/study/topics/${id}/quiz/history`)
      .then(setHistory)
      .catch(() => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (result?.scorePercent != null && result.scorePercent >= 70) celebrate()
  }, [result])

  async function handleGenerate() {
    setError(null)
    setLoading(true)
    setResult(null)
    setCardsMade(null)
    try {
      // The server picks the questions that suit the lesson and the last score
      const qs = await api.post<QuizQuestion[]>(`/study/topics/${id}/quiz/generate`, {})
      setQuestions(qs)
      setAnswers({})
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate quiz')
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit() {
    if (!questions) return
    setLoading(true)
    setError(null)
    try {
      const body = {
        answers: questions.map((q) =>
          isWritten(q.questionType)
            ? { questionId: q.id, textAnswer: answers[q.id] ?? '' }
            : { questionId: q.id, selectedAnswer: answers[q.id] },
        ),
      }
      const timeZone = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)
      setResult(
        await api.post<SubmitResponse>(`/study/topics/${id}/quiz/submit?timeZone=${timeZone}`, body),
      )
      window.scrollTo({ top: 0 })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit quiz')
    } finally {
      setLoading(false)
    }
  }

  async function handleFlashcards() {
    if (!result?.attemptId) return
    try {
      const r = await api.post<{ created: number }>(
        `/study/quiz-attempts/${result.attemptId}/flashcards`,
        {},
      )
      setCardsMade(r.created)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create flashcards')
    }
  }

  const resultsByQuestion = new Map(result?.results.map((r) => [r.questionId, r]) ?? [])
  const answeredCount = questions ? questions.filter((q) => answers[q.id]?.trim()).length : 0
  const hasWritten = questions?.some((q) => isWritten(q.questionType))
  const score = result?.scorePercent

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="See what you know."
        description="Test your understanding, spot what needs another pass, and get feedback. Your scores stay yours."
        eyebrow="Practice, not pressure"
        icon="target"
      />

      {error && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl px-4 py-3 mb-6"
        >
          {error}
        </div>
      )}

      {!questions && (
        <div className="card space-y-5 p-6">
          <div aria-live="polite">
            <h2 className="text-xl font-semibold text-slate-900">
              {history?.plan ? `${history.plan.count} questions for you` : 'Your quiz'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {history ? reason(history) : 'Chosen to check how well you understand this topic.'}
            </p>
          </div>
          {history?.plan && (
            <>
              <ul className="space-y-2 text-sm text-slate-700">
                {history.plan.mix.map((m) => (
                  <li key={m.type} className="flex items-center gap-2">
                    <Icon name="check" className="h-4 w-4 text-violet-600" />
                    {m.count} {TYPE_NAMES[m.type][m.count === 1 ? 0 : 1]}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-slate-500">
                About {history.plan.minutes} minutes. Written answers are marked by AI, with
                feedback.
              </p>
            </>
          )}
          <button
            onClick={() => void handleGenerate()}
            disabled={loading}
            className="btn-primary w-full"
          >
            <Icon name="target" />
            {loading ? 'Writing your quiz…' : 'Start quiz'}
          </button>
        </div>
      )}

      {questions && !result && (
        <div className="space-y-4">
          <div
            aria-label={`${answeredCount} of ${questions.length} questions answered`}
            className="flex flex-wrap items-center justify-center gap-1.5"
          >
            {questions.map((q, i) => (
              <span
                key={q.id}
                className={`h-2 rounded-full transition-all ${
                  answers[q.id]?.trim()
                    ? 'w-6 bg-violet-500'
                    : i === answeredCount
                      ? 'w-6 bg-violet-200'
                      : 'w-2 bg-slate-200'
                }`}
              />
            ))}
          </div>
          {questions.length > 0 && !questions[0]!.isAiGenerated && (
            <p className="text-xs text-amber-600 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2">
              AI isn&apos;t available right now, so these are multiple-choice questions from a
              practice bank.
            </p>
          )}
          {questions.map((q, i) => (
            <div key={q.id} className="card p-6">
              <div className="flex items-start justify-between gap-3 mb-3">
                <p className="text-base font-medium leading-relaxed text-slate-800 whitespace-pre-wrap">
                  {i + 1}. <MathText>{q.questionText}</MathText>
                </p>
                {q.questionType === 'THEORY' && q.marks && (
                  <span className="badge bg-slate-100 text-slate-600 flex-shrink-0">
                    {q.marks} marks
                  </span>
                )}
              </div>
              {isWritten(q.questionType) ? (
                <textarea
                  value={answers[q.id] ?? ''}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                  rows={q.questionType === 'THEORY' ? 8 : 3}
                  placeholder={
                    q.questionType === 'THEORY'
                      ? 'Write your answer. Use headings or points for each part.'
                      : 'Your answer (show working for calculations)'
                  }
                  aria-label={`Answer to question ${i + 1}`}
                  className="input-base"
                />
              ) : (
                <div className="space-y-2">
                  {(q.options ?? []).map((opt) => (
                    <label
                      key={opt.key}
                      className={`flex items-center gap-2 text-sm text-slate-700 rounded-xl px-4 py-3 min-h-12 border cursor-pointer transition-colors ${
                        answers[q.id] === opt.key
                          ? 'border-violet-400 bg-violet-50'
                          : 'border-transparent hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        value={opt.key}
                        checked={answers[q.id] === opt.key}
                        onChange={() => setAnswers((a) => ({ ...a, [q.id]: opt.key }))}
                      />
                      <span>
                        {opt.key}. <MathText>{opt.text}</MathText>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          ))}
          <button onClick={handleSubmit} disabled={loading} className="btn-primary w-full">
            {loading ? (hasWritten ? 'Marking your answers…' : 'Submitting…') : 'Submit answers'}
          </button>
        </div>
      )}

      {questions && result && (
        <div className="space-y-4">
          <div className="card p-8 text-center">
            {score != null ? (
              <>
                <div className="flex justify-center mb-3">
                  <ProgressRing
                    percent={score}
                    size={96}
                    strokeWidth={8}
                    color={score >= 70 ? '#16a34a' : score >= 40 ? '#f59e0b' : '#f43f5e'}
                    label={
                      <span className="font-heading text-2xl font-bold text-slate-900">
                        {score}%
                      </span>
                    }
                  />
                </div>
                <p className="text-slate-500 text-sm">
                  {score >= 80
                    ? 'Excellent. This topic is looking solid.'
                    : score >= 60
                      ? 'Good. A little more practice and you’ve got it.'
                      : score >= 40
                        ? 'Getting there. Revise the lesson, then try again.'
                        : 'This one needs another pass. Start with the lesson.'}
                </p>
              </>
            ) : (
              <p className="text-slate-500 text-sm">
                Your answers are saved below with the model answers.
              </p>
            )}
            {result.gradingFailed && (
              <p className="text-xs text-amber-700 mt-2">
                We couldn&apos;t mark the written answers right now. Compare yours with the model
                answers below.
              </p>
            )}
            {result.planMessage && (
              <p className="text-xs text-violet-700 bg-violet-50 rounded-lg px-3 py-2 mt-4">
                <span className="inline-flex items-center gap-2">
                  <Icon name="calendar" className="h-4 w-4" />
                  {result.planMessage}
                </span>
              </p>
            )}
          </div>

          <NextStep step={step} topicId={id} weak={result.isWeak} done={result.sessionDone}>
            {result.mistakes > 0 && result.attemptId && cardsMade === null && (
              <button onClick={handleFlashcards} className="btn-secondary text-sm">
                Make flashcards from my {result.mistakes} mistake
                {result.mistakes === 1 ? '' : 's'}
              </button>
            )}
            {cardsMade !== null && (
              <Link href="/flashcards" className="btn-secondary text-sm">
                ✓ {cardsMade} flashcards added, review them
              </Link>
            )}
            <button
              onClick={() => void handleGenerate()}
              disabled={loading}
              className="btn-secondary text-sm"
            >
              {loading
                ? 'Writing…'
                : 'Another quiz'}
            </button>
          </NextStep>

          <h2 className="pt-2 text-lg font-semibold text-slate-900">Your answers</h2>
          {questions.map((q, i) => {
            const r = resultsByQuestion.get(q.id)
            const options = q.options ?? []
            const correctText = options.find((o) => o.key === r?.correctAnswer)
            return (
              <div key={q.id} className="card p-6">
                <div className="flex items-start justify-between gap-3 mb-2">
                  <p className="text-base font-medium leading-relaxed text-slate-800 whitespace-pre-wrap">
                    {i + 1}. <MathText>{q.questionText}</MathText>
                  </p>
                  {r?.score != null && r.maxScore != null && isWritten(q.questionType) && (
                    <span
                      className={`badge flex-shrink-0 ${
                        r.score / r.maxScore >= 0.6
                          ? 'bg-emerald-50 text-emerald-700'
                          : r.score > 0
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {r.score}/{r.maxScore}
                    </span>
                  )}
                </div>

                {isWritten(q.questionType) ? (
                  <div className="space-y-2 text-sm">
                    <p className="text-xs text-slate-500">Your answer</p>
                    <p className="whitespace-pre-wrap bg-slate-50 rounded-lg p-3 text-slate-700">
                      {answers[q.id]?.trim() || '(blank)'}
                    </p>
                    {r?.feedback && (
                      <p className="text-slate-700">
                        <span className="font-semibold">Feedback:</span> <MathText>{r.feedback}</MathText>
                      </p>
                    )}
                    {r?.missingPoints && r.missingPoints.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-slate-500">You missed</p>
                        <ul className="list-disc pl-5 text-slate-600">
                          {r.missingPoints.map((m, j) => (
                            <li key={j}><MathText>{m}</MathText></li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <details>
                      <summary className="text-xs font-semibold text-violet-600 cursor-pointer">
                        {q.questionType === 'THEORY'
                          ? 'Marking scheme & model answer'
                          : 'Model answer'}
                      </summary>
                      <p className="whitespace-pre-wrap text-xs text-slate-600 mt-2">
                        <MathText>{r?.correctAnswer}</MathText>
                      </p>
                      {r?.explanation && (
                        <p className="whitespace-pre-wrap text-xs text-slate-600 mt-2">
                          <MathText>{r.explanation}</MathText>
                        </p>
                      )}
                    </details>
                  </div>
                ) : (
                  <>
                    <p
                      className={`text-sm font-semibold ${r?.isCorrect ? 'text-emerald-600' : 'text-red-600'}`}
                    >
                      <MathText>{r?.isCorrect
                        ? 'Correct'
                        : `Incorrect. Correct answer: ${r?.correctAnswer ?? '—'}${correctText ? `. ${correctText.text}` : ''}`}</MathText>
                    </p>
                    {r?.explanation && (
                      <p className="text-xs text-slate-500 mt-2"><MathText>{r.explanation}</MathText></p>
                    )}
                  </>
                )}
              </div>
            )
          })}
          <NextStepFooter step={step} topicId={id} weak={result.isWeak} />
        </div>
      )}
    </div>
  )
}
