import { describe, expect, it } from 'vitest'
import { FEATURES, type Limits, storedLimits, validateLimits, windowStart } from './features'
import { parseSetting } from '../operations/runtime-settings'
import { productionEnvironmentProblems } from '../../environment'
const limits = () => ({
  ...Object.fromEntries(Object.keys(FEATURES).map((key) => [key, null])),
  uploadBytes: 20971520,
})
describe('feature and purchase policy validation', () => {
  it('distinguishes disabled from unlimited and requires a complete supported catalogue', () => {
    expect(validateLimits({ ...limits(), courses: 0 }).courses).toBe(0)
    expect(validateLimits(limits()).courses).toBeNull()
    const incomplete = limits() as Record<string, unknown>
    delete incomplete.courses
    incomplete.constructor = 3
    expect(() => validateLimits(incomplete)).toThrow()
  })
  it('still honours passes sold when the voice was counted in characters', () => {
    const now = { ...limits(), voiceLessons: 4 } as Limits
    const sold = (voiceChars: number | null) => {
      const { voiceLessons: _, ...rest } = limits() as Record<string, unknown>
      return storedLimits({ ...rest, voiceChars }, now).voiceLessons
    }
    expect([sold(15_000), sold(0), sold(null)]).toEqual([4, 0, null])
    expect(storedLimits({ voiceLessons: 9 }, now).voiceLessons).toBe(9)
  })
  it('rejects negative, fractional and technically unsupported upload limits', () => {
    expect(() => validateLimits({ ...limits(), courses: 1.5 })).toThrow()
    expect(() => validateLimits({ ...limits(), courses: -1 })).toThrow()
    expect(() => validateLimits({ ...limits(), uploadBytes: null })).toThrow()
    expect(() => validateLimits({ ...limits(), uploadBytes: 30 * 1048576 })).toThrow()
  })
  it('uses explicit UTC calendar boundaries', () => {
    expect(windowStart('lessons', new Date('2026-12-31T23:59:59Z')).toISOString()).toBe(
      '2026-12-31T00:00:00.000Z',
    )
    expect(windowStart('voiceLessons', new Date('2026-12-31T23:59:59Z')).toISOString()).toBe(
      '2026-12-01T00:00:00.000Z',
    )
  })
  it('requires whole days and request counts while permitting decimal prices', () => {
    expect(() => parseSetting('billing.monthDays', 30.5)).toThrow()
    expect(() => parseSetting('ai.premiumDailyRequests', 10.5)).toThrow()
    expect(parseSetting('billing.monthPriceNgn', 1500.5)).toBe(1500.5)
  })
  it('requires an explicit production payment callback origin', () => {
    expect(productionEnvironmentProblems({ PAYSTACK_SECRET_KEY: 'sk_live_fixture' })).toContain(
      'NIGHTKLASS_URL must be an explicit HTTPS frontend origin when payments are configured',
    )
  })
})
