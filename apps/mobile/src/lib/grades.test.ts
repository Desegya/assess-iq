import assert from 'node:assert/strict'
import test from 'node:test'
import { average, degreeClass } from './grades.ts'

test('GPA weighs each grade by its units', () => {
  assert.equal(
    average([
      { creditUnits: 3, gradePoint: 5 },
      { creditUnits: 1, gradePoint: 1 },
    ]),
    4,
  )
  assert.equal(average([]), 0)
  assert.equal(degreeClass(4.5), 'First Class')
  assert.equal(degreeClass(3.49), 'Second Class Lower')
})
