import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createSubmarineVisit,
  diverClimbMs,
  diverEmergeStaggerMs,
  diverReturnStaggerMs,
  diverShootSpots,
  diverWalkMs,
  getDiverCameraPoint,
  getSubmarineAmbientFlashes,
  getSubmarineClientKey,
  getSubmarineEndAt,
  getSubmarinePoseTarget,
  getSubmarineReturnStart,
  getSubmarineShootStart,
  getSubmarineSize,
  getSubmarineSnapAt,
  getSubmarineState,
  makeSubmarineVisitId,
  pickSubmarineDelay,
  pickSubmarineRetryDelay,
  snapSubmarine,
  submarineAftHatchX,
  submarineAmbientFlashOffsetsMs,
  submarineCaptureDiver,
  submarineDiverCount,
  submarineFlashMs,
  submarineForeHatchX,
  submarineHatchMs,
  submarinePoseIncludes,
  submarinePoseParticipation,
  submarineRetryMaxMs,
  submarineRetryMinMs,
  submarineScheduleProfile,
  submarineShootMs,
  submarineSinkMs,
  submarineSnapHoldMs,
  submarineSurfaceMs,
  submarineX,
} from '../src/components/aquarium/submarine.ts'

const minuteMs = 60_000
const moods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']

test('a fifth as often as the periscope: first visit 50–100 min, repeat 250–400 min, retry 15–30 s', () => {
  assert.equal(submarineScheduleProfile.firstDelayMinMs, 50 * minuteMs)
  assert.equal(submarineScheduleProfile.firstDelayMaxMs, 100 * minuteMs)
  assert.equal(submarineScheduleProfile.repeatDelayMinMs, 250 * minuteMs)
  assert.equal(submarineScheduleProfile.repeatDelayMaxMs, 400 * minuteMs)
  // The periscope ran 50–80 min; 250–400 is exactly 5x.
  assert.equal(submarineScheduleProfile.repeatDelayMinMs / (50 * minuteMs), 5)
  assert.equal(submarineScheduleProfile.repeatDelayMaxMs / (80 * minuteMs), 5)
  assert.equal(submarineRetryMinMs, 15_000)
  assert.equal(submarineRetryMaxMs, 30_000)
  assert.equal(pickSubmarineDelay(true, () => 0), 50 * minuteMs)
  assert.equal(pickSubmarineDelay(true, () => 1), 100 * minuteMs)
  assert.equal(pickSubmarineDelay(false, () => 0), 250 * minuteMs)
  assert.equal(pickSubmarineDelay(false, () => 1), 400 * minuteMs)
  assert.equal(pickSubmarineRetryDelay(() => 0), 15_000)
  assert.equal(pickSubmarineRetryDelay(() => 1), 30_000)
})

test('the untapped timeline: surface, hatch, two divers out, 12 s of shooting, back in, hatch, sink', () => {
  const start = 10_000
  const visit = createSubmarineVisit(start, 'v')
  const emergeStart = start + submarineSurfaceMs + submarineHatchMs
  const shootStart = emergeStart + diverEmergeStaggerMs + diverClimbMs + diverWalkMs
  assert.equal(getSubmarineShootStart(visit), shootStart)
  assert.equal(getSubmarineSnapAt(visit), shootStart + submarineShootMs - submarineSnapHoldMs)
  assert.equal(getSubmarineReturnStart(visit), shootStart + submarineShootMs)
  const returnEnd = shootStart + submarineShootMs + diverReturnStaggerMs + diverWalkMs + diverClimbMs
  const endAt = returnEnd + submarineHatchMs + submarineSinkMs
  assert.equal(getSubmarineEndAt(visit), endAt)

  assert.equal(getSubmarineState(visit, start).phase, 'surface')
  assert.equal(getSubmarineState(visit, start + submarineSurfaceMs).phase, 'hatch-open')
  assert.equal(getSubmarineState(visit, emergeStart).phase, 'emerge')
  assert.equal(getSubmarineState(visit, shootStart).phase, 'shoot')
  assert.equal(getSubmarineState(visit, shootStart + submarineShootMs).phase, 'return')
  assert.equal(getSubmarineState(visit, returnEnd).phase, 'hatch-close')
  assert.equal(getSubmarineState(visit, returnEnd + submarineHatchMs).phase, 'sink')
  assert.equal(getSubmarineState(visit, endAt).phase, 'done')
  assert.equal(getSubmarineState(visit, endAt).visible, false)
  // Whole show under half a minute.
  assert.ok(endAt - start < 30_000, `${endAt - start}`)
})

