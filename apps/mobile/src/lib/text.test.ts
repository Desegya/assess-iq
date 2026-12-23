import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hasMath, normalizeMath, plain, spans } from './text.ts'

test('finds formulas but leaves prices alone', () => {
  assert.equal(hasMath('Find $x^2$ now'), true)
  assert.equal(hasMath('Use \\(a+b\\)'), true)
  assert.equal(hasMath('It costs $5 and $10 today'), false)
})
test('turns bracket formulas into dollar formulas', () => {
  assert.equal(normalizeMath('so \\(a+b\\)'), 'so $a+b$')
  assert.equal(normalizeMath('\\[a\\]'), '\n$$\na\n$$\n')
})
test('writes plain titles', () => {
  assert.equal(plain('**Find** $\\frac{a}{b}$'), 'Find a/b')
})
test('splits bold and code', () => {
  assert.deepEqual(spans('a **b** `c`'), [{ text: 'a ' }, { text: 'b', bold: true }, { text: ' ' }, { text: 'c', code: true }])
})
