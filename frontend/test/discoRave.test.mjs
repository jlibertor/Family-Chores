import assert from 'node:assert/strict'
import test from 'node:test'

import {
  danceDelayMs,
  danceFloorSpots,
  discoBallArriveMs,
  discoBallIdleMs,
  discoBallRetractMs,
  idleRaveState,
  isDiscoBallVisible,
  isRaveActive,
  msUntilNextRaveChange,
  raveChargeLevel,
  raveDurationMs,
  raveFeedMemoryMs,
  raveTapsToStart,
  reduceRave,
  shouldOfferDiscoBall,
  spinTimesMs,
} from '../src/components/aquarium/discoRave.ts'

const moods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']

test('only a happy tank that was just fed earns a disco ball', () => {
  const now = 1_000_000
  for (const mood of moods) {
    const offered = shouldOfferDiscoBall({ mood, lastFeedEndedAt: now - 5_000, now, phase: 'hidden' })
    assert.equal(offered, mood === 'happy', mood)
  }
  assert.equal(shouldOfferDiscoBall({ mood: 'happy', lastFeedEndedAt: null, now, phase: 'hidden' }), false, 'no feed, no ball')
  assert.equal(shouldOfferDiscoBall({ mood: 'happy', lastFeedEndedAt: now - raveFeedMemoryMs - 1, now, phase: 'hidden' }), false, 'a stale feed does not count')
  assert.equal(shouldOfferDiscoBall({ mood: 'happy', lastFeedEndedAt: now - 1_000, now, phase: 'idle' }), false, 'one ball at a time')
})

test('the mood can flip to happy AFTER the feed and still count', () => {
  // Fed at t, poll reports happy 28 s later.
  const fed = 500_000
  assert.equal(shouldOfferDiscoBall({ mood: 'happy', lastFeedEndedAt: fed, now: fed + 28_000, phase: 'hidden' }), true)
})

test('the ball drops dark, spins on the first tap, lights up one notch per tap, and the fifth tap starts the rave', () => {
  let s = reduceRave(idleRaveState, { kind: 'offer' }, 0)
  assert.equal(s.phase, 'arriving')
  s = reduceRave(s, { kind: 'tap' }, 100)
  assert.equal(s.phase, 'arriving', 'taps during the drop are ignored')
  s = reduceRave(s, { kind: 'tick' }, discoBallArriveMs)
  assert.equal(s.phase, 'idle')
  assert.equal(raveChargeLevel(s.taps), 0)

  for (let tap = 1; tap < raveTapsToStart; tap += 1) {
    s = reduceRave(s, { kind: 'tap' }, 2_000 + tap * 400)
    assert.equal(s.phase, 'charging', `tap ${tap}`)
    assert.equal(s.taps, tap)
    assert.equal(raveChargeLevel(s.taps), tap / raveTapsToStart)
  }
  s = reduceRave(s, { kind: 'tap' }, 5_000)
  assert.equal(s.phase, 'raving')
  assert.equal(s.raveId, 1)
  assert.equal(raveChargeLevel(s.taps), 1)
  assert.ok(isRaveActive(s))
})

test('the rave lasts twenty seconds, then retracts, then everything is back to normal', () => {
  let s = { phase: 'raving', taps: 5, since: 10_000, raveId: 3 }
  assert.equal(raveDurationMs, 20_000)
  s = reduceRave(s, { kind: 'tick' }, 10_000 + raveDurationMs - 1)
  assert.equal(s.phase, 'raving')
  s = reduceRave(s, { kind: 'tap' }, 10_000 + 5_000)
  assert.equal(s.phase, 'raving', 'taps during the rave do nothing')
  s = reduceRave(s, { kind: 'tick' }, 10_000 + raveDurationMs)
  assert.equal(s.phase, 'retracting')
  assert.ok(isDiscoBallVisible(s), 'the ball is still on screen while it lifts')
  s = reduceRave(s, { kind: 'tick' }, s.since + discoBallRetractMs)
  assert.equal(s.phase, 'hidden')
  assert.equal(s.raveId, 3, 'the counter survives so the next rave re-keys')
  assert.ok(!isDiscoBallVisible(s))
})

test('an ignored ball gives up on its own', () => {
  let s = reduceRave(idleRaveState, { kind: 'offer' }, 0)
  s = reduceRave(s, { kind: 'tick' }, discoBallArriveMs)
  s = reduceRave(s, { kind: 'tick' }, discoBallArriveMs + discoBallIdleMs)
  assert.equal(s.phase, 'retracting')
  // Half-charged, then abandoned: more patient, but still leaves.
  let c = reduceRave({ ...idleRaveState, phase: 'idle', since: 0 }, { kind: 'tap' }, 1_000)
  assert.equal(c.phase, 'charging')
  c = reduceRave(c, { kind: 'tick' }, 1_000 + discoBallIdleMs)
  assert.equal(c.phase, 'charging')
  c = reduceRave(c, { kind: 'tick' }, 1_000 + discoBallIdleMs * 2)
  assert.equal(c.phase, 'retracting')
})

test('dismiss lifts the ball from any live phase, and offer is ignored unless hidden', () => {
  const raving = { phase: 'raving', taps: 5, since: 0, raveId: 1 }
  assert.equal(reduceRave(raving, { kind: 'dismiss' }, 100).phase, 'retracting')
  assert.equal(reduceRave(raving, { kind: 'offer' }, 100).phase, 'raving')
  assert.equal(reduceRave(idleRaveState, { kind: 'dismiss' }, 100).phase, 'hidden')
})

test('the view can sleep until the next scheduled change', () => {
  assert.equal(msUntilNextRaveChange({ phase: 'raving', taps: 5, since: 0, raveId: 1 }, 4_000), raveDurationMs - 4_000)
  assert.equal(msUntilNextRaveChange({ phase: 'arriving', taps: 0, since: 0, raveId: 0 }, 0), discoBallArriveMs)
  assert.equal(msUntilNextRaveChange(idleRaveState, 0), null)
})

test('the dance floor spreads every fish across the visible glass, in two rows, in the water', () => {
  const spots = danceFloorSpots(9, 1000, 600, 86)
  assert.equal(spots.length, 9)
  for (const spot of spots) {
    assert.ok(spot.x >= 86 * 0.7 && spot.x <= 1000 - 86 * 0.7, `x ${spot.x} on the visible glass`)
    assert.ok(spot.y > 600 * 0.3 && spot.y < 600 * 0.7, `y ${spot.y} mid-water`)
  }
  const rows = new Set(spots.map((s) => s.y))
  assert.equal(rows.size, 2)
  assert.ok(spots[0].x < spots[8].x, 'left to right')
  assert.deepEqual(danceFloorSpots(0, 1000, 600, 86), [])
  assert.ok(Math.abs(danceFloorSpots(1, 1000, 600, 86)[0].x - 500) < 0.001, 'a lone dancer takes centre')
})

test('nobody bops in lockstep and nobody spins at the same moment as their neighbour', () => {
  const beat = 60_000 / 128
  const delays = [1, 2, 3, 4, 5, 6, 7, 8].map(danceDelayMs)
  assert.ok(delays.every((d) => d >= 0 && d < beat))
  assert.ok(new Set(delays).size >= 6, 'delays are spread')
  for (const id of [1, 5, 12, 14]) {
    const spins = spinTimesMs(id)
    assert.ok(spins.length >= 1 && spins.length <= 2)
    assert.ok(spins.every((t) => t >= 3_000 && t < raveDurationMs - 1_500), 'spins land inside the rave, after the lights are down')
  }
  assert.notDeepEqual(spinTimesMs(1), spinTimesMs(2))
})
