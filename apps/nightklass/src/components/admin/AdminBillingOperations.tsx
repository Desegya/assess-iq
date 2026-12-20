'use client'
import { useState } from 'react'
import { adminRequest, useAdminData } from './admin-api'
import { useAdminIdentity } from './AdminShell'
interface Operations {
  pending: number
  review: number
  queuedEvents: number
  payments: {
    reference: string
    status: string
    amountKobo: number
    failureReason: string | null
  }[]
  events: {
    id: string
    event: string
    reference: string | null
    createdAt: string
    data: { amount?: number; status?: string }
  }[]
}
export function AdminBillingOperations() {
  const state = useAdminData<Operations>('monetization/payments')
  const { role } = useAdminIdentity()
  const [reference, setReference] = useState('')
  const [reason, setReason] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <section className="card space-y-3 p-5">
      <h2 className="text-lg font-semibold">Payment recovery</h2>
      {(message || state.error) && <p role="status">{message || state.error}</p>}
      {state.data && (
        <p className="text-sm">
          {state.data.pending} payments pending over 10 minutes · {state.data.review} need review ·{' '}
          {state.data.queuedEvents} provider events waiting for retry
        </p>
      )}
      {role === 'OWNER' && (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setMessage('')
            try {
              const result = await adminRequest<{ status: string }>(
                `monetization/payments/${encodeURIComponent(reference.trim())}/verify`,
                { method: 'POST', body: JSON.stringify({ reason: reason.trim() }) },
              )
              setMessage(`Provider checked: ${result.status}.`)
              state.reload()
            } catch (error) {
              setMessage(error instanceof Error ? error.message : 'Verification failed')
            } finally {
              setBusy(false)
            }
          }}
        >
          <label className="block text-sm">
            Payment reference
            <input
              className="input-base"
              required
              maxLength={80}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            Reason for verification
            <input
              className="input-base"
              required
              minLength={5}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button className="btn-secondary" disabled={busy}>
            Verify with provider
          </button>
        </form>
      )}
      {state.data?.payments.map((payment) => (
        <div className="rounded-xl border p-3 text-sm" key={payment.reference}>
          <button
            className="text-violet-700 underline"
            onClick={() => setReference(payment.reference)}
          >
            {payment.reference}
          </button>{' '}
          · ₦{(payment.amountKobo / 100).toLocaleString('en-NG')} · {payment.status}
          {payment.failureReason && <p>{payment.failureReason}</p>}
        </div>
      ))}
      {state.data && state.data.events.length > 0 && (
        <div className="space-y-2 text-sm">
          <h3 className="font-semibold">Recent refund notifications</h3>
          <p>
            Review partial refunds and disputes in Paystack. A verified full reversal ends the
            linked pass; unrelated paid time is preserved.
          </p>
          {state.data.events.map((event) => (
            <p key={event.id}>
              {event.event} · {event.reference ?? 'No transaction reference'} ·{' '}
              {new Date(event.createdAt).toLocaleString()}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}
