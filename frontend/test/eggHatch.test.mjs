import assert from 'node:assert/strict'
import test from 'node:test'

import {
  describeEggHatch,
  formatClockTime,
  formatLongCountdown,
  formatWindowCountdown,
  hatchWindowStartFor,
  localWallClockUtc,
  parseSqlTimestamp,
} from '../src/components/aquarium/eggHatch.ts'

const zone = 'America/Los_Angeles'

/** Household wall clock -> instant, for readable test inputs. */
function at(year, month, day, hour, minute) {
  return localWallClockUtc({ year, month, day }, hour, minute, zone)
}

test('SQLite timestamps are read as UTC, not local time', () => {
  assert.equal(parseSqlTimestamp('2026-09-07 01:47:00').toISOString(), '2026-09-07T01:47:00.000Z')
  assert.equal(parseSqlTimestamp('2026-09-07T01:47:00Z').toISOString(), '2026-09-07T01:47:00.000Z')
  assert.equal(parseSqlTimestamp(''), null)
  assert.equal(parseSqlTimestamp('not a date'), null)
})

test('a 6:47pm hatch reads as 6:47pm', () => {
  assert.equal(formatClockTime(at(2026, 9, 6, 18, 47), zone), '6:47pm')
  assert.equal(formatClockTime(at(2026, 12, 6, 19, 5), zone), '7:05pm')
})

test('the long countdown drops units as the wait shrinks', () => {
  assert.equal(formatLongCountdown(2 * 86_400_000 + 4 * 3_600_000), '2d 4h')
  assert.equal(formatLongCountdown(4 * 3_600_000 + 12 * 60_000), '4h 12m')
  assert.equal(formatLongCountdown(12 * 60_000), '12m')
  assert.equal(formatLongCountdown(0), '0m')
  assert.equal(formatLongCountdown(-5000), '0m')
})

test('the hatching-hour countdown ticks in seconds', () => {
  assert.equal(formatWindowCountdown(7 * 60_000 + 31_000), '07:31')
  assert.equal(formatWindowCountdown(31_000), '00:31')
  assert.equal(formatWindowCountdown(3_600_000 + 12 * 60_000 + 4_000), '1:12:04')
  assert.equal(formatWindowCountdown(-1), '00:00')
})

test('an egg two days out counts down in days and hours', () => {
  const hatchAt = at(2026, 9, 6, 18, 47)
  const status = describeEggHatch(hatchAt, at(2026, 9, 4, 14, 47), zone)
  assert.equal(status.phase, 'incubating')
  assert.equal(status.countdown, '2d 4h')
  assert.match(status.detail, /^Hatching Sunday at 6:47pm\.$/)
})

test('the day label is "tonight" or a weekday — never "tomorrow"', () => {
  // The lobster egg, 2026-09-04: Thursday said "Saturday", Friday said
  // "tomorrow", and the family read that as the hatch not moving. A weekday
  // name is the same word on both days.
  const hatchAt = at(2026, 9, 5, 18, 30)
  assert.equal(describeEggHatch(hatchAt, at(2026, 9, 3, 20, 0), zone).detail, 'Hatching Saturday at 6:30pm.')
  assert.equal(describeEggHatch(hatchAt, at(2026, 9, 4, 9, 0), zone).detail, 'Hatching Saturday at 6:30pm.')
  assert.equal(describeEggHatch(hatchAt, at(2026, 9, 5, 9, 0), zone).detail, 'Hatching tonight at 6:30pm.')
  assert.match(describeEggHatch(at(2026, 9, 6, 18, 47), at(2026, 8, 20, 9, 0), zone).detail, /^Hatching Sep 6 at 6:47pm\.$/)
})

test('when incubation runs out after hatching hour, the card says why it holds', () => {
  // Laid Tue 8:55pm, three days → ready Fri 8:55pm, after the window → Sat 6:30pm.
  const readyAt = at(2026, 9, 4, 20, 55)
  const hatchAt = at(2026, 9, 5, 18, 30)
  const thursday = describeEggHatch(hatchAt, at(2026, 9, 3, 20, 0), zone, { readyAt })
  assert.equal(thursday.note, 'Incubation ends Friday at 8:55pm, after hatching hour, so it holds until the next evening.')
  const saturdayMorning = describeEggHatch(hatchAt, at(2026, 9, 5, 9, 0), zone, { readyAt })
  assert.equal(saturdayMorning.note, 'Incubation is done — it is just waiting for hatching hour.')
  // Same-day ready and hatch: nothing to explain.
  const plain = describeEggHatch(hatchAt, at(2026, 9, 3, 20, 0), zone, { readyAt: at(2026, 9, 5, 11, 0) })
  assert.equal(plain.note, null)
  // The new rule: due 8:55pm, hatching that same evening at 6:30 — say it is early on purpose.
  const early = describeEggHatch(hatchAt, at(2026, 9, 3, 20, 0), zone, { readyAt: at(2026, 9, 5, 20, 55) })
  assert.equal(early.note, 'A touch early on purpose: incubation runs to 8:55pm, but hatching hour is 6–8pm.')
  assert.equal(describeEggHatch(hatchAt, at(2026, 9, 3, 20, 0), zone).note, null, 'no readyAt, no note')
})

