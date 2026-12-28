'use client'

import { useEffect, useRef, useState } from 'react'
import { ChoiceList, type Choices } from './EmailChoices'

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1'
const STOPPED: Record<keyof Choices, string> = {
  reminders: 'We won’t send you study reminders again.',
  summaries: 'We won’t send you summaries again.',
  news: 'We won’t send you tips or news again.',
}

/** Opened from an email. The stop link works as soon as the page opens, with no sign-in. */
export function EmailLinkChoices() {
  const token = useRef('')
  const started = useRef(false)
  const [choices, setChoices] = useState<Choices | null>(null)
  const [stopped, setStopped] = useState<keyof Choices | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(change: Partial<Choices>) {
    const res = await fetch(`${API_URL}/emails/by-link`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token.current, ...change }),
    }).catch(() => null)
    if (!res) throw new Error('We could not reach NightKlass. Check your connection and refresh this page.')
    const body = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(res.status === 404 && typeof body.message === 'string' ? body.message : 'That did not work. Please refresh this page to try again.')
    setChoices(body as Choices)
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    const link = new URLSearchParams(window.location.hash.slice(1))
    token.current = link.get('token') ?? ''
    if (!token.current) return setError('This link is incomplete. Open it from your email again.')
    const stop = link.get('stop') as keyof Choices | null
    const known = stop && stop in STOPPED ? stop : null
    save(known ? { [known]: false } : {})
      .then(() => setStopped(known))
      .catch((err: Error) => setError(err.message))
  }, [])

  async function change(update: Partial<Choices>) {
    setBusy(true)
    setMessage('')
    try {
      await save(update)
      setStopped(null)
      setMessage('Saved.')
    } catch (err) {
      setMessage((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <h1 className="font-heading text-2xl font-bold text-slate-900">{stopped ? 'Done. That’s stopped' : 'Your emails'}</h1>
      {error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
      ) : !choices ? (
        <p role="status" className="text-sm text-slate-600">One moment…</p>
      ) : (
        <>
          <p role="status" className="text-sm leading-relaxed text-slate-600">
            {stopped ? `${STOPPED[stopped]} Your account and courses are just as you left them.` : 'Choose what you’d like to hear from us.'}
          </p>
          <ChoiceList choices={choices} busy={busy} onChange={(c) => void change(c)} />
          {Object.values(choices).some(Boolean) && (
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => void change({ reminders: false, summaries: false, news: false })}>Stop all of these</button>
          )}
          <p className="text-xs text-slate-500">You’ll still get emails about your account, such as password resets.</p>
          <p role="status" className="min-h-4 text-xs text-slate-600">{message}</p>
        </>
      )}
    </div>
  )
}
