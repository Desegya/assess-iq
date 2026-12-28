'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useApi } from '@/hooks/use-api'

export interface QuestionBank {
  id: string
  name: string
  courseId: string
  _count: { questions: number; assessments: number }
}

const NEW = '__new__'

/**
 * Chooses a question bank inside one class. Always optional: the first choice is no bank.
 * With `canCreate` a new bank can be named on the spot; without it, nothing shows until the class has banks.
 */
export function BankPicker({ courseId, value, onChange, canCreate = true, label = 'Question bank', noneLabel = 'No bank', optional = true }: {
  courseId: string
  value: string
  onChange: (bankId: string) => void
  canCreate?: boolean
  label?: string
  noneLabel?: string
  /** Say "(optional)" beside the label */
  optional?: boolean
}) {
  const api = useApi()
  const apiRef = useRef(api)
  apiRef.current = api
  const latest = useRef({ value, onChange })
  latest.current = { value, onChange }
  const id = useId()
  const [banks, setBanks] = useState<QuestionBank[]>([])
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    setBanks([]); setNaming(false); setError(null)
    const keepIfListed = (list: QuestionBank[]) => {
      if (!current) return
      setBanks(list)
      // A bank from the previously chosen class can't be used in this one
      if (latest.current.value && !list.some(b => b.id === latest.current.value)) latest.current.onChange('')
    }
    if (!courseId) keepIfListed([])
    else {
      apiRef.current
        .get<QuestionBank[]>(`/question-banks?courseId=${encodeURIComponent(courseId)}`)
        .then(keepIfListed)
        .catch(() => current && setError('Could not load your question banks.'))
    }
    return () => { current = false }
  }, [courseId])

  async function create() {
    if (!name.trim() || saving) return
    setSaving(true); setError(null)
    try {
      const bank = await api.post<QuestionBank>('/question-banks', { courseId, name: name.trim() })
      setBanks(list => [...list, bank].sort((a, b) => a.name.localeCompare(b.name)))
      onChange(bank.id)
      setNaming(false); setName('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create the bank')
    } finally {
      setSaving(false)
    }
  }

  if (!courseId || (!canCreate && banks.length === 0)) return null

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}{optional && <span className="font-normal text-slate-500"> (optional)</span>}
      </label>
      <select
        id={id}
        value={naming ? NEW : value}
        onChange={e => {
          setError(null)
          if (e.target.value === NEW) return setNaming(true)
          setNaming(false)
          onChange(e.target.value)
        }}
        className="input-base"
      >
        <option value="">{noneLabel}</option>
        {banks.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
        {canCreate && <option value={NEW}>+ New bank…</option>}
      </select>
      {naming && (
        <div className="mt-2 flex gap-2">
          <input
            autoFocus
            value={name}
            maxLength={80}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void create() } }}
            placeholder="e.g. Midsemester test"
            aria-label="New bank name"
            className="input-base"
          />
          <button type="button" className="btn-secondary shrink-0" disabled={saving || !name.trim()} onClick={() => void create()}>
            {saving ? 'Creating…' : 'Create'}
          </button>
        </div>
      )}
      {error && <p role="alert" className="mt-1.5 text-xs text-red-700">{error}</p>}
    </div>
  )
}
