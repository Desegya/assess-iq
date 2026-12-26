import assert from 'node:assert/strict'
import test from 'node:test'
import { RemoteWatch } from './remote-watch.ts'

const report = (playing: boolean, more = {}) => ({
  playing,
  isLoaded: true,
  isBuffering: false,
  didJustFinish: false,
  ...more,
})

test('starting up is not mistaken for a pause', () => {
  const watch = new RemoteWatch()
  watch.ask(true)
  assert.equal(watch.hear(report(false)), null)
  assert.equal(watch.hear(report(true)), null)
})

test('hears a pause and then a play from the lock screen, once each', () => {
  const watch = new RemoteWatch()
  watch.ask(true)
  watch.hear(report(true))
  assert.equal(watch.hear(report(false)), 'pause')
  assert.equal(watch.hear(report(false)), null)
  assert.equal(watch.hear(report(true)), 'play')
  assert.equal(watch.hear(report(true)), null)
})

test('the app pausing is not reported back to it', () => {
  const watch = new RemoteWatch()
  watch.ask(true)
  watch.hear(report(true))
  watch.ask(false)
  assert.equal(watch.hear(report(true)), null)
  assert.equal(watch.hear(report(false)), null)
  assert.equal(watch.hear(report(true)), 'play')
})

test('loading and looping are not a pause', () => {
  const watch = new RemoteWatch()
  watch.ask(true)
  watch.hear(report(true))
  assert.equal(watch.hear(report(false, { isBuffering: true })), null)
  assert.equal(watch.hear(report(false, { didJustFinish: true })), null)
  assert.equal(watch.hear(report(false, { isLoaded: false })), null)
})

test('play still works after a lock-screen pause that the app then confirms', () => {
  const watch = new RemoteWatch()
  watch.ask(true)
  watch.hear(report(true))
  assert.equal(watch.hear(report(false)), 'pause')
  watch.ask(false)
  assert.equal(watch.hear(report(true)), 'play')
  watch.ask(true)
  assert.equal(watch.hear(report(false)), 'pause')
})

test('the gap while a track changes is not a pause, but a later one is', () => {
  const watch = new RemoteWatch()
  watch.ask(true)
  watch.hear(report(true))
  watch.unsettle()
  assert.equal(watch.hear(report(false)), null)
  assert.equal(watch.hear(report(true)), null)
  assert.equal(watch.hear(report(false)), 'pause')
})
