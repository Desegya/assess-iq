'use client'
import { useState } from 'react'
import type { Act } from './AdminEmails'

export interface Bulletin {
  id: string
  heading: string
  body: string
  buttonLabel: string | null
  buttonUrl: string | null
  audience: string
  status: string
  startedAt: string | null
  createdAt: string
  sent: number
  failed: number
}
const AUDIENCE: Record<string, string> = {
  EVERYONE: 'Everyone',
  FREE: 'Students without Premium',
  PREMIUM: 'Students with Premium',
  AWAY: 'Students away for 2 weeks or more',
}

/** Write, preview, test on yourself, then send. */
export function BulletinEditor({ bulletin, reach, busy, act, send, onSaved, onClose }: {
  bulletin: Bulletin | null
  reach: Record<string, number>
  busy: boolean
  act: Act
  send: <T>(path: string, method: string, body?: unknown) => Promise<T>
  onSaved: (bulletin: Bulletin) => void
  onClose: () => void
}) {
  const [form, setForm] = useState({
    heading: bulletin?.heading ?? '',
    body: bulletin?.body ?? '',
    buttonLabel: bulletin?.buttonLabel ?? '',
    buttonUrl: bulletin?.buttonUrl ?? '',
    audience: bulletin?.audience ?? 'EVERYONE',
  })
  const [id, setId] = useState(bulletin?.id ?? null)
  const [brief, setBrief] = useState('')
  const [html, setHtml] = useState('')
  const [tested, setTested] = useState('')
  const set = (change: Partial<typeof form>) => { setForm((f) => ({ ...f, ...change })); setHtml('') }
  const people = reach[form.audience] ?? 0

  const store = async () => {
    const saved = await send<Bulletin>(id ? `emails/bulletins/${id}` : 'emails/bulletins', id ? 'PATCH' : 'POST', form)
    setId(saved.id)
    return saved
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 p-4 text-sm">
      <form className="space-y-3 rounded-xl bg-slate-50 p-4" onSubmit={(e) => {
        e.preventDefault()
        if (form.body && !window.confirm('Replace what you have written with a new draft?')) return
        void act(() => send<{ heading: string; body: string }>('emails/bulletins/draft', 'POST', { brief }), 'Draft ready. Read it and change anything you like.').then((d) => d && set({ heading: d.heading, body: d.body }))
      }}>
        <label className="block">Let AI write a first draft (optional)
          <textarea className="input-base mt-1" rows={2} maxLength={3000} minLength={10} required value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Tell students that exam season is close and show them how to set an exam date" />
        </label>
        <button className="btn-secondary" disabled={busy}>{busy ? 'One moment…' : 'Write a draft'}</button>
      </form>

      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void act(store, 'Draft saved.').then((b) => b && onSaved(b)) }}>
        <label className="block">Heading, also the subject
          <input className="input-base mt-1" required minLength={3} maxLength={90} value={form.heading} onChange={(e) => set({ heading: e.target.value })} />
        </label>
        <label className="block">Message
          <textarea className="input-base mt-1" required minLength={10} maxLength={10000} rows={9} value={form.body} onChange={(e) => set({ body: e.target.value })} />
          <span className="text-xs text-slate-500">Leave an empty line between paragraphs. “Hi Ada,” is added for each student.</span>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">Button words (optional)
            <input className="input-base mt-1" maxLength={40} value={form.buttonLabel} onChange={(e) => set({ buttonLabel: e.target.value })} placeholder="Open my courses" />
          </label>
          <label className="block">Button link
            <input className="input-base mt-1" maxLength={500} value={form.buttonUrl} onChange={(e) => set({ buttonUrl: e.target.value })} placeholder="/courses or https://…" />
          </label>
        </div>
        <label className="block">Who gets it
          <select className="input-base mt-1" value={form.audience} onChange={(e) => set({ audience: e.target.value })}>
            {Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{v} ({reach[k] ?? 0})</option>)}
          </select>
        </label>
        <div className="flex flex-wrap gap-3">
          <button className="btn-secondary" disabled={busy}>Save draft</button>
          <button type="button" className="btn-secondary" disabled={busy || !form.heading || !form.body} onClick={() => void act(() => send<{ html: string }>('emails/bulletins/preview', 'POST', form), '').then((r) => r && setHtml(r.html))}>Preview</button>
          <button type="button" className="btn-secondary" disabled={busy || !form.heading || !form.body} onClick={() => void act(async () => { const b = await store(); return send<{ message: string }>(`emails/bulletins/${b.id}/test`, 'POST', {}) }, (r) => r.message).then((r) => r && setTested(JSON.stringify(form)))}>Send me a test</button>
          <button type="button" className="btn-primary" disabled={busy || !form.heading || !form.body || !people} onClick={() => {
            const warning = tested === JSON.stringify(form) ? '' : '\n\nYou have not sent yourself a test of this version.'
            if (!window.confirm(`Send “${form.heading}” to ${people} student${people === 1 ? '' : 's'} now?${warning}`)) return
            void act(async () => { const b = await store(); return send(`emails/bulletins/${b.id}/send`, 'POST', {}) }, 'Sending now. You can stop it from the list.').then((r) => r && onClose())
          }}>Send to {people} student{people === 1 ? '' : 's'}</button>
          <button type="button" className="min-h-11 px-3 text-slate-600" onClick={onClose}>Close</button>
          {id && <button type="button" className="min-h-11 px-3 text-red-700" disabled={busy} onClick={() => { if (window.confirm('Delete this draft?')) void act(() => send(`emails/bulletins/${id}`, 'DELETE'), 'Deleted.').then((r) => r && onClose()) }}>Delete</button>}
        </div>
      </form>
      {html && <iframe title="Email preview" sandbox="" srcDoc={html} className="h-[560px] w-full rounded-xl border border-slate-200 bg-white" />}
    </div>
  )
}
