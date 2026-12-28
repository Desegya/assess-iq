'use client'
import { useState } from 'react'
import { adminRequest, date, useAdminData } from './admin-api'
import { useAdminIdentity } from './AdminShell'
import { BulletinEditor, type Bulletin } from './BulletinEditor'

interface Wording { id: string; situation: string; heading: string; body: string; approvedAt: string | null }
interface Overview {
  today: { sent: number; limit: number }
  lastMonth: { kind: string; sent: number; failed: number }[]
  turnedOff: { reminders: number; summaries: number; news: number }
  reach: Record<string, number>
  situations: { key: string; blanks: string[]; builtIn: { heading: string; body: string }[] }[]
  wordings: Wording[]
  bulletins: Bulletin[]
}
interface Setting { key: string; value: boolean | number | string }

const KINDS = [
  { kind: 'REMINDER', key: 'email.reminders', name: 'Study reminders', help: 'About what the student has waiting. None on days they studied. Slows down, then stops, if ignored.' },
  { kind: 'WEEKLY', key: 'email.weekly', name: 'Weekly summary', help: 'Sunday at 3 pm, only to students who studied that week.' },
  { kind: 'MONTHLY', key: 'email.monthly', name: 'Monthly summary', help: 'On the 1st at 10 am, only to students who studied that month.' },
  { kind: 'TIP', key: 'email.tips', name: 'Study tips', help: 'Wednesday at noon. Each tip goes to a student once.' },
]
const SITUATIONS: Record<string, string> = {
  exam: 'An exam is close',
  streak: 'Several days in a row',
  comeback: 'Away for a week or more',
  cards: 'Flashcards are due',
  weak: 'A low quiz score',
  today: 'A topic planned for today',
  start: 'No course added yet',
  tip: 'Study tips',
}
const STATUS: Record<string, string> = { DRAFT: 'Draft', SENDING: 'Sending', SENT: 'Sent', STOPPED: 'Stopped' }
export type Act = <T>(fn: () => Promise<T>, done: string | ((result: T) => string)) => Promise<T | undefined>