test('the hull rises over the surface phase and sinks over the sink phase', () => {
  const visit = createSubmarineVisit(0, 'v')
  assert.equal(getSubmarineState(visit, 0).extension, 0)
  const mid = getSubmarineState(visit, submarineSurfaceMs / 2).extension
  assert.ok(mid > 0.4 && mid < 0.6)
  assert.equal(getSubmarineState(visit, submarineSurfaceMs).extension, 1)
  assert.equal(getSubmarineState(visit, getSubmarineShootStart(visit)).extension, 1)
  const sinkStart = getSubmarineEndAt(visit) - submarineSinkMs
  assert.equal(getSubmarineState(visit, sinkStart).extension, 1)
  assert.ok(getSubmarineState(visit, sinkStart + submarineSinkMs * 0.5).extension < 0.6)
  assert.equal(getSubmarineState(visit, getSubmarineEndAt(visit)).extension, 0)
})

test('hatches: fore open while the crew leaves and shoots, aft open only while they return', () => {
  const visit = createSubmarineVisit(0, 'v')
  const at = (t) => getSubmarineState(visit, t)
  assert.deepEqual([at(0).foreHatchOpen, at(0).aftHatchOpen], [false, false])
  assert.deepEqual([at(submarineSurfaceMs).foreHatchOpen, at(submarineSurfaceMs).aftHatchOpen], [true, false])
  const shoot = getSubmarineShootStart(visit)
  assert.deepEqual([at(shoot).foreHatchOpen, at(shoot).aftHatchOpen], [true, false])
  const ret = getSubmarineReturnStart(visit)
  assert.deepEqual([at(ret).foreHatchOpen, at(ret).aftHatchOpen], [false, true])
  const sink = getSubmarineEndAt(visit) - submarineSinkMs
  assert.deepEqual([at(sink).foreHatchOpen, at(sink).aftHatchOpen], [false, false])
})

test('divers climb out of the fore hatch one after the other, walk to their spots, and return via the aft hatch', () => {
  assert.equal(submarineDiverCount, 2)
  const visit = createSubmarineVisit(0, 'v')
  const emergeStart = submarineSurfaceMs + submarineHatchMs
  const hidden = getSubmarineState(visit, emergeStart - 1).divers
  assert.ok(hidden.every((diver) => !diver.visible && diver.pose === 'hidden'))

  // Diver 0 halfway up the ladder; diver 1 still below.
  const half = getSubmarineState(visit, emergeStart + diverClimbMs / 2).divers
  assert.equal(half[0].pose, 'climbing-out')
  assert.ok(half[0].reveal > 0.3 && half[0].reveal < 0.7)
  assert.equal(half[0].x, submarineForeHatchX)
  assert.equal(half[1].pose, 'hidden')

  // Diver 0 walking left toward the bow, fully revealed; diver 1 now climbing.
  const walking = getSubmarineState(visit, emergeStart + diverClimbMs + diverWalkMs / 2).divers
  assert.equal(walking[0].pose, 'walking')
  assert.equal(walking[0].reveal, 1)
  assert.equal(walking[0].facing, -1)
  assert.ok(walking[0].x < submarineForeHatchX && walking[0].x > diverShootSpots[0].x)
  assert.equal(walking[1].pose, 'climbing-out')

  // On the spots, cameras up, facing away from each other.
  const shoot = getSubmarineState(visit, getSubmarineShootStart(visit) + 100).divers
  assert.deepEqual(shoot.map((diver) => diver.pose), ['shooting', 'shooting'])
  assert.deepEqual(shoot.map((diver) => diver.x), diverShootSpots.map((spot) => spot.x))
  assert.deepEqual(shoot.map((diver) => diver.facing), [-1, 1])

  // Heading back: diver 0 first, walking right to the aft hatch.
  const ret = getSubmarineReturnStart(visit)
  const back = getSubmarineState(visit, ret + diverWalkMs / 2).divers
  assert.equal(back[0].pose, 'walking')
  assert.equal(back[0].facing, 1)
  assert.ok(back[0].x > diverShootSpots[0].x && back[0].x < submarineAftHatchX)
  // Diver 1 (the capture diver) is still facing the glass after the auto snap, waiting its turn.
  assert.equal(back[1].pose, 'front')

  // Diver 0 climbing in (reveal falling) while diver 1 is still walking.
  const climbing = getSubmarineState(visit, ret + diverWalkMs + diverClimbMs / 2).divers
  assert.equal(climbing[0].pose, 'climbing-in')
  assert.equal(climbing[0].x, submarineAftHatchX)
  assert.ok(climbing[0].reveal > 0.3 && climbing[0].reveal < 0.7)
  assert.equal(climbing[1].pose, 'walking')

  // Nobody at the hatch at the same time: diver 0 is fully in before diver 1 arrives.
  const diver0In = ret + diverWalkMs + diverClimbMs
  const diver1Arrives = ret + diverReturnStaggerMs + diverWalkMs
  assert.ok(diver1Arrives >= diver0In)

  const gone = getSubmarineState(visit, getSubmarineEndAt(visit) - submarineSinkMs).divers
  assert.ok(gone.every((diver) => !diver.visible))
})

