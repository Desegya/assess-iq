'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useApi } from '@/hooks/use-api'
import { date, naira } from '@/components/premium/premium'
import { PageHeader } from '@/components/product/PageHeader'
import { BankForm, type SavedBank } from '@/components/refer/BankForm'
import { ShareLink } from '@/components/refer/ShareLink'

interface Refer {
  enabled: boolean
  percent: number
  friendPercent: number
  purchasesPerFriend: number
  holdDays: number
  minimumPayoutNgn: number
  code: string | null
  link: string | null
  balance: { waitingKobo: number; availableKobo: number; paidKobo: number }
  friendCount: number
  friends: { name: string; joinedAt: string; earnedKobo: number; readyAt: string | null; refunded: boolean }[]
  payouts: {
    id: string
    amountKobo: number
    status: 'REQUESTED' | 'SENDING' | 'PAID' | 'FAILED' | 'REJECTED'
    note: string | null
    account: string
    createdAt: string
    paidAt: string | null
  }[]
  bank: SavedBank | null
}
const money = (kobo: number) => naira(kobo / 100)
const PAYOUT = {
  REQUESTED: 'Being checked',
  SENDING: 'On its way',
  PAID: 'Paid',
  FAILED: 'Did not go through',
  REJECTED: 'Not approved',
}

export default function ReferPage() {
  const api = useApi()
  const [data, setData] = useState<Refer | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [editBank, setEditBank] = useState(false)

  const load = useCallback(() => {
    setError('')
    return api
      .get<Refer>('/referrals/me')
      .then(setData)
      .catch((err: Error) => setError(err.message))
  }, [api])
  useEffect(() => void load(), [load])

  async function withdraw() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const payout = await api.post<{ amountKobo: number }>('/referrals/payouts', {})
      await load()
      setMessage(`We have your request for ${money(payout.amountKobo)}. We check it, then send it to your bank.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not ask for the money. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!data)
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Refer & earn" />
        {error ? (
          <>
            <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
            <button type="button" className="btn-secondary mt-4" onClick={() => void load()}>Try again</button>
          </>
        ) : (
          <div role="status" aria-label="Loading" className="h-64 animate-pulse rounded-[20px] bg-slate-100" />
        )}
      </div>
    )

  const { balance, bank, friends, payouts } = data
  const minimum = data.minimumPayoutNgn * 100
  const moving = payouts.some((p) => p.status === 'REQUESTED' || p.status === 'SENDING')
  const example = Math.floor((1500 * (100 - data.friendPercent) * data.percent) / 10_000)
  const hasMoney = balance.availableKobo > 0 || balance.waitingKobo > 0 || balance.paidKobo > 0 || payouts.length > 0

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Refer & earn"
        description={
          data.enabled
            ? `Get ${data.percent}% of what a friend pays when they buy ${data.purchasesPerFriend === 1 ? 'their first' : 'a'} Premium pass. It’s real money, paid to your bank.`
            : 'Refer and earn is closed to new invites for now. You can still withdraw what you earned.'
        }
      />
      {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{message}</p>}

      {data.link && data.code && (
        <ShareLink link={data.link} code={data.code} friendPercent={data.friendPercent} />
      )}

      {hasMoney && (
        <section aria-labelledby="money" className="card space-y-5 p-5 sm:p-6">
          <h2 id="money" className="font-semibold">Your money</h2>
          <dl className="grid gap-4 sm:grid-cols-3">
            {[
              ['Ready to withdraw', balance.availableKobo, true],
              ['Waiting', balance.waitingKobo, false],
              ['Paid to you', balance.paidKobo, false],
            ].map(([label, kobo, main]) => (
              <div key={label as string}>
                <dt className="text-xs text-slate-600">{label}</dt>
                <dd className={`mt-1 font-bold ${main ? 'text-3xl text-emerald-700' : 'text-xl text-slate-900'}`}>{money(kobo as number)}</dd>
              </div>
            ))}
          </dl>
          {balance.waitingKobo > 0 && (
            <p className="text-xs text-slate-600">New earnings wait {data.holdDays} days, in case the purchase is refunded.</p>
          )}

          <div className="border-t border-slate-100 pt-5">
            {bank && !editBank ? (
              <p className="text-sm text-slate-700">
                Withdrawals go to <strong>{bank.accountName}</strong>, {bank.bankName} ••{bank.ending}{' '}
                <button type="button" className="min-h-11 font-medium text-violet-700 underline" onClick={() => setEditBank(true)}>Change</button>
              </p>
            ) : (
              <BankForm
                onCancel={bank ? () => setEditBank(false) : undefined}
                onSaved={(saved) => {
                  setData({ ...data, bank: saved })
                  setEditBank(false)
                }}
              />
            )}
            {bank && !editBank && (
              <>
                <button
                  type="button"
                  className="btn-primary mt-3 w-full sm:w-auto"
                  disabled={busy || moving || balance.availableKobo < minimum}
                  onClick={() => void withdraw()}
                >
                  {busy ? 'One moment…' : balance.availableKobo >= minimum ? `Withdraw ${money(balance.availableKobo)}` : 'Withdraw'}
                </button>
                {(moving || balance.availableKobo < minimum) && (
                  <p className="mt-2 text-xs text-slate-600">
                    {moving ? 'You have a withdrawal on the way.' : `You can withdraw once ${money(minimum)} is ready.`}
                  </p>
                )}
              </>
            )}
          </div>
        </section>
      )}

      {payouts.length > 0 && (
        <section aria-labelledby="withdrawals" className="card p-5 sm:p-6">
          <h2 id="withdrawals" className="font-semibold">Withdrawals</h2>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {payouts.map((p) => (
              <li key={p.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <span><strong>{money(p.amountKobo)}</strong> to {p.account}</span>
                  <span className={p.status === 'PAID' ? 'text-emerald-700' : p.status === 'FAILED' || p.status === 'REJECTED' ? 'text-red-700' : 'text-slate-600'}>
                    {PAYOUT[p.status]} · {date(p.paidAt ?? p.createdAt)}
                  </span>
                </div>
                {p.note && <p className="mt-1 text-xs text-slate-600">{p.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="friends" className="card p-5 sm:p-6">
        <h2 id="friends" className="font-semibold">Friends who joined{data.friendCount > 0 && ` (${data.friendCount})`}</h2>
        {friends.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Nobody yet. Send your link to a course mate to start.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {friends.map((f, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-3">
                <span>{f.name} <span className="text-xs text-slate-500">joined {date(f.joinedAt)}</span></span>
                <span className="text-slate-600">
                  {f.earnedKobo > 0 ? (
                    <><strong className="text-emerald-700">{money(f.earnedKobo)}</strong>{f.readyAt && ` · ready ${date(f.readyAt)}`}</>
                  ) : f.refunded ? 'Purchase refunded' : 'Not bought yet'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.enabled && (
        <section aria-labelledby="how" className="card p-5 sm:p-6">
          <h2 id="how" className="font-semibold">How it works</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-slate-600">
            <li>A friend who is new to NightKlass signs up with your link{data.friendPercent > 0 && <> and gets {data.friendPercent}% off their first pass</>}.</li>
            <li>They buy Premium on the website. On a ₦1,500 pass, you earn about {naira(example)}.</li>
            <li>After {data.holdDays} days it’s ready. Withdraw once you have {money(minimum)}.</li>
          </ol>
          <p className="mt-4 text-xs text-slate-500">
            Accounts you make yourself don’t count.{' '}
            <Link href="/terms#refer" className="text-violet-700 underline">Read the full rules</Link>
          </p>
        </section>
      )}
    </div>
  )
}
