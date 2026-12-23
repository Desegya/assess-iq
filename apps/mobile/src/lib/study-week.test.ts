import assert from 'node:assert/strict'
import test from 'node:test'
import { addDays, formatMinutes, relativeDay, weekOf } from './study-week.ts'

test('weeks run Monday to Sunday, including across a year boundary', () => {
  const expected = [
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
  ]
  assert.deepEqual(weekOf('2026-12-28'), expected)
  assert.deepEqual(weekOf('2027-01-03'), expected)
})

test('days are named relative to today', () => {
  assert.equal(relativeDay('2026-12-23', '2026-12-23'), 'Today')
  assert.equal(relativeDay(addDays('2026-12-31', 1), '2026-12-31'), 'Tomorrow')
  assert.equal(relativeDay('2026-12-22', '2026-12-23'), 'Yesterday')
})

test('durations read naturally', () => {
  assert.equal(formatMinutes(45), '45 min')
  assert.equal(formatMinutes(60), '1h')
  assert.equal(formatMinutes(135), '2h 15m')
})
