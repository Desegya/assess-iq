import assert from 'node:assert/strict'
import { test } from 'node:test'
import { limitMessage, withoutSelling } from './limits.ts'
import { ApiError, readError } from './session.ts'

const reply = (body: object) => new Response(JSON.stringify(body), { status: 403 })

test('a plan limit never mentions Premium', async () => {
  const error = await readError(
    reply({
      code: 'FEATURE_LIMIT',
      feature: 'courses',
      limit: 3,
      message: 'The free plan covers 3 courses. Get Premium to add more.',
    }),
  )
  assert.ok(error instanceof ApiError)
  assert.equal(error.code, 'FEATURE_LIMIT')
  assert.equal(
    error.message,
    'You can have up to 3 courses. Remove one you no longer need to add another.',
  )
})
test('words for one, for daily limits and for things that are off', () => {
  assert.match(limitMessage('offlineCourses', 1), /up to 1 course saved/)
  assert.match(limitMessage('quizzes', 5), /tomorrow/)
  assert.match(limitMessage('visuals', 0), /isn’t available/)
})
test('other messages pass through unless they sell something', async () => {
  assert.equal((await readError(reply({ message: 'Topic not found' }))).message, 'Topic not found')
  assert.equal(withoutSelling('Your pass covers 9 courses.'), limitMessage('visuals', 0))
  assert.equal(withoutSelling('Your password is wrong.'), 'Your password is wrong.')
})
