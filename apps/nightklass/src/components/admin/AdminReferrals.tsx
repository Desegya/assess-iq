'use client'
import { useState } from 'react'
import { adminRequest, date, useAdminData } from './admin-api'
import { useAdminIdentity } from './AdminShell'

interface Payout {
  id: string
  amountKobo: number
  status: string
  reference: string
  bankName: string
  accountNumber: string
  accountName: string
  needsOtp: boolean
  note: string | null
  createdAt: string
  paidAt: string | null
  user: { name: string; email: string; createdAt: string }
}
interface OpenPayout extends Payout {
  friendsJoined: number
  sameBank: number
  sales: { id: string; amountKobo: number; saleKobo: number; reversedAt: string | null; createdAt: string; friend: { name: string; email: string; createdAt: string } }[]
}
interface Overview {
  paystackKobo: number | null
  totals: { friendsJoined: number; sales: number; salesKobo: number; earnedKobo: number; requestedKobo: number; paidKobo: number }
  open: OpenPayout[]
  recent: Payout[]
}
interface Setting { key: string; value: boolean | number | string; overridden: boolean; default: unknown }

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG')}`
const SETTINGS: Record<string, [string, string, string]> = {
  'referrals.percent': ['Student earns', '%', 'Share of what the friend pays. 0 to 50.'],
  'referrals.friendPercent': ['Friend’s discount', '%', 'Off the friend’s first pass. 0 for none, up to 50.'],
  'referrals.purchasesPerFriend': ['Purchases that earn, per friend', '', '1 means only the first purchase.'],
  'referrals.holdDays': ['Waiting time', 'days', 'Before earnings can be withdrawn, in case of a refund.'],
  'referrals.minimumPayoutNgn': ['Smallest withdrawal', '₦', 'From ₦100 to ₦100,000.'],
}