test('a tap during the session snaps at once: the capture diver turns to the glass and the crew packs up early', () => {
  const visit = createSubmarineVisit(0, 'v')
  const shoot = getSubmarineShootStart(visit)
  // Taps before the session and after the capture are ignored.
  assert.equal(snapSubmarine(visit, shoot - 1, true), visit)
  const tapped = snapSubmarine(visit, shoot + 2_000, true)
  assert.notEqual(tapped, visit)
  assert.equal(tapped.snappedAt, shoot + 2_000)
  assert.equal(tapped.tapped, true)
  assert.equal(snapSubmarine(tapped, shoot + 3_000, true), tapped)

  const untappedEnd = getSubmarineEndAt(visit)
  const tappedEnd = getSubmarineEndAt(tapped)
  assert.ok(tappedEnd < untappedEnd)
  assert.equal(getSubmarineReturnStart(tapped), shoot + 2_000 + submarineSnapHoldMs)

  // Right at the tap: full flash at the capture diver, who faces the glass.
  const atTap = getSubmarineState(tapped, shoot + 2_000)
  assert.equal(atTap.flash, 1)
  assert.equal(atTap.canSnap, false)
  assert.equal(atTap.divers[submarineCaptureDiver].pose, 'front')
  assert.equal(atTap.divers[submarineCaptureDiver].flash, 1)
  assert.equal(atTap.divers[1 - submarineCaptureDiver].pose, 'shooting')
  // Flash fades out over 180 ms.
  assert.equal(getSubmarineState(tapped, shoot + 2_000 + submarineFlashMs).flash, 0)
  // canSnap is true only during an unsnapped session.
  assert.equal(getSubmarineState(visit, shoot + 100).canSnap, true)
  assert.equal(getSubmarineState(visit, shoot - 100).canSnap, false)
})

