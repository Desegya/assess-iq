import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCourse } from './course-name.ts'

test('reads course codes the ways students type them', () => {
  const named = { courseCode: 'BIO 223', title: 'Biostatistics' }
  assert.deepEqual(parseCourse('bio223 - Biostatistics'), named)
  assert.deepEqual(parseCourse(' BIO 223  Biostatistics '), named)
  assert.deepEqual(parseCourse('Biostatistics'), { title: 'Biostatistics' })
  assert.deepEqual(parseCourse('BIO 223'), { courseCode: 'BIO 223', title: 'BIO 223' })
})
