import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createSchool,
  pickSchoolTarget,
  schoolInViewShare,
  schoolReach,
  schoolSlot,
  slotChaseSpeed,
  stepSchool,
} from '../src/components/aquarium/danioSchool.ts'

function seeded(seed = 1) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

const water = { width: 1_200, height: 700, spriteSize: 90, overhang: 0.5 }

test('a new school starts inside the glass', () => {
  for (let seed = 1; seed <= 20; seed += 1) {
    const school = createSchool(water, seeded(seed))
    assert.ok(school.x > 0 && school.x < water.width)
    assert.ok(school.y > 0 && school.y < water.height)
    assert.ok(school.speed > 0)
  }
})

test('most of the places it heads for are in view, the rest far enough out to hide the whole cluster', () => {
  const random = seeded(11)
  let inside = 0
  const tries = 4_000
  for (let index = 0; index < tries; index += 1) {
    const target = pickSchoolTarget(water, random)
    assert.ok(target.y >= water.spriteSize && target.y <= water.height - water.spriteSize)
    assert.ok(target.x >= -water.width * 0.5 && target.x <= water.width * 1.5)
    if (target.x >= 0 && target.x <= water.width) inside += 1
    else {
      const past = target.x < 0 ? -target.x : target.x - water.width
      assert.ok(past >= schoolReach(4, water.spriteSize) + water.spriteSize / 2, `only ${past} px out`)
    }
  }
  assert.ok(Math.abs(inside / tries - schoolInViewShare) < 0.04)
  assert.ok(pickSchoolTarget(water, seeded(2), true).x > 0)
})

test('the school travels to its target, idles a moment, then sets off for another', () => {
  const random = seeded(5)
  const school = createSchool(water, random)
  const firstTarget = { x: school.targetX, y: school.targetY }
  let now = 0
  let arrived = false
  for (; now < 120_000 && !arrived; now += 16) {
    stepSchool(school, 16, now, water, random)
    arrived = school.targetX !== firstTarget.x || school.targetY !== firstTarget.y
  }
  assert.ok(arrived, 'reached its first target')
  assert.ok(Math.hypot(school.x - firstTarget.x, school.y - firstTarget.y) < 6)
  // Idling: it does not move until the pause is over.
  const resting = { x: school.x, y: school.y }
  assert.ok(school.pauseUntil > now)
  stepSchool(school, 16, now, water, random)
  assert.deepEqual({ x: school.x, y: school.y }, resting)
  stepSchool(school, 16, school.pauseUntil + 1, water, random)
  assert.notDeepEqual({ x: school.x, y: school.y }, resting)
})

test('it faces the way it is going', () => {
  const school = { x: 600, y: 300, targetX: 100, targetY: 300, speed: 0.05, facing: 1, pauseUntil: 0 }
  stepSchool(school, 16, 0, water, seeded(1))
  assert.equal(school.facing, -1)
  school.targetX = 1_100
  stepSchool(school, 16, 16, water, seeded(1))
  assert.equal(school.facing, 1)
})

test('over a long while it is in view more than half the time, and it does leave', () => {
  const random = seeded(21)
  const school = createSchool(water, random)
  let seen = 0
  let frames = 0
  let left = 0
  let wasOut = false
  for (let now = 0; now < 40 * 60_000; now += 50) {
    stepSchool(school, 50, now, water, random)
    const out = school.x < -schoolReach(4, water.spriteSize) || school.x > water.width + schoolReach(4, water.spriteSize)
    if (out && !wasOut) left += 1
    wasOut = out
    if (!out) seen += 1
    frames += 1
  }
  assert.ok(seen / frames > 0.5, `in view ${(100 * seen / frames).toFixed(0)}%`)
  assert.ok(seen / frames < 0.95)
  assert.ok(left >= 5, `left ${left} times`)
})

test('a slower pace covers less ground', () => {
  const quick = { x: 0, y: 300, targetX: 1_000, targetY: 300, speed: 0.05, facing: 1, pauseUntil: 0 }
  const slow = { ...quick }
  stepSchool(quick, 100, 0, water, seeded(1))
  stepSchool(slow, 100, 0, water, seeded(1), { speed: 0.4 })
  assert.ok(Math.abs(quick.x - 5) < 1e-9)
  assert.ok(Math.abs(slow.x - 2) < 1e-9)
})

test('the slots are a tight cluster: apart from each other, close to the point', () => {
  const school = { x: 500, y: 300 }
  for (const now of [0, 700, 5_000, 61_234]) {
    const slots = [0, 1, 2, 3].map((index) => schoolSlot(school, index, 4, now, 90))
    assert.deepEqual(slots[0], { x: 500, y: 300 })
    for (const slot of slots) assert.ok(Math.hypot(slot.x - 500, slot.y - 300) <= schoolReach(4, 90) + 0.001)
    for (let a = 0; a < slots.length; a += 1) {
      for (let b = a + 1; b < slots.length; b += 1) {
        const apart = Math.hypot(slots[a].x - slots[b].x, slots[a].y - slots[b].y)
        assert.ok(apart > 90 * 0.3, `slots ${a} and ${b} are ${apart.toFixed(0)} px apart at ${now}`)
      }
    }
  }
  // The whole school fits in about two and a half fish-lengths.
  assert.ok(schoolReach(4, 90) * 2 < 90 * 2.6)
})

test('a danio alone is the school', () => {
  assert.deepEqual(schoolSlot({ x: 40, y: 50 }, 0, 1, 999, 90), { x: 40, y: 50 })
  assert.equal(schoolReach(1, 90), 0)
})

test('the slots breathe: they shift a little over time, never far', () => {
  const school = { x: 500, y: 300 }
  const early = schoolSlot(school, 2, 4, 0, 90)
  const later = schoolSlot(school, 2, 4, 1_400, 90)
  const moved = Math.hypot(early.x - later.x, early.y - later.y)
  assert.ok(moved > 0.5 && moved < 90 * 0.3)
})

test('a danio in formation keeps pace, and one left behind races back', () => {
  const inStep = slotChaseSpeed(4, 0.05)
  assert.ok(inStep > 0.05 && inStep < 0.08)
  const behind = slotChaseSpeed(600, 0.05)
  assert.ok(behind > inStep * 3)
  assert.ok(slotChaseSpeed(5_000, 0.05) <= 0.26)
})
