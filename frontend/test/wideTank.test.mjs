import assert from 'node:assert/strict'
import test from 'node:test'

import {
  expectedHiddenShare,
  isInView,
  pickRoamX,
  roamingRange,
  tankOverhang,
  visibleRange,
} from '../src/components/aquarium/wideTank.ts'
import { createSeededRandom } from '../src/components/aquarium/windowWasher.ts'

const width = 1000
const sprite = 86

test('the water extends half a tank past each edge of the glass', () => {
  assert.equal(tankOverhang, 0.5)
  const roam = roamingRange(width, sprite)
  assert.ok(roam.left < 0, 'roaming starts left of the glass')
  assert.ok(roam.right > width, 'and ends right of it')
  // Half a tank each side, less the sprite margin.
  assert.equal(roam.left, -500 + sprite * 0.7)
  assert.equal(roam.right, 1500 - sprite * 0.7)
})

test('the visible range is the old, glass-bound range', () => {
  assert.deepEqual(visibleRange(width, sprite), { left: sprite * 0.7, right: width - sprite * 0.7 })
})

test('a roaming target can land anywhere in the wide stretch, and about half are out of view', () => {
  const random = createSeededRandom(12345)
  const roam = roamingRange(width, sprite)
  let hidden = 0
  const samples = 4000
  for (let i = 0; i < samples; i += 1) {
    const x = pickRoamX(width, sprite, random)
    assert.ok(x >= roam.left && x <= roam.right)
    if (!isInView(x, width, sprite)) hidden += 1
  }
  const share = hidden / samples
  assert.ok(share > 0.4 && share < 0.6, `expected ~half hidden, got ${share.toFixed(2)}`)
  assert.ok(Math.abs(expectedHiddenShare(width, sprite) - 0.5) < 0.05)
})

test('in-view means any part of the sprite is inside the glass', () => {
  assert.equal(isInView(-sprite / 2 - 1, width, sprite), false)
  assert.equal(isInView(-sprite / 2 + 1, width, sprite), true)
  assert.equal(isInView(width / 2, width, sprite), true)
  assert.equal(isInView(width + sprite / 2 - 1, width, sprite), true)
  assert.equal(isInView(width + sprite / 2 + 1, width, sprite), false)
})

test('a tiny tank never produces an inverted range', () => {
  const roam = roamingRange(40, sprite)
  assert.ok(roam.right >= roam.left)
  const seen = visibleRange(40, sprite)
  assert.ok(seen.right >= seen.left)
})
