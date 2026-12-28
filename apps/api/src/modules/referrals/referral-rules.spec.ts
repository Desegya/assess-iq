import { describe, expect, it } from 'vitest'
import { inbox, newReferralCode, payoutState, percentOf } from './referral-rules'

describe('refer and earn rules', () => {
  it('shares are whole naira, rounded down', () => {
    expect(percentOf(150_000, 10)).toBe(15_000)
    expect(percentOf(135_000, 20)).toBe(27_000)
    expect(percentOf(149_900, 15)).toBe(22_400)
    expect(percentOf(150_000, 0)).toBe(0)
  })
  it('sees through address tricks that reach the same inbox', () => {
    expect(inbox('A.da+friend@Gmail.com')).toBe(inbox('ada@googlemail.com'))
    expect(inbox('ada+1@yahoo.com')).toBe('ada@yahoo.com')
    expect(inbox('a.da@yahoo.com')).not.toBe(inbox('ada@yahoo.com'))
  })
  it('never treats an unknown transfer state as finished', () => {
    expect(payoutState('success')).toBe('PAID')
    expect(payoutState('reversed')).toBe('FAILED')
    for (const s of ['pending', 'otp', 'received', 'something-new']) expect(payoutState(s)).toBe('SENDING')
  })
  it('codes avoid letters people misread', () => {
    for (let i = 0; i < 50; i++) expect(newReferralCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/)
  })
})
