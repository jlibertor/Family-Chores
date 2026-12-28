import assert from 'node:assert/strict'
import test from 'node:test'

import {
  congaDurationMaxMs,
  congaDurationMinMs,
  congaFollowLagMs,
  congaTrailMaxSamples,
  getCongaFollowerTarget,
  getCongaLeaderTarget,
  getCongaProfile,
  getCongaScheduleProfile,
  isCongaActive,
  pushCongaTrailSample,
  startCongaLine,
} from '../src/components/aquarium/congaLine.ts'

function sequenceRandom(values) {
  let index = 0
  return () => {
    const value = values[index % values.length]
    index += 1
    return value
  }
}

const school = [
  { id: 1, species_id: 'clownfish' },
  { id: 2, species_id: 'benny-fish' },
  { id: 3, species_id: 'angelfish' },
  { id: 4, species_id: 'crab' },
  { id: 5, species_id: 'clam' },
  { id: 6, species_id: 'pufferfish' },
]

const allMoods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']

test('every mood congas; hungrier tanks just get a thinner line', () => {
  for (const mood of allMoods) {
    const profile = getCongaProfile(mood)
    assert.ok(profile.participation > 0 && profile.participation <= 1, `${mood} participates`)
  }
  assert.equal(getCongaProfile('happy').participation, 1)
  assert.ok(getCongaProfile('content').participation < 1)
  assert.ok(getCongaProfile('hungry').participation < getCongaProfile('content').participation)
  assert.ok(getCongaProfile('sad').participation <= getCongaProfile('hungry').participation)
  // random 0.4 < 0.5 sad participation, so followers still join a sad conga
  const sadLine = startCongaLine(school, 'sad', 1_000, sequenceRandom([0.4]))
  assert.notEqual(sadLine, null, 'sad tanks still conga')
  assert.equal(sadLine.order[0], 2, 'Benny still leads')
})

test('the schedule is the same at every mood: every 90–135 min (tripled 2026-09-23)', () => {
  const minute = 60_000
  for (const mood of allMoods) {
    const schedule = getCongaScheduleProfile(mood)
    assert.equal(schedule.firstDelayMinMs, 10 * minute, `${mood} first party no sooner than 10 min`)
    assert.equal(schedule.firstDelayMaxMs, 25 * minute, `${mood} first party within 25 min`)
    assert.equal(schedule.repeatDelayMinMs, 90 * minute, `${mood} repeats every 90–135 min`)
    assert.equal(schedule.repeatDelayMaxMs, 135 * minute, `${mood} repeats every 90–135 min`)
  }
})

test('a happy tank puts the whole school in line behind Benny', () => {
  const line = startCongaLine(school, 'happy', 1_000, sequenceRandom([0.5]))
  assert.notEqual(line, null)
  assert.equal(line.order[0], 2, 'Benny leads when present')
  assert.deepEqual([...line.order].sort((a, b) => a - b), [1, 2, 3, 6], 'bottom dwellers sit it out')
  assert.ok(line.durationMs >= congaDurationMinMs && line.durationMs <= congaDurationMaxMs)
})

test('without Benny the leader is picked deterministically from the random roll', () => {
  const noBenny = school.filter((creature) => creature.species_id !== 'benny-fish')
  const line = startCongaLine(noBenny, 'happy', 1_000, sequenceRandom([0]))
  assert.equal(line.order[0], 1, 'roll of 0 picks the first eligible fish')
  const lastLine = startCongaLine(noBenny, 'happy', 1_000, sequenceRandom([0.999]))
  assert.equal(lastLine.order[0], 6, 'roll near 1 picks the last eligible fish')
})

test('a content tank only gets partial participation', () => {
  // Rolls consumed: one per non-leader fish (Benny leads without a roll),
  // then one for the duration. 0.5 < 0.6 joins, 0.9 sits out.
  const line = startCongaLine(school, 'content', 1_000, sequenceRandom([0.5, 0.9, 0.5, 0.5]))
  assert.notEqual(line, null)
  assert.equal(line.order[0], 2)
  assert.equal(line.order.length, 3, 'one fish skipped the party')

  const nobodyJoined = startCongaLine(school, 'content', 1_000, sequenceRandom([0.99]))
  assert.equal(nobodyJoined, null, 'no followers means no conga')
})

test('a nearly-empty tank cannot form a line', () => {
  assert.equal(startCongaLine([{ id: 1, species_id: 'clownfish' }], 'happy', 0, sequenceRandom([0.5])), null)
  assert.equal(
    startCongaLine(
      [{ id: 1, species_id: 'crab' }, { id: 2, species_id: 'clam' }, { id: 3, species_id: 'clownfish' }],
      'happy',
      0,
      sequenceRandom([0.5]),
    ),
    null,
  )
})

test('isCongaActive tracks the duration window', () => {
  const line = startCongaLine(school, 'happy', 10_000, sequenceRandom([0.5]))
  assert.equal(isCongaActive(line, 9_999), false)
  assert.equal(isCongaActive(line, 10_000), true)
  assert.equal(isCongaActive(line, 10_000 + line.durationMs - 1), true)
  assert.equal(isCongaActive(line, 10_000 + line.durationMs), false)
  assert.equal(isCongaActive(null, 10_000), false)
})

test('the leader path loops inside the tank walls', () => {
  const width = 800
  const height = 500
  const spriteSize = 100
  for (let elapsed = 0; elapsed < 30_000; elapsed += 250) {
    const target = getCongaLeaderTarget(width, height, spriteSize, elapsed)
    assert.ok(target.x >= spriteSize * 0.9 - 0.001 && target.x <= width - spriteSize * 0.9 + 0.001)
    assert.ok(target.y >= spriteSize - 0.001 && target.y <= height - spriteSize * 1.5 + 0.001)
  }
})

test('followers chase progressively older breadcrumbs', () => {
  const trail = []
  for (let t = 0; t <= 5_000; t += 50) {
    pushCongaTrailSample(trail, t / 10, 100, t)
  }

  const now = 5_000
  const first = getCongaFollowerTarget(trail, 0, now)
  const second = getCongaFollowerTarget(trail, 1, now)
  const third = getCongaFollowerTarget(trail, 2, now)
  assert.ok(first.t <= now - congaFollowLagMs)
  assert.ok(second.t < first.t, 'second follower lags the first')
  assert.ok(third.t < second.t, 'third follower lags the second')
  assert.ok(first.x > second.x && second.x > third.x, 'the snake stretches back along the path')
})

test('a young trail gathers followers at its start instead of losing them', () => {
  assert.equal(getCongaFollowerTarget([], 0, 1_000), null)
  const trail = []
  pushCongaTrailSample(trail, 42, 24, 990)
  const target = getCongaFollowerTarget(trail, 3, 1_000)
  assert.equal(target.x, 42, 'falls back to the oldest sample')
})

test('the trail buffer stays bounded', () => {
  const trail = []
  for (let t = 0; t < congaTrailMaxSamples * 3; t += 1) {
    pushCongaTrailSample(trail, t, t, t)
  }
  assert.equal(trail.length, congaTrailMaxSamples)
  assert.equal(trail[trail.length - 1].t, congaTrailMaxSamples * 3 - 1, 'newest samples survive')
})
