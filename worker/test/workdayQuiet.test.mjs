import assert from 'node:assert/strict'
import test from 'node:test'

import { isInsideHouseholdQuietHours, isInsideNightQuietHours, isInsideWorkdayQuietHours } from '../src/workdayQuiet.ts'

// Oct 2026 is PDT (UTC-7). 2026-10-06 is a Tuesday; 2026-10-10 a Saturday.
const at = (iso) => new Date(iso)

test('weekday 9:00-14:59 is quiet', () => {
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-06T16:00:00Z')), true) // Tue 9:00am
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-06T21:59:00Z')), true) // Tue 2:59pm
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-09T19:00:00Z')), true) // Fri noon
})

test('weekday edges are not quiet', () => {
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-06T15:59:00Z')), false) // Tue 8:59am
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-06T22:00:00Z')), false) // Tue 3:00pm
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-07T03:00:00Z')), false) // Tue 8:00pm
})

test('weekends are never quiet', () => {
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-10T19:00:00Z')), false) // Sat noon
  assert.equal(isInsideWorkdayQuietHours(at('2026-10-11T19:00:00Z')), false) // Sun noon
})

test('PST works too', () => {
  assert.equal(isInsideWorkdayQuietHours(at('2026-12-07T17:00:00Z')), true) // Mon 9:00am PST
  assert.equal(isInsideWorkdayQuietHours(at('2026-12-07T16:59:00Z')), false) // Mon 8:59am PST
})

test('every night is quiet from 8:30pm to midnight, weekends included', () => {
  assert.equal(isInsideNightQuietHours(at('2026-10-07T03:29:00Z')), false) // Tue 8:29pm PDT
  assert.equal(isInsideNightQuietHours(at('2026-10-07T03:30:00Z')), true) // Tue 8:30pm
  assert.equal(isInsideNightQuietHours(at('2026-10-07T05:00:00Z')), true) // Tue 10:00pm
  assert.equal(isInsideNightQuietHours(at('2026-10-07T06:59:00Z')), true) // Tue 11:59pm
  assert.equal(isInsideNightQuietHours(at('2026-10-07T07:00:00Z')), false) // Wed 12:00am (member windows take it from here)
  assert.equal(isInsideNightQuietHours(at('2026-10-11T04:00:00Z')), true) // Sat 9:00pm
  assert.equal(isInsideNightQuietHours(at('2026-10-11T19:00:00Z')), false) // Sun noon
  assert.equal(isInsideNightQuietHours(at('2026-12-08T04:30:00Z')), true) // Mon 8:30pm PST
  assert.equal(isInsideNightQuietHours(at('2026-12-08T04:29:00Z')), false) // Mon 8:29pm PST
})

test('the household check is the union of both blocks', () => {
  assert.equal(isInsideHouseholdQuietHours(at('2026-10-06T16:00:00Z')), true) // Tue 9:00am (workday)
  assert.equal(isInsideHouseholdQuietHours(at('2026-10-07T03:30:00Z')), true) // Tue 8:30pm (night)
  assert.equal(isInsideHouseholdQuietHours(at('2026-10-07T03:00:00Z')), false) // Tue 8:00pm (the check-in still goes)
  assert.equal(isInsideHouseholdQuietHours(at('2026-10-10T19:00:00Z')), false) // Sat noon
})
