import assert from 'node:assert/strict'
import test from 'node:test'

import {
  backAwayTarget,
  createStage,
  crowdsStage,
  stageApproachSpeed,
  stageClearance,
  stageOpenEndedMs,
  stagePresence,
  stageRestMs,
  stageRetreatSpeed,
  stageSpot,
} from '../src/components/aquarium/tankStage.ts'

test('nobody has the stage until someone takes it', () => {
  const stage = createStage()
  assert.equal(stage.current(1_000), null)
  // Resting, holding or leaving an empty stage does nothing.
  stage.rest(5_000, 1_000)
  stage.hold(5_000, 1_000)
  stage.leave()
  assert.equal(stage.current(1_000), null)
})

test('a line of known length: speaking for that long, then staying a while, then gone', () => {
  const stage = createStage()
  stage.take('crab', { speakMs: 5_000, holdMs: 2_500 }, 10_000)
  assert.deepEqual(stage.current(10_000), { talker: 'crab', speakingUntil: 15_000, until: 17_500 })
  assert.equal(stage.current(17_499)?.talker, 'crab')
  assert.equal(stage.current(17_500), null)
})

test('a voice of unknown length speaks until it is told to rest', () => {
  const stage = createStage()
  stage.take('benny', undefined, 0)
  assert.equal(stage.current(0)?.speakingUntil, stageOpenEndedMs)
  stage.rest(undefined, 4_000)
  assert.deepEqual(stage.current(4_000), { talker: 'benny', speakingUntil: 4_000, until: 4_000 + stageRestMs })
})

test('a character that came up but has not spoken is not speaking', () => {
  const stage = createStage()
  stage.take('pufferfish', { speakMs: 0, holdMs: 4_000 }, 100)
  const call = stage.current(100)
  assert.equal(call?.talker, 'pufferfish')
  assert.equal(100 < call.speakingUntil, false)
  assert.equal(call.until, 4_100)
})

test('holding keeps whoever is there, and never shortens their stay', () => {
  const stage = createStage()
  stage.take('jellyfish', { speakMs: 0, holdMs: 4_000 }, 0)
  stage.hold(4_000, 3_000)
  assert.equal(stage.current(6_999)?.talker, 'jellyfish')
  stage.hold(100, 3_500)
  assert.equal(stage.current(6_999)?.talker, 'jellyfish')
  // Once it has lapsed there is nobody to hold.
  stage.hold(4_000, 8_000)
  assert.equal(stage.current(8_000), null)
})

test('resting does not make a quiet character speak', () => {
  const stage = createStage()
  stage.take('benny', { speakMs: 0, holdMs: 10_000 }, 1_000)
  stage.rest(2_000, 5_000)
  assert.deepEqual(stage.current(5_000), { talker: 'benny', speakingUntil: 1_000, until: 7_000 })
})

test('taking the stage replaces whoever had it; leaving clears it only for the one named', () => {
  const stage = createStage()
  stage.take('benny', { speakMs: 0, holdMs: 9_000 }, 0)
  stage.take('gus', { speakMs: 1_000, holdMs: 1_000 }, 100)
  assert.equal(stage.current(200)?.talker, 'gus')
  stage.leave('benny')
  assert.equal(stage.current(200)?.talker, 'gus')
  stage.leave('gus')
  assert.equal(stage.current(200), null)
})

test('the spot is the middle of the water, or the middle of the sand for a walker', () => {
  const swim = stageSpot(1_200, 700, 110, false)
  assert.equal(swim.x, 600)
  assert.ok(swim.y > 110 && swim.y < 700 * 0.5)
  const walk = stageSpot(1_200, 700, 110, true)
  assert.equal(walk.x, 600)
  assert.ok(walk.y > 700 * 0.75)
  // A very short tank still keeps the swimmer inside it.
  const squat = stageSpot(800, 220, 100, false)
  assert.ok(squat.y >= 100 * 0.9)
})

