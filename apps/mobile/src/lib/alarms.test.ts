import assert from 'node:assert/strict'
import test from 'node:test'
import { Alarms } from './alarms.ts'

test('a wait ends on a player report when timers are stopped', async () => {
  let now = 0
  const alarms = new Alarms(() => now)
  let rang = false
  const wait = alarms.wait(60_000).then(() => (rang = true))
  now = 59_000
  alarms.tick()
  await Promise.resolve()
  assert.equal(rang, false)
  now = 60_000
  alarms.tick()
  await wait
  assert.equal(rang, true)
})

test('a wait also ends by itself', async () => {
  await new Alarms().wait(5)
})