test('6:00pm flips the countdown into hatching hour', () => {
  const hatchAt = at(2026, 9, 6, 18, 47)

  const justBefore = describeEggHatch(hatchAt, at(2026, 9, 6, 17, 59), zone)
  assert.equal(justBefore.phase, 'incubating')
  assert.equal(justBefore.countdown, '48m')

  const onTheHour = describeEggHatch(hatchAt, at(2026, 9, 6, 18, 0), zone)
  assert.equal(onTheHour.phase, 'window')
  assert.equal(onTheHour.countdown, '47:00')
  assert.equal(onTheHour.detail, 'Hatching hour! Due at 6:47pm.')
})

test('the last minute always ticks in seconds, even outside hatching hour', () => {
  // A rehearsal egg at noon: 7 seconds out must read 00:07, not "1m".
  const hatchAt = at(2026, 9, 6, 12, 0)
  const status = describeEggHatch(hatchAt, new Date(hatchAt.getTime() - 7_000), zone)
  assert.equal(status.phase, 'window')
  assert.equal(status.countdown, '00:07')
  // …but a minute and a half out at noon is still the long form.
  assert.equal(describeEggHatch(hatchAt, new Date(hatchAt.getTime() - 90_000), zone).countdown, '2m')
})

test('the countdown bottoms out at the hatch, not below it', () => {
  const hatchAt = at(2026, 9, 6, 18, 47)
  const status = describeEggHatch(hatchAt, at(2026, 9, 6, 18, 48), zone)
  assert.equal(status.phase, 'hatching')
  assert.equal(status.countdown, '00:00')
  assert.equal(status.msRemaining, 0)
  assert.equal(status.detail, 'Cracking open right now!')
})

test('hatching hour opens at 6pm in both daylight and standard time', () => {
  assert.equal(hatchWindowStartFor(at(2026, 7, 15, 19, 30), zone).toISOString(), '2026-07-16T01:00:00.000Z')
  assert.equal(hatchWindowStartFor(at(2026, 12, 15, 19, 30), zone).toISOString(), '2026-12-16T02:00:00.000Z')
})

test('a hatch time that will not parse degrades quietly', () => {
  assert.equal(describeEggHatch('', Date.now(), zone), null)
})

// ---------------------------------------------------------------------------
// The hatch as an event
// ---------------------------------------------------------------------------

import {
  ceremonyPhaseAt,
  ceremonyPhaseMs,
  ceremonyTotalMs,
  finalCountdownSchedule,
  hatchCuesBetween,
  hatchDramaFor,
  heroFlight,
  msUntilNextCeremonyPhase,
  timeBallProgress,
} from '../src/components/aquarium/eggHatch.ts'

test('drama escalates at five minutes, one minute, ten seconds, and zero', () => {
  assert.equal(hatchDramaFor(2 * 3_600_000), 'calm')
  assert.equal(hatchDramaFor(5 * 60_000 + 1), 'calm')
  assert.equal(hatchDramaFor(5 * 60_000), 'soon')
  assert.equal(hatchDramaFor(60_001), 'soon')
  assert.equal(hatchDramaFor(60_000), 'imminent')
  assert.equal(hatchDramaFor(10_001), 'imminent')
  assert.equal(hatchDramaFor(10_000), 'final')
  assert.equal(hatchDramaFor(1), 'final')
  assert.equal(hatchDramaFor(0), 'hatching')
  assert.equal(hatchDramaFor(-5_000), 'hatching')
})

test('the five-minute and one-minute chimes fire exactly once, on the crossing', () => {
  assert.deepEqual(hatchCuesBetween(300_400, 299_600), [{ kind: 'soon' }])
  assert.deepEqual(hatchCuesBetween(299_600, 298_600), [])
  assert.deepEqual(hatchCuesBetween(60_400, 59_600), [{ kind: 'imminent' }])
  assert.deepEqual(hatchCuesBetween(59_600, 58_600), [])
})

