import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createMermaidVisit,
  getMermaidEscortTarget,
  getMermaidPosition,
  getMermaidScheduleProfile,
  getMermaidSize,
  mermaidLaneMax,
  mermaidLaneMin,
  mermaidMaxWaves,
  mermaidVisitDurationMaxMs,
  mermaidVisitDurationMinMs,
  mermaidWavePauseMs,
  registerMermaidWave,
} from '../src/components/aquarium/mermaidVisitor.ts'

function sequenceRandom(values) {
  let index = 0
  return () => {
    const value = values[index % values.length]
    index += 1
    return value
  }
}

test('the mermaid visits at every mood, every 135–180 minutes (tripled 2026-09-23)', () => {
  const minute = 60_000
  for (const mood of ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']) {
    const profile = getMermaidScheduleProfile(mood)
    assert.equal(profile.firstDelayMinMs, 15 * minute, `${mood} first visit no sooner than 15 min`)
    assert.equal(profile.firstDelayMaxMs, 30 * minute, `${mood} first visit within 30 min`)
    assert.equal(profile.repeatDelayMinMs, 135 * minute, `${mood} repeats every 135–180 min`)
    assert.equal(profile.repeatDelayMaxMs, 180 * minute, `${mood} repeats every 135–180 min`)
  }
})

test('createMermaidVisit stays inside the documented ranges', () => {
  for (const seed of [0, 0.25, 0.5, 0.75, 0.999]) {
    const visit = createMermaidVisit(10_000, sequenceRandom([seed]))
    assert.ok(visit.durationMs >= mermaidVisitDurationMinMs)
    assert.ok(visit.durationMs <= mermaidVisitDurationMaxMs)
    assert.ok(visit.laneY >= mermaidLaneMin)
    assert.ok(visit.laneY <= mermaidLaneMax)
    assert.ok(visit.direction === 1 || visit.direction === -1)
    assert.equal(visit.pausedMsTotal, 0)
    assert.equal(visit.waveCount, 0)
  }
  assert.equal(createMermaidVisit(0, sequenceRandom([0.1])).direction, 1)
  assert.equal(createMermaidVisit(0, sequenceRandom([0.9])).direction, -1)
})

test('she is hidden before the visit starts and after it ends', () => {
  const visit = createMermaidVisit(1_000, sequenceRandom([0.5]))
  assert.equal(getMermaidPosition(visit, 800, 500, 500).visible, false)
  assert.equal(getMermaidPosition(visit, 800, 500, 1_000 + visit.durationMs).visible, false)
  assert.equal(getMermaidPosition(null, 800, 500, 2_000).visible, false)
  assert.equal(getMermaidPosition(visit, 0, 0, 2_000).visible, false)
  assert.equal(getMermaidPosition(visit, 800, 500, 1_000 + visit.durationMs / 2).visible, true)
})

test('she crosses in her chosen direction, easing in from offscreen', () => {
  const rightward = { ...createMermaidVisit(0, sequenceRandom([0.5])), direction: 1 }
  const early = getMermaidPosition(rightward, 800, 500, 200)
  const mid = getMermaidPosition(rightward, 800, 500, rightward.durationMs / 2)
  const late = getMermaidPosition(rightward, 800, 500, rightward.durationMs - 200)
  assert.ok(early.x < 0, 'starts offscreen left')
  assert.ok(early.x < mid.x && mid.x < late.x, 'moves left to right')
  assert.ok(late.x > 800, 'exits offscreen right')
  assert.equal(mid.facing, 1)

  const leftward = { ...rightward, direction: -1 }
  const leftEarly = getMermaidPosition(leftward, 800, 500, 200)
  const leftLate = getMermaidPosition(leftward, 800, 500, leftward.durationMs - 200)
  assert.ok(leftEarly.x > 800, 'starts offscreen right')
  assert.ok(leftLate.x < 0, 'exits offscreen left')
  assert.equal(leftEarly.facing, -1)
})

test('she swims inside her lane with only a gentle bob', () => {
  const visit = { ...createMermaidVisit(0, sequenceRandom([0.5])), laneY: 0.4 }
  for (let time = 500; time < visit.durationMs; time += 900) {
    const position = getMermaidPosition(visit, 800, 500, time)
    assert.ok(Math.abs(position.y - 0.4 * 500) <= 500 * 0.028 + 0.001)
  }
})

test('a wave freezes her in place, then she resumes and the visit runs longer', () => {
  const visit = { ...createMermaidVisit(0, sequenceRandom([0.5])), direction: 1 }
  const waveAt = visit.durationMs / 2
  const before = getMermaidPosition(visit, 800, 500, waveAt)
  const waving = registerMermaidWave(visit, waveAt)

  assert.equal(waving.waveCount, 1)
  assert.equal(waving.pausedMsTotal, mermaidWavePauseMs)

  const duringStart = getMermaidPosition(waving, 800, 500, waveAt)
  const duringEnd = getMermaidPosition(waving, 800, 500, waveAt + mermaidWavePauseMs - 1)
  assert.ok(Math.abs(duringStart.x - before.x) < 0.001, 'no jump when the wave starts')
  assert.ok(Math.abs(duringEnd.x - before.x) < 0.001, 'x frozen through the wave')
  assert.equal(duringStart.waving, true)
  assert.equal(duringEnd.waving, true)

  const after = getMermaidPosition(waving, 800, 500, waveAt + mermaidWavePauseMs + 400)
  assert.equal(after.waving, false)
  assert.ok(after.x > before.x, 'resumes travelling after the wave')

  const plainEnd = visit.durationMs
  assert.equal(getMermaidPosition(waving, 800, 500, plainEnd + mermaidWavePauseMs - 10).visible, true, 'wave extends the visit')
  assert.equal(getMermaidPosition(waving, 800, 500, plainEnd + mermaidWavePauseMs + 10).visible, false)
})

test('taps during a wave and past the wave budget are ignored', () => {
  const visit = createMermaidVisit(0, sequenceRandom([0.5]))
  const first = registerMermaidWave(visit, 2_000)
  assert.equal(registerMermaidWave(first, 2_400), first, 'mid-wave tap is a no-op')

  let waved = visit
  let clock = 1_000
  for (let i = 0; i < mermaidMaxWaves + 3; i += 1) {
    waved = registerMermaidWave(waved, clock)
    clock += mermaidWavePauseMs + 500
  }
  assert.equal(waved.waveCount, mermaidMaxWaves)
  assert.equal(waved.pausedMsTotal, mermaidMaxWaves * mermaidWavePauseMs)
})

test('the escort trails behind her direction of travel', () => {
  const position = { x: 400, y: 200, facing: 1 }
  for (let index = 0; index < 6; index += 1) {
    const target = getMermaidEscortTarget(position, index, 100, 5_000)
    assert.ok(target.x < position.x - 100 * 0.5, `fish ${index} sits behind a rightward mermaid`)
  }
  const mirrored = getMermaidEscortTarget({ ...position, facing: -1 }, 0, 100, 5_000)
  assert.ok(mirrored.x > position.x + 100 * 0.5, 'escort flips with her facing')
})

test('mermaid size scales with the tank but stays clamped', () => {
  assert.equal(getMermaidSize(400), 128)
  assert.equal(getMermaidSize(1_000), Math.round(1_000 * 0.155))
  assert.equal(getMermaidSize(3_000), 196)
})