test('the approach is quick from far off and a drift on arrival', () => {
  const far = stageApproachSpeed(1_500, 1_200)
  const near = stageApproachSpeed(10, 1_200)
  assert.ok(far > near * 4)
  assert.ok(near > 0)
  // From the far wing (a tank and a half away) it is there in a few seconds.
  let distance = 1_800
  let ms = 0
  while (distance > 2 && ms < 20_000) {
    distance -= Math.min(distance, stageApproachSpeed(distance, 1_200) * 16)
    ms += 16
  }
  assert.ok(ms > 1_500 && ms < 6_500, `took ${ms} ms`)
})

test('presence grows from nothing at the edge of the clearance to full on the spot', () => {
  assert.equal(stagePresence(400, 240), 0)
  assert.equal(stagePresence(240, 240), 0)
  assert.equal(stagePresence(0, 240), 1)
  const half = stagePresence(120, 240)
  assert.ok(half > 0.4 && half < 0.6)
  assert.ok(stagePresence(60, 240) > half)
})

const bounds = { left: -600, right: 1_800, top: 100, bottom: 550 }
const spot = { x: 600, y: 320 }

test('a fish outside the clearance is left alone', () => {
  assert.equal(backAwayTarget({ x: 900, y: 320 }, spot, 240, bounds), null)
  assert.equal(backAwayTarget({ x: 600, y: 320 + 240 }, spot, 240, { ...bounds, bottom: 900 }), null)
})

test('a fish inside it is sent straight back, onto the edge of the clearance', () => {
  const target = backAwayTarget({ x: 700, y: 320 }, spot, 240, bounds)
  assert.deepEqual(target, { x: 840, y: 320 })
  const left = backAwayTarget({ x: 520, y: 320 }, spot, 240, bounds)
  assert.deepEqual(left, { x: 360, y: 320 })
  const diagonal = backAwayTarget({ x: 660, y: 380 }, spot, 240, bounds)
  assert.ok(Math.abs(Math.hypot(diagonal.x - spot.x, diagonal.y - spot.y) - 240) < 0.001)
  assert.ok(diagonal.x > 660 && diagonal.y > 380)
})

test('where the top or bottom is in the way it slides sideways, staying clear', () => {
  // Straight above the spot: the ring would be at y = 80, above the top.
  const above = backAwayTarget({ x: 640, y: 200 }, spot, 240, bounds)
  assert.equal(above.y, 100)
  assert.ok(above.x > 640)
  assert.ok(Math.abs(Math.hypot(above.x - spot.x, above.y - spot.y) - 240) < 0.001)
  // And below, on the other side.
  const below = backAwayTarget({ x: 560, y: 500 }, spot, 240, bounds)
  assert.equal(below.y, 550)
  assert.ok(below.x < 560)
})

test('dead centre leaves the way it is facing', () => {
  assert.deepEqual(backAwayTarget({ x: 600, y: 320 }, spot, 240, bounds, 1), { x: 840, y: 320 })
  assert.deepEqual(backAwayTarget({ x: 600, y: 320 }, spot, 240, bounds, -1), { x: 360, y: 320 })
})

test('the clearance is a share of the tank, and never smaller than the fish needs', () => {
  assert.equal(stageClearance(1_200, 100), 240)
  assert.ok(stageClearance(400, 100) >= 220)
})

test('a place to roam to is refused when it is in the speaker\'s space', () => {
  assert.equal(crowdsStage({ x: 650, y: 300 }, spot, 240), true)
  assert.equal(crowdsStage({ x: 1_000, y: 300 }, spot, 240), false)
})

test('the others back away slowly, except one right on top of the speaker', () => {
  const atEdge = stageRetreatSpeed(0.03, 240, 240)
  const onTop = stageRetreatSpeed(0.03, 0, 240)
  const halfway = stageRetreatSpeed(0.03, 120, 240)
  assert.ok(Math.abs(atEdge - 0.039) < 1e-9)
  assert.ok(onTop > atEdge * 3 && onTop < atEdge * 4)
  assert.ok(halfway > atEdge && halfway < onTop)
  // A slow cruiser still moves, and nobody bolts.
  assert.ok(stageRetreatSpeed(0.01, 240, 240) >= 0.03)
  assert.ok(stageRetreatSpeed(0.06, 0, 240) < 0.3)
})
