import assert from 'node:assert/strict'
import test from 'node:test'
import { ListeningPlayer, type Place } from './listening-core.ts'

const tick = () => new Promise((r) => setTimeout(r, 0))
const track = (lessonId: string) => ({ lessonId, topicId: `t-${lessonId}`, title: lessonId })

function setUp(parts = 3) {
  const said: string[] = []
  const notes = new Map<string, unknown>()
  let finish: ((heard: boolean) => void) | null = null
  const controls = {
    onPlay: null as (() => void) | null,
    onPause: null as (() => void) | null,
    onNext: null as (() => void) | null,
    onPrevious: null as (() => void) | null,
    play: async () => {},
    pause: () => {},
    setTitle: () => {},
    close: () => {},
  }
  const player = new ListeningPlayer(
    (lessonId) => ({
      place: { sentence: 0, time: 0 } as Place,
      onWaiting: () => {},
      setRate: () => {},
      blocks: async () =>
        Array.from({ length: parts }, (_, i) => ({
          id: `b${i}`,
          title: `Part ${i}`,
          sentences: ['x'],
        })) as never,
      say(index: number, from: Place) {
        finish?.(true)
        said.push(`${lessonId}:${index}@${from.time}`)
        voice = this as { place: Place }
        voice.place = { ...from }
        return new Promise<boolean>((resolve) => (finish = resolve))
      },
      hush: async () => {
        finish?.(true)
        finish = null
      },
    }),
    controls,
    { read: <T>(n: string) => notes.get(n) as T, write: (n, v) => void notes.set(n, v) },
  )
  let voice: { place: Place } | null = null
  return {
    player,
    said,
    controls,
    end: async (heard = true) => {
      const done = finish
      finish = null
      done?.(heard)
      await tick()
    },
    reach: (time: number) => void (voice!.place = { sentence: 0, time }),
  }
}

test('reads part after part, then goes back to the top', async () => {
  const { player, said, end } = setUp(2)
  player.start(track('a'))
  await tick()
  await end()
  await end()
  assert.deepEqual(said, ['a:0@0', 'a:1@0'])
  assert.equal(player.now?.playing, false)
  assert.equal(player.now?.index, 0)
})

test('pausing keeps the place, also from the lock screen', async () => {
  const { player, said, controls, reach } = setUp()
  player.start(track('a'))
  await tick()
  reach(12)
  controls.onPause!()
  await tick()
  assert.equal(player.now?.playing, false)
  controls.onPlay!()
  await tick()
  assert.deepEqual(said, ['a:0@0', 'a:0@12'])
})

test('skipping while playing cuts the old part off', async () => {
  const { player, said } = setUp()
  player.start(track('a'))
  await tick()
  player.go(2)
  await tick()
  assert.deepEqual(said, ['a:0@0', 'a:2@0'])
  assert.equal(player.now?.index, 2)
})

test('another lesson takes over, and the first picks up where it stopped', async () => {
  const { player, said, end, reach } = setUp()
  player.start(track('a'))
  await tick()
  await end()
  reach(7)
  player.start(track('b'))
  await tick()
  player.start(track('a'))
  await tick()
  assert.deepEqual(said, ['a:0@0', 'a:1@0', 'b:0@0', 'a:1@7'])
  assert.equal(player.now?.lessonId, 'a')
})

test('stays quiet during a quiz, even if the lesson was still loading', async () => {
  const { player, said, controls } = setUp()
  player.start(track('a'))
  player.hold(true)
  await tick()
  controls.onPlay!()
  await tick()
  assert.deepEqual(said, [])
  player.hold(false)
  player.resume()
  await tick()
  assert.deepEqual(said, ['a:0@0'])
})

test('stopping clears the player, and nothing starts afterwards', async () => {
  const { player, said } = setUp()
  player.start(track('a'))
  player.stop()
  await tick()
  assert.equal(player.now, null)
  assert.deepEqual(said, [])
})

test('says so when the phone has no voice', async () => {
  const { player, end } = setUp()
  player.start(track('a'))
  await tick()
  await end(false)
  assert.equal(player.now?.playing, false)
  assert.match(player.now!.problem, /voice installed/)
})

test('next and previous from the lock screen stay inside the lesson', async () => {
  const { player, said, controls, reach } = setUp(2)
  player.start(track('a'))
  await tick()
  reach(9)
  controls.onPrevious!()
  await tick()
  controls.onNext!()
  await tick()
  controls.onNext!()
  await tick()
  assert.deepEqual(said, ['a:0@0', 'a:0@0', 'a:1@0'])
  assert.equal(player.now?.index, 1)
  assert.equal(player.now?.playing, true)
})
