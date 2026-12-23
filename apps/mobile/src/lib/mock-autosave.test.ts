import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

// The website's tests cover the behaviour. The app cannot import across, so it keeps a copy
test('mock autosave is the same file the website uses', () => {
  const here = readFileSync(new URL('./mock-autosave.ts', import.meta.url), 'utf8')
  const web = new URL('../../../nightklass/src/lib/mock-autosave.ts', import.meta.url)
  assert.equal(here, readFileSync(web, 'utf8'), 'copy the website file over the app’s')
})