test('a tab coming back from the background hears one chime, not a pile-up', () => {
  // Skipped straight from calm to inside the final minute.
  assert.deepEqual(hatchCuesBetween(400_000, 45_000), [{ kind: 'imminent' }])
})

test('each final second ticks once, and a big skip ticks only the lowest second', () => {
  assert.deepEqual(hatchCuesBetween(10_400, 9_600), [{ kind: 'tick', second: 10 }])
  assert.deepEqual(hatchCuesBetween(3_100, 2_900), [{ kind: 'tick', second: 3 }])
  assert.deepEqual(hatchCuesBetween(2_900, 2_100), [])
  assert.deepEqual(hatchCuesBetween(7_500, 4_500), [{ kind: 'tick', second: 5 }])
})

test('the hatch swallows every other cue', () => {
  assert.deepEqual(hatchCuesBetween(2_500, -200), [{ kind: 'hatch' }])
  assert.deepEqual(hatchCuesBetween(400_000, -200), [{ kind: 'hatch' }])
  assert.deepEqual(hatchCuesBetween(-200, -1_200), [], 'once hatched, stays quiet')
})

test('time never runs backwards into a cue', () => {
  assert.deepEqual(hatchCuesBetween(5_000, 5_000), [])
  assert.deepEqual(hatchCuesBetween(5_000, 9_000), [])
})

test('the final countdown schedule lands each second on the exact instant', () => {
  const hatchAt = 1_000_000
  const all = finalCountdownSchedule(hatchAt, hatchAt - 15_000)
  assert.equal(all.length, 10)
  assert.deepEqual(all[0], { second: 10, atMs: hatchAt - 10_000 })
  assert.deepEqual(all[9], { second: 1, atMs: hatchAt - 1_000 })

  // Joining late only schedules what is still ahead.
  const late = finalCountdownSchedule(hatchAt, hatchAt - 3_500)
  assert.deepEqual(late.map((entry) => entry.second), [3, 2, 1])
  assert.deepEqual(finalCountdownSchedule(hatchAt, hatchAt + 5), [])
})

test('the time ball falls linearly across the last ten seconds and stops on the shell', () => {
  assert.equal(timeBallProgress(20_000), 0)
  assert.equal(timeBallProgress(10_000), 0)
  assert.equal(timeBallProgress(5_000), 0.5)
  assert.equal(timeBallProgress(0), 1)
  assert.equal(timeBallProgress(-3_000), 1)
})

test('the ceremony runs crack → rise → hero → settle → done', () => {
  assert.equal(ceremonyPhaseAt(0), 'crack')
  assert.equal(ceremonyPhaseAt(ceremonyPhaseMs.crack - 1), 'crack')
  assert.equal(ceremonyPhaseAt(ceremonyPhaseMs.crack), 'rise')
  const heroStart = ceremonyPhaseMs.crack + ceremonyPhaseMs.rise
  assert.equal(ceremonyPhaseAt(heroStart), 'hero')
  const settleStart = heroStart + ceremonyPhaseMs.hero
  assert.equal(ceremonyPhaseAt(settleStart), 'settle')
  assert.equal(ceremonyPhaseAt(ceremonyTotalMs - 1), 'settle')
  assert.equal(ceremonyPhaseAt(ceremonyTotalMs), 'done')
  assert.ok(ceremonyTotalMs >= 8_000 && ceremonyTotalMs <= 10_000, 'a hatch should feel like an event, not a loading spinner')
})

test('the director can sleep until the next phase boundary', () => {
  assert.equal(msUntilNextCeremonyPhase(0), ceremonyPhaseMs.crack)
  assert.equal(msUntilNextCeremonyPhase(ceremonyPhaseMs.crack + 100), ceremonyPhaseMs.rise - 100)
  assert.equal(msUntilNextCeremonyPhase(ceremonyTotalMs + 50), 0)
})

test('the newborn flies from the egg to centre stage and grows, but never outgrows a short tank', () => {
  const tall = heroFlight({ width: 1000, height: 700 }, { width: 70, height: 84 })
  assert.ok(tall.dx < 0, 'the egg sits right of centre, so the hero flies left')
  assert.ok(tall.dy < 0, 'the egg sits low, so the hero flies up')
  assert.equal(tall.scale, 3.2)
  // Egg top sits at 700 - 105 - 84 = 511px; the ball starts 28px inside the top edge.
  assert.equal(tall.dropPx, 511 - 28)

  const short = heroFlight({ width: 900, height: 300 }, { width: 50, height: 62 })
  assert.ok(short.scale < 1.7, `a 300px tank should cap the hero, got ${short.scale}`)
  assert.ok(short.scale >= 1.6)
})