export function AdminEmails() {
  const { role } = useAdminIdentity()
  const owner = role === 'OWNER'
  const data = useAdminData<Overview>('emails')
  const settings = useAdminData<{ settings: Setting[] }>('operations/summary')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState<Bulletin | 'new' | null>(null)
  const [situation, setSituation] = useState('today')
  const value = (key: string) => settings.data?.settings.find((s) => s.key === key)?.value

  const act: Act = async (fn, done) => {
    setBusy(true)
    setMessage('')
    try {
      const result = await fn()
      setMessage(typeof done === 'string' ? done : done(result))
      return result
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work')
      return undefined
    } finally {
      setBusy(false)
      data.reload()
      settings.reload()
    }
  }
  const send = <T,>(path: string, method: string, body?: unknown) =>
    adminRequest<T>(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const save = (key: string, v: unknown) => act(() => send('operations/settings', 'PUT', { key, value: v }), 'Saved.')

  const o = data.data
  const current = o?.situations.find((s) => s.key === situation)
  const drafts = o?.wordings.filter((w) => w.situation === situation) ?? []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Emails</h1>
      {(message || data.error || settings.error) && (
        <p role="status" className="sticky top-2 z-10 rounded-xl bg-slate-100 p-3 text-sm">{message || data.error || settings.error}</p>
      )}

      <section className="card p-5">
        <h2 className="font-semibold">Automatic emails</h2>
        <p className="mt-1 text-xs text-slate-500">Sent to students with a confirmed email, one a day at most. Every email has a link to stop it.</p>
        <ul className="mt-3 divide-y divide-slate-100">
          {settings.data && KINDS.map(({ kind, key, name, help }) => {
            const on = value(key) === true
            const month = o?.lastMonth.find((m) => m.kind === kind)
            return (
              <li key={key} className="flex flex-wrap items-center gap-3 py-4 text-sm" aria-label={name}>
                <div className="min-w-56 flex-1">
                  <p className="font-medium">{name} · {on ? 'On' : 'Off'}</p>
                  <p className="text-xs text-slate-500">{help}{month && ` ${month.sent} sent in 30 days${month.failed ? `, ${month.failed} failed` : ''}.`}</p>
                </div>
                {owner && (
                  <>
                    <button className="btn-secondary" disabled={busy} onClick={() => void act(() => send<{ message: string }>('emails/sample', 'POST', { kind }), (r) => r.message)}>Send me a sample</button>
                    <button className={on ? 'btn-secondary' : 'btn-primary'} disabled={busy} onClick={() => void save(key, !on)}>{on ? 'Turn off' : 'Turn on'}</button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        {settings.data && [
          { key: 'email.reminderHour', label: 'Reminder time', help: 'Hour in Nigeria, 24-hour clock. 17 is 5 pm.', min: 6, max: 21 },
          { key: 'email.dailyLimit', label: 'Most emails in a day', help: 'Keep this below your Resend plan’s daily limit, so password resets still go out.', min: 0, max: 1000000 },
        ].map((s) => (
          <form key={`${s.key}:${value(s.key)}`} className="flex flex-wrap items-center gap-3 border-t border-slate-100 py-4 text-sm" onSubmit={(e) => { e.preventDefault(); void save(s.key, Number(new FormData(e.currentTarget).get('value'))) }}>
            <label htmlFor={s.key} className="min-w-56 flex-1">{s.label}<span className="block text-xs text-slate-500">{s.help}</span></label>
            <input id={s.key} name="value" type="number" step={1} min={s.min} max={s.max} required disabled={!owner} defaultValue={String(value(s.key))} className="input-base !w-28" />
            {owner && <button className="btn-secondary" disabled={busy}>Save</button>}
          </form>
        ))}
        {o && (
          <p className="border-t border-slate-100 pt-4 text-xs text-slate-600">
            Today: {o.today.sent} of {o.today.limit} sent.{o.today.sent >= o.today.limit && ' The limit is reached; the rest wait or are skipped.'}{' '}
            Turned off by students: reminders {o.turnedOff.reminders}, summaries {o.turnedOff.summaries}, tips and news {o.turnedOff.news}.
          </p>
        )}
      </section>

      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Bulletins</h2>
            <p className="mt-1 text-xs text-slate-500">Write to your students yourself: news, announcements, exam-season advice.</p>
          </div>
          {owner && !editing && <button className="btn-primary" onClick={() => setEditing('new')}>Write a bulletin</button>}
        </div>
        {editing && o && (
          <BulletinEditor key={editing === 'new' ? 'new' : editing.id} bulletin={editing === 'new' ? null : editing} reach={o.reach} busy={busy} act={act} send={send} onSaved={setEditing} onClose={() => setEditing(null)} />
        )}
        {o?.bulletins.length === 0 && !editing && <p className="text-sm text-slate-500">None yet.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {o?.bulletins.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center gap-3 py-3">
              <div className="min-w-56 flex-1">
                <p className="font-medium">{b.heading}</p>
                <p className="text-xs text-slate-500">
                  {STATUS[b.status]} · {date(b.startedAt ?? b.createdAt)}
                  {b.status !== 'DRAFT' && ` · ${b.sent} sent${b.failed ? `, ${b.failed} failed` : ''}`}
                  {b.status === 'SENDING' && o.today.sent >= o.today.limit && ' · today’s limit is reached, so it carries on tomorrow'}
                </p>
              </div>
              {owner && b.status === 'DRAFT' && <button className="btn-secondary" disabled={busy} onClick={() => setEditing(b)}>Open</button>}
              {owner && b.status === 'SENDING' && <button className="btn-secondary" disabled={busy} onClick={() => void act(() => send(`emails/bulletins/${b.id}/stop`, 'POST', {}), 'Stopped. Nobody else will get it unless you carry on.')}>Stop</button>}
              {owner && b.status === 'STOPPED' && <button className="btn-secondary" disabled={busy} onClick={() => { if (window.confirm(`Carry on sending “${b.heading}” to students who have not got it yet?`)) void act(() => send(`emails/bulletins/${b.id}/send`, 'POST', {}), 'Sending again.') }}>Carry on</button>}
            </li>
          ))}
        </ul>
      </section>

      {o && (
        <section className="card space-y-4 p-5">
          <div>
            <h2 className="font-semibold">Wording</h2>
            <p className="mt-1 text-xs text-slate-500">The system picks one the student has not seen lately and fills in the blanks, like {'{topic}'}, with their own facts. AI can write more. Nothing it writes is used until you approve it.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm">Used when
              <select className="input-base mt-1" value={situation} onChange={(e) => setSituation(e.target.value)}>
                {o.situations.map((s) => <option key={s.key} value={s.key}>{SITUATIONS[s.key] ?? s.key}</option>)}
              </select>
            </label>
            {owner && <button className="btn-secondary" disabled={busy} onClick={() => void act(() => send<{ added: number }>('emails/wordings', 'POST', { situation }), (r) => `${r.added} new ones to read below.`)}>{busy ? 'One moment…' : 'Write more with AI'}</button>}
          </div>
          <ul className="space-y-3 text-sm">
            {drafts.map((w) => (
              <li key={w.id} className="rounded-xl border border-slate-200 p-4">
                <form className="space-y-3" onSubmit={(e) => {
                  e.preventDefault()
                  const form = new FormData(e.currentTarget)
                  const approved = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'approve'
                  void act(() => send(`emails/wordings/${w.id}`, 'PATCH', { heading: form.get('heading'), body: form.get('body'), approved }), approved ? 'Approved. It is now in use.' : 'Saved, and not in use.')
                }}>
                  <p className="text-xs font-medium text-slate-600">Written by AI · {w.approvedAt ? 'In use' : 'Waiting for you'}</p>
                  <input name="heading" aria-label="Heading" required maxLength={90} defaultValue={w.heading} disabled={!owner} className="input-base font-medium" />
                  <textarea name="body" aria-label="Message" required maxLength={3000} rows={situation === 'tip' ? 7 : 3} defaultValue={w.body} disabled={!owner} className="input-base" />
                  {owner && (
                    <div className="flex flex-wrap gap-3">
                      <button className="btn-primary" value="approve" disabled={busy}>{w.approvedAt ? 'Save changes' : 'Approve'}</button>
                      {w.approvedAt && <button className="btn-secondary" value="off" disabled={busy}>Stop using</button>}
                      <button type="button" className="min-h-11 px-3 text-red-700" disabled={busy} onClick={() => { if (window.confirm('Delete this wording?')) void act(() => send(`emails/wordings/${w.id}`, 'DELETE'), 'Deleted.') }}>Delete</button>
                    </div>
                  )}
                </form>
              </li>
            ))}
            <li>
              <details>
                <summary className="cursor-pointer font-medium text-violet-700">{current?.builtIn.length} already built in</summary>
                <ul className="mt-3 space-y-3">
                  {current?.builtIn.map((w) => <li key={w.heading}><p className="font-medium">{w.heading}</p><p className="whitespace-pre-line text-slate-600">{w.body}</p></li>)}
                </ul>
              </details>
            </li>
          </ul>
        </section>
      )}
    </div>
  )
}
