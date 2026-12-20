'use client'
import { FormEvent, useState } from 'react'
import { adminRequest, date, useAdminData } from './admin-api'
import { useAdminIdentity } from './AdminShell'
interface Offer {
  id: string
  code: string
  kind: string
  value: number
  startsAt: string
  expiresAt: string
  maxUses: number
  maxPerUser: number
  reservedUses: number
  enabled: boolean
  plans: string[]
  userIds: string[]
}
export function AdminPromotions() {
  const { role } = useAdminIdentity()
  const offers = useAdminData<Offer[]>('monetization/promotions')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState('PERCENT')
  const [reason, setReason] = useState('')
  async function act(fn: () => Promise<unknown>, done: string) {
    setMessage('')
    setBusy(true)
    try {
      await fn()
      offers.reload()
      setMessage(done)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Offer could not be saved')
    } finally {
      setBusy(false)
    }
  }
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const plan = String(form.get('plan'))
    await act(
      () =>
        adminRequest('monetization/promotions', {
          method: 'POST',
          body: JSON.stringify({
            code: form.get('code'),
            kind,
            value: Math.round(Number(form.get('value')) * (kind === 'FIXED' ? 100 : 1)),
            startsAt: form.get('start')
              ? new Date(String(form.get('start'))).toISOString()
              : new Date().toISOString(),
            expiresAt: new Date(String(form.get('end'))).toISOString(),
            maxUses: Number(form.get('uses')),
            maxPerUser: Number(form.get('perUser')),
            plans: plan === 'ALL' ? [] : [plan],
            targetEmails: String(form.get('emails') ?? '')
              .split(/[\s,;]+/)
              .filter(Boolean),
            reason: reason.trim(),
          }),
        }),
      'Discount code created.',
    )
  }
  return (
    <section className="card space-y-4 p-5">
      <h2 className="text-lg font-semibold">Discounts & promotions</h2>
      <p className="text-sm text-slate-600">
        Create fixed-naira or percentage offers, including 100% off. Restrict dates, plans, learners
        and uses. Free redemptions never create an automatic charge.
      </p>
      {(message || offers.error) && <p role="status">{message || offers.error}</p>}
      {role === 'OWNER' && (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={create}>
          <label className="text-sm">
            Discount code
            <input
              className="input-base"
              name="code"
              required
              minLength={3}
              maxLength={40}
              pattern="[A-Za-z0-9_-]+"
            />
          </label>
          <label className="text-sm">
            Discount type
            <select className="input-base" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="PERCENT">Percentage off</option>
              <option value="FIXED">Naira off</option>
            </select>
          </label>
          <label className="text-sm">
            {kind === 'FIXED' ? 'Amount off (₦)' : 'Percentage off'}
            <input
              className="input-base"
              name="value"
              type="number"
              min={kind === 'FIXED' ? 0.01 : 1}
              max={kind === 'PERCENT' ? 100 : 1000000}
              step={kind === 'FIXED' ? '0.01' : '1'}
              required
            />
          </label>
          <label className="text-sm">
            Eligible passes
            <select className="input-base" name="plan">
              <option value="ALL">All passes</option>
              <option value="MONTH">Monthly</option>
              <option value="SEMESTER">Semester</option>
            </select>
          </label>
          <label className="text-sm">
            Starts (blank = now)
            <input className="input-base" type="datetime-local" name="start" />
          </label>
          <label className="text-sm">
            Ends
            <input className="input-base" type="datetime-local" name="end" required />
          </label>
          <label className="text-sm">
            Total uses
            <input
              className="input-base"
              type="number"
              name="uses"
              min={1}
              max={1000000}
              defaultValue={100}
              required
            />
          </label>
          <label className="text-sm">
            Uses per learner
            <input
              className="input-base"
              type="number"
              name="perUser"
              min={1}
              max={1000000}
              defaultValue={1}
              required
            />
          </label>
          <label className="text-sm sm:col-span-2">
            Selected learner emails (blank = everyone)
            <textarea
              className="input-base"
              name="emails"
              placeholder="Separate emails with commas"
            />
          </label>
          <label className="text-sm sm:col-span-2">
            Reason
            <input
              className="input-base"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={5}
              maxLength={500}
              required
            />
          </label>
          <button className="btn-primary" disabled={busy || reason.trim().length < 5}>
            Create discount code
          </button>
        </form>
      )}
      <p className="text-xs text-slate-500">
        Reviewing an offer reserves its use for 15 minutes. Started checkouts retain their
        reservation while payment is unresolved. Pausing a code stops new offers; accepted purchases
        keep their agreed price.
      </p>
      {offers.data?.map((offer) => (
        <article key={offer.id} className="space-y-2 rounded-xl border p-3 text-sm">
          <p className="font-semibold">
            {offer.code} ·{' '}
            {offer.kind === 'PERCENT'
              ? `${offer.value}% off`
              : `₦${(offer.value / 100).toLocaleString('en-NG')} off`}{' '}
            · {offer.enabled ? 'Enabled' : 'Paused'}
          </p>
          <p>
            {date(offer.startsAt)}–{date(offer.expiresAt)} ·{' '}
            {offer.plans.length ? offer.plans.join(', ') : 'All passes'} ·{' '}
            {offer.userIds.length ? `${offer.userIds.length} selected learners` : 'Everyone'}
          </p>
          <p>
            {offer.reservedUses} / {offer.maxUses} uses reserved or redeemed · {offer.maxPerUser}{' '}
            per learner
          </p>
          {role === 'OWNER' && (
            <button
              className="btn-secondary"
              disabled={busy || reason.trim().length < 5}
              onClick={() =>
                void act(
                  () =>
                    adminRequest(`monetization/promotions/${offer.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({ enabled: !offer.enabled, reason: reason.trim() }),
                    }),
                  'Offer updated.',
                )
              }
            >
              {offer.enabled ? 'Pause code' : 'Enable code'}
            </button>
          )}
        </article>
      ))}
    </section>
  )
}
