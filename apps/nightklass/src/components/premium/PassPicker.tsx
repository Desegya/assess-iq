import { useEffect, useRef } from 'react'
import { limitText, naira, perDay, visibleLimits, type Catalogue, type PlanId, type Plans, type Quote } from './premium'

interface Props {
  plans: Plans
  member: boolean
  friendDiscountPercent?: number | null
  catalogue?: Catalogue
  code: string
  onCode: (code: string) => void
  quote: Quote | null
  busy: PlanId | null
  error: string
  onChoose: (plan: PlanId) => void
  onConfirm: () => void
}

export function PassPicker(props: Props) {
  const { plans, member, code, busy, quote, error } = props
  const month = plans.plans.find((p) => p.id === 'MONTH')
  const semester = plans.plans.find((p) => p.id === 'SEMESTER')
  const saving =
    month && semester
      ? Math.round(100 - (semester.priceNgn / semester.days / (month.priceNgn / month.days)) * 100)
      : 0
  // Best value first on a phone, where only one card fits on the screen
  const ordered = [...plans.plans].sort((a, b) => a.priceNgn / a.days - b.priceNgn / b.days)
  const unavailable = !!plans.salesPaused || (!plans.paymentsEnabled && !code.trim())

  return (
    <section id="passes" aria-labelledby="passes-title" className="scroll-mt-24">
      <h2 id="passes-title" className="text-xl font-semibold">
        {member ? 'Add more days' : 'Choose your pass'}
      </h2>
      <p className="mt-1 text-sm text-slate-600">
        {member
          ? 'New days start when your current pass ends, so you never lose any.'
          : 'Both passes include everything in Premium. Pay by card, transfer or USSD.'}
      </p>

      {!!props.friendDiscountPercent && (
        <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          Your friend’s invite gives you <strong>{props.friendDiscountPercent}% off</strong> your first pass. We take it off before you pay.
        </p>
      )}

      {!plans.paymentsEnabled && (
        <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
          Payments open soon. Check back in a little while.
        </p>
      )}

      <div className={`mt-5 grid gap-4 ${ordered.length > 1 ? 'md:grid-cols-2' : 'max-w-md'}`}>
        {ordered.map((plan) => {
          const best = plan.id === 'SEMESTER' && saving > 0
          return (
            <section
              key={plan.id}
              aria-label={plan.name}
              className={`card relative flex flex-col p-6 ${best ? '!border-2 !border-violet-600' : ''}`}
            >
              <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900">{plan.name}</h3>
                {best && (
                  <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-semibold text-violet-700">
                    Best value · save {saving}%
                  </span>
                )}
              </div>
              <p className="mt-4 text-4xl font-bold text-slate-900">{naira(plan.priceNgn)}</p>
              <p className="mt-1 text-sm text-slate-600">
                {plan.days} days · about {perDay(plan)} a day
              </p>
              <button
                type="button"
                onClick={() => props.onChoose(plan.id)}
                disabled={unavailable || busy !== null}
                className={`mt-6 w-full ${best || ordered.length === 1 ? 'btn-primary' : 'btn-secondary'}`}
              >
                {busy === plan.id && !quote ? 'One moment…' : `Get the ${plan.name.toLowerCase()}`}
              </button>
            </section>
          )
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">You’ll see the final price before you pay anything.</p>

      <details className="mt-3 text-sm" open={!plans.paymentsEnabled || undefined}>
        <summary className="w-fit cursor-pointer font-medium text-violet-700">Have a discount or invite code?</summary>
        <label className="mt-3 block max-w-md">
          Discount or invite code (optional)
          <input
            className="input-base mt-2"
            value={code}
            onChange={(e) => props.onCode(e.target.value)}
            maxLength={40}
            placeholder="Type it here, then choose a pass"
          />
        </label>
      </details>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </p>
      )}
      {quote && (
        <Review quote={quote} catalogue={props.catalogue} busy={busy !== null} onConfirm={props.onConfirm} />
      )}
    </section>
  )
}

function Review({
  quote,
  catalogue,
  busy,
  onConfirm,
}: {
  quote: Quote
  catalogue?: Catalogue
  busy: boolean
  onConfirm: () => void
}) {
  const ref = useRef<HTMLElement>(null)
  // The review opens below the cards; take the learner to it so the tap visibly did something
  useEffect(() => {
    ref.current?.focus({ preventScroll: true })
    ref.current?.scrollIntoView({ block: 'center' })
  }, [quote.reference])

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label="Review purchase"
      className="card mt-5 space-y-3 !border-2 !border-violet-600 p-6 outline-none"
    >
      <h3 className="text-lg font-semibold">Review your purchase</h3>
      <p className="flex flex-wrap items-baseline justify-between gap-2">
        <span>{quote.days} days of Premium</span>
        <strong className="text-2xl">{naira(quote.amountKobo / 100)}</strong>
      </p>
      {quote.discountKobo > 0 && (
        <p className="text-sm text-emerald-700">
          {quote.friendDiscount ? 'Friend invite discount' : 'Discount'}: {naira(quote.discountKobo / 100)} from {naira(quote.baseAmountKobo / 100)}
        </p>
      )}
      <button className="btn-primary w-full" disabled={busy} onClick={onConfirm}>
        {busy
          ? 'Opening checkout…'
          : quote.amountKobo === 0
            ? 'Activate free Premium'
            : `Confirm and pay ${naira(quote.amountKobo / 100)}`}
      </button>
      <p className="text-xs text-slate-500">
        Pay once, no automatic renewal. This price is held until{' '}
        {new Date(quote.expiresAt).toLocaleTimeString('en-NG', { hour: 'numeric', minute: '2-digit' })}.
      </p>
      {catalogue && (
        <details className="text-sm">
          <summary className="w-fit cursor-pointer font-medium text-violet-700">Everything included</summary>
          <ul className="mt-2 space-y-1 text-slate-600">
            {visibleLimits(quote.benefits).map(([key, limit]) => (
              <li key={key}>
                {catalogue[key]?.label ?? key}: {limitText(key, limit, catalogue)}
              </li>
            ))}
          </ul>
        </details>
      )}
      <p className="text-xs text-slate-500">Payment reference: {quote.reference}</p>
    </section>
  )
}
