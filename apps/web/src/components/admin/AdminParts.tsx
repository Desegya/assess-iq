'use client'

import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useApi } from '@/hooks/use-api'
import { useAuth } from '@/contexts/auth-context'

// ─── The signed-in admin's grant ─────────────────────────────────────────────

export type AdminRole = 'ADMIN' | 'OWNER'
export interface AdminMe {
  role: AdminRole
  user: { id: string; name: string; email: string }
}

const AdminContext = createContext<AdminMe | null>(null)
export const AdminProvider = AdminContext.Provider
/** The current admin; only valid inside the admin area. */
export function useAdmin() {
  const me = useContext(AdminContext)
  if (!me) throw new Error('useAdmin must be used inside the admin area')
  return me
}

// One lookup per signed-in account, shared by the admin area and the lecturer sidebar link
let cached: { userId: string; result: Promise<AdminMe | null> } | null = null

/** The signed-in user's admin grant: undefined while loading, null if they have none. */
export function useAdminGrant() {
  const api = useApi()
  const apiRef = useRef(api)
  apiRef.current = api
  const { user } = useAuth()
  const [me, setMe] = useState<AdminMe | null | undefined>(undefined)

  useEffect(() => {
    if (!user) return
    if (cached?.userId !== user.id) {
      cached = {
        userId: user.id,
        result: apiRef.current.get<AdminMe>('/admin/kwikeval/me').catch(() => null),
      }
    }
    let live = true
    void cached.result.then(r => { if (live) setMe(r) })
    return () => { live = false }
  }, [user])

  return me
}

// ─── Data loading ────────────────────────────────────────────────────────────

export interface Page<T> {
  items: T[]
  total: number
  page: number
  limit: number
}

/** Loads a GET endpoint and reloads whenever the path changes. */
export function useAdminData<T>(path: string | null) {
  const api = useApi()
  const apiRef = useRef(api)
  apiRef.current = api
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!path) return
    let live = true
    setError(null)
    apiRef.current
      .get<T>(path)
      .then(d => { if (live) setData(d) })
      .catch((err: unknown) => { if (live) setError(err instanceof Error ? err.message : 'Could not load') })
    return () => { live = false }
  }, [path, version])

  return { data, error, reload: () => setVersion(v => v + 1) }
}

export function query(params: Record<string, string | number | undefined>) {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v))
  const s = q.toString()
  return s ? `?${s}` : ''
}

// ─── Formatting ──────────────────────────────────────────────────────────────

export const usd = (n: number) =>
  `$${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.01 ? 4 : 2 })}`
export const day = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const moment = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—'

// ─── Pieces ──────────────────────────────────────────────────────────────────

export function PageHeader({ title, intro, children }: { title: string; intro?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="font-heading text-2xl font-bold text-slate-900">{title}</h1>
        {intro && <p className="mt-1 text-sm text-slate-500">{intro}</p>}
      </div>
      {children}
    </div>
  )
}

export function Loading() {
  return <p role="status" className="text-sm text-slate-500">Loading…</p>
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="rounded-xl border border-red-100 bg-red-50 px-4 py-2.5 text-sm text-red-600">{children}</p>
}

const PILL: Record<string, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-700',
  SUSPENDED: 'bg-red-100 text-red-700',
  INACTIVE: 'bg-slate-100 text-slate-600',
  PENDING: 'bg-amber-100 text-amber-700',
  REMOVED: 'bg-slate-100 text-slate-500',
  OWNER: 'bg-violet-600 text-white',
  ADMIN: 'bg-violet-100 text-violet-700',
}
export function Pill({ value, label }: { value: string; label?: string }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL[value] ?? 'bg-slate-100 text-slate-600'}`}>
      {label ?? value.charAt(0) + value.slice(1).toLowerCase()}
    </span>
  )
}

/** Search box that reports its value after the person stops typing. */
export function SearchBox({ placeholder, onSearch }: { placeholder: string; onSearch: (v: string) => void }) {
  const [value, setValue] = useState('')
  const onSearchRef = useRef(onSearch)
  onSearchRef.current = onSearch
  useEffect(() => {
    const t = setTimeout(() => onSearchRef.current(value.trim()), 300)
    return () => clearTimeout(t)
  }, [value])
  return (
    <input
      type="search"
      value={value}
      onChange={e => setValue(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="input-base sm:!w-72"
    />
  )
}

export function Pager({ page, total, limit, onPage }: { page: number; total: number; limit: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  if (pages <= 1) return null
  return (
    <nav className="mt-4 flex items-center justify-between text-sm text-slate-500" aria-label="Pages">
      <span>Page {page} of {pages} · {total.toLocaleString()} in all</span>
      <div className="flex gap-2">
        <button className="btn-secondary !min-h-9 !px-3 !py-1.5 !text-xs" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="btn-secondary !min-h-9 !px-3 !py-1.5 !text-xs" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </nav>
  )
}

/** Asks why before any change: the reason goes into the audit log. */
export function ReasonDialog({
  title,
  intro,
  confirmLabel,
  danger,
  onConfirm,
  onClose,
}: {
  title: string
  intro: React.ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: (reason: string) => Promise<void>
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ok = reason.trim().length >= 5

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!ok) return
    setSaving(true)
    setError(null)
    try {
      await onConfirm(reason.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={title}>
      <form onSubmit={submit} className="w-full max-w-md rounded-3xl bg-white p-6 shadow-modal">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        <div className="mt-2 text-sm text-slate-600">{intro}</div>
        <label htmlFor="admin-reason" className="mt-4 block text-sm font-medium text-slate-700">Reason</label>
        <textarea
          id="admin-reason"
          rows={3}
          value={reason}
          onChange={e => setReason(e.target.value)}
          maxLength={500}
          autoFocus
          className="input-base mt-1.5"
          placeholder="Recorded in the audit log"
        />
        <p className="mt-1 text-xs text-slate-500">At least 5 characters. Everyone with admin access can read it.</p>
        {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
        <div className="mt-5 flex gap-3">
          <button type="button" className="btn-secondary flex-1" onClick={onClose} disabled={saving}>Cancel</button>
          <button
            type="submit"
            disabled={!ok || saving}
            className={`flex-1 ${danger ? 'btn-primary !bg-red-600 hover:!bg-red-700' : 'btn-primary'}`}
          >
            {saving ? 'Saving…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}

/** Simple responsive table: scrolls sideways on small screens. */
export function Table({ head, children, empty }: { head: string[]; children: React.ReactNode; empty?: boolean }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
          <tr>{head.map(h => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-50">{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-sm text-slate-500">Nothing here yet.</p>}
    </div>
  )
}
