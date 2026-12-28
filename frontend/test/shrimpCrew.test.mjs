import assert from 'node:assert/strict'
import test from 'node:test'

import {
  drawShrimpReaction,
  getShrimpBehaviorTarget,
  getShrimpCountForMood,
  getShrimpEntryPoint,
  getShrimpHoldMs,
  getShrimpMorphsForCount,
  getShrimpSize,
  getShrimpTravelMs,
  pickShrimpBehavior,
  refillShrimpReactionBag,
  shrimpArrivalDebounceMs,
  shrimpBehaviorSpeed,
  shrimpCopy,
  shrimpHomeSides,
  shrimpHoldMsRange,
  shrimpLeaveMs,
  shrimpMinTravelMs,
  shrimpMorphOrder,
  shrimpReactionDurationsMs,
  shrimpReactionKinds,
  shrimpTestVisitMs,
} from '../src/components/aquarium/shrimpCrew.ts'
import { createSeededRandom } from '../src/components/aquarium/windowWasher.ts'

const moods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']

test('the crew only shows up when things are going well: 3 happy, 2 content, 0 otherwise', () => {
  assert.equal(getShrimpCountForMood('happy'), 3)
  assert.equal(getShrimpCountForMood('content'), 2)
  for (const mood of ['peckish', 'hungry', 'very_hungry', 'sad']) {
    assert.equal(getShrimpCountForMood(mood), 0, `${mood} keeps the shrimp away`)
  }
  assert.deepEqual(getShrimpMorphsForCount(3), ['cherry', 'lemon', 'blueberry'])
  assert.deepEqual(getShrimpMorphsForCount(2), ['cherry', 'lemon'])
  assert.deepEqual(getShrimpMorphsForCount(0), [])
  assert.deepEqual(getShrimpMorphsForCount(99), [...shrimpMorphOrder])
})

test('arrival is debounced, departure gets a beat, the test visit is three minutes', () => {
  assert.equal(shrimpArrivalDebounceMs, 120_000)
  assert.equal(shrimpLeaveMs, 1_800)
  assert.equal(shrimpTestVisitMs, 180_000)
  assert.ok(shrimpCopy.arrive.includes('shrimp'))
  assert.ok(shrimpCopy.leave.includes('wandered'))
})

test('there are exactly seven reactions, each with a pinned duration', () => {
  assert.equal(shrimpReactionKinds.length, 7)
  assert.equal(new Set(shrimpReactionKinds).size, 7)
  const expected = {
    backflip: 950,
    pirouette: 1_500,
    look: 1_700,
    dance: 1_600,
    squeak: 1_100,
    zoomies: 1_700,
    peek: 2_000,
  }
  for (const kind of shrimpReactionKinds) {
    assert.equal(shrimpReactionDurationsMs[kind], expected[kind], kind)
  }
})

test('the shuffle-bag deals all seven before any repeat, and never repeats back-to-back', () => {
  const random = createSeededRandom('shrimp-bag')
  let bag = refillShrimpReactionBag(random)
  assert.equal(bag.length, 7)
  assert.equal(new Set(bag).size, 7)

  const drawn = []
  let last = null
  for (let index = 0; index < 70; index += 1) {
    const result = drawShrimpReaction(bag, random, last)
    drawn.push(result.kind)
    bag = result.bag
    last = result.kind
  }
  // Every full window of seven holds each reaction exactly once.
  for (let start = 0; start < 70; start += 7) {
    const window = drawn.slice(start, start + 7)
    assert.equal(new Set(window).size, 7, `draws ${start}–${start + 6} cover all seven`)
  }
  // No reaction ever plays twice in a row, refill boundaries included.
  for (let index = 1; index < drawn.length; index += 1) {
    assert.notEqual(drawn[index], drawn[index - 1], `draw ${index} repeats ${drawn[index]}`)
  }
})

test('ambient behavior targets stay inside the tank, near the right furniture', () => {
  const random = createSeededRandom('shrimp-wander')
  const from = { x: 0.5, y: 0.5 }
  for (let round = 0; round < 200; round += 1) {
    for (const side of ['left', 'right']) {
      for (const behavior of ['hover', 'drift', 'graze', 'dart']) {
        const target = getShrimpBehaviorTarget(behavior, side, from, random)
        assert.ok(target.x > 0 && target.x < 1 && target.y > 0 && target.y < 0.85, `${behavior} in bounds`)
        if (behavior === 'hover') {
          if (side === 'left') assert.ok(target.x <= 0.22, 'left hover hugs the left plants')
          else assert.ok(target.x >= 0.78, 'right hover hugs the right plants')
        }
        if (behavior === 'graze') assert.ok(target.y >= 0.74, 'grazing happens at the sand')
      }
    }
  }
  // Darts are short hops from wherever the shrimp is.
  for (let round = 0; round < 100; round += 1) {
    const target = getShrimpBehaviorTarget('dart', 'left', { x: 0.3, y: 0.4 }, random)
    assert.ok(Math.abs(target.x - 0.3) <= 0.12 + 1e-9 && Math.abs(target.y - 0.4) <= 0.1 + 1e-9)
  }
  // The picker only ever answers with a known behavior.
  for (let round = 0; round < 100; round += 1) {
    assert.ok(['hover', 'drift', 'graze', 'dart'].includes(pickShrimpBehavior(random)))
  }
})

test('darts are quick, everything else is unhurried, and holds match their ranges', () => {
  assert.ok(shrimpBehaviorSpeed.dart > shrimpBehaviorSpeed.hover * 4, 'the dart is the shrimp flick')
  const from = { x: 0.1, y: 0.5 }
  const to = { x: 0.9, y: 0.5 }
  assert.ok(getShrimpTravelMs(from, to, 'hover') > getShrimpTravelMs(from, to, 'dart'))
  assert.equal(getShrimpTravelMs(from, { x: 0.1001, y: 0.5 }, 'dart'), shrimpMinTravelMs)
  const random = createSeededRandom('shrimp-hold')
  for (const behavior of ['hover', 'drift', 'graze', 'dart']) {
    const [min, max] = shrimpHoldMsRange[behavior]
    for (let round = 0; round < 50; round += 1) {
      const hold = getShrimpHoldMs(behavior, random)
      assert.ok(hold >= min && hold <= max, `${behavior} hold ${hold}`)
    }
  }
})

test('home sides spread the crew out and entries slip in behind the plants', () => {
  assert.equal(shrimpHomeSides.cherry, 'left')
  assert.equal(shrimpHomeSides.lemon, 'right')
  assert.equal(shrimpHomeSides.blueberry, 'left')
  assert.ok(getShrimpEntryPoint('left').x < 0, 'left entry starts off-screen')
  assert.ok(getShrimpEntryPoint('right').x > 1, 'right entry starts off-screen')
})

test('shrimp are small but tappable at any tank width', () => {
  assert.equal(getShrimpSize(200), 46)
  assert.equal(getShrimpSize(800), 60)
  assert.equal(getShrimpSize(4000), 84)
  for (const mood of moods) assert.ok(getShrimpCountForMood(mood) <= shrimpMorphOrder.length)
})