test('ambient flashes alternate divers and stop at the capture; the auto capture faces the glass too', () => {
  const visit = createSubmarineVisit(0, 'v')
  const shoot = getSubmarineShootStart(visit)
  // Every ambient click lands before the auto capture, alternating divers.
  const snapAtUntapped = getSubmarineSnapAt(visit)
  assert.ok(submarineAmbientFlashOffsetsMs.every((offset) => shoot + offset < snapAtUntapped))
  assert.deepEqual(
    getSubmarineAmbientFlashes(visit, shoot + submarineShootMs).map((flash) => flash.diver),
    submarineAmbientFlashOffsetsMs.map((_, index) => index % 2),
  )
  const first = shoot + submarineAmbientFlashOffsetsMs[0]
  const state = getSubmarineState(visit, first)
  assert.ok(state.flash > 0.4 && state.flash < 0.5, `ambient flash ${state.flash}`)
  assert.equal(state.divers[0].flash, 1)
  assert.equal(state.divers[1].flash, 0)
  assert.equal(getSubmarineState(visit, first + submarineFlashMs).flash, 0)

  // A tap early in the session cancels the later ambient clicks.
  const tapped = snapSubmarine(visit, shoot + 3_000, true)
  assert.equal(getSubmarineAmbientFlashes(tapped, shoot + submarineShootMs).length, 1)

  // Untapped: the auto capture near the end of the session, capture diver to the glass.
  const snapAt = getSubmarineSnapAt(visit)
  const auto = getSubmarineState(visit, snapAt)
  assert.equal(auto.flash, 1)
  assert.equal(auto.divers[submarineCaptureDiver].pose, 'front')
  assert.equal(auto.phase, 'shoot')
})

test('participation by mood: happy/content all, peckish half, hungry+ none', () => {
  assert.equal(submarinePoseParticipation('happy'), 1)
  assert.equal(submarinePoseParticipation('content'), 1)
  assert.equal(submarinePoseParticipation('peckish'), 0.5)
  for (const mood of ['hungry', 'very_hungry', 'sad']) assert.equal(submarinePoseParticipation(mood), 0)
  for (const mood of moods) assert.ok(submarinePoseParticipation(mood) >= 0)
  const half = Array.from({ length: 10 }, (_, index) => submarinePoseIncludes(index, 0.5))
  assert.equal(half.filter(Boolean).length, 5)
  assert.ok(Array.from({ length: 10 }, (_, index) => submarinePoseIncludes(index, 1)).every(Boolean))
  assert.ok(!Array.from({ length: 10 }, (_, index) => submarinePoseIncludes(index, 0)).some(Boolean))
})

test('pose geometry clusters in front of each camera in the direction it faces and stays inside the tank', () => {
  const width = 932
  const height = 560
  const sprite = 80
  const sub = getSubmarineSize(width, height)
  assert.ok(sub.width >= 220 && sub.width <= 440)
  assert.equal(sub.height, Math.round(sub.width * 0.5))
  const visit = createSubmarineVisit(0, 'v')
  const state = getSubmarineState(visit, getSubmarineShootStart(visit) + 50)
  const sandY = height * 0.87
  const left = getDiverCameraPoint(width, sandY, sub, 1, state.divers[0])
  const right = getDiverCameraPoint(width, sandY, sub, 1, state.divers[1])
  const hullLeft = width * submarineX - sub.width / 2
  assert.ok(left.x < hullLeft + sub.width * 0.2, 'diver 0 camera near the bow')
  assert.ok(right.x > hullLeft + sub.width * 0.85, 'diver 1 camera near the stern')
  assert.ok(left.y < sandY && right.y < sandY)

  for (let slot = 0; slot < 9; slot += 1) {
    const l = getSubmarinePoseTarget(slot, 9, sprite, width, height, 0, left.x, left.y, -1)
    const r = getSubmarinePoseTarget(slot, 9, sprite, width, height, 0, right.x, right.y, 1)
    assert.ok(l.x < left.x, `slot ${slot} clusters left of the bow camera`)
    assert.ok(r.x > right.x, `slot ${slot} clusters right of the stern camera`)
    for (const point of [l, r]) {
      assert.ok(point.x >= 0 && point.x <= width)
      assert.ok(point.y >= 0 && point.y <= height)
    }
  }
})

test('visit ids make Worker-safe client keys', () => {
  const id = makeSubmarineVisitId(1_700_000_000_000, () => 0.5)
  assert.match(id, /^[a-z0-9]+-[a-z0-9]+$/)
  const key = getSubmarineClientKey(createSubmarineVisit(0, id))
  assert.match(key, /^[A-Za-z0-9._:-]+$/)
  assert.ok(key.startsWith('sub:'))
})
