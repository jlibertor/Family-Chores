import assert from 'node:assert/strict'
import test from 'node:test'

import {
  advancePleco,
  createPlecoState,
  getPlecoPose,
  parsePlecoState,
  pickPlecoSpot,
  plecoAttachMaxMs,
  plecoAttachMinMs,
  plecoBounds,
  plecoCreepGapMaxMs,
  plecoCreepMaxMs,
  plecoSwimMaxMs,
  plecoSwimMinMs,
} from '../src/components/aquarium/pleco.ts'

const minute = 60_000
const mid = () => 0.5

function seeded(seed) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

test('a new pleco swims to a first spot inside the bounds, for about 20 seconds', () => {
  const state = createPlecoState(1_000, mid, { x: 0.5, y: 0.5 })
  assert.equal(state.phase, 'swimming')
  assert.ok(state.until - state.since >= plecoSwimMinMs && state.until - state.since <= plecoSwimMaxMs)
  assert.ok(state.toX >= plecoBounds.minX && state.toX <= plecoBounds.maxX)
  assert.ok(state.toY >= plecoBounds.minY && state.toY <= plecoBounds.maxY)
})

test('spots are uniform across the glass — no centre affinity', () => {
  const random = seeded(7)
  let left = 0
  let centre = 0
  let right = 0
  for (let i = 0; i < 3000; i++) {
    const { x } = pickPlecoSpot(random)
    if (x < 0.36) left++
    else if (x < 0.64) centre++
    else right++
  }
  // Thirds of the usable width: each band should get roughly a third.
  for (const count of [left, centre, right]) assert.ok(count > 800 && count < 1200, `${left}/${centre}/${right}`)
})

test('after the swim he attaches at the destination and holds ~90 minutes', () => {
  const swim = createPlecoState(0, mid, { x: 0.2, y: 0.2 })
  assert.equal(advancePleco(swim, swim.until - 1, mid), swim)
  const attached = advancePleco(swim, swim.until, mid)
  assert.equal(attached.phase, 'attached')
  assert.equal(attached.x, swim.toX)
  assert.equal(attached.y, swim.toY)
  assert.ok(attached.until - attached.since >= plecoAttachMinMs && attached.until - attached.since <= plecoAttachMaxMs)
  // …then swims again from where he was.
  const next = advancePleco(attached, attached.until, mid)
  assert.equal(next.phase, 'swimming')
  assert.equal(next.fromX, attached.x)
})

test('while attached he creeps a short way up or down, then holds again', () => {
  const swim = createPlecoState(0, mid, { x: 0.5, y: 0.5 })
  let state = advancePleco(swim, swim.until, mid)
  const creeping = advancePleco(state, state.nextCreepAt, mid)
  assert.ok(creeping.phase === 'attached' && creeping.creep, 'creep started')
  const creep = creeping.creep
  assert.ok(creep.until - creep.since <= plecoCreepMaxMs)
  assert.ok(Math.abs(creep.toY - creep.fromY) > 0.02 && Math.abs(creep.toY - creep.fromY) < 0.12, 'a short way')
  const midway = getPlecoPose(creeping, (creep.since + creep.until) / 2)
  assert.ok(midway.creeping)
  assert.ok(Math.abs(midway.y - (creep.fromY + creep.toY) / 2) < 0.001)
  state = advancePleco(creeping, creep.until, mid)
  assert.ok(state.phase === 'attached' && state.creep === null)
  assert.equal(state.y, creep.toY)
  assert.ok(state.nextCreepAt > creep.until && state.nextCreepAt <= creep.until + plecoCreepGapMaxMs)
})

test('near the top he creeps down; near the sand he creeps up; never past the bounds', () => {
  const high = { phase: 'attached', x: 0.5, y: plecoBounds.minY, since: 0, until: 90 * minute, creep: null, nextCreepAt: 0 }
  const low = { phase: 'attached', x: 0.5, y: plecoBounds.maxY, since: 0, until: 90 * minute, creep: null, nextCreepAt: 0 }
  for (let i = 0; i < 20; i++) {
    const random = seeded(i)
    assert.equal(advancePleco(high, 0, random).creep.direction, 1)
    assert.equal(advancePleco(low, 0, random).creep.direction, -1)
    const c = advancePleco(low, 0, random).creep
    assert.ok(c.toY >= plecoBounds.minY && c.toY <= plecoBounds.maxY)
  }
})

test('the swim pose leans into the travel and arrives exactly at the spot', () => {
  const state = { phase: 'swimming', fromX: 0.2, fromY: 0.5, toX: 0.8, toY: 0.5, since: 0, until: 20_000 }
  const start = getPlecoPose(state, 0)
  const middle = getPlecoPose(state, 10_000)
  const end = getPlecoPose(state, 20_000)
  assert.ok(start.swimming && end.swimming)
  assert.ok(Math.abs(start.x - 0.2) < 1e-9 && Math.abs(end.x - 0.8) < 1e-9)
  assert.ok(middle.heading > 10, 'leans right on a rightward trip')
  assert.ok(Math.abs(middle.y - 0.5) > 0.02, 'arcs off the straight line')
  const back = getPlecoPose({ ...state, fromX: 0.8, toX: 0.2 }, 10_000)
  assert.ok(back.heading < -10)
})

test('a long absence settles him somewhere rather than replaying every cycle', () => {
  const swim = createPlecoState(0, mid, { x: 0.5, y: 0.5 })
  const attached = advancePleco(swim, swim.until, mid)
  const later = advancePleco(attached, attached.until + plecoAttachMaxMs + 10 * minute, seeded(3))
  assert.equal(later.phase, 'attached')
  assert.ok(later.since >= attached.until + plecoAttachMaxMs)
  assert.ok(later.until > later.since)
})

test('saved state round-trips and garbage is rejected', () => {
  const swim = createPlecoState(5, mid, { x: 0.3, y: 0.4 })
  assert.deepEqual(parsePlecoState(JSON.stringify(swim)), swim)
  const attached = advancePleco(swim, swim.until, mid)
  assert.deepEqual(parsePlecoState(JSON.stringify(attached)), attached)
  assert.equal(parsePlecoState(null), null)
  assert.equal(parsePlecoState('{"phase":"attached","x":"no"}'), null)
  assert.equal(parsePlecoState('nope'), null)
})
