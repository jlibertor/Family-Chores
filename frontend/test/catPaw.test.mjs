import assert from 'node:assert/strict'
import test from 'node:test'

import {
  catPawAftermathMs,
  catPawDangerSprites,
  catPawDipDepth,
  catPawDipMs,
  catPawHuntMaxDepth,
  catPawHuntMinDepth,
  catPawHuntMs,
  catPawLungeGapMinMs,
  catPawLungeMs,
  catPawRetreatMs,
  catPawShooMs,
  catPawSpeechShowMs,
  catPawSpeechSlotMs,
  catPawSwipeMs,
  catPawThanksMs,
  catPawWarningMs,
  createCatPawHunt,
  createCatPawVisit,
  getCatPawFishMode,
  getCatPawFleeTarget,
  getCatPawOutcome,
  getCatPawPhase,
  getCatPawPose,
  getCatPawSize,
  getCatPawWarningSecondsLeft,
  getCatPawWarySpeech,
  getCatPawWaryTarget,
  hurryCatPaw,
  isCatPawLunging,
  isCatPawOver,
  shooCatPaw,
  stepCatPawHunt,
} from '../src/components/aquarium/catPaw.ts'

const t0 = 10_000
// Most tests skip the warning so t0 is the dip; the warning has its own tests.
const noWarning = 0
const bounds = { width: 800, height: 500, spriteSize: 60 }

test('the fish get a five-minute warning before the paw shows up', () => {
  const visit = createCatPawVisit(t0, 'happy', () => 0.5)
  assert.equal(catPawWarningMs, 5 * 60_000)
  assert.equal(visit.dipAt, t0 + catPawWarningMs)
  assert.equal(getCatPawPhase(visit, t0), 'approach')
  assert.equal(getCatPawPhase(visit, t0 + catPawWarningMs - 1), 'approach')
  assert.equal(getCatPawPhase(visit, t0 + catPawWarningMs), 'dip')
  assert.equal(getCatPawWarningSecondsLeft(visit, t0), 300)
  assert.equal(getCatPawWarningSecondsLeft(visit, t0 + 299_001), 1)
  assert.equal(getCatPawWarningSecondsLeft(visit, t0 + catPawWarningMs + 5), 0)
  // Nothing to draw or tap yet, no outcome, and the school is wary (so the
  // visit is not "over" and other headline events stay blocked).
  const pose = getCatPawPose(visit, 800, 500, t0 + 30_000)
  assert.equal(pose.visible, false)
  assert.equal(pose.phase, 'approach')
  assert.equal(pose.tappable, false)
  assert.equal(getCatPawOutcome(visit, t0 + 30_000), null)
  assert.equal(getCatPawFishMode(visit, t0 + 30_000), 'wary')
  assert.equal(isCatPawOver(visit, t0 + 30_000), false)
  assert.equal(shooCatPaw(visit, t0 + 30_000), visit) // cannot shoo what is not there
  // Once the paw is in, the old timeline runs from dipAt.
  assert.equal(getCatPawPhase(visit, visit.dipAt + catPawDipMs), 'hunt')
  assert.equal(getCatPawFishMode(visit, visit.dipAt + 10), 'scatter')
})

test('hurrying skips the warning; it does nothing once the paw is in', () => {
  const visit = createCatPawVisit(t0, 'happy', () => 0.5)
  const hurried = hurryCatPaw(visit, t0 + 5_000)
  assert.equal(hurried.dipAt, t0 + 5_000)
  assert.equal(getCatPawPhase(hurried, t0 + 5_000), 'dip')
  assert.equal(hurryCatPaw(hurried, t0 + 6_000), hurried)
})

test('wary fish sink into the lower third and spread out', () => {
  const targets = [0, 1, 2, 3].map((index) => getCatPawWaryTarget({ bobOffset: index }, index, 4, 60, 800, 500, 1_000))
  for (const target of targets) {
    assert.ok(target.y > 500 * 0.6, `y ${target.y} should be low`)
    assert.ok(target.x >= 0 && target.x <= 800)
  }
  const xs = targets.map((target) => target.x)
  assert.ok(Math.max(...xs) - Math.min(...xs) > 300, 'line should be spread out')
  // and they fidget: a moment later the spot has moved a little
  const later = getCatPawWaryTarget({ bobOffset: 0 }, 0, 4, 60, 800, 500, 1_400)
  assert.ok(Math.abs(later.x - targets[0].x) > 0.5 || Math.abs(later.y - targets[0].y) > 0.5)
})

