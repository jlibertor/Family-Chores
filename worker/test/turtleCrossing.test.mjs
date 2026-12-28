import assert from 'node:assert/strict'
import test from 'node:test'

import { advanceTurtle, catchPearl, crossingHoursByMood, napMs, overrideTurtle, turtleEtaHours } from '../src/turtleCrossing.ts'

const hour = 3_600_000
const fresh = (now) => ({ phase: 'away', progress: 0, progressAt: null, phaseSince: now, nextStartAt: now, pearlWaiting: false, crossings: 0 })

test('an away turtle starts crossing once nextStartAt passes', () => {
  const t0 = 1_000_000
  const waiting = advanceTurtle({ ...fresh(t0), nextStartAt: t0 + hour }, 'happy', t0)
  assert.equal(waiting.changed, false)
  assert.equal(waiting.state.phase, 'away')
  const started = advanceTurtle({ ...fresh(t0), nextStartAt: t0 + hour }, 'happy', t0 + hour)
  assert.equal(started.event, 'started')
  assert.equal(started.state.phase, 'crossing')
  assert.equal(started.state.progress, 0)
})

test('a happy tank crosses in two days, a sad one in three', () => {
  for (const [mood, hours] of Object.entries(crossingHoursByMood)) {
    let state = advanceTurtle(fresh(0), mood, 0).state
    let now = 0
    while (state.phase === 'crossing') {
      now += hour
      state = advanceTurtle(state, mood, now).state
    }
    assert.equal(state.phase, 'arrived', mood)
    assert.equal(now, hours * hour, mood)
    assert.equal(state.pearlWaiting, true)
    assert.equal(state.crossings, 1)
  }
})

test('progress is not written more than every ten minutes', () => {
  const state = advanceTurtle(fresh(0), 'happy', 0).state
  assert.equal(advanceTurtle(state, 'happy', 5 * 60_000).changed, false)
  assert.equal(advanceTurtle(state, 'happy', 11 * 60_000).changed, true)
})

test('a week with the tank closed credits at most six hours of walking', () => {
  const state = advanceTurtle(fresh(0), 'happy', 0).state
  const later = advanceTurtle(state, 'happy', 7 * 24 * hour).state
  assert.ok(Math.abs(later.progress - 6 / 48) < 1e-9)
})

test('after the nap he leaves and the next crossing is two to four days out', () => {
  const arrived = { ...fresh(0), phase: 'arrived', progress: 1, phaseSince: 0, pearlWaiting: true, crossings: 1 }
  assert.equal(advanceTurtle(arrived, 'happy', napMs - 1).changed, false)
  const left = advanceTurtle(arrived, 'happy', napMs, () => 0.5)
  assert.equal(left.event, 'left')
  assert.equal(left.state.phase, 'away')
  assert.equal(left.state.nextStartAt, napMs + 3 * 24 * hour)
  // the pearl stays on the sand until somebody catches it
  assert.equal(left.state.pearlWaiting, true)
})

test('first tap catches the pearl, second finds nothing', () => {
  const arrived = { ...fresh(0), phase: 'arrived', progress: 1, pearlWaiting: true }
  const first = catchPearl(arrived)
  assert.equal(first.caught, true)
  assert.equal(catchPearl(first.state).caught, false)
})

test('eta tracks mood', () => {
  const half = { ...fresh(0), phase: 'crossing', progress: 0.5 }
  assert.equal(turtleEtaHours(half, 'happy'), 24)
  assert.equal(turtleEtaHours(half, 'sad'), 36)
  assert.equal(turtleEtaHours(fresh(0), 'sad'), null)
})

test('overrides', () => {
  const now = 5_000
  assert.equal(overrideTurtle(fresh(0), 'start', now).phase, 'crossing')
  const arrived = overrideTurtle(fresh(0), 'arrive', now)
  assert.equal(arrived.phase, 'arrived')
  assert.equal(arrived.pearlWaiting, true)
  assert.equal(overrideTurtle(arrived, 'leave', now).phase, 'away')
  assert.equal(overrideTurtle(arrived, 'reset', now).crossings, 0)
})
