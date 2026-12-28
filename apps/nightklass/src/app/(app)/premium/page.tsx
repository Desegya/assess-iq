'use client'

import { useCallback, useEffect, useState } from 'react'
import { useApi } from '@/hooks/use-api'
import { BenefitCards, Comparison, MemberUsage } from '@/components/premium/Benefits'
import { PassPicker } from '@/components/premium/PassPicker'
import { AccountDetails, Questions } from '@/components/premium/PremiumDetails'
import { MemberHero, SellHero } from '@/components/premium/PremiumHero'
import { daysLeft, type Access, type Me, type PlanId, type Plans, type Quote } from '@/components/premium/premium'

export default function PremiumPage() {
  const api = useApi()
  const [data, setData] = useState<{ plans: Plans; me: Me; access: Access } | null>(null)
  const [loadError, setLoadError] = useState('')
  const [code, setCode] = useState('')
  const [quote, setQuote] = useState<Quote | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<PlanId | null>(null)

  const load = useCallback(() => {
    setLoadError('')
    Promise.all([
      api.get<Plans>('/billing/plans'),
      api.get<Me>('/billing/me'),
      api.get<Access>('/billing/access'),
    ])
      .then(([plans, me, access]) => setData({ plans, me, access }))
      .catch((err: Error) => setLoadError(err.message))
  }, [api])
  useEffect(load, [load])

  async function choose(plan: PlanId) {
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

  async function confirm() {
    if (!quote) return
    setBusy(quote.plan)
    setError('')
    try {
      const { authorizationUrl } = await api.post<{ authorizationUrl: string }>('/billing/checkout', {
        plan: quote.plan,
        reference: quote.reference,
      })
      window.location.assign(authorizationUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start payment')
      setBusy(null)
    }
  }

  if (!data)
    return loadError ? (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-2xl font-semibold">NightKlass Premium</h1>
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {loadError}
        </p>
        <button type="button" onClick={load} className="btn-secondary mt-4">
          Try again
        </button>
      </div>
    ) : (
      <div className="mx-auto max-w-5xl space-y-6" aria-busy="true">
        <p role="status" className="sr-only">
          Loading Premium…
        </p>
        <div className="h-72 animate-pulse rounded-[28px] bg-slate-100" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-52 animate-pulse rounded-[20px] bg-slate-100" />
          <div className="h-52 animate-pulse rounded-[20px] bg-slate-100" />
        </div>
      </div>
    )

  const { plans, me, access } = data
  const until = me.premium ? me.premiumUntil : null
  const ending = !!until && daysLeft(until) <= 14
  const cheapest = [...plans.plans].sort((a, b) => a.priceNgn / a.days - b.priceNgn / b.days)[0]

  const passes = (
    <PassPicker
      plans={plans}
      member={!!until}
      friendDiscountPercent={me.friendDiscountPercent}
      catalogue={access.catalogue}
      code={code}
      onCode={(value) => {
        setCode(value)
        setQuote(null)
      }}
      quote={quote}
      busy={busy}
      error={error}
      onChoose={(plan) => void choose(plan)}
      onConfirm={() => void confirm()}
    />
  )

  return (
    <div className="mx-auto max-w-5xl space-y-10">
      {until ? (
        <>
          <MemberHero until={until} />
          {ending && passes}
          <MemberUsage access={access} plans={plans} />
          {!ending && passes}
        </>
      ) : (
        <>
          <SellHero
            cheapest={cheapest}
            ended={me.payments.some((p) => p.status === 'SUCCESS')}
            voice={plans.benefits?.voiceLessons !== 0}
            pictures={plans.benefits?.visuals !== 0}
          />
          {passes}
          <BenefitCards plans={plans} />
          <Comparison plans={plans} catalogue={access.catalogue} />
          <Questions />
        </>
      )}
      <AccountDetails me={me} access={access} />
    </div>
  )
}
