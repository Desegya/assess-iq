'use client'

import { useEffect, useState } from 'react'
import { useApi } from '@/hooks/use-api'

export interface Choices { reminders: boolean; summaries: boolean; news: boolean }
const LABELS: Record<keyof Choices, [string, string]> = {
  reminders: ['Study reminders', 'What’s next in your plan, on days you haven’t studied yet.'],
  summaries: ['Weekly and monthly summaries', 'What you finished and how your quizzes went.'],
  news: ['Study tips and news', 'One tip a week, and news from NightKlass now and then.'],
}

export function ChoiceList({ choices, busy, onChange }: { choices: Choices; busy: boolean; onChange: (change: Partial<Choices>) => void }) {
  return (
    <ul className="divide-y divide-slate-100">
      {(Object.keys(LABELS) as (keyof Choices)[]).map((key) => (
        <li key={key}>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 py-3 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={choices[key]} disabled={busy} onChange={(e) => onChange({ [key]: e.target.checked })} />
            <span>
              <span className="font-medium text-slate-900">{LABELS[key][0]}</span>
              <span className="block text-xs text-slate-600">{LABELS[key][1]}</span>
            </span>
          </label>
        </li>
      ))}
    </ul>
  )
}

export function EmailChoices() {
  const api = useApi()
  const [choices, setChoices] = useState<Choices | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get<Choices>('/emails/choices').then(setChoices).catch(() => setMessage('Could not load your email choices. Refresh the page to try again.'))
  }, [api])

  async function change(update: Partial<Choices>) {
    setBusy(true)
    setMessage('')
    try {
      setChoices(await api.patch<Choices>('/emails/choices', update))
      setMessage('Saved.')
    } catch {
      setMessage('That did not save. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="email-choices" className="card p-5">
      <h2 id="email-choices" className="font-semibold">Emails you get</h2>
      {choices && <ChoiceList choices={choices} busy={busy} onChange={(c) => void change(c)} />}
      <p className="text-xs text-slate-500">You’ll always get emails about your account, such as password resets.</p>
      <p role="status" className="mt-1 min-h-4 text-xs text-slate-600">{message}</p>
    </section>
  )
}