export function AdminReferrals() {
  const { role } = useAdminIdentity()
  const owner = role === 'OWNER'
  const data = useAdminData<Overview>('referrals')
  const settings = useAdminData<{ settings: Setting[] }>('operations/summary')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const setting = (key: string) => settings.data?.settings.find((s) => s.key === key)
  const enabled = setting('referrals.enabled')?.value === true

  async function act(fn: () => Promise<unknown>, done: string | ((result: any) => string)) {
    setBusy(true)
    setMessage('')
    try {
      const result = await fn()
      setMessage(typeof done === 'string' ? done : done(result))
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'That did not work')
    } finally {
      setBusy(false)
      data.reload()
      settings.reload()
    }
  }
  const save = (key: string, value: unknown) =>
    act(() => adminRequest('operations/settings', { method: 'PUT', body: JSON.stringify({ key, value }) }), 'Saved. New purchases use it from now on; money already earned does not change.')
  const post = (payout: Payout, what: string, body: object = {}) =>
    adminRequest<{ status: string; note: string | null; needsOtp: boolean }>(`referrals/payouts/${payout.id}/${what}`, { method: 'POST', body: JSON.stringify(body) })
  const result = (r: { status: string; note: string | null; needsOtp: boolean }) =>
    r.status === 'PAID' ? 'Paid.'
      : r.needsOtp ? 'Paystack sent you a code. Enter it below to finish.'
        : r.status === 'SENDING' ? 'Paystack is sending it. This page updates once it confirms.'
          : (r.note ?? 'It was not sent.')

  function approve(p: OpenPayout) {
    if (window.confirm(`Send ${naira(p.amountKobo)} to ${p.accountName}, ${p.bankName} ${p.accountNumber}?`))
      void act(() => post(p, 'approve'), result)
  }
  function reject(p: OpenPayout) {
    const reason = window.prompt('Why? The student will see this.')?.trim()
    if (reason) void act(() => post(p, 'reject', { reason }), 'Rejected. The money is back in their balance.')
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Refer &amp; earn</h1>
      {(message || data.error || settings.error) && (
        <p role="status" className="rounded-xl bg-slate-100 p-3 text-sm">{message || data.error || settings.error}</p>
      )}

      <section className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Programme is {settings.data ? (enabled ? 'on' : 'off') : '…'}</h2>
            <p className="mt-1 text-xs text-slate-500">Off stops new invites, discounts and earnings. Students can still withdraw what they earned.</p>
          </div>
          {owner && settings.data && (
            <button className={enabled ? 'btn-secondary' : 'btn-primary'} disabled={busy} onClick={() => void save('referrals.enabled', !enabled)}>{enabled ? 'Turn off' : 'Turn on'}</button>
          )}
        </div>
        {settings.data && Object.entries(SETTINGS).map(([key, [label, unit, help]]) => {
          const s = setting(key)
          return s && (
            <form key={`${key}:${s.value}`} className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-sm" onSubmit={(e) => { e.preventDefault(); void save(key, Number(new FormData(e.currentTarget).get('value'))) }}>
              <label className="min-w-64 flex-1" htmlFor={key}>{label}{unit && ` (${unit})`}<span className="block text-xs text-slate-500">{help}</span></label>
              <input id={key} name="value" type="number" step={1} min={0} required disabled={!owner} defaultValue={String(s.value)} className="input-base !w-28" />
              {owner && <button className="btn-secondary" disabled={busy}>Save</button>}
            </form>
          )
        })}
      </section>

      {data.data && (
        <>
          <section className="card p-5">
            <h2 className="font-semibold">So far</h2>
            <dl className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
              {[
                ['Friends joined', data.data.totals.friendsJoined.toLocaleString()],
                ['Sales from invites', `${data.data.totals.sales} · ${naira(data.data.totals.salesKobo)}`],
                ['Earned by students', naira(data.data.totals.earnedKobo)],
                ['Paid to students', naira(data.data.totals.paidKobo)],
                ['Waiting for you', naira(data.data.totals.requestedKobo)],
                ...(owner ? [['Paystack balance', data.data.paystackKobo === null ? 'Not available' : naira(data.data.paystackKobo)]] : []),
              ].map(([k, v]) => <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="mt-1 font-semibold">{v}</dd></div>)}
            </dl>
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">Withdrawals to check</h2>
            {data.data.open.length === 0 && <p className="card p-5 text-sm text-slate-500">Nothing waiting.</p>}
            {data.data.open.map((p) => (
              <article key={p.id} className="card space-y-3 p-5 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <p><strong className="text-lg">{naira(p.amountKobo)}</strong> · {p.status === 'SENDING' ? 'Sending' : `Asked ${date(p.createdAt)}`}</p>
                  <p className="break-all text-xs text-slate-500">{p.reference}</p>
                </div>
                <p>{p.user.name} · {p.user.email} · joined {date(p.user.createdAt)}</p>
                <p>To <strong>{p.accountName}</strong> · {p.bankName} · {p.accountNumber}</p>
                {p.sameBank > 0 && <p className="rounded-xl bg-amber-50 p-3 text-amber-800">{p.sameBank} other account{p.sameBank === 1 ? ' uses' : 's use'} this same bank account. Check before paying.</p>}
                {p.note && <p className="rounded-xl bg-red-50 p-3 text-red-700">{p.note}</p>}
                <details>
                  <summary className="cursor-pointer font-medium text-violet-700">{p.friendsJoined} joined · {p.sales.length} purchase{p.sales.length === 1 ? '' : 's'}</summary>
                  <ul className="mt-2 space-y-1 text-slate-600">
                    {p.sales.map((s) => (
                      <li key={s.id}>{s.friend.name} · {s.friend.email} · joined {date(s.friend.createdAt)} · paid {naira(s.saleKobo)} on {date(s.createdAt)}{s.reversedAt ? ' · refunded' : ` · earned ${naira(s.amountKobo)}`}</li>
                    ))}
                  </ul>
                </details>
                {owner && p.status === 'REQUESTED' && (
                  <div className="flex flex-wrap gap-3">
                    <button className="btn-primary" disabled={busy} onClick={() => approve(p)}>Approve and pay</button>
                    <button className="btn-secondary" disabled={busy} onClick={() => reject(p)}>Reject</button>
                  </div>
                )}
                {owner && p.needsOtp && (
                  <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void act(() => post(p, 'otp', { otp: String(new FormData(e.currentTarget).get('otp')) }), result) }}>
                    <label>Code from Paystack<input name="otp" required inputMode="numeric" pattern="\d{4,8}" autoComplete="one-time-code" className="input-base mt-1 !w-40" /></label>
                    <button className="btn-primary" disabled={busy}>Finish payment</button>
                  </form>
                )}
              </article>
            ))}
          </section>

          {data.data.recent.length > 0 && (
            <section className="card p-5 text-sm">
              <h2 className="font-semibold">Recent</h2>
              <ul className="mt-2 divide-y divide-slate-100">
                {data.data.recent.map((p) => (
                  <li key={p.id} className="py-2">{naira(p.amountKobo)} · {p.user.name} · {p.status.charAt(0) + p.status.slice(1).toLowerCase()} · {date(p.paidAt ?? p.createdAt)}{p.note && <span className="block text-xs text-slate-500">{p.note}</span>}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  )
}
