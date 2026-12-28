import assert from 'node:assert/strict'
import test from 'node:test'

import {
  addLocalDays,
  hatchWindowFor,
  hatchWindowLatestOffsetMinutes,
  localDatePartsFor,
  localWallClockUtc,
  nextHatchWindowTime,
  seededWindowOffsetMinutes,
} from '../src/eggWindow.ts'

const zone = 'America/Los_Angeles'

function localParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const value = (type) => Number(parts.find((part) => part.type === type)?.value)
  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
  }
}

function localDateKey(date) {
  const { year, month, day } = localParts(date)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Household wall clock -> instant, for building readable test inputs. */
function at(year, month, day, hour, minute) {
  return localWallClockUtc({ year, month, day }, hour, minute, zone)
}

// Eggs are scheduled when they are laid, three days before they are due.
const laidThreeDaysBefore = (readyAt) => new Date(readyAt.getTime() - 3 * 24 * 60 * 60 * 1000)

test('a hatch always lands inside the 6-8pm window, on the day incubation ends', () => {
  for (let seed = 0; seed < 400; seed += 7) {
    for (const readyAt of [
      at(2026, 9, 6, 2, 14),
      at(2026, 9, 6, 11, 0),
      at(2026, 9, 6, 17, 59),
      at(2026, 9, 6, 19, 0),
      at(2026, 9, 6, 20, 55),
      at(2026, 9, 6, 23, 59),
      at(2026, 12, 24, 3, 5),
      at(2027, 3, 14, 4, 30),
    ]) {
      const hatchAt = nextHatchWindowTime(readyAt, seed, zone, laidThreeDaysBefore(readyAt))
      const { hour, minute } = localParts(hatchAt)
      assert.ok(hour === 18 || hour === 19, `expected 6-8pm, got ${hour}:${minute} for seed ${seed}`)
      assert.equal(localDateKey(hatchAt), localDateKey(readyAt), 'hatches the day it is due')
      assert.ok(minute <= 54 || hour === 18, 'never past the 7:54pm sweep cap')
    }
  }
})

test('an egg that finishes overnight waits for that evening', () => {
  const readyAt = at(2026, 9, 6, 2, 14)
  const hatchAt = nextHatchWindowTime(readyAt, 12345, zone, laidThreeDaysBefore(readyAt))
  assert.equal(localDateKey(hatchAt), '2026-09-06')
  assert.ok(hatchAt.getTime() > readyAt.getTime(), 'waits for hatching hour')
})

test('an egg that finishes inside the window hatches that same evening, never earlier', () => {
  const readyAt = at(2026, 9, 6, 19, 20)
  const hatchAt = nextHatchWindowTime(readyAt, 4, zone, laidThreeDaysBefore(readyAt))
  assert.equal(localDateKey(hatchAt), '2026-09-06')
  assert.ok(hatchAt.getTime() >= readyAt.getTime())
  assert.equal(localParts(hatchAt).hour, 19)
})

test("the lobster rule: finishing after the window hatches THAT evening, a little early — no 24-hour hold", () => {
  // The real case, 2026-09-04: laid Tue 8:55pm, three days → ready Fri 8:55pm.
  const readyAt = at(2026, 9, 4, 20, 55)
  const hatchAt = nextHatchWindowTime(readyAt, 577, zone, laidThreeDaysBefore(readyAt))
  assert.equal(localDateKey(hatchAt), '2026-09-04', 'Friday, not Saturday')
  assert.ok(hatchAt.getTime() < readyAt.getTime(), 'a couple of hours early is the point')
  const { hour } = localParts(hatchAt)
  assert.ok(hour === 18 || hour === 19)

  // Even at one minute to midnight it is still that evening.
  const lateReady = at(2026, 9, 6, 23, 59)
  assert.equal(localDateKey(nextHatchWindowTime(lateReady, 9, zone, laidThreeDaysBefore(lateReady))), '2026-09-06')
})

test('only an egg laid AFTER its own due-day window rolls to the next day', () => {
  // A 30-minute incubation set at 9pm: due 9:30pm, but tonight's window is over.
  const laidAt = at(2026, 9, 6, 21, 0)
  const readyAt = at(2026, 9, 6, 21, 30)
  const hatchAt = nextHatchWindowTime(readyAt, 3, zone, laidAt)
  assert.equal(localDateKey(hatchAt), '2026-09-07')
  const { hour } = localParts(hatchAt)
  assert.ok(hour === 18 || hour === 19)
})

test('the tail of the window still respects the 7:54pm sweep cap', () => {
  const readyAt = at(2026, 9, 6, 19, 56)
  const hatchAt = nextHatchWindowTime(readyAt, 1, zone, laidThreeDaysBefore(readyAt))
  assert.equal(localDateKey(hatchAt), '2026-09-06', 'same evening, slightly early')
  const { hour, minute } = localParts(hatchAt)
  assert.ok(hour === 18 || (hour === 19 && minute <= 54))
})

test('the same egg always aims at the same minute', () => {
  const readyAt = at(2026, 9, 6, 2, 14)
  const first = nextHatchWindowTime(readyAt, 77, zone, laidThreeDaysBefore(readyAt))
  const second = nextHatchWindowTime(readyAt, 77, zone, laidThreeDaysBefore(readyAt))
  assert.equal(first.getTime(), second.getTime())
})

test('different eggs spread across the window', () => {
  const offsets = new Set()
  for (let seed = 1; seed <= 60; seed += 1) offsets.add(seededWindowOffsetMinutes(seed))
  assert.ok(offsets.size > 20, `expected a spread of minutes, got ${offsets.size}`)
  for (const offset of offsets) {
    assert.ok(offset >= 0 && offset <= hatchWindowLatestOffsetMinutes)
  }
})

test('the window follows daylight saving, not a fixed offset', () => {
  const summer = hatchWindowFor({ year: 2026, month: 7, day: 15 }, zone)
  const winter = hatchWindowFor({ year: 2026, month: 12, day: 15 }, zone)
  assert.equal(summer.start.toISOString(), '2026-07-16T01:00:00.000Z')
  assert.equal(winter.start.toISOString(), '2026-12-16T02:00:00.000Z')
  assert.equal(summer.end.toISOString(), '2026-07-16T03:00:00.000Z')
  assert.equal(winter.end.toISOString(), '2026-12-16T04:00:00.000Z')
})

test('hatching still reads as 6-8pm across a fall-back weekend', () => {
  // 2026-11-01 is the PDT -> PST switch.
  for (const day of [10, 31, 1, 2]) {
    const month = day > 20 ? 10 : 11
    const readyAt = at(2026, month, day, 3, 0)
    const { hour } = localParts(nextHatchWindowTime(readyAt, 5, zone, laidThreeDaysBefore(readyAt)))
    assert.ok(hour === 18 || hour === 19, `got hour ${hour} for 2026-${month}-${day}`)
  }
})

test('local date helpers roll over month boundaries', () => {
  assert.deepEqual(addLocalDays({ year: 2026, month: 12, day: 31 }, 1), { year: 2027, month: 1, day: 1 })
  assert.deepEqual(localDatePartsFor(new Date('2026-09-07T01:47:00Z'), zone), { year: 2026, month: 9, day: 6 })
})
