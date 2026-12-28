import { randomInt } from 'node:crypto'

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I
export const newReferralCode = () =>
  Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
export const cleanCode = (code: string) => code.trim().toUpperCase()

/** A share of an amount in kobo, rounded down to a whole naira. */
export const percentOf = (kobo: number, percent: number) => Math.floor((kobo * percent) / 10_000) * 100

/** The inbox an address delivers to: name+tag and g.o.o.g.l.e dots all reach the same person. */
export function inbox(email: string) {
  const [name = '', domain = ''] = email.trim().toLowerCase().split('@')
  const base = name.split('+')[0]!
  return ['gmail.com', 'googlemail.com'].includes(domain)
    ? `${base.replace(/\./g, '')}@gmail.com`
    : `${base}@${domain}`
}

/** Paystack's word for a transfer, as our payout state. Anything unfinished stays SENDING. */
export function payoutState(status: string): 'PAID' | 'FAILED' | 'SENDING' {
  if (status === 'success') return 'PAID'
  if (['failed', 'reversed', 'rejected', 'abandoned', 'blocked'].includes(status)) return 'FAILED'
  return 'SENDING'
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'A friend'
