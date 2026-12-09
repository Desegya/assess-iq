'use client'

import { useState } from 'react'
import { useApi } from '@/hooks/use-api'

export interface TestAccess {
  startTime?: string | null
  endTime?: string | null
  accessCode?: string | null
  lockedAt?: string | null
}

interface AccessBody {
  startTime?: string | null
  endTime?: string | null
  locked?: boolean
  requireCode?: boolean
  newCode?: boolean
}

/** ISO time → the value a datetime-local input expects, in the lecturer's own time zone. */
function toLocalInput(iso?: string | null) {
  if (!iso) return ''
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const fromLocalInput = (value: string) => (value ? new Date(value).toISOString() : null)

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Opening and closing times, lock, and test code for one test. Editable at any time, even after publishing. */
export function TestAccessCard({
  assessmentId,
  access: initial,
  onChange,
}: {
  assessmentId: string
  access: TestAccess
  onChange?: (access: TestAccess) => void
}) {
  const api = useApi()
  const [access, setAccess] = useState<TestAccess>(initial)
  const [opens, setOpens] = useState(toLocalInput(initial.startTime))
  const [closes, setCloses] = useState(toLocalInput(initial.endTime))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const timesChanged = opens !== toLocalInput(access.startTime) || closes !== toLocalInput(access.endTime)

  async function save(body: AccessBody, done?: string) {
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const res = await api.patch<TestAccess>(`/assessments/${assessmentId}/access`, body)
      setAccess(res)
      setOpens(toLocalInput(res.startTime))
      setCloses(toLocalInput(res.endTime))
      onChange?.(res)
      if (done) setNotice(done)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  async function copyCode() {
    if (!access.accessCode) return
    try {
      await navigator.clipboard.writeText(access.accessCode)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      /* clipboard blocked: the code is on screen to read out */
    }
  }

  const locked = !!access.lockedAt
  const now = Date.now()
  const state = locked
    ? 'Locked: nobody new can start'
    : access.startTime && now < new Date(access.startTime).getTime()
      ? `Opens ${when(access.startTime)}`
      : access.endTime && now > new Date(access.endTime).getTime()
        ? `Closed ${when(access.endTime)}`
        : access.endTime
          ? `Open until ${when(access.endTime)}`
          : 'Open: no closing time'

  return (
    <section className="card p-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="product-section-title">Who can take this test</h2>
          <p className="mt-1 text-sm text-slate-500">These settings apply to this test only. You can change them at any time.</p>
        </div>
        <span
          role="status"
          className={`mt-2 inline-flex w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold sm:mt-0 ${
            locked ? 'bg-red-100 text-red-700' : 'bg-violet-100 text-violet-700'
          }`}
        >
          {state}
        </span>
      </div>

      {/* Lock */}
      <div className={`mt-5 flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between ${locked ? 'border-red-200 bg-red-50' : 'border-slate-200'}`}>
        <div>
          <p className="text-sm font-medium text-slate-900">{locked ? 'This test is locked' : 'Lock this test'}</p>
          <p className="text-xs text-slate-500">
            {locked
              ? 'Students cannot start it. Anyone already inside can finish their time.'
              : 'Stop anyone new from starting, whatever the times below say. Anyone already inside can finish.'}
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={() => void save({ locked: !locked }, locked ? 'Unlocked.' : 'Locked.')}
          className={locked ? 'btn-primary shrink-0' : 'btn-secondary shrink-0'}
        >
          {locked ? 'Unlock' : 'Lock now'}
        </button>
      </div>

      {/* Times */}
      <div className="mt-5">
        <p className="text-sm font-medium text-slate-900">Opening and closing times</p>
        <p className="text-xs text-slate-500">
          Leave blank for no limit. At the closing time, anyone still writing is submitted with their saved answers.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {([
            ['opens', 'Opens at', opens, setOpens],
            ['closes', 'Closes at', closes, setCloses],
          ] as const).map(([key, label, value, set]) => (
            <div key={key}>
              <label htmlFor={`access-${key}`} className="mb-1.5 block text-xs font-medium text-slate-600">{label}</label>
              <div className="flex gap-2">
                <input
                  id={`access-${key}`}
                  type="datetime-local"
                  value={value}
                  onChange={e => set(e.target.value)}
                  className="input-base"
                />
                {value && (
                  <button type="button" onClick={() => set('')} className="shrink-0 text-xs font-medium text-slate-500 hover:text-slate-800" aria-label={`Clear ${label.toLowerCase()}`}>
                    Clear
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
        {timesChanged && (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={saving}
              className="btn-primary"
              onClick={() => void save({ startTime: fromLocalInput(opens), endTime: fromLocalInput(closes) }, 'Times saved.')}
            >
              {saving ? 'Saving…' : 'Save times'}
            </button>
            <button
              type="button"
              disabled={saving}
              className="btn-secondary"
              onClick={() => { setOpens(toLocalInput(access.startTime)); setCloses(toLocalInput(access.endTime)) }}
            >
              Cancel
            </button>
          </div>
        )}
      </div>

      {/* Code */}
      <div className="mt-5 border-t border-slate-100 pt-5">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={!!access.accessCode}
            disabled={saving}
            onChange={e => void save({ requireCode: e.target.checked }, e.target.checked ? 'Students now need the code below.' : 'Code removed.')}
          />
          <span>
            <span className="block text-sm font-medium text-slate-900">Require a test code</span>
            <span className="block text-xs text-slate-500">
              Students in the class must also enter this code to start. Useful in the exam hall: give it out only when everyone is seated.
            </span>
          </span>
        </label>
        {access.accessCode && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-4">
            <span className="font-mono text-2xl font-bold tracking-[0.3em] text-violet-900" aria-label={`Test code ${access.accessCode.split('').join(' ')}`}>
              {access.accessCode}
            </span>
            <div className="ml-auto flex gap-2">
              <button type="button" className="btn-secondary !min-h-9 !px-3 !py-1.5 !text-xs" onClick={() => void copyCode()}>
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                disabled={saving}
                className="btn-secondary !min-h-9 !px-3 !py-1.5 !text-xs"
                onClick={() => {
                  if (confirm('Make a new code? The old code will stop working. Students already writing are not affected.'))
                    void save({ newCode: true }, 'New code made. The old one no longer works.')
                }}
              >
                New code
              </button>
            </div>
          </div>
        )}
      </div>

      {error && <p className="mt-4 rounded-xl border border-red-100 bg-red-50 px-4 py-2.5 text-sm text-red-600">{error}</p>}
      {notice && !error && <p role="status" className="mt-4 text-sm text-emerald-700">{notice}</p>}
    </section>
  )
}
