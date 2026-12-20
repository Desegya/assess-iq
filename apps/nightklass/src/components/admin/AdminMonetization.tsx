'use client'
import { AdminBillingOperations } from './AdminBillingOperations'
import { AdminPromotions } from './AdminPromotions'
import { FormEvent, useEffect, useState } from 'react'
import { adminRequest, date, useAdminData } from './admin-api'
import { useAdminIdentity } from './AdminShell'

type Limits = Record<string, number | null>
type Catalogue = Record<string, { label: string; unit: string; period: string }>
interface Policy {
  tier: string
  version: number
  limits: Limits
}
interface Access {
  tier: string
  limits: Limits
  used: Record<string, number>
  overrides: {
    id: string
    feature: string
    limit: number | null
    expiresAt: string
    reason: string
  }[]
}
export function AdminMonetization() {
  const identity = useAdminIdentity()
  const data = useAdminData<{ catalogue: Catalogue; plans: Policy[] }>('monetization/plans')
  const [drafts, setDrafts] = useState<Policy[]>([])
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [learner, setLearner] = useState<{ id: string; name: string } | null>(null)
  const access = useAdminData<Access>(learner ? `monetization/users/${learner.id}` : null)
  const [feature, setFeature] = useState('FULL_PREMIUM')
  const [limit, setLimit] = useState('')
  const [days, setDays] = useState(30)
  useEffect(() => {
    if (data.data) setDrafts(data.data.plans)
  }, [data.data])
  async function act(fn: () => Promise<unknown>, done: string) {
    setMessage('')
    setBusy(true)
    try {
      await fn()
      setMessage(done)
      data.reload()
      access.reload()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Unable to save')
    } finally {
      setBusy(false)
    }
  }
  async function find(e: FormEvent) {
    e.preventDefault()
    setLearner(null)
    await act(async () => {
      const result = await adminRequest<{ items: { id: string; name: string; email: string }[] }>(
        `users?search=${encodeURIComponent(email.trim())}`,
      )
      const user = result.items.find((u) => u.email.toLowerCase() === email.trim().toLowerCase())
      if (!user) throw new Error('No learner found with that exact email')
      setLearner(user)
    }, 'Learner loaded.')
  }
  const owner = identity.role === 'OWNER'
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Plans & access</h1>
      <p className="text-sm text-slate-600">
        Set Free and Premium benefits. Prices and pass durations are managed in Operations.
        Published changes apply to future Premium purchases; existing paid benefits are preserved.
      </p>
      {(message || data.error || access.error) && (
        <p role="status" className="rounded-xl bg-slate-100 p-3">
          {message || data.error || access.error}
        </p>
      )}
      <label className="block text-sm">
        Reason for this change
        <input
          className="input-base mt-2"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          minLength={5}
          maxLength={500}
          placeholder="Required for publishing, grants and revocations"
        />
      </label>
      {drafts.map((plan) => (
        <section className="card space-y-4 p-5" key={plan.tier}>
          <h2 className="text-lg font-semibold">
            {plan.tier === 'FREE' ? 'Free plan' : 'Premium plan'} · version {plan.version}
          </h2>
          <p className="text-xs text-slate-500">
            0 disables new use. Blank means unlimited. Daily limits reset at midnight UTC; voice
            uses a calendar month. Storage and file size are shown in MB.
          </p>
          <div className="space-y-3">
            {Object.entries(data.data?.catalogue ?? {}).map(([key, meta]) => {
              const bytes = meta.unit === 'bytes'
              const value = plan.limits[key]
              return (
                <label
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                >
                  <span>
                    {meta.label}
                    {bytes
                      ? ' (MB)'
                      : meta.period === 'day'
                        ? ' / day'
                        : meta.period === 'month'
                          ? ' / month'
                          : ''}
                  </span>
                  <input
                    aria-label={`${plan.tier} ${meta.label}`}
                    className="input-base !w-36"
                    type="number"
                    min={0}
                    step={bytes ? '0.01' : '1'}
                    max={key === 'uploadBytes' ? 20 : undefined}
                    disabled={!owner || busy}
                    placeholder="Unlimited"
                    value={value == null ? '' : value / (bytes ? 1048576 : 1)}
                    onChange={(e) =>
                      setDrafts((current) =>
                        current.map((p) =>
                          p.tier === plan.tier
                            ? {
                                ...p,
                                limits: {
                                  ...p.limits,
                                  [key]:
                                    e.target.value === ''
                                      ? null
                                      : Math.round(Number(e.target.value) * (bytes ? 1048576 : 1)),
                                },
                              }
                            : p,
                        ),
                      )
                    }
                  />
                </label>
              )
            })}
          </div>
          {owner && (
            <button
              className="btn-primary"
              disabled={busy || reason.trim().length < 5}
              onClick={() =>
                void act(
                  () =>
                    adminRequest(`monetization/plans/${plan.tier}`, {
                      method: 'PUT',
                      body: JSON.stringify({
                        limits: plan.limits,
                        version: plan.version,
                        reason: reason.trim(),
                      }),
                    }),
                  `${plan.tier} benefits published.`,
                )
              }
            >
              Publish {plan.tier === 'FREE' ? 'Free' : 'Premium'} benefits
            </button>
          )}
        </section>
      ))}
      <section className="card space-y-4 p-5">
        <h2 className="text-lg font-semibold">Complimentary access & learner limits</h2>
        <form onSubmit={find} className="flex flex-wrap gap-3">
          <input
            className="input-base"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Learner email"
            placeholder="Learner email"
          />
          <button className="btn-secondary" disabled={busy}>
            Find learner
          </button>
        </form>
        {learner && (
          <>
            <h3 className="font-semibold">
              {learner.name} · {access.data?.tier}
            </h3>
            {access.data && (
              <ul className="space-y-1 text-sm">
                {Object.entries(access.data.limits).map(([key, value]) => (
                  <li key={key}>
                    {data.data?.catalogue[key]?.label ?? key}: {access.data!.used[key] ?? 0} used ·{' '}
                    {value ?? 'unlimited'} allowed
                  </li>
                ))}
              </ul>
            )}
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                void act(
                  () =>
                    feature === 'FULL_PREMIUM'
                      ? adminRequest(`users/${learner.id}/premium`, {
                          method: 'PATCH',
                          body: JSON.stringify({ days, reason: reason.trim() }),
                        })
                      : adminRequest(`monetization/users/${learner.id}/grants`, {
                          method: 'POST',
                          body: JSON.stringify({
                            feature,
                            limit: limit === '' ? null : Number(limit),
                            expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
                            reason: reason.trim(),
                          }),
                        }),
                  'Complimentary access granted. No payment or automatic charge is created.',
                )
              }}
            >
              <label className="block text-sm">
                Access to grant
                <select
                  className="input-base"
                  aria-label="Access to grant"
                  value={feature}
                  onChange={(e) => setFeature(e.target.value)}
                >
                  <option value="FULL_PREMIUM">Full Premium at no charge</option>
                  {owner &&
                    Object.entries(data.data?.catalogue ?? {}).map(([key, meta]) => (
                      <option key={key} value={key}>
                        {meta.label}
                      </option>
                    ))}
                </select>
              </label>
              {feature !== 'FULL_PREMIUM' && (
                <label className="block text-sm">
                  Allowed amount (blank = unlimited, 0 = disabled; storage uses bytes)
                  <input
                    type="number"
                    min={0}
                    step={1}
                    className="input-base"
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                  />
                </label>
              )}
              <label className="block text-sm">
                Duration in days
                <input
                  className="input-base"
                  type="number"
                  min={1}
                  max={366}
                  required
                  value={days}
                  onChange={(e) => setDays(Number(e.target.value))}
                />
              </label>
              <p className="text-xs text-slate-500">
                Full Premium days start after an existing pass. Individual feature exceptions apply
                immediately and replace that feature’s current limit until expiry.
              </p>
              <button className="btn-primary" disabled={busy || reason.trim().length < 5}>
                Grant access free
              </button>
            </form>
            {access.data?.overrides.map((grant) => (
              <div className="rounded-xl border p-3 text-sm" key={grant.id}>
                {data.data?.catalogue[grant.feature]?.label}: {grant.limit ?? 'unlimited'} until{' '}
                {date(grant.expiresAt)} · {grant.reason}
                {owner && (
                  <button
                    className="btn-secondary ml-3"
                    disabled={busy || reason.trim().length < 5}
                    onClick={() =>
                      void act(
                        () =>
                          adminRequest(`monetization/grants/${grant.id}`, {
                            method: 'DELETE',
                            body: JSON.stringify({ reason: reason.trim() }),
                          }),
                        'Feature exception ended.',
                      )
                    }
                  >
                    End exception
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </section>
      <AdminPromotions />
      <AdminBillingOperations />
    </div>
  )
}