test('left alone, the paw dips, hunts for thirty seconds, swipes and retreats', () => {
  const visit = createCatPawVisit(t0, 'happy', () => 0.5, noWarning)
  assert.equal(catPawHuntMs, 30_000)
  assert.equal(visit.huntMs, catPawHuntMs)
  assert.equal(getCatPawPhase(visit, t0), 'dip')
  assert.equal(getCatPawPhase(visit, t0 + catPawDipMs), 'hunt')
  const huntEnd = t0 + catPawDipMs + catPawHuntMs
  assert.equal(getCatPawPhase(visit, huntEnd - 1), 'hunt')
  assert.equal(getCatPawPhase(visit, huntEnd), 'swipe')
  assert.equal(getCatPawPhase(visit, huntEnd + catPawSwipeMs), 'retreat')
  assert.equal(getCatPawPhase(visit, huntEnd + catPawSwipeMs + catPawRetreatMs), 'done')
  assert.equal(getCatPawOutcome(visit, huntEnd + 1), 'swiped')
  assert.equal(getCatPawOutcome(visit, t0 + catPawDipMs + 10), null)
})

test('every mood gets the same thirty seconds; mood shapes the fish, not the clock', () => {
  for (const mood of ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']) {
    assert.equal(createCatPawVisit(t0, mood, () => 0.5, noWarning).huntMs, 30_000)
  }
})

test('a tap during the hunt shoos it; taps elsewhere do nothing', () => {
  const visit = createCatPawVisit(t0, 'content', () => 0.5, noWarning)
  assert.equal(shooCatPaw(visit, t0 + 100), visit) // still dipping
  const shooed = shooCatPaw(visit, t0 + catPawDipMs + 12_000)
  assert.notEqual(shooed, visit)
  assert.equal(getCatPawPhase(shooed, shooed.shooedAt), 'shooed')
  assert.equal(getCatPawPhase(shooed, shooed.shooedAt + catPawShooMs), 'retreat')
  assert.equal(getCatPawPhase(shooed, shooed.shooedAt + catPawShooMs + catPawRetreatMs), 'done')
  assert.equal(getCatPawOutcome(shooed, shooed.shooedAt + 1), 'shooed')
  // a second tap cannot un-shoo or re-shoo
  assert.equal(shooCatPaw(shooed, shooed.shooedAt + 10), shooed)
})

test('pose: off the top edge at the start, deep after the dip, tappable only while hunting', () => {
  const visit = createCatPawVisit(t0, 'happy', () => 0.5, noWarning)
  const start = getCatPawPose(visit, 800, 500, t0)
  assert.equal(start.visible, true)
  assert.ok(Math.abs(start.y) < 1e-6)
  assert.equal(start.tappable, false)
  const landed = getCatPawPose(visit, 800, 500, t0 + catPawDipMs - 1)
  assert.ok(Math.abs(landed.y - 500 * catPawDipDepth) < 500 * 0.02, `landed at ${landed.y}`)
  assert.equal(Math.round(landed.x), 400) // xFraction 0.5
  const hunting = getCatPawPose(visit, 800, 500, t0 + catPawDipMs + 200)
  assert.equal(hunting.tappable, true)
  assert.ok(hunting.y > 500 * 0.3)
  // With a hunt in hand the pose is wherever the hunt is.
  const hunt = createCatPawHunt(600, 380, t0, () => 0.5)
  const tracked = getCatPawPose(visit, 800, 500, t0 + catPawDipMs + 200, hunt)
  assert.equal(tracked.x, 600)
  assert.equal(tracked.y, 380)
  const huntEnd = t0 + catPawDipMs + catPawHuntMs
  const midSwipe = getCatPawPose(visit, 800, 500, huntEnd + catPawSwipeMs / 2, hunt)
  assert.equal(midSwipe.phase, 'swipe')
  assert.ok(Math.abs(midSwipe.swipe) < 0.05)
  assert.ok(Math.abs(midSwipe.x - 600) < 800 * 0.01, 'the swipe sweeps through where the hunt left the paw')
  const gone = getCatPawPose(visit, 800, 500, huntEnd + catPawSwipeMs + catPawRetreatMs + 1, hunt)
  assert.equal(gone.visible, false)
})

test('the paw is bigger than a grown fish', () => {
  assert.equal(getCatPawSize(400), 120)
  assert.equal(getCatPawSize(1_000), 140)
  assert.equal(getCatPawSize(2_000), 190)
})

test('the hunt stalks toward the nearest fish, hovering a little above it', () => {
  let hunt = createCatPawHunt(400, 210, t0, () => 1) // first lunge not before t0 + 750
  const prey = { x: 650, y: 400 }
  for (let time = t0; time < t0 + 600; time += 16) {
    hunt = stepCatPawHunt(hunt, prey, bounds, time, 16, () => 0.5)
  }
  assert.equal(hunt.lunges, 0)
  assert.ok(hunt.x > 440, `drifted toward the fish: x ${hunt.x}`)
  assert.ok(hunt.y > 240 && hunt.y < prey.y, `sinks toward the fish but stays above it: y ${hunt.y}`)
  // Stalking is slow enough for a fish to keep ahead: well under a tank width per second.
  assert.ok(hunt.x - 400 < 800 * 0.6 * 0.8)
  assert.ok(hunt.vx > 0, 'leans the way it moves')
})

