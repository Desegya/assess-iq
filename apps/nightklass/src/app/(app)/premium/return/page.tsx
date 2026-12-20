'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useApi } from '@/hooks/use-api'

interface Confirmation {
  payment: {
    status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'REVIEW' | 'REVERSED'
    failureReason: string | null
  }
  premium: boolean
  premiumUntil: string | null
}

function PaymentResult() {
  const api = useApi()
  const params = useSearchParams()
  const reference = params.get('reference') ?? params.get('trxref')
  const [result, setResult] = useState<Confirmation | null>(null)
  const [retry, setRetry] = useState(0)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!reference) return
    setError('')
    let cancelled = false
    // Paystack can take a few seconds to confirm a transfer; check a few times
    void (async () => {
      for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
        try {
          const r = await api.get<Confirmation>(
            `/billing/payments/${encodeURIComponent(reference)}`,
          )
          if (cancelled) return
          setResult(r)
          if (!['PENDING', 'REVIEW'].includes(r.payment.status)) return
        } catch (err) {
          if (!cancelled)
            setError(err instanceof Error ? err.message : 'Could not check your payment')
          return
        }
        await new Promise((r) => setTimeout(r, 3000))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [api, reference, retry])

  if (!reference) return <p className="text-sm text-slate-600">No payment to check.</p>
  if (error)
    return (
      <div>
        <p role="alert">{error}</p>
        <button className="btn-secondary" onClick={() => setRetry((n) => n + 1)}>
          Check payment again
        </button>
      </div>
    )
  if (!result) return <p className="text-sm text-slate-600">Checking your payment with Paystack…</p>

  if (result.payment.status === 'SUCCESS')
    return (
      <div className="space-y-3">
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">
          Payment received.{' '}
          {result.premium
            ? 'You have Premium'
            : 'This purchase is recorded; Premium is not currently active'}
          {result.premiumUntil
            ? ` until ${new Date(result.premiumUntil).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}`
            : ''}
          .
        </p>
        <Link href="/today" className="btn-primary inline-flex">
          Back to studying
        </Link>
      </div>
    )
  if (['FAILED', 'REVIEW', 'REVERSED'].includes(result.payment.status))
    return (
      <div className="space-y-3">
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">
          Your payment needs attention
          {result.payment.failureReason ? `: ${result.payment.failureReason}` : ''}. If money left
          your account, contact support with your payment reference before paying again.
        </p>
        <Link href="/premium" className="btn-secondary inline-flex">
          Try again
        </Link>
      </div>
    )
  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-amber-50 p-4 text-amber-800">
        Payment reference: {reference}. We have not received confirmation yet. If you paid by
        transfer it can take a few minutes; Premium switches on by itself once Paystack confirms.
      </p>
      <button className="btn-secondary" onClick={() => setRetry((n) => n + 1)}>
        Check payment again
      </button>
      <Link href="/premium" className="btn-secondary inline-flex">
        Back to Premium
      </Link>
    </div>
  )
}

export default function PremiumReturnPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <h1 className="text-2xl font-semibold">Your payment</h1>
      <Suspense fallback={<p className="text-sm text-slate-600">Checking your payment…</p>}>
        <PaymentResult />
      </Suspense>
    </div>
  )
}
