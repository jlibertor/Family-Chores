import assert from 'node:assert/strict'
import test from 'node:test'

import { castPlace, createCast, floorCast, stepCast, swimmerCast, wingRange } from '../src/components/aquarium/tankCast.ts'

/** A repeatable stand-in for Math.random. */
function seeded(seed = 1) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

const config = { inView: 3, stayMinMs: 50_000, stayMaxMs: 120_000, awayMinMs: 25_000, swapGapMs: 9_000 }
const nine = [11, 12, 13, 14, 15, 16, 17, 18, 19]
const inView = (cast) => [...cast.members].filter(([, member]) => member.place === 'in').map(([id]) => id)

test('a fresh tank opens with a few fish in view and the rest in the wings', () => {
  const cast = createCast()
  const changed = stepCast(cast, nine, 0, config, seeded(4))
  assert.equal(changed.length, 9)
  assert.equal(inView(cast).length, 3)
  assert.equal(cast.members.size, 9)
  for (const [, member] of cast.members) assert.ok(member.side === -1 || member.side === 1)
})

test('who starts in view depends on the roll, not on the order of the list', () => {
  const starts = new Set()
  for (let seed = 1; seed <= 12; seed += 1) {
    const cast = createCast()
    stepCast(cast, nine, 0, config, seeded(seed))
    starts.add(inView(cast).sort().join(','))
  }
  assert.ok(starts.size > 3)
})

test('a tank with no more fish than the number in view keeps them all in view', () => {
  const cast = createCast()
  stepCast(cast, [1, 2], 0, config, seeded(2))
  assert.deepEqual(inView(cast).sort(), [1, 2])
  for (let now = 0; now <= 600_000; now += 1_000) assert.deepEqual(stepCast(cast, [1, 2], now, config, seeded(now)), [])
  assert.deepEqual(inView(cast).sort(), [1, 2])
})

test('over time one leaves as another arrives, and the number in view never changes', () => {
  const cast = createCast()
  const random = seeded(7)
  stepCast(cast, nine, 0, config, random)
  const seen = new Set(inView(cast))
  let swaps = 0
  let lastSwapAt = -Infinity
  for (let now = 100; now <= 15 * 60_000; now += 100) {
    const changed = stepCast(cast, nine, now, config, random)
    if (changed.length > 0) {
      assert.equal(changed.length, 2, 'one out and one in')
      assert.ok(now - lastSwapAt >= config.swapGapMs, 'swaps are spread out')
      lastSwapAt = now
      swaps += 1
    }
    assert.equal(inView(cast).length, 3)
    for (const id of inView(cast)) seen.add(id)
  }
  // About one change every half minute, and everybody gets a turn.
  assert.ok(swaps >= 15 && swaps <= 60, `${swaps} swaps in fifteen minutes`)
  assert.equal(seen.size, 9)
})

test('a fish that has just left rests in the wings before it is called back', () => {
  const cast = createCast()
  const random = seeded(3)
  stepCast(cast, [1, 2, 3, 4], 0, { ...config, inView: 3 }, random)
  const leftAt = new Map()
  for (let now = 100; now <= 20 * 60_000; now += 100) {
    for (const id of stepCast(cast, [1, 2, 3, 4], now, config, random)) {
      const member = castPlace(cast, id)
      if (member.place === 'out') leftAt.set(id, now)
      else if (leftAt.has(id)) assert.ok(now - leftAt.get(id) >= config.awayMinMs, `fish ${id} was back after ${now - leftAt.get(id)} ms`)
    }
  }
  assert.ok(leftAt.size >= 2)
})

test('the one that has been out longest is the next one in', () => {
  const cast = createCast()
  stepCast(cast, [1, 2], 0, { ...config, inView: 1 }, seeded(1))
  const first = inView(cast)[0]
  const other = first === 1 ? 2 : 1
  // Long enough for the stay to be over.
  const changed = stepCast(cast, [1, 2], 200_000, { ...config, inView: 1 }, seeded(1))
  assert.deepEqual(changed.sort(), [1, 2])
  assert.deepEqual(inView(cast), [other])
})

test('a fish leaving heads for the wing it is told is nearer, and comes back from that side', () => {
  const cast = createCast()
  const one = { ...config, inView: 1 }
  stepCast(cast, [1, 2], 0, one, seeded(1))
  const leaver = inView(cast)[0]
  stepCast(cast, [1, 2], 200_000, one, seeded(1), { sideOf: () => -1 })
  assert.equal(castPlace(cast, leaver).place, 'out')
  assert.equal(castPlace(cast, leaver).side, -1)
  stepCast(cast, [1, 2], 500_000, one, seeded(1), { sideOf: () => 1 })
  assert.equal(castPlace(cast, leaver).place, 'in')
  assert.equal(castPlace(cast, leaver).side, -1)
})

test('something that hatches arrives in view, and the longest-staying fish makes room', () => {
  const cast = createCast()
  const random = seeded(5)
  stepCast(cast, nine, 0, config, random)
  const changed = stepCast(cast, [...nine, 99], 60_000, config, random)
  assert.ok(changed.includes(99))
  assert.equal(castPlace(cast, 99).place, 'in')
  // One too many for a moment, then one is sent off.
  let now = 60_000
  while (inView(cast).length > 3 && now < 120_000) {
    now += 100
    stepCast(cast, [...nine, 99], now, config, random)
  }
  assert.equal(inView(cast).length, 3)
  assert.equal(castPlace(cast, 99).place, 'in')
})

test('a fish that is gone is forgotten, and its place is filled', () => {
  const cast = createCast()
  const random = seeded(9)
  stepCast(cast, nine, 0, config, random)
  const gone = inView(cast)[0]
  const rest = nine.filter((id) => id !== gone)
  let now = 0
  while (inView(cast).length < 3 || cast.members.has(gone)) {
    now += 100
    stepCast(cast, rest, now, config, random)
    if (now > 60_000) break
  }
  assert.equal(cast.members.has(gone), false)
  assert.equal(inView(cast).length, 3)
})

test('while the tank sleeps nobody comes or goes', () => {
  const cast = createCast()
  const random = seeded(6)
  stepCast(cast, nine, 0, config, random)
  const before = inView(cast).sort().join(',')
  for (let now = 100; now <= 30 * 60_000; now += 1_000) {
    assert.deepEqual(stepCast(cast, nine, now, config, random, { paused: true }), [])
  }
  assert.equal(inView(cast).sort().join(','), before)
})

test('the two casts: three swimmers in view, one walker on the sand', () => {
  assert.equal(swimmerCast.inView, 3)
  assert.equal(floorCast.inView, 1)
  assert.ok(swimmerCast.awayMinMs < swimmerCast.stayMinMs)
  const floor = createCast()
  stepCast(floor, [1, 2], 0, floorCast, seeded(1))
  assert.equal(inView(floor).length, 1)
})

test('the wings are out of sight: clear of the glass by more than the fish, inside the water', () => {
  const left = wingRange(1_200, 100, -1, 0.5)
  assert.ok(left.right <= -100 && left.left >= -600 && left.left < left.right)
  const right = wingRange(1_200, 100, 1, 0.5)
  assert.ok(right.left >= 1_300 && right.right <= 1_800 && right.left < right.right)
  // A tank too narrow for the wing to hide a fish still gives a usable range.
  const tiny = wingRange(120, 100, -1, 0.5)
  assert.ok(tiny.left <= tiny.right && tiny.right <= -100)
})
