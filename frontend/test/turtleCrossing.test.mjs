import assert from 'node:assert/strict'
import test from 'node:test'

import {
  describeTurtle,
  getTurtlePose,
  interpolatedTurtleProgress,
  registerTurtleTap,
  turtleEndX,
  turtleHideMs,
  turtleStartX,
} from '../src/components/aquarium/turtleCrossing.ts'

const crossing = (progress, eta) => ({ phase: 'crossing', progress, progress_at: null, phase_since: null, next_start_at: null, pearl_waiting: false, crossings: 0, eta_hours: eta })

test('away turtle is not drawn', () => {
  const pose = getTurtlePose({ ...crossing(0, 48), phase: 'away' }, null, 0, 800, 500, 0)
  assert.equal(pose.visible, false)
})

test('progress maps left edge to far plant', () => {
  const start = getTurtlePose(crossing(0, 48), null, 0, 800, 500, 0)
  const end = getTurtlePose(crossing(1, 0), null, 0, 800, 500, 0)
  assert.equal(Math.round(start.x), Math.round(800 * turtleStartX))
  assert.equal(Math.round(end.x), Math.round(800 * turtleEndX))
  assert.equal(start.walking, true)
})

test('interpolation creeps forward between polls at the eta rate', () => {
  const t = crossing(0.5, 24)
  assert.equal(interpolatedTurtleProgress(t, 0, 0), 0.5)
  const afterTwelveHours = interpolatedTurtleProgress(t, 0, 12 * 3_600_000)
  assert.ok(Math.abs(afterTwelveHours - 0.75) < 1e-9)
  assert.equal(interpolatedTurtleProgress(t, 0, 100 * 3_600_000), 1)
})

test('a tap hides the head for a few seconds and counts to three', () => {
  const tap = registerTurtleTap(null, 1_000)
  const hidden = getTurtlePose(crossing(0.3, 30), tap, 0, 800, 500, 1_100)
  assert.equal(hidden.hiding, true)
  assert.equal(hidden.walking, false)
  assert.equal(hidden.countBeat, 1)
  assert.equal(getTurtlePose(crossing(0.3, 30), tap, 0, 800, 500, 1_000 + turtleHideMs * 0.7).countBeat, 3)
  const out = getTurtlePose(crossing(0.3, 30), tap, 0, 800, 500, 1_000 + turtleHideMs)
  assert.equal(out.hiding, false)
  // taps while hidden do not restart the hide
  assert.equal(registerTurtleTap(tap, 2_000), tap)
})

test('arrived turtle naps', () => {
  const pose = getTurtlePose({ ...crossing(1, null), phase: 'arrived', pearl_waiting: true }, null, 0, 800, 500, 0)
  assert.equal(pose.napping, true)
  assert.equal(pose.walking, false)
})

test('describeTurtle', () => {
  assert.equal(describeTurtle(null), null)
  assert.match(describeTurtle(crossing(0.38, 30)), /38%.*about 1\.5 days/)
  assert.match(describeTurtle(crossing(0.9, 5)), /about 5 hours/)
  assert.match(describeTurtle({ ...crossing(1, null), phase: 'arrived', pearl_waiting: true }), /pearl/)
  assert.match(describeTurtle({ ...crossing(0, null), phase: 'away', pearl_waiting: true }), /pearl/)
  assert.equal(describeTurtle({ ...crossing(0, null), phase: 'away', pearl_waiting: false }), null)
})
