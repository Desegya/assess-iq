import Link from 'next/link'
import { SUPPORT_EMAIL } from '@/lib/company'
import { date, limitText, naira, visibleLimits, type Access, type Me } from './premium'

const QUESTIONS = [
  {
    q: 'Will I be charged again?',
    a: 'No. You pay once for a pass and it simply ends. Nothing renews on its own.',
  },
  {
    q: 'What happens when my Premium ends?',
    a: 'Your courses, lessons, notes and progress all stay. You go back to the free limits for anything new.',
  },
  {
    q: 'Can I buy another pass before this one ends?',
    a: 'Yes. The new days are added after your current ones, so none are lost.',
  },
]

export function Questions() {
  return (
    <section aria-labelledby="questions">
      <h2 id="questions" className="text-xl font-semibold">
        Before you ask
      </h2>
      <div className="card mt-4 divide-y divide-slate-100 px-5">
        {QUESTIONS.map(({ q, a }) => (
          <details key={q} className="py-4 text-sm">
            <summary className="cursor-pointer font-medium text-slate-900">{q}</summary>
            <p className="mt-2 leading-relaxed text-slate-600">{a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

const STATUS: Record<string, string> = {
  PENDING: 'Awaiting confirmation',
  REVIEW: 'Needs review',
  REVERSED: 'Reversed',
}

/** Exact numbers and receipts: there for whoever wants them, out of the way for everyone else. */
export function AccountDetails({ me, access }: { me: Me; access: Access | null }) {
  return (
    <div className="space-y-3 text-sm">
      {me.payments.length > 0 && (
        <details className="card px-5 py-4">
          <summary className="cursor-pointer font-medium text-slate-900">Your payments</summary>
          <ul className="mt-3 divide-y divide-slate-100">
            {me.payments.map((p) => (
              <li key={p.reference} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {p.plan === 'MONTH' ? 'Monthly pass' : 'Semester pass'} · {naira(p.amountKobo / 100)}
                </span>
                <span className="text-slate-600">
                  {p.status === 'SUCCESS' ? `Paid ${date(p.paidAt ?? p.createdAt)}` : (STATUS[p.status] ?? 'Failed')}
                </span>
                <Link
                  href={`/premium/return?reference=${encodeURIComponent(p.reference)}`}
                  className="w-full break-all text-xs text-violet-700 underline"
                >
                  {p.reference} · Check payment
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {access?.catalogue && (
        <details className="card px-5 py-4">
          <summary className="cursor-pointer font-medium text-slate-900">Your exact limits</summary>
          <ul className="mt-3 space-y-1 text-slate-600">
            {visibleLimits(access.limits).map(([key, limit]) => {
              const bytes = access.catalogue[key]?.unit === 'bytes'
              const used = access.used[key] ?? 0
              return (
                <li key={key}>
                  {access.catalogue[key]?.label ?? key}: {limitText(key, limit, access.catalogue)}
                  {!['uploadBytes', 'documentsPerCourse'].includes(key) &&
                    ` · ${bytes ? `${(used / 1048576).toFixed(1)} MB` : used.toLocaleString()} used`}
                </li>
              )
            })}
          </ul>
        </details>
      )}
      <p className="pt-2 text-xs text-slate-500">
        Payments are handled securely by Paystack. NightKlass never sees your card details. By paying you agree to our{' '}
        <Link href="/terms#premium" className="text-violet-700 underline">
          terms, including the refund policy
        </Link>
        . Questions about a payment:{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="text-violet-700 underline">
          {SUPPORT_EMAIL}
        </a>
        .
      </p>
    </div>
  )
}
