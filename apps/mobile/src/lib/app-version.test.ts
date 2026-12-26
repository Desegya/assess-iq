import assert from 'node:assert/strict'
import test from 'node:test'
import { isTooOld } from './app-version.ts'

const config = { minimumBuild: { android: 12, ios: 7 } }

test('asks only builds older than the oldest allowed to update', () => {
  assert.equal(isTooOld(config, 'android', '11'), true)
  assert.equal(isTooOld(config, 'android', '12'), false)
  assert.equal(isTooOld(config, 'ios', '6'), true)
  assert.equal(isTooOld(config, 'ios', '11'), false)
})

test('never blocks when a number is missing, zero or unreadable', () => {
  assert.equal(isTooOld({ minimumBuild: { android: 0, ios: 0 } }, 'android', '1'), false)
  assert.equal(isTooOld({}, 'ios', '1'), false)
  for (const build of [null, undefined, '', '1.2.3', 'dev'])
    assert.equal(isTooOld(config, 'ios', build), false)
})
