import assert from 'node:assert/strict'
import test from 'node:test'

import {
  bedSpot,
  getNightPhase,
  homeLocation,
  isNightImmune,
  nightWindowsAround,
  sleepLevel,
  sunEventsForCycle,
  solarCycleAt,
  windDownMs,
} from '../src/components/aquarium/nightMode.ts'

// Torrance, 2026-09-23 (equinox-ish): sunrise ~06:48 PDT, sunset ~18:54 PDT.
const pdt = (h, m = 0, day = 23) => Date.UTC(2026, 8, day, h + 7, m)

test('sunrise and sunset for Torrance land within a few minutes of the almanac', () => {
  const ev = sunEventsForCycle(solarCycleAt(pdt(12)), homeLocation)
  assert.ok(Math.abs(ev.sunrise - pdt(6, 48)) < 6 * 60_000, new Date(ev.sunrise).toISOString())
  assert.ok(Math.abs(ev.sunset - pdt(18, 54)) < 6 * 60_000, new Date(ev.sunset).toISOString())
})

test('phases across one night', () => {
  assert.equal(getNightPhase(pdt(14)), 'day')
  assert.equal(getNightPhase(pdt(20, 30)), 'day', 'only 1.6h after sunset')
  assert.equal(getNightPhase(pdt(21, 5)), 'drowsy', '2h+ after sunset')
  assert.equal(getNightPhase(pdt(22, 30)), 'drowsy')
  assert.equal(getNightPhase(pdt(23, 5)), 'asleep', '4h+ after sunset')
  assert.equal(getNightPhase(pdt(3, 0, 24)), 'asleep', 'after midnight')
  assert.equal(getNightPhase(pdt(7, 0, 24)), 'drowsy', 'just after sunrise, waking up')
  assert.equal(getNightPhase(pdt(7, 30, 24)), 'day', '30m after sunrise')
})

test('winter nights start earlier', () => {
  // 2026-12-21: sunset ~16:48 PST -> night ~18:48, sleep ~20:48
  const pst = (h, m = 0) => Date.UTC(2026, 11, 21, h + 8, m)
  assert.equal(getNightPhase(pst(18, 30)), 'day')
  assert.equal(getNightPhase(pst(19, 0)), 'drowsy')
  assert.equal(getNightPhase(pst(21, 0)), 'asleep')
  assert.ok(nightWindowsAround(pst(21)).length >= 1)
})

test('a tap wakes a fish, then it winds down and sleeps again', () => {
  const now = 1_000_000
  assert.equal(sleepLevel('asleep', now, 0), 'asleep')
  assert.equal(sleepLevel('asleep', now, now + 40_000), 'awake')
  assert.equal(sleepLevel('asleep', now + 45_000, now + 40_000), 'drowsy')
  assert.equal(sleepLevel('asleep', now + 40_000 + windDownMs + 1, now + 40_000), 'asleep')
  assert.equal(sleepLevel('drowsy', now + 40_000 + windDownMs + 1, now + 40_000), 'drowsy')
  assert.equal(sleepLevel('day', now, 0), 'awake')
})

test('floor crawlers are immune; swimmers are not', () => {
  for (const s of ['clam', 'crab', 'lobster', 'pleco']) assert.ok(isNightImmune(s))
  for (const s of ['clownfish', 'benny-fish', 'danio', 'happy-jellyfish', 'seahorse']) assert.ok(!isNightImmune(s))
})

test('every fish gets a stable bed inside the glass and above the sand', () => {
  for (let id = 1; id < 60; id += 1) {
    const a = bedSpot(id, 932, 600, 86)
    assert.deepEqual(a, bedSpot(id, 932, 600, 86))
    assert.ok(a.x >= 60 && a.x <= 932 - 60)
    assert.ok(a.y >= 600 * 0.46 - 0.01 && a.y <= 600 * 0.8)
  }
})
