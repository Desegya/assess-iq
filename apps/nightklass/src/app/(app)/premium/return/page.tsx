'use client'

import { Suspense, useEffect, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useApi } from '@/hooks/use-api'

interface Confirmation {
  payment: { status: 'PENDING' | 'SUCCESS' | 'FAILED'; failureReason: string | null }
  premium: boolean
  premiumUntil: string | null
}

function PaymentResult() {
  const api = useApi()
  const params = useSearchParams()
  const reference = params.get('reference') ?? params.get('trxref')
  const [result, setResult] = useState<Confirmation | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!reference) return
    let cancelled = false
    // Paystack can take a few seconds to confirm a transfer; check a few times
    void (async () => {
      for (let attempt = 0; attempt < 5 && !cancelled; attempt++) {
        try {
          const r = await api.get<Confirmation>(`/billing/payments/${encodeURIComponent(reference)}`)
          if (cancelled) return
          setResult(r)
          if (r.payment.status !== 'PENDING') return
        } catch (err) {
          if (!cancelled) setError(err instanceof Error ? err.message : 'Could not check your payment')
          return
        }
        await new Promise((r) => setTimeout(r, 3000))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [api, reference])

  if (!reference) return <p className="text-sm text-slate-600">No payment to check.</p>
  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>
  if (!result) return <p className="text-sm text-slate-600">Checking your payment with Paystack…</p>

  if (result.payment.status === 'SUCCESS')
    return (
      <div className="space-y-3">
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-800">
          Payment received. You have Premium
          {result.premiumUntil ? ` until ${new Date(result.premiumUntil).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}.
        </p>
        <Link href="/today" className="btn-primary inline-flex">
          Back to studying
        </Link>
      </div>
    )
  if (result.payment.status === 'FAILED')
    return (
      <div className="space-y-3">
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">
          The payment did not go through{result.payment.failureReason ? `: ${result.payment.failureReason}` : ''}. You have not been charged for Premium.
        </p>
        <Link href="/premium" className="btn-secondary inline-flex">
          Try again
        </Link>
      </div>
    )
  return (
    <div className="space-y-3">
      <p className="rounded-xl bg-amber-50 p-4 text-amber-800">
        We have not received confirmation yet. If you paid by transfer it can take a few minutes; Premium switches on by
        itself once Paystack confirms.
      </p>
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
