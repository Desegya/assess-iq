'use client'

import { useState, useEffect, useRef, useMemo } from 'react'
import { useApi } from '@/hooks/use-api'
import { ImportPaperDialog, WriteQuestionDialog } from '@/components/questions/QuestionDialogs'
import { BankPicker, type QuestionBank } from '@/components/questions/BankPicker'
import { BankTabs } from '@/components/questions/BankTabs'
import { MathText } from '@/components/math/MathText'

// ─── Types ────────────────────────────────────────────────────────────────────

interface McqOption { key: string; text: string }

interface Question {
  id: string
  questionText: string
  questionType: 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER' | 'THEORY'
  options?: McqOption[]
  correctAnswer: string
  difficulty: 'EASY' | 'MEDIUM' | 'HARD'
  status: 'DRAFT' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED'
  isAiGenerated: boolean
  createdAt: string
  createdBy: { id: string; name: string }
  sourceDocument?: { id: string; fileName: string } | null
  course?: { id: string; title: string } | null
  bankId?: string | null
}

interface Course { id: string; title: string }

// ─── Helpers ──────────────────────────────────────────────────────────────────

const TYPE_LABEL: Record<Question['questionType'], string> = {
  MCQ: 'MCQ', TRUE_FALSE: 'T/F', SHORT_ANSWER: 'Short', THEORY: 'Theory',
}

const STATUS_STYLE: Record<Question['status'], string> = {
  DRAFT:          'bg-slate-100 text-slate-600',
  PENDING_REVIEW: 'bg-amber-100 text-amber-700',
  APPROVED:       'bg-emerald-100 text-emerald-700',
  REJECTED:       'bg-red-100 text-red-600',
  ARCHIVED:       'bg-slate-100 text-slate-400',
}

const DIFF_STYLE: Record<Question['difficulty'], string> = {
  EASY:   'text-emerald-600 bg-emerald-50',
  MEDIUM: 'text-amber-600 bg-amber-50',
  HARD:   'text-red-600 bg-red-50',
}

function Skeleton({ className }: { className?: string }) {
  return (
    <div className={`bg-gradient-to-r from-slate-200 via-slate-100 to-slate-200
      bg-[length:200%_100%] animate-shimmer rounded-lg ${className ?? ''}`} />
  )
}

// Created questions come back without the list's joined fields
function withDefaults(q: unknown, courses: Course[]): Question {
  const x = q as Question & { courseId?: string | null }
  const course = x.course ?? courses.find(c => c.id === x.courseId) ?? null
  return { ...x, createdBy: x.createdBy ?? { id: '', name: 'You' }, course, sourceDocument: null }
}

// ─── Question row ─────────────────────────────────────────────────────────────

