import assert from 'node:assert/strict'
import test from 'node:test'

import {
  alignDelayToTankSurpriseSlot,
  delayToNextTankSurpriseSlot,
  pickTankSurpriseDelay,
  pickTankSurpriseKind,
  tankSurpriseCopy,
  tankSurpriseKindByMood,
  tankSurpriseSchedule,
  tankSurpriseSlotMs,
} from '../src/components/aquarium/tankSurprise.ts'

const minuteMs = 60_000
// 2026-08-17 18:03:20 local (UTC-7) — an off-slot moment.
const now = Date.UTC(2026, 7, 18, 1, 3, 20)

test('the mystery chest keeps the 45–135 minute gap (tripled 2026-09-23)', () => {
  assert.equal(tankSurpriseSchedule.gapMinMinutes, 45)
  assert.equal(tankSurpriseSchedule.gapMaxMinutes, 135)
  assert.equal(tankSurpriseSchedule.firstMinMinutes, 25)
  assert.equal(tankSurpriseSchedule.firstMaxMinutes, 45)
  assert.equal(tankSurpriseSlotMs, 10 * minuteMs)
})

test('a chest always lands on a :00/:10/:20/... wall-clock slot', () => {
  for (const delayMinutes of [0, 1, 7, 15, 30, 44.5, 90]) {
    const delay = alignDelayToTankSurpriseSlot(now, delayMinutes * minuteMs)
    const fireAt = now + delay
    assert.equal(fireAt % tankSurpriseSlotMs, 0, `delay ${delayMinutes}m fired off-slot`)
    assert.ok(delay > 0, 'delay must be in the future')
    assert.ok(delay >= delayMinutes * minuteMs, 'aligning never fires early')
    assert.ok(delay < delayMinutes * minuteMs + tankSurpriseSlotMs, 'aligning waits at most one slot')
  }
})

test('a chest that would land exactly on a slot stays on it', () => {
  const onSlot = Math.ceil(now / tankSurpriseSlotMs) * tankSurpriseSlotMs
  assert.equal(alignDelayToTankSurpriseSlot(onSlot, 30 * minuteMs), 30 * minuteMs)
})

test('a blocked chest retries at the next slot boundary, not a few seconds later', () => {
  const delay = delayToNextTankSurpriseSlot(now)
  assert.equal((now + delay) % tankSurpriseSlotMs, 0)
  assert.ok(delay > 0 && delay <= tankSurpriseSlotMs)
  const onSlot = Math.ceil(now / tankSurpriseSlotMs) * tankSurpriseSlotMs
  assert.equal(delayToNextTankSurpriseSlot(onSlot), tankSurpriseSlotMs)
})

test('picked delays respect the first-visit and repeat ranges and snap to slots', () => {
  for (const random of [0, 0.37, 0.999]) {
    const first = pickTankSurpriseDelay(now, true, () => random)
    const repeat = pickTankSurpriseDelay(now, false, () => random)
    assert.equal((now + first) % tankSurpriseSlotMs, 0)
    assert.equal((now + repeat) % tankSurpriseSlotMs, 0)
    assert.ok(first >= 25 * minuteMs && first < 55 * minuteMs)
    assert.ok(repeat >= 45 * minuteMs && repeat < 145 * minuteMs)
  }
})

test('the chest has three tiers: pearl when well fed, a doubloon on a middling day, the boot only when the tank is miserable', () => {
  assert.equal(pickTankSurpriseKind('happy'), 'disco-pearl')
  assert.equal(pickTankSurpriseKind('content'), 'disco-pearl')
  assert.equal(pickTankSurpriseKind('peckish'), 'gold-coin')
  assert.equal(pickTankSurpriseKind('hungry'), 'gold-coin')
  assert.equal(pickTankSurpriseKind('very_hungry'), 'old-boot')
  assert.equal(pickTankSurpriseKind('sad'), 'old-boot')
  // An unknown mood (a future server value) falls back to the boot, never a crash.
  assert.equal(pickTankSurpriseKind('bewildered'), 'old-boot')
  for (const kind of Object.values(tankSurpriseKindByMood)) {
    assert.ok(tankSurpriseCopy[kind], `every prize has a notice (${kind})`)
  }
})