test('a lunge snaps at where the fish was and overshoots a touch, then the paw waits', () => {
  let hunt = createCatPawHunt(400, 250, t0, () => 0) // first lunge allowed at t0 + 350
  const prey = { x: 560, y: 380 }
  hunt = stepCatPawHunt(hunt, prey, bounds, t0 + 400, 16, () => 0)
  assert.equal(hunt.lunges, 1)
  assert.ok(isCatPawLunging(hunt, t0 + 400))
  assert.equal(hunt.lungeToX, 560)
  assert.equal(hunt.lungeToY, 380)
  // The fish bolts; the paw keeps going where the fish WAS.
  const fled = { x: 150, y: 450 }
  let furthest = 0
  for (let time = t0 + 416; time <= t0 + 400 + catPawLungeMs; time += 16) {
    hunt = stepCatPawHunt(hunt, fled, bounds, time, 16, () => 0)
    furthest = Math.max(furthest, hunt.x)
  }
  assert.ok(furthest > 560, `overshoots past the fish's old spot: ${furthest}`)
  assert.ok(Math.abs(hunt.x - 560) < 6 && Math.abs(hunt.y - 380) < 6, `settles on it: ${hunt.x},${hunt.y}`)
  assert.equal(isCatPawLunging(hunt, t0 + 400 + catPawLungeMs + 1), false)
  // and no second lunge until the gap is up
  assert.ok(hunt.nextLungeAt >= t0 + 400 + catPawLungeMs + catPawLungeGapMinMs)
  const after = stepCatPawHunt(hunt, fled, bounds, t0 + 400 + catPawLungeMs + 100, 16, () => 0)
  assert.equal(after.lunges, 1)
})

test('the hunt stays inside the water: never above the surface band, never into the gravel', () => {
  let hunt = createCatPawHunt(400, 250, t0, () => 0)
  const deep = { x: 400, y: 1_000 }
  for (let time = t0; time < t0 + 3_000; time += 16) {
    hunt = stepCatPawHunt(hunt, deep, bounds, time, 16, () => 0)
    assert.ok(hunt.y <= 500 * catPawHuntMaxDepth + 1e-6, `too deep: ${hunt.y}`)
    assert.ok(hunt.y >= 500 * catPawHuntMinDepth - 1e-6, `too shallow: ${hunt.y}`)
    assert.ok(hunt.x >= 0 && hunt.x <= 800)
  }
  assert.ok(hunt.lunges >= 1)
})

test('with no fish in the glass the paw prowls the middle', () => {
  let hunt = createCatPawHunt(100, 150, t0, () => 0)
  for (let time = t0; time < t0 + 6_000; time += 16) {
    hunt = stepCatPawHunt(hunt, null, bounds, time, 16, () => 0)
  }
  assert.equal(hunt.lunges, 0)
  assert.ok(Math.abs(hunt.x - 400) < 120, `near the middle: ${hunt.x}`)
})

test('a fish within reach bolts straight away from the paw, flat out', () => {
  const paw = { x: 400, y: 250 }
  const close = { x: 440, y: 300, bobOffset: 0 } // well inside 3 sprites
  const flee = getCatPawFleeTarget(paw, close, 0, 4, 60, 800, 500, 0)
  assert.equal(flee.panic, true)
  assert.ok(flee.x > close.x, 'away in x')
  assert.ok(flee.y > close.y, 'away in y')
  assert.ok(Math.hypot(flee.x - paw.x, flee.y - paw.y) > Math.hypot(close.x - paw.x, close.y - paw.y))
  assert.equal(catPawDangerSprites, 3)
})

test('a cornered fish slides along the glass instead of pressing into it', () => {
  const paw = { x: 700, y: 250 }
  const pinned = { x: 770, y: 250, bobOffset: 0 } // right against the right wall
  const flee = getCatPawFleeTarget(paw, pinned, 1, 4, 60, 800, 500, 0)
  assert.equal(flee.panic, true)
  assert.ok(flee.x <= 800 - 60 * 0.58 + 1e-6)
  assert.ok(Math.abs(flee.y - pinned.y) > 60, 'moves up or down the glass')
})