function QuestionRow({
  q,
  bankName,
  selected,
  onSelect,
  onApprove,
  onDelete,
}: {
  q: Question
  bankName?: string
  selected: boolean
  onSelect: () => void
  onApprove: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className={`border-b border-slate-50 last:border-0 px-5 py-4 transition-colors ${
      expanded ? 'bg-violet-50/30' : 'hover:bg-slate-50/50'
    }`}>
      <div className="flex items-start gap-3">
        <input
          type="checkbox"
          checked={selected}
          onChange={onSelect}
          aria-label={`Select question: ${q.questionText.slice(0, 80)}`}
          className="mt-1 flex-shrink-0 rounded border-slate-300 text-violet-600 focus:ring-violet-500"
        />
        {/* Badges */}
        <div className="flex flex-col gap-1.5 pt-0.5 flex-shrink-0 w-20">
          <span className="text-xs font-semibold bg-violet-100 text-violet-700
                           px-2 py-0.5 rounded-lg text-center">
            {TYPE_LABEL[q.questionType]}
          </span>
          <span className={`text-xs font-semibold px-2 py-0.5 rounded-lg text-center ${DIFF_STYLE[q.difficulty]}`}>
            {q.difficulty.charAt(0) + q.difficulty.slice(1).toLowerCase()}
          </span>
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <p className={`text-sm text-slate-800 font-medium leading-relaxed ${expanded ? '' : 'line-clamp-2'}`}>
            <MathText>{q.questionText}</MathText>
          </p>

          {bankName && <p className="mt-1 text-xs text-slate-500">Bank: {bankName}</p>}

          {expanded && (
            <div className="mt-3 space-y-2">
              {q.options && q.options.length > 0 && (
                <div className="space-y-1.5">
                  {q.options.map(opt => (
                    <div
                      key={opt.key}
                      className={`flex items-center gap-2 text-xs px-3 py-1.5 rounded-lg ${
                        opt.key === q.correctAnswer
                          ? 'bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200'
                          : 'text-slate-500 bg-slate-50'
                      }`}
                    >
                      <span className="font-mono w-4 flex-shrink-0">{opt.key}.</span>
                      <span><MathText>{opt.text}</MathText></span>
                      {opt.key === q.correctAnswer && (
                        <svg className="ml-auto w-3.5 h-3.5 text-emerald-600 flex-shrink-0" fill="none"
                             stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {!q.options && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-800
                                text-xs rounded-lg px-3 py-2">
                  <span className="font-semibold">Answer: </span><MathText>{q.correctAnswer}</MathText>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 pt-1">
                {q.course && (
                  <span className="flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                        d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13" />
                    </svg>
                    {q.course.title}
                  </span>
                )}
                {q.sourceDocument && <span>{q.sourceDocument.fileName}</span>}
                {q.isAiGenerated && (
                  <span className="text-violet-500 font-medium">AI generated</span>
                )}
                <span>by {q.createdBy.name}</span>
                <span>{new Date(q.createdAt).toLocaleDateString()}</span>
              </div>
            </div>
          )}

          <button
            onClick={() => setExpanded(v => !v)}
            className="mt-1.5 text-xs text-slate-400 hover:text-violet-600 transition-colors flex items-center gap-1"
          >
            <svg className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
                 fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
            {expanded ? 'Less' : 'More'}
          </button>
        </div>

        {/* Status + actions */}
        <div className="flex flex-col items-end gap-2 flex-shrink-0">
          <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full ${STATUS_STYLE[q.status]}`}>
            {q.status === 'PENDING_REVIEW' ? 'Review' : q.status.charAt(0) + q.status.slice(1).toLowerCase()}
          </span>
          <div className="flex items-center gap-2">
            {q.status !== 'APPROVED' && (
              <button
                onClick={() => onApprove(q.id)}
                className="text-xs text-emerald-600 hover:text-emerald-700 font-semibold
                           hover:underline transition-colors"
              >
                Approve
              </button>
            )}
            <button
              onClick={() => onDelete(q.id)}
              className="text-xs text-red-400 hover:text-red-600 transition-colors"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function QuestionsPage() {
  const api = useApi()
  const apiRef = useRef(api)
  apiRef.current = api

  const [questions, setQuestions] = useState<Question[]>([])
  const [courses,   setCourses]   = useState<Course[]>([])
  const [loading,   setLoading]   = useState(true)

  const [statusFilter, setStatusFilter] = useState<string>('ALL')
  const [courseFilter, setCourseFilter] = useState<string>('ALL')
  const [search,       setSearch]       = useState('')
  const [dialog,       setDialog]       = useState<'write' | 'import' | null>(null)

  const [banks,      setBanks]      = useState<QuestionBank[]>([])
  const [bankFilter, setBankFilter] = useState<string>('ALL')
  const [selected,   setSelected]   = useState<Set<string>>(new Set())
  const [moveTo,     setMoveTo]     = useState('')
  const [moving,     setMoving]     = useState(false)
  const [moveError,  setMoveError]  = useState<string | null>(null)

  async function loadBanks() {
    setBanks(await apiRef.current.get<QuestionBank[]>('/question-banks'))
  }

  // Only what is on screen can be selected, so nothing hidden gets moved by mistake
  useEffect(() => {
    setSelected(new Set()); setMoveError(null)
  }, [statusFilter, courseFilter, bankFilter, search])

  // Opened from a class page: /teacher/questions?courseId=…
  useEffect(() => {
    const courseId = new URLSearchParams(window.location.search).get('courseId')
    if (courseId) setCourseFilter(courseId)
  }, [])

  useEffect(() => {
    Promise.all([
      apiRef.current.get<Question[]>('/questions').catch(() => []),
      apiRef.current.get<Course[]>('/courses').catch(() => []),
      apiRef.current.get<QuestionBank[]>('/question-banks').catch(() => []),
    ]).then(([qs, cs, bs]) => {
      setQuestions(qs); setCourses(cs); setBanks(bs)
    }).finally(() => setLoading(false))
  }, [])

  const filtered = useMemo(() => {
    return questions.filter(q => {
      if (statusFilter !== 'ALL' && q.status !== statusFilter) return false
      if (courseFilter !== 'ALL' && q.course?.id !== courseFilter) return false
      if (bankFilter === 'NONE' ? !!q.bankId : bankFilter !== 'ALL' && q.bankId !== bankFilter) return false
      if (search && !q.questionText.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
  }, [questions, statusFilter, courseFilter, bankFilter, search])

  const inClass = questions.filter(q => courseFilter === 'ALL' || q.course?.id === courseFilter)
  const shownBanks = banks.filter(b => courseFilter === 'ALL' || b.courseId === courseFilter)
  const activeBank = banks.find(b => b.id === bankFilter)
  const defaultCourseId = activeBank?.courseId ?? (courseFilter === 'ALL' ? '' : courseFilter)

  // A bank belongs to one class, so the selected questions must too
  const selectedClasses = [...new Set(questions.filter(q => selected.has(q.id) && q.course).map(q => q.course!.id))]
  const moveCourseId =
    selectedClasses.length === 1 ? selectedClasses[0]!
    : selectedClasses.length > 1 ? ''
    : defaultCourseId || (courses.length === 1 ? courses[0]!.id : '')

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  async function handleMove() {
    setMoving(true); setMoveError(null)
    try {
      await api.post('/question-banks/move', { questionIds: [...selected], bankId: moveTo || null })
      const course = courses.find(c => c.id === moveCourseId)
      setQuestions(prev => prev.map(q => selected.has(q.id)
        ? { ...q, bankId: moveTo || null, course: moveTo && !q.course ? course : q.course }
        : q))
      setSelected(new Set())
      await loadBanks().catch(() => undefined)
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : 'Could not move the questions')
    } finally {
      setMoving(false)
    }
  }

  async function handleApprove(id: string) {
    await api.patch(`/questions/${id}/approve`, {}).catch(() => undefined)
    setQuestions(prev =>
      prev.map(q => q.id === id ? { ...q, status: 'APPROVED' as const } : q),
    )
  }

  async function handleDelete(id: string) {
    await api.del(`/questions/${id}`).catch(() => undefined)
    setQuestions(prev => prev.filter(q => q.id !== id))
    setSelected(prev => new Set([...prev].filter(x => x !== id)))
  }

  const counts = useMemo(() => ({
    all:      questions.length,
    draft:    questions.filter(q => q.status === 'DRAFT').length,
    approved: questions.filter(q => q.status === 'APPROVED').length,
  }), [questions])

  return (
    <div className="max-w-5xl mx-auto">
      {/* ── Header ── */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-8">
        <div>
          <h1 className="font-heading text-2xl font-bold text-slate-900">Question bank</h1>
          <p className="text-slate-500 text-sm mt-1">
            {counts.all} total · {counts.approved} approved · {counts.draft} awaiting review
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setDialog('write')} className="btn-primary">Write a question</button>
          <button onClick={() => setDialog('import')} className="btn-secondary">Import a paper</button>
          <a href="/teacher/documents" className="btn-secondary">Generate from notes</a>
        </div>
      </div>

      {dialog === 'write' && (
        <WriteQuestionDialog
          courses={courses}
          defaultCourseId={defaultCourseId}
          defaultBankId={activeBank?.id}
          onClose={() => { setDialog(null); void loadBanks().catch(() => undefined) }}
          onSaved={q => setQuestions(prev => [withDefaults(q, courses), ...prev])}
        />
      )}
      {dialog === 'import' && (
        <ImportPaperDialog
          courses={courses}
          defaultCourseId={defaultCourseId}
          defaultBankId={activeBank?.id}
          onClose={() => { setDialog(null); void loadBanks().catch(() => undefined) }}
          onImported={qs => setQuestions(prev => [...qs.map(q => withDefaults(q, courses)), ...prev])}
        />
      )}

      {!loading && (
        <BankTabs
          banks={shownBanks}
          courses={courses}
          courseId={courseFilter === 'ALL' ? '' : courseFilter}
          value={bankFilter}
          countIn={bankId => questions.filter(q => q.bankId === bankId).length}
          unbanked={inClass.filter(q => !q.bankId).length}
          onChange={setBankFilter}
          onBanksChanged={async () => {
            // Deleting a bank also ungroups its questions, so refresh both
            const [qs] = await Promise.all([api.get<Question[]>('/questions'), loadBanks()])
            setQuestions(qs)
          }}
        />
      )}

      {/* ── Filters ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-card mb-4">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          {/* Search */}
          <div className="relative flex-1 min-w-48">
            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                 fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search questions…"
              className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-200 rounded-xl
                         bg-slate-50 focus:bg-white focus:outline-none focus:ring-2
                         focus:ring-violet-500/20 focus:border-violet-500 transition-all"
            />
          </div>

          {/* Status tabs */}
          <div className="flex gap-1 bg-slate-100 rounded-xl p-1">
            {['ALL', 'DRAFT', 'APPROVED'].map(s => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  statusFilter === s
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {s === 'ALL'      ? `All (${counts.all})` :
                 s === 'DRAFT'    ? `Draft (${counts.draft})` :
                                   `Approved (${counts.approved})`}
              </button>
            ))}
          </div>

          {/* Course filter */}
          {courses.length > 0 && (
            <select
              value={courseFilter}
              onChange={e => { setCourseFilter(e.target.value); setBankFilter('ALL') }}
              className="text-sm border border-slate-200 rounded-xl px-3 py-2.5 bg-slate-50
                         focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/20
                         focus:border-violet-500 transition-all"
            >
              <option value="ALL">All courses</option>
              {courses.map(c => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* ── List ── */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-card overflow-hidden">
        {loading ? (
          <div className="divide-y divide-slate-50">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="px-5 py-4 flex items-start gap-3">
                <div className="flex flex-col gap-1.5 w-20">
                  <Skeleton className="h-5" />
                  <Skeleton className="h-5" />
                </div>
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            {questions.length === 0 ? (
              <>
                <div className="w-14 h-14 rounded-2xl bg-violet-50 flex items-center justify-center mx-auto mb-4">
                  <svg className="w-7 h-7 text-violet-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <p className="font-heading font-semibold text-slate-700">No questions yet</p>
                <p className="text-slate-400 text-sm mt-1.5 mb-4 max-w-xs mx-auto">
                  Upload a document and use AI to generate questions from it.
                </p>
                <a href="/teacher/documents"
                   className="text-sm font-semibold text-violet-600 hover:text-violet-700 transition-colors">
                  Upload a document →
                </a>
              </>
            ) : activeBank && !questions.some(q => q.bankId === activeBank.id) ? (
              <>
                <p className="font-medium text-slate-600">&ldquo;{activeBank.name}&rdquo; is empty</p>
                <p className="mx-auto mt-1.5 max-w-sm px-4 text-sm text-slate-500">
                  Write or import questions while this bank is open and they go straight in. Or open All questions, select some and move them here.
                </p>
              </>
            ) : (
              <>
                <p className="font-medium text-slate-600">No questions match your filters</p>
                <button
                  onClick={() => { setStatusFilter('ALL'); setCourseFilter('ALL'); setBankFilter('ALL'); setSearch('') }}
                  className="mt-2 text-sm text-violet-600 hover:underline"
                >
                  Clear filters
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {/* Bulk approve banner */}
            {counts.draft > 0 && statusFilter !== 'APPROVED' && (
              <div className="flex items-center justify-between px-5 py-3.5
                              bg-amber-50 border-b border-amber-100">
                <p className="text-sm text-amber-700">
                  <span className="font-semibold">{counts.draft} questions</span> need review
                  before they can be added to assessments.
                </p>
                <button
                  onClick={async () => {
                    const drafts = questions.filter(q => q.status === 'DRAFT')
                    await Promise.all(drafts.map(q =>
                      api.patch(`/questions/${q.id}/approve`, {}).catch(() => undefined)
                    ))
                    setQuestions(prev =>
                      prev.map(q => q.status === 'DRAFT' ? { ...q, status: 'APPROVED' as const } : q)
                    )
                  }}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-900 border
                             border-amber-300 px-3 py-1.5 rounded-lg hover:bg-amber-100 transition-colors"
                >
                  Approve all drafts
                </button>
              </div>
            )}

            <div className="flex flex-col gap-3 border-b border-slate-100 px-5 py-3 sm:flex-row sm:items-end sm:justify-between">
              <label className="flex items-center gap-3 text-sm text-slate-600 sm:py-2.5">
                <input
                  type="checkbox"
                  checked={filtered.every(q => selected.has(q.id))}
                  onChange={e => setSelected(e.target.checked ? new Set(filtered.map(q => q.id)) : new Set())}
                  className="rounded border-slate-300 text-violet-600 focus:ring-violet-500"
                />
                {selected.size ? `${selected.size} selected` : 'Select all'}
              </label>
              {selected.size > 0 && (moveCourseId ? (
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1 sm:w-60">
                    <BankPicker courseId={moveCourseId} value={moveTo} onChange={setMoveTo} label="Move to bank" noneLabel="Take out of bank" optional={false} />
                  </div>
                  <button type="button" className="btn-primary shrink-0" disabled={moving || (!moveTo && !questions.some(q => selected.has(q.id) && q.bankId))} onClick={() => void handleMove()}>
                    {moving ? 'Moving…' : 'Move'}
                  </button>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  {selectedClasses.length > 1 ? 'To move these into a bank, select questions from one class only.' : 'To move these into a bank, choose their course in the filter above first.'}
                </p>
              ))}
            </div>
            {moveError && <p role="alert" className="px-5 py-3 text-sm text-red-700">{moveError}</p>}

            <div className="divide-y divide-slate-50">
              {filtered.map(q => (
                <QuestionRow
                  key={q.id}
                  q={q}
                  bankName={banks.find(b => b.id === q.bankId)?.name}
                  selected={selected.has(q.id)}
                  onSelect={() => toggleSelect(q.id)}
                  onApprove={() => void handleApprove(q.id)}
                  onDelete={() => void handleDelete(q.id)}
                />
              ))}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/60">
              <p className="text-xs text-slate-400">
                Showing {filtered.length} of {questions.length} questions
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
