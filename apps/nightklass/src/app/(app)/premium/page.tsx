'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'
import { SUPPORT_EMAIL } from '@/lib/company'

interface Plan {
  id: 'MONTH' | 'SEMESTER'
  name: string
  priceNgn: number
  days: number
}
interface Plans {
  benefits?: Record<string, number | null>
  salesPaused?: boolean
  paymentsEnabled: boolean
  plans: Plan[]
}
interface Quote {
  reference: string
  plan: Plan['id']
  baseAmountKobo: number
  amountKobo: number
  discountKobo: number
  days: number
  benefits: Record<string, number | null>
  expiresAt: string
}
interface Access {
  catalogue: Record<string, { label: string; unit: string; period: string }>
  limits: Record<string, number | null>
  used: Record<string, number>
}
interface Me {
  premium: boolean
  premiumUntil: string | null
  payments: {
    reference: string
    plan: Plan['id']
    amountKobo: number
    status: string
    paidAt: string | null
    createdAt: string
  }[]
}

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`
const date = (iso: string) =>
  new Date(iso).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })

const PERKS = [
  'Lessons read aloud in a Nigerian voice',
  'More AI help every day: lessons, questions and explanations',
  'Pictures and diagrams made for your lessons',
  'No subscription: pay once by card, transfer or USSD, nothing renews on its own',
]

export default function PremiumPage() {
  const api = useApi()
  const [code, setCode] = useState('')
  const [quote, setQuote] = useState<Quote | null>(null)
  const [access, setAccess] = useState<Access | null>(null)
  const [plans, setPlans] = useState<Plans | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<Plan['id'] | null>(null)

  useEffect(() => {
    Promise.all([
      api.get<Plans>('/billing/plans'),
      api.get<Me>('/billing/me'),
      api.get<Access>('/billing/access'),
    ])
      .then(([p, m, a]) => {
        setAccess(a)
        setPlans(p)
        setMe(m)
      })
      .catch((err: Error) => setError(err.message))
  }, [api])

  async function buy(plan: Plan['id']) {
    setBusy(plan)
    setError('')
    setQuote(null)
    try {
      setQuote(
        await api.post<Quote>('/billing/quote', {
          plan,
          ...(code.trim() ? { code: code.trim() } : {}),
        }),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not review purchase')
    } finally {
      setBusy(null)
    }
  }
  async function confirmPurchase() {
    if (!quote) return
    setBusy(quote.plan)
    setError('')
    try {
      const { authorizationUrl } = await api.post<{ authorizationUrl: string }>(
        '/billing/checkout',
        { plan: quote.plan, reference: quote.reference },
      )
      window.location.assign(authorizationUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start payment')
      setBusy(null)
    }
  }

  const best = plans?.plans.find((p) => p.id === 'SEMESTER')
  const month = plans?.plans.find((p) => p.id === 'MONTH')
  const saving =
    best && month
      ? Math.round(100 - (best.priceNgn / best.days / (month.priceNgn / month.days)) * 100)
      : 0

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">Nightklass Premium</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review the included features and allowances before choosing your Premium pass.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}

      {me?.premium && me.premiumUntil && (
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          You have Premium until <strong>{date(me.premiumUntil)}</strong>. Buying another pass adds
          its days after that date.
        </p>
      )}

      <ul className="card space-y-2 p-5 text-sm text-slate-700">
        {PERKS.filter((_perk, i) =>
          i === 0
            ? plans?.benefits?.voiceChars !== 0
            : i === 2
              ? plans?.benefits?.visuals !== 0
              : i === 1
                ? ['lessons', 'quizzes', 'chat', 'flashcards'].some(
                    (key) => plans?.benefits?.[key] !== 0,
                  )
                : true,
        ).map((perk) => (
          <li key={perk} className="flex gap-2">
            <span aria-hidden="true" className="text-violet-700">
              ✓
            </span>
            {perk}
          </li>
        ))}
        <li className="pt-2 text-xs text-slate-500">
          Everyone can still listen to lessons free with their phone’s own voice.
        </li>
      </ul>

      {plans && !plans.paymentsEnabled && (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
          Payments open soon. Check back in a little while.
        </p>
      )}

      <label className="block text-sm">
        Discount code (optional)
        <input
          className="input-base mt-2"
          value={code}
          onChange={(e) => {
            setCode(e.target.value)
            setQuote(null)
          }}
          maxLength={40}
          placeholder="Enter a code before reviewing your purchase"
        />
      </label>
      {quote && (
        <section className="card space-y-3 border-violet-300 p-5" aria-label="Review purchase">
          <h2 className="font-semibold">Review your purchase</h2>
          <p>
            {quote.days} days of Premium · {naira(quote.amountKobo / 100)}
          </p>
          {quote.discountKobo > 0 && (
            <p className="text-sm text-emerald-700">
              Discount: {naira(quote.discountKobo / 100)} from {naira(quote.baseAmountKobo / 100)}
            </p>
          )}
          <p className="text-xs text-slate-500">
            This offer expires at {new Date(quote.expiresAt).toLocaleTimeString()}. No automatic
            renewal.
          </p>
          {access?.catalogue && (
            <ul className="space-y-1 text-sm">
              {Object.entries(quote.benefits).map(([key, limit]) => (
                <li key={key}>
                  {access.catalogue[key]?.label ?? key}:{' '}
                  {limit === null
                    ? 'Unlimited'
                    : access.catalogue[key]?.unit === 'bytes'
                      ? `${(limit / 1048576).toLocaleString()} MB`
                      : limit}
                  {access.catalogue[key]?.period === 'day'
                    ? ' per UTC day'
                    : access.catalogue[key]?.period === 'month'
                      ? ' per calendar month'
                      : ''}
                </li>
              ))}
            </ul>
          )}
          <button
            className="btn-primary"
            disabled={busy !== null}
            onClick={() => void confirmPurchase()}
          >
            {busy
              ? 'Opening checkout…'
              : quote.amountKobo === 0
                ? 'Activate free Premium'
                : `Confirm and pay ${naira(quote.amountKobo / 100)}`}
          </button>
          <p className="text-xs text-slate-500">Payment reference: {quote.reference}</p>
        </section>
      )}
      {plans && (
        <div className="grid gap-4 sm:grid-cols-2">
          {plans.plans.map((plan) => (
            <section key={plan.id} className="card flex flex-col p-5">
              <h2 className="font-semibold">{plan.name}</h2>
              <p className="mt-2 text-3xl font-bold">{naira(plan.priceNgn)}</p>
              <p className="text-sm text-slate-500">
                {plan.days} days of Premium
                {plan.id === 'SEMESTER' && saving > 0 ? ` · save about ${saving}%` : ''}
              </p>
              <button
                type="button"
                onClick={() => void buy(plan.id)}
                disabled={
                  !!plans.salesPaused || (!plans.paymentsEnabled && !code.trim()) || busy !== null
                }
                className={`mt-4 ${plan.id === 'SEMESTER' ? 'btn-primary' : 'btn-secondary'}`}
              >
                {busy === plan.id ? 'Reviewing…' : `Review ${naira(plan.priceNgn)} pass`}
              </button>
            </section>
          ))}
        </div>
      )}

      {me && me.payments.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Your payments</h2>
          <ul className="divide-y divide-slate-100 text-sm">
            {me.payments.map((p) => (
              <li key={p.reference} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {p.plan === 'MONTH' ? 'Monthly pass' : 'Semester pass'} ·{' '}
                  {naira(p.amountKobo / 100)}
                </span>
                <Link
                  href={`/premium/return?reference=${encodeURIComponent(p.reference)}`}
                  className="w-full text-xs text-violet-700 underline"
                >
                  {p.reference} · Check payment
                </Link>
                <span className="text-slate-500">
                  {p.status === 'SUCCESS'
                    ? `Paid ${date(p.paidAt ?? p.createdAt)}`
                    : p.status === 'PENDING'
                      ? 'Awaiting confirmation'
                      : p.status === 'REVIEW'
                        ? 'Needs review'
                        : p.status === 'REVERSED'
                          ? 'Reversed'
                          : 'Failed'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {access?.catalogue && (
        <section className="card space-y-2 p-5">
          <h2 className="font-semibold">Your current limits</h2>
          <ul className="space-y-1 text-sm">
            {Object.entries(access.limits).map(([key, limit]) => (
              <li key={key}>
                {access.catalogue[key]?.label ?? key}:{' '}
                {['uploadBytes', 'documentsPerCourse'].includes(key)
                  ? ''
                  : `${access.catalogue[key]?.unit === 'bytes' ? `${((access.used[key] ?? 0) / 1048576).toLocaleString()} MB` : (access.used[key] ?? 0)} used · `}
                {limit === null
                  ? 'Unlimited'
                  : access.catalogue[key]?.unit === 'bytes'
                    ? `${(limit / 1048576).toLocaleString()} MB`
                    : limit}{' '}
                allowed
                {access.catalogue[key]?.period === 'day'
                  ? ' per UTC day'
                  : access.catalogue[key]?.period === 'month'
                    ? ' per calendar month'
                    : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-slate-500">
        Payments are handled securely by Paystack. Nightklass never sees your card details. By
        paying you agree to our{' '}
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