test('out of reach, fish dart about on their own side and keep changing their minds', () => {
  const paw = { x: 400, y: 250 }
  const left = { x: 120, y: 300, bobOffset: 0 }
  const right = { x: 700, y: 120, bobOffset: 0 }
  const a = getCatPawFleeTarget(paw, left, 0, 4, 60, 800, 500, 0)
  const b = getCatPawFleeTarget(paw, right, 1, 4, 60, 800, 500, 0)
  assert.equal(a.panic, false)
  assert.ok(a.x < paw.x, 'left fish stays left')
  assert.ok(b.x > paw.x, 'right fish stays right')
  assert.ok(a.y >= 0 && a.y <= 500 && b.y >= 0 && b.y <= 500)
  // The same fish a second later wants somewhere else.
  const later = getCatPawFleeTarget(paw, left, 0, 4, 60, 800, 500, 1_500)
  assert.ok(Math.abs(later.x - a.x) > 1 || Math.abs(later.y - a.y) > 1)
  // Within one bucket the target holds still, so the fish can actually swim to it.
  const same = getCatPawFleeTarget(paw, left, 0, 4, 60, 800, 500, 300)
  assert.deepEqual(same, a)
})

test('a fish with no room left on its side dashes under the paw to the other side', () => {
  const paw = { x: 740, y: 250 } // hard against the right wall
  const squeezed = { x: 785, y: 450, bobOffset: 0 } // out of reach but boxed in
  const flee = getCatPawFleeTarget(paw, squeezed, 0, 4, 60, 800, 500, 0)
  assert.equal(flee.panic, false)
  assert.ok(flee.x < paw.x - 100, `crosses to the open side: ${flee.x}`)
})

test('fish modes: scatter, then thanks after a shoo or rattled after a swipe', () => {
  const swiped = createCatPawVisit(t0, 'happy', () => 0.5, noWarning)
  assert.equal(getCatPawFishMode(swiped, t0 + 10), 'scatter')
  const huntEnd = t0 + catPawDipMs + catPawHuntMs
  assert.equal(getCatPawFishMode(swiped, huntEnd + 10), 'scatter')
  assert.equal(getCatPawFishMode(swiped, huntEnd + catPawSwipeMs + 10), 'rattled')
  assert.equal(getCatPawFishMode(swiped, huntEnd + catPawSwipeMs + catPawAftermathMs), null)
  assert.equal(isCatPawOver(swiped, huntEnd + catPawSwipeMs + catPawAftermathMs), true)

  const shooed = shooCatPaw(swiped, t0 + catPawDipMs + 500)
  assert.equal(getCatPawFishMode(shooed, shooed.shooedAt + 10), 'thanks')
  assert.equal(getCatPawFishMode(shooed, shooed.shooedAt + catPawThanksMs), null)
  assert.equal(isCatPawOver(shooed, shooed.shooedAt + catPawThanksMs), true)
})

test('during the warning the fish worry out loud in bubbles, one at a time, cat or paw; never once the paw is in', () => {
  const visit = createCatPawVisit(t0, 'happy', () => 0.5)
  let spoke = 0
  let cats = 0
  let paws = 0
  let quietSlots = 0
  const speakers = new Set()
  const slots = Math.floor(catPawWarningMs / catPawSpeechSlotMs)
  for (let slot = 0; slot < slots; slot += 1) {
    const at = t0 + slot * catPawSpeechSlotMs + 100
    const speech = getCatPawWarySpeech(visit, at, 6)
    if (!speech) {
      quietSlots += 1
      continue
    }
    spoke += 1
    speakers.add(speech.index)
    if (speech.icon === 'cat') cats += 1
    else paws += 1
    assert.ok(speech.index >= 0 && speech.index < 6)
    // Same answer a moment later in the slot, gone once the bubble time is up.
    assert.deepEqual(getCatPawWarySpeech(visit, at + 500, 6), speech)
    assert.equal(getCatPawWarySpeech(visit, t0 + slot * catPawSpeechSlotMs + catPawSpeechShowMs + 1, 6), null)
  }
  assert.ok(spoke > slots * 0.5, `most slots have a bubble: ${spoke}/${slots}`)
  assert.ok(quietSlots > 0, 'but not every one')
  assert.ok(cats > 0 && paws > 0, 'both icons turn up')
  assert.ok(speakers.size >= 3, 'different fish take turns')
  // The very first slot always speaks (the family should see it start).
  assert.ok(getCatPawWarySpeech(visit, t0 + 10, 6))
  // Nothing before the visit, nothing once the paw is in, nothing with no fish.
  assert.equal(getCatPawWarySpeech(visit, t0 - 1, 6), null)
  assert.equal(getCatPawWarySpeech(visit, visit.dipAt, 6), null)
  assert.equal(getCatPawWarySpeech(visit, t0 + 10, 0), null)
  assert.equal(getCatPawWarySpeech(null, t0, 6), null)
})
