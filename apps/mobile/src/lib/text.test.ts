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
  assert.equal(plain('What is $K_m$ in $V_{max}$ or $x^2$?'), 'What is Km in Vmax or x²?')
  assert.equal(plain('Use the file_name here'), 'Use the file_name here')
})
test('splits bold and code', () => {
  assert.deepEqual(spans('a **b** `c`'), [
    { text: 'a ' },
    { text: 'b', bold: true },
    { text: ' ' },
    { text: 'c', code: true },
  ])
})

test('powers inside fractions read as powers in one-line titles', () => {
  assert.equal(plain('Simplify $\\frac{2^{13}}{2^{10}}$.'), 'Simplify 2¹³/2¹⁰.')
  assert.equal(plain('$x^2 + 10^{-3}$'), 'x² + 10⁻³')
})
