'use client'

import { useState } from 'react'
import { useApi } from '@/hooks/use-api'
import type { QuestionBank } from './BankPicker'

interface Course { id: string; title: string }

/** 'ALL', 'NONE' (not in any bank) or a bank's id */
export type BankFilter = string

/** The lecturer's question banks: switch between them, create, rename and delete. */
export function BankTabs({ banks, courses, courseId, value, countIn, unbanked, onChange, onBanksChanged }: {
  banks: QuestionBank[]
  courses: Course[]
  /** The class being shown, or '' for all classes */
  courseId: string
  value: BankFilter
  countIn: (bankId: string) => number
  unbanked: number
  onChange: (value: BankFilter) => void
  onBanksChanged: () => Promise<void>
}) {
  const api = useApi()
  const [form, setForm] = useState<{ id?: string; name: string; courseId: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const active = banks.find(b => b.id === value)
  const courseName = (id: string) => courses.find(c => c.id === id)?.title

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(null)
    try { await action() } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.')
    } finally { setBusy(false) }
  }

  const save = () => run(async () => {
    if (!form) return
    if (!form.id && !form.courseId) throw new Error('Choose a class for this bank.')
    const saved = form.id
      ? await api.patch<QuestionBank>(`/question-banks/${form.id}`, { name: form.name.trim() })
      : await api.post<QuestionBank>('/question-banks', { name: form.name.trim(), courseId: form.courseId })
    await onBanksChanged()
    onChange(saved.id)
    setForm(null)
  })

  const remove = (bank: QuestionBank) => {
    const tests = bank._count.assessments
    const msg = `Delete the "${bank.name}" bank?\n\nIts questions are kept, just not grouped any more.` +
      (tests ? `\n\n${tests} test${tests === 1 ? '' : 's'} using it will keep the questions already added, and can then take questions from the whole class.` : '')
    if (!confirm(msg)) return
    void run(async () => {
      await api.del(`/question-banks/${bank.id}`)
      onChange('ALL')
      await onBanksChanged()
    })
  }

  const tab = (key: string, label: string, count?: number) => (
    <button
      key={key}
      type="button"
      aria-pressed={value === key}
      onClick={() => { setForm(null); onChange(key) }}
      className={`max-w-full truncate rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${
        value === key ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-slate-200 text-slate-600 hover:bg-slate-50'
      }`}
    >
      {label}{count !== undefined && ` (${count})`}
    </button>
  )

  return (
    <section aria-label="Question banks" className="mb-4 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        {banks.length > 0 && tab('ALL', 'All questions')}
        {banks.map(b => tab(b.id, courseId ? b.name : [b.name, courseName(b.courseId)].filter(Boolean).join(' · '), countIn(b.id)))}
        {banks.length > 0 && tab('NONE', 'Not in a bank', unbanked)}
        {banks.length === 0 && (
          <p className="min-w-0 flex-1 text-sm text-slate-500">
            Want separate questions for each test? Create a bank, such as Midsemester or Exam, and choose it when you set the test.
          </p>
        )}
        {courses.length > 0 && (
          <button
            type="button"
            className="rounded-xl px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-50"
            onClick={() => { setError(null); setForm({ name: '', courseId: courseId || (courses.length === 1 ? courses[0]!.id : '') }) }}
          >
            + New bank
          </button>
        )}
      </div>

      {form && (
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={e => { e.preventDefault(); void save() }}
        >
          {!form.id && !courseId && courses.length > 1 && (
            <select
              aria-label="Class for this bank"
              value={form.courseId}
              onChange={e => setForm({ ...form, courseId: e.target.value })}
              className="input-base sm:max-w-56"
            >
              <option value="">Choose a class…</option>
              {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          )}
          <input
            autoFocus
            aria-label="Bank name"
            placeholder="e.g. Midsemester test"
            maxLength={80}
            value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })}
            className="input-base"
          />
          <div className="flex shrink-0 gap-2">
            <button type="submit" className="btn-primary" disabled={busy || !form.name.trim()}>{form.id ? 'Rename' : 'Create bank'}</button>
            <button type="button" className="btn-secondary" onClick={() => { setForm(null); setError(null) }}>Cancel</button>
          </div>
        </form>
      )}

      {active && !form && (
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span>
            {active._count.assessments === 0
              ? 'No test uses this bank yet.'
              : `Used by ${active._count.assessments} test${active._count.assessments === 1 ? '' : 's'}.`}
          </span>
          <button type="button" disabled={busy} className="font-semibold text-violet-700 hover:underline" onClick={() => setForm({ id: active.id, name: active.name, courseId: active.courseId })}>Rename</button>
          <button type="button" disabled={busy} className="font-semibold text-red-700 hover:underline" onClick={() => remove(active)}>Delete bank</button>
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </section>
  )
}
