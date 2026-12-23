import { describe, expect, it } from 'vitest'
import { aiMultiplier } from './billing.service'

describe('AI allowance shown on the Premium page', () => {
  it('promises only the smaller increase, rounded down', () => {
    expect(aiMultiplier([2, 0.5, 1000, 200])).toBe(4)
    expect(aiMultiplier([5, 0.5, 500, 200])).toBe(2)
  })
  it('promises nothing when Premium is not clearly more', () => {
    expect(aiMultiplier([0.75, 0.5, 1000, 200])).toBeNull()
    expect(aiMultiplier([2, 0, 1000, 200])).toBeNull()
  })
})
