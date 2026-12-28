'use client'

import { useState } from 'react'

export function ShareLink({ link, code, friendPercent }: { link: string; code: string; friendPercent: number }) {
  const [copied, setCopied] = useState('')
  const text = `I use NightKlass to plan my studying and practise with quizzes made from my own courses. Join with my link${friendPercent > 0 ? ` and get ${friendPercent}% off your first Premium pass` : ''}: ${link}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('Link copied.')
    } catch {
      setCopied('Press and hold the link to copy it.')
    }
  }

  return (
    <section aria-labelledby="invite" className="card space-y-4 !border-2 !border-violet-600 p-5 sm:p-6">
      <h2 id="invite" className="font-semibold">Your invite link</h2>
      <p className="select-all break-all rounded-xl bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900">{link}</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <a className="btn-primary inline-flex flex-1 items-center justify-center" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
          Share on WhatsApp
        </a>
        <button type="button" className="btn-secondary flex-1" onClick={() => void copy()}>Copy link</button>
      </div>
      <p role="status" className="min-h-4 text-xs text-emerald-700">{copied}</p>
      <p className="text-xs text-slate-600">
        A friend who signed up without your link can type your code <strong className="select-all">{code}</strong> on the Premium page in their first 7 days.
      </p>
    </section>
  )
}
