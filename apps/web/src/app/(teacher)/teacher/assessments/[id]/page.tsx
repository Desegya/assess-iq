'use client'

import { useState, useEffect, useRef, use } from 'react'
import { useRouter } from 'next/navigation'
import { useApi } from '@/hooks/use-api'
import { ResultSettingsCard } from '@/components/assessments/ResultSettingsCard'
import { TestAccessCard } from '@/components/assessments/TestAccessCard'
import type { QuestionBank } from '@/components/questions/BankPicker'
import { MathText } from '@/components/math/MathText'

// ─── Types ────────────────────────────────────────────────────────────────────

interface McqOption { key: string; text: string }

interface Question {
  id: string
  questionText: string
  questionType: 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'THEORY'
  options?: McqOption[]
  correctAnswer: string
  difficulty: string
  status: string
  course?: { id: string; title: string } | null
  bankId?: string | null
}

interface AssessmentQuestion {
  id: string
  order: number
  scoreWeight: number
  question: Question
}

interface AssessmentSettings {
  shuffleQuestions: boolean
  shuffleOptions: boolean
  showResultsImmediately: boolean
  allowReview: boolean
  maxAttempts: number
}

interface Assessment {
  id: string
  title: string
  description?: string
  instructions?: string
  durationMinutes: number
  startTime?: string | null
  endTime?: string | null
  accessCode?: string | null
  lockedAt?: string | null
  status: 'DRAFT' | 'PUBLISHED' | 'ACTIVE' | 'CLOSED' | 'ARCHIVED'
  settings: AssessmentSettings
  totalQuestions: number
  course: { id: string; title: string }
  questionBank?: { id: string; name: string } | null
  createdBy: { id: string; name: string }
  questions: AssessmentQuestion[]
  _count: { attempts: number }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: Assessment['status'] }) {
  const cfg: Record<Assessment['status'], string> = {
    DRAFT:     'bg-slate-100 text-slate-600',
    PUBLISHED: 'bg-violet-100 text-violet-700',
    ACTIVE:    'bg-emerald-100 text-emerald-700',
    CLOSED:    'bg-amber-100 text-amber-700',
    ARCHIVED:  'bg-red-100 text-red-600',
  }
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${cfg[status]}`}>
      {status.charAt(0) + status.slice(1).toLowerCase()}
    </span>
  )
}

function Skeleton({ className }: { className?: string }) {
  return (
    <div className={`bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200
      bg-[length:200%_100%] animate-shimmer rounded-lg ${className ?? ''}`} />
  )
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center justify-between gap-3 cursor-pointer">
      <span className="text-sm text-slate-700">{label}</span>
      <button
        type="button"
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-6 rounded-full transition-colors duration-200 ${
          checked ? 'bg-violet-600' : 'bg-slate-200'
        }`}
      >
        <span className={`absolute top-1 w-4 h-4 bg-white rounded-full shadow transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`} />
      </button>
    </label>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function AssessmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id }  = use(params)
  const router  = useRouter()
  const api     = useApi()
  const apiRef  = useRef(api)
  apiRef.current = api

  const [assessment,   setAssessment]   = useState<Assessment | null>(null)
  const [loading,      setLoading]      = useState(true)

  // Question bank slide-over
  const [bankQuestions, setBankQuestions] = useState<Question[]>([])
  const [bankLoading,   setBankLoading]   = useState(false)
  const [showBank,      setShowBank]      = useState(false)
  const [selected,      setSelected]      = useState<Set<string>>(new Set())
  const [adding,        setAdding]        = useState(false)
  const [banks,         setBanks]         = useState<QuestionBank[]>([])
  const [bankError,     setBankError]     = useState<string | null>(null)
  const [switchingBank, setSwitchingBank] = useState(false)

  // Publish / archive / delete
  const [publishing,   setPublishing]   = useState(false)
  const [unpublishing, setUnpublishing] = useState(false)
  const [deleting,     setDeleting]     = useState(false)
  const [actionError,  setActionError]  = useState<string | null>(null)

  // Edit modal
  const [showEdit,     setShowEdit]     = useState(false)
  const [editSaving,   setEditSaving]   = useState(false)
  const [editForm, setEditForm] = useState({
    title: '', description: '', instructions: '', durationMinutes: 30,
  })
  const [settings, setSettings] = useState<AssessmentSettings>({
    shuffleQuestions: false, shuffleOptions: false,
    showResultsImmediately: true, allowReview: true, maxAttempts: 1,
  })

  useEffect(() => {
    void apiRef.current
      .get<Assessment>(`/assessments/${id}`)
      .then(a => {
        setAssessment(a)
        setEditForm({
          title: a.title,
          description: a.description ?? '',
          instructions: a.instructions ?? '',
          durationMinutes: a.durationMinutes,
        })
        setSettings(a.settings ?? {
          shuffleQuestions: false, shuffleOptions: false,
          showResultsImmediately: true, allowReview: true, maxAttempts: 1,
        })
      })
      .catch(() => undefined)
      .finally(() => setLoading(false))
  }, [id])

  async function openBank() {
    setShowBank(true); setBankLoading(true); setBankError(null)
    try {
      const [qs, classBanks] = await Promise.all([
        api.get<Question[]>('/questions?status=APPROVED'),
        api.get<QuestionBank[]>(`/question-banks?courseId=${encodeURIComponent(assessment?.course.id ?? '')}`),
      ])
      setBanks(classBanks)
      const addedIds = new Set(assessment?.questions.map(aq => aq.question.id) ?? [])
      // This class's questions, plus ones not filed under any class (e.g. generated from unfiled notes)
      const classId = assessment?.course.id
      setBankQuestions(qs.filter(q => !addedIds.has(q.id) && (!q.course || q.course.id === classId)))
    } catch {
      setBankQuestions([])
      setBankError('Could not load your questions. Close this and try again.')
    } finally {
      setBankLoading(false)
    }
  }

  // The bank is saved on the test, so it stays tied to that pool next time
  async function handleSwitchBank(bankId: string) {
    setSwitchingBank(true); setBankError(null)
    try {
      const updated = await api.patch<Assessment>(`/assessments/${id}`, { questionBankId: bankId || null })
      setAssessment(updated); setSelected(new Set())
    } catch (err) {
      setBankError(err instanceof Error ? err.message : 'Could not change the bank')
    } finally {
      setSwitchingBank(false)
    }
  }

  function toggleSelect(qId: string) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(qId) ? next.delete(qId) : next.add(qId)
      return next
    })
  }

  async function handleAddQuestions() {
    if (selected.size === 0) return
    setAdding(true)
    try {
      const updated = await api.post<Assessment>(`/assessments/${id}/questions`, {
        questionIds: [...selected],
      })
      setAssessment(updated); setSelected(new Set()); setShowBank(false)
    } catch (err) {
      setBankError(err instanceof Error ? err.message : 'Failed to add questions')
    } finally {
      setAdding(false)
    }
  }

  async function handleRemoveQuestion(questionId: string) {
    try {
      const updated = await api.del<Assessment>(`/assessments/${id}/questions/${questionId}`)
      setAssessment(updated as Assessment)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove question')
    }
  }

  async function handlePublish() {
    setPublishing(true); setActionError(null)
    try {
      await api.patch(`/assessments/${id}/publish`, {})
      setAssessment(prev => prev ? { ...prev, status: 'PUBLISHED' } : prev)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to publish')
    } finally {
      setPublishing(false)
    }
  }

  async function handleUnpublish() {
    const msg =
      'Unpublish this test?\n\nStudents will no longer see it. You keep the test, its questions and every result, ' +
      'and you can publish it again later.\n\nAnyone in the middle of it will be submitted with the answers saved so far.'
    if (!confirm(msg)) return
    setUnpublishing(true); setActionError(null)
    try {
      await api.patch(`/assessments/${id}/unpublish`, {})
      setAssessment(prev => prev ? { ...prev, status: 'DRAFT' } : prev)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to unpublish')
    } finally {
      setUnpublishing(false)
    }
  }

  async function handleSaveEdit() {
    setEditSaving(true); setActionError(null)
    try {
      const updated = await api.patch<Assessment>(`/assessments/${id}`, {
        title:           editForm.title.trim(),
        description:     editForm.description.trim() || undefined,
        instructions:    editForm.instructions.trim() || undefined,
        durationMinutes: editForm.durationMinutes,
        // Result visibility is saved by its own card; never overwrite it from this form
        settings: { shuffleQuestions: settings.shuffleQuestions, shuffleOptions: settings.shuffleOptions, maxAttempts: settings.maxAttempts },
      })
      setAssessment(updated)
      setShowEdit(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setEditSaving(false)
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this assessment? This cannot be undone.')) return
    setDeleting(true); setActionError(null)
    try {
      await api.del(`/assessments/${id}`)
      router.replace('/teacher/assessments')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete')
      setDeleting(false)
    }
  }

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <Skeleton className="h-5 w-32" />
        <div className="space-y-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex gap-3">
              <Skeleton className="h-4 w-6" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (!assessment) {
    return (
      <div className="max-w-3xl mx-auto text-center py-24">
        <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-4">
          <svg className="w-8 h-8 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <p className="font-heading font-semibold text-slate-700">Assessment not found</p>
        <a href="/teacher/assessments"
           className="text-violet-600 hover:underline text-sm mt-2 inline-block font-medium">
          ← Back to Assessments
        </a>
      </div>
    )
  }

  const testBank = assessment.questionBank
  const available = testBank ? bankQuestions.filter(q => q.bankId === testBank.id) : bankQuestions
  const allSelected = available.length > 0 && available.every(q => selected.has(q.id))

  const isDraft = assessment.status === 'DRAFT'
  const isPublished = assessment.status === 'PUBLISHED' || assessment.status === 'ACTIVE' || assessment.status === 'CLOSED'
  // Once students have taken it, the question list is frozen so their marks stay valid
  const questionsEditable = isDraft && assessment._count.attempts === 0

  return (
    <div className="max-w-4xl mx-auto">
      {/* ── Header ── */}
      <div className="mb-8">
        <a href="/teacher/assessments"
           className="text-sm text-slate-500 hover:text-violet-600 font-medium transition-colors
                      flex items-center gap-1 w-fit mb-4">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Back to Assessments
        </a>

        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-2">
              {isDraft && assessment._count.attempts > 0 ? (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Unpublished</span>
              ) : (
                <StatusBadge status={assessment.status} />
              )}
              {assessment.lockedAt && (
                <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">Locked</span>
              )}
              {assessment.accessCode && (
                <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">Code needed</span>
              )}
              <span className="text-xs text-slate-400 font-medium">{assessment.course.title}</span>
            </div>
            <div className="flex items-start gap-2">
              <h1 className="font-heading text-2xl font-bold text-slate-900">{assessment.title}</h1>
              {isDraft && (
                <button
                  onClick={() => setShowEdit(true)}
                  title="Edit assessment details"
                  className="mt-1 p-1 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-violet-600 transition-colors flex-shrink-0"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                      d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                  </svg>
                </button>
              )}
            </div>
            {assessment.description && (
              <p className="text-slate-500 text-sm mt-1">{assessment.description}</p>
            )}
            <div className="flex items-center gap-4 mt-3 text-xs text-slate-400 flex-wrap">
              <span className="flex items-center gap-1">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" strokeWidth="1.8"/>
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M12 6v6l4 2"/>
                </svg>
                {assessment.durationMinutes} min
              </span>
              <span className="flex items-center gap-1">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01" />
                </svg>
                {assessment.totalQuestions} questions
              </span>
              <span className="flex items-center gap-1">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                    d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2" />
                </svg>
                {assessment._count.attempts} attempts
              </span>
              {assessment.settings?.maxAttempts > 1 && (
                <span>Max {assessment.settings.maxAttempts} attempts</span>
              )}
              {assessment.settings?.shuffleQuestions && (
                <span>Shuffled</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {isPublished && (
              <button
                onClick={() => void handleUnpublish()}
                disabled={unpublishing}
                className="btn-secondary"
                title="Hide this test from students. You keep it and its results."
              >
                {unpublishing ? 'Unpublishing…' : 'Unpublish'}
              </button>
            )}
            {isDraft && (
              <>
                <button
                  onClick={() => void handleDelete()}
                  disabled={deleting || assessment._count.attempts > 0}
                  title={assessment._count.attempts > 0 ? 'Cannot delete — has attempts' : 'Delete assessment'}
                  className="p-2.5 rounded-xl border border-slate-200 hover:border-red-200 hover:bg-red-50
                             text-slate-400 hover:text-red-500 disabled:opacity-40 transition-all"
                >
                  {deleting ? (
                    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  )}
                </button>
                <button
                  onClick={() => void handlePublish()}
                  disabled={publishing || assessment.totalQuestions === 0}
                  title={assessment.totalQuestions === 0 ? 'Add at least one question first' : ''}
                  className="bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98]
                             disabled:opacity-50 text-white text-sm font-semibold px-5 py-2.5
                             rounded-xl transition-all shadow-sm flex items-center gap-2"
                >
                  {publishing ? (
                    <>
                      <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                      </svg>
                      Publishing…
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                          d="M15 8a3 3 0 11-6 0 3 3 0 016 0zm6 8a2 2 0 01-2 2H5a2 2 0 01-2-2v-1a7 7 0 0114 0v1z" />
                      </svg>
                      Publish
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {actionError && (
          <p className="mt-3 text-sm text-red-600 bg-red-50 rounded-xl px-4 py-2.5 border border-red-100">
            {actionError}
          </p>
        )}
      </div>

      {/* ── Instructions ── */}
      {assessment.instructions && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-6 text-sm text-amber-800">
          <p className="font-semibold mb-1">Instructions</p>
          {assessment.instructions}
        </div>
      )}

      {/* ── Questions list ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-card">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-heading font-semibold text-slate-800">
            Questions ({assessment.questions.length})
            {testBank && questionsEditable && (
              <span className="mt-0.5 block font-sans text-xs font-normal text-slate-500">Adding from the &ldquo;{testBank.name}&rdquo; bank</span>
            )}
          </h2>
          {questionsEditable && (
            <button
              onClick={() => void openBank()}
              className="text-sm font-semibold text-violet-600 hover:text-violet-700 transition-colors"
            >
              + Add from Question Bank
            </button>
          )}
        </div>

        {assessment.questions.length === 0 ? (
          <div className="p-14 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
              <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-slate-500 font-medium">No questions yet</p>
            {questionsEditable && (
              <button
                onClick={() => void openBank()}
                className="mt-3 text-sm font-semibold text-violet-600 hover:underline"
              >
                Add questions from the bank →
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-50">
            {assessment.questions.map((aq, i) => (
              <div key={aq.id}
                   className="px-6 py-4 flex items-start gap-3 hover:bg-slate-50/60 transition-colors group">
                <span className="text-xs font-mono text-slate-400 pt-0.5 w-6 flex-shrink-0 font-semibold">
                  {i + 1}.
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-xs font-semibold bg-violet-100 text-violet-700 px-2 py-0.5 rounded-lg">
                      {aq.question.questionType.replace('_', ' ')}
                    </span>
                    <span className={`text-xs font-semibold ${
                      aq.question.difficulty === 'EASY'   ? 'text-emerald-600' :
                      aq.question.difficulty === 'MEDIUM' ? 'text-amber-600'   : 'text-red-600'
                    }`}>
                      {aq.question.difficulty.charAt(0) + aq.question.difficulty.slice(1).toLowerCase()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 leading-relaxed"><MathText>{aq.question.questionText}</MathText></p>
                  {aq.question.options && (
                    <div className="mt-2 space-y-0.5">
                      {aq.question.options.map((opt: McqOption) => (
                        <div
                          key={opt.key}
                          className={`text-xs px-2 py-1 rounded-lg ${
                            opt.key === aq.question.correctAnswer
                              ? 'text-emerald-700 font-semibold bg-emerald-50'
                              : 'text-slate-500'
                          }`}
                        >
                          {opt.key}. <MathText>{opt.text}</MathText>
                          {opt.key === aq.question.correctAnswer && (
                            <svg className="ml-2 inline w-3.5 h-3.5 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {questionsEditable && (
                  <button
                    onClick={() => void handleRemoveQuestion(aq.question.id)}
                    className="flex-shrink-0 w-6 h-6 rounded-lg hover:bg-red-100 hover:text-red-600
                               text-slate-300 flex items-center justify-center transition-all
                               opacity-0 group-hover:opacity-100"
                    title="Remove"
                  >
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {isDraft && assessment._count.attempts > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          Students have already taken this test, so its questions are fixed to keep their marks valid. To change questions, create a new test.
        </p>
      )}

      {/* ── Access: times, lock, code ── */}
      {assessment.status !== 'ARCHIVED' && (
        <div className="my-6">
          <TestAccessCard
            key={assessment.id}
            assessmentId={assessment.id}
            access={assessment}
            onChange={a => setAssessment(prev => prev ? { ...prev, ...a } : prev)}
          />
        </div>
      )}

      {/* ── Result visibility ── */}
      <div className="mb-6">
        <ResultSettingsCard key={assessment.id} assessmentId={assessment.id} settings={assessment.settings} />
      </div>

      {/* ── Results link ── */}
      {assessment._count.attempts > 0 && (
        <div className="mt-5 text-center">
          <button
            onClick={() => router.push(`/teacher/assessments/${id}/results`)}
            className="text-sm font-semibold text-violet-600 hover:text-violet-700 transition-colors"
          >
            View student results ({assessment._count.attempts} attempts) →
          </button>
        </div>
      )}

      {/* ── Edit / Settings Modal ── */}
      {showEdit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center
                        p-4 animate-fade-in">
          <div className="bg-white rounded-2xl shadow-modal w-full max-w-lg max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100 sticky top-0 bg-white z-10">
              <h3 className="font-heading font-bold text-slate-900">Edit Assessment</h3>
              <button
                onClick={() => setShowEdit(false)}
                className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center
                           text-slate-400 hover:text-slate-600 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">
              {/* Title */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Title</label>
                <input
                  type="text"
                  value={editForm.title}
                  onChange={e => setEditForm(p => ({ ...p, title: e.target.value }))}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm
                             focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                />
              </div>

              {/* Description */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Description <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={2}
                  value={editForm.description}
                  onChange={e => setEditForm(p => ({ ...p, description: e.target.value }))}
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm resize-none
                             focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500"
                />
              </div>

              {/* Instructions */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Instructions <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={editForm.instructions}
                  onChange={e => setEditForm(p => ({ ...p, instructions: e.target.value }))}
                  placeholder="e.g. Answer all questions. No calculators allowed."
                  className="w-full px-4 py-2.5 border border-slate-200 rounded-xl text-sm resize-none
                             focus:outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-500
                             placeholder:text-slate-400"
                />
              </div>

              {/* Duration */}
              <div>
                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                  Duration: <span className="text-violet-600 font-bold">{editForm.durationMinutes} min</span>
                </label>
                <input
                  type="range" min={5} max={480} value={editForm.durationMinutes}
                  onChange={e => setEditForm(p => ({ ...p, durationMinutes: Number(e.target.value) }))}
                  className="w-full accent-violet-600 h-2 rounded-full"
                />
                <div className="flex justify-between text-xs text-slate-400 mt-1">
                  <span>5 min</span><span>8 hrs</span>
                </div>
              </div>

              {/* Settings divider */}
              <div className="border-t border-slate-100 pt-5">
                <h4 className="font-heading font-semibold text-slate-700 mb-4">Settings</h4>
                <div className="space-y-4">
                  <Toggle
                    checked={settings.shuffleQuestions}
                    onChange={v => setSettings(p => ({ ...p, shuffleQuestions: v }))}
                    label="Shuffle question order"
                  />
                  <Toggle
                    checked={settings.shuffleOptions}
                    onChange={v => setSettings(p => ({ ...p, shuffleOptions: v }))}
                    label="Shuffle MCQ options"
                  />
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                      Max attempts: <span className="text-violet-600 font-bold">{settings.maxAttempts}</span>
                    </label>
                    <input
                      type="range" min={1} max={10} value={settings.maxAttempts}
                      onChange={e => setSettings(p => ({ ...p, maxAttempts: Number(e.target.value) }))}
                      className="w-full accent-violet-600 h-2 rounded-full"
                    />
                    <div className="flex justify-between text-xs text-slate-400 mt-1">
                      <span>1 (once)</span><span>10</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/60 flex gap-3">
              <button
                onClick={() => setShowEdit(false)}
                className="flex-1 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold
                           text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleSaveEdit()}
                disabled={editSaving || !editForm.title.trim()}
                className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white
                           text-sm font-semibold transition-all disabled:opacity-60 active:scale-[0.98]"
              >
                {editSaving ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Question Bank Slide-over ── */}
      {showBank && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex z-50 animate-fade-in">
          <div className="ml-auto w-full max-w-xl bg-white h-full flex flex-col shadow-modal">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-5 border-b border-slate-100">
              <div>
                <h3 className="font-heading font-bold text-slate-900">Question Bank</h3>
                <p className="text-xs text-slate-400 mt-0.5">Approved questions for this class, and ones not filed under a class</p>
              </div>
              <button
                onClick={() => { setShowBank(false); setSelected(new Set()) }}
                className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center
                           text-slate-400 hover:text-slate-600 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {(banks.length > 0 || bankError) && (
              <div className="border-b border-slate-100 px-6 py-4">
                {banks.length > 0 && (
                  <>
                    <label htmlFor="test-bank" className="mb-1.5 block text-sm font-medium text-slate-700">Take questions from</label>
                    <select
                      id="test-bank"
                      value={testBank?.id ?? ''}
                      disabled={switchingBank}
                      onChange={e => void handleSwitchBank(e.target.value)}
                      className="input-base"
                    >
                      <option value="">All questions in this class</option>
                      {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                  </>
                )}
                {bankError && <p role="alert" className="mt-2 text-xs text-red-700">{bankError}</p>}
              </div>
            )}

            <div className="flex-1 overflow-y-auto px-6 py-4">
              {bankLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex gap-3 p-3">
                      <Skeleton className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-4 w-full" />
                        <Skeleton className="h-3 w-2/3" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : available.length === 0 ? (
                <div className="text-center py-14">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center mx-auto mb-3">
                    <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                        d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-slate-600">
                    {testBank ? `No more approved questions in the "${testBank.name}" bank` : 'No approved questions found'}
                  </p>
                  <a href={`/teacher/questions?courseId=${assessment?.course.id ?? ''}`}
                     className="text-sm text-violet-600 hover:underline mt-2 inline-block font-medium">
                    Write, import or generate questions →
                  </a>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-500 font-medium">
                      {available.length} question{available.length === 1 ? '' : 's'} available · {selected.size} selected
                    </p>
                    <button
                      type="button"
                      className="text-xs font-semibold text-violet-700 hover:underline"
                      onClick={() => setSelected(allSelected ? new Set() : new Set(available.map(q => q.id)))}
                    >
                      {allSelected ? 'Clear all' : 'Select all'}
                    </button>
                  </div>
                  {available.map(q => (
                    <label
                      key={q.id}
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 cursor-pointer
                                  transition-all duration-150 ${
                        selected.has(q.id)
                          ? 'border-violet-400 bg-violet-50'
                          : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selected.has(q.id)}
                        onChange={() => toggleSelect(q.id)}
                        className="mt-0.5 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-xs font-semibold bg-slate-100 text-slate-600 px-2 py-0.5 rounded-lg">
                            {q.questionType.replace('_', ' ')}
                          </span>
                          <span className={`text-xs font-semibold ${
                            q.difficulty === 'EASY'   ? 'text-emerald-600' :
                            q.difficulty === 'MEDIUM' ? 'text-amber-600'   : 'text-red-600'
                          }`}>
                            {q.difficulty.charAt(0) + q.difficulty.slice(1).toLowerCase()}
                          </span>
                        </div>
                        <p className="text-sm text-slate-800 line-clamp-2 leading-relaxed">
                          <MathText>{q.questionText}</MathText>
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="px-6 py-5 border-t border-slate-100 bg-slate-50/60">
              <button
                onClick={() => void handleAddQuestions()}
                disabled={selected.size === 0 || adding || switchingBank}
                className="w-full bg-violet-600 hover:bg-violet-700 active:scale-[0.98]
                           disabled:opacity-60 text-white font-semibold py-3 rounded-xl text-sm transition-all"
              >
                {adding
                  ? 'Adding…'
                  : selected.size === 0
                  ? 'Select questions to add'
                  : `Add ${selected.size} question${selected.size !== 1 ? 's' : ''}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
