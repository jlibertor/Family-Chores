import assert from 'node:assert/strict'
import test from 'node:test'

import {
  creatureMoveDurationsMs,
  creatureTapCoolingMs,
  creatureTapMemoryMs,
  describeCreatureMove,
  findTappedCreature,
  getCreatureMoveKind,
  getCreatureMoveTarget,
  getScootBounce,
  getSpeciesReactionMode,
  getSpeciesReactionSpeedScale,
  getTapTemperament,
  isCreatureMoveActive,
  registerCreatureTap,
} from '../src/components/aquarium/creatureTaps.ts'

const t0 = 50_000
const tapRight = { x: 500, y: 300 }
const here = { x: 400, y: 300 }

test('every species has a temperament; the bold come, the shy go, the calm shrug', () => {
  assert.equal(getTapTemperament('benny-fish'), 'bold')
  assert.equal(getTapTemperament('danio'), 'bold')
  assert.equal(getTapTemperament('angelfish'), 'shy')
  assert.equal(getTapTemperament('happy-jellyfish'), 'calm')
  assert.equal(getTapTemperament('lobster'), 'floor')
  assert.equal(getTapTemperament('clam'), 'rooted')
  assert.equal(getTapTemperament('pleco'), 'aloof')
  // One knock: a bold fish comes over, a shy one flinches, a calm one just sidles.
  assert.equal(getSpeciesReactionMode('bold', 'startled'), 'curious')
  assert.equal(getSpeciesReactionMode('shy', 'startled'), 'startled')
  assert.equal(getSpeciesReactionMode('calm', 'startled'), 'wary')
  // Lots of knocks: the bold bustle, the shy only ever reach a standoff, the calm never bustle.
  assert.equal(getSpeciesReactionMode('bold', 'engaged'), 'engaged')
  assert.equal(getSpeciesReactionMode('shy', 'engaged'), 'wary')
  assert.equal(getSpeciesReactionMode('calm', 'engaged'), 'curious')
  // The floor crew reads it straight.
  assert.equal(getSpeciesReactionMode('floor', 'curious'), 'curious')
  assert.ok(getSpeciesReactionSpeedScale('calm') < 1)
  assert.ok(getSpeciesReactionSpeedScale('bold') > 1)
})

test('the clam escalates: blink, shut, scoot, scoot, sulk', () => {
  assert.equal(getCreatureMoveKind('clam', 1), 'blink')
  assert.equal(getCreatureMoveKind('clam', 2), 'shut')
  assert.equal(getCreatureMoveKind('clam', 3), 'scoot')
  assert.equal(getCreatureMoveKind('clam', 4), 'scoot')
  assert.equal(getCreatureMoveKind('clam', 5), 'sulk')
  assert.equal(getCreatureMoveKind('clam', 6), 'sulk')
})

test('the lobster snaps twice and then charges; the crab scuttles then stands its ground', () => {
  assert.equal(getCreatureMoveKind('lobster', 1), 'snap')
  assert.equal(getCreatureMoveKind('lobster', 2), 'snap')
  assert.equal(getCreatureMoveKind('lobster', 3), 'charge')
  assert.equal(getCreatureMoveKind('crab', 1), 'sidestep')
  assert.equal(getCreatureMoveKind('crab', 3), 'snap')
})

test('the rest: puffer puffs, Benny rolls then zooms, danio zooms, jelly glows, seahorse turns away, pleco ignores you', () => {
  assert.equal(getCreatureMoveKind('pufferfish', 1), 'puff')
  assert.equal(getCreatureMoveKind('benny-fish', 1), 'flip')
  assert.equal(getCreatureMoveKind('benny-fish', 3), 'zoom')
  assert.equal(getCreatureMoveKind('danio', 1), 'zoom')
  assert.equal(getCreatureMoveKind('happy-jellyfish', 2), 'glow')
  assert.equal(getCreatureMoveKind('seahorse', 1), 'wiggle')
  assert.equal(getCreatureMoveKind('seahorse', 2), 'turn-away')
  assert.equal(getCreatureMoveKind('angelfish', 1), 'turn-away')
  assert.equal(getCreatureMoveKind('starfish', 2), 'twirl')
  assert.equal(getCreatureMoveKind('clownfish', 1), 'wiggle')
  assert.equal(getCreatureMoveKind('clownfish', 3), 'zoom')
  assert.equal(getCreatureMoveKind('pleco', 1), null)
  assert.equal(getCreatureMoveKind('pleco', 6), null)
})

test('taps on a creature add up, cool off one per three seconds, and are forgotten after twelve', () => {
  let state = registerCreatureTap(null, 'clam', tapRight, here, t0)
  assert.equal(state.count, 1)
  assert.equal(state.move?.kind, 'blink')
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 500)
  assert.equal(state.count, 2)
  assert.equal(state.move?.kind, 'shut')
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 1_000)
  assert.equal(state.count, 3)
  assert.equal(state.move?.kind, 'scoot')
  // One cooled off: 3 - 1 + 1 = 3 again.
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 1_000 + creatureTapCoolingMs)
  assert.equal(state.count, 3)
  // Long enough and the clam forgets you entirely.
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 1_000 + creatureTapCoolingMs + creatureTapMemoryMs + 1)
  assert.equal(state.count, 1)
  assert.equal(state.move?.kind, 'blink')
})

test('a pleco tap registers but makes no move', () => {
  const state = registerCreatureTap(null, 'pleco', tapRight, here, t0)
  assert.equal(state.count, 1)
  assert.equal(state.move, null)
  assert.equal(isCreatureMoveActive(state.move, t0), false)
})

test('moves last their stated time and a repeat poke stretches the puff', () => {
  const once = registerCreatureTap(null, 'pufferfish', tapRight, here, t0)
  assert.equal(once.move?.until, t0 + creatureMoveDurationsMs.puff)
  assert.equal(isCreatureMoveActive(once.move, t0 + creatureMoveDurationsMs.puff - 1), true)
  assert.equal(isCreatureMoveActive(once.move, t0 + creatureMoveDurationsMs.puff), false)
  const thrice = registerCreatureTap(registerCreatureTap(once, 'pufferfish', tapRight, here, t0 + 100), 'pufferfish', tapRight, here, t0 + 200)
  assert.ok((thrice.move?.until ?? 0) - (thrice.move?.startedAt ?? 0) > creatureMoveDurationsMs.puff)
})

test('the clam scoots away from the finger in three bouncing hops, then back the other way', () => {
  let state = registerCreatureTap(null, 'clam', tapRight, here, t0)
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 100)
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 200)
  const scoot = state.move
  assert.equal(scoot?.kind, 'scoot')
  assert.equal(scoot?.away, -1, 'the tap was to the right, so it hops left')
  const swimmer = { x: 400, y: 300, speed: 0.03 }
  const start = getCreatureMoveTarget(scoot, swimmer, 100, 1200, 700, scoot.startedAt + 1)
  const end = getCreatureMoveTarget(scoot, swimmer, 100, 1200, 700, scoot.until - 1)
  assert.equal(start?.y, 300, 'stays on the floor')
  assert.ok(start?.x === 400)
  assert.ok((end?.x ?? 0) < 400 - 100, `three half-sprite hops left: ${end?.x}`)
  // The bounce rises mid-hop and is flat between hops.
  const midHop = getScootBounce(scoot, 100, scoot.startedAt + (scoot.until - scoot.startedAt) * (0.5 / 3.6))
  assert.ok(midHop > 10)
  assert.equal(getScootBounce(scoot, 100, scoot.until - 1), 0)
  // The fourth tap scoots back the other way.
  state = registerCreatureTap(state, 'clam', tapRight, here, t0 + 300)
  assert.equal(state.move?.kind, 'scoot')
  assert.equal(state.move?.away, 1)
})

test('the lobster backs off a step facing the finger, then charges it along the floor', () => {
  const swimmer = { x: 400, y: 600, speed: 0.03 }
  let state = registerCreatureTap(null, 'lobster', tapRight, swimmer, t0)
  const snap = getCreatureMoveTarget(state.move, swimmer, 120, 1200, 700, t0 + 10)
  assert.ok((snap?.x ?? 0) < 400, 'half a step back, away from the finger')
  assert.equal(snap?.y, 600)
  assert.equal(snap?.facing, 1, 'faces the finger while clacking')
  state = registerCreatureTap(state, 'lobster', tapRight, swimmer, t0 + 100)
  state = registerCreatureTap(state, 'lobster', tapRight, swimmer, t0 + 200)
  assert.equal(state.move?.kind, 'charge')
  const charge = getCreatureMoveTarget(state.move, swimmer, 120, 1200, 700, t0 + 300)
  assert.equal(charge?.x, 500, 'straight at the finger')
  assert.equal(charge?.y, 600, 'along the floor')
  assert.ok((charge?.speed ?? 0) > snap.speed)
})

test('a zoom is a lap: the far end of the glass first, then back to the finger', () => {
  const swimmer = { x: 300, y: 300, speed: 0.03 }
  const state = registerCreatureTap(null, 'danio', tapRight, swimmer, t0)
  const out = getCreatureMoveTarget(state.move, swimmer, 100, 1200, 700, t0 + 100)
  const back = getCreatureMoveTarget(state.move, swimmer, 100, 1200, 700, state.move.until - 100)
  assert.ok((out?.x ?? 0) > 1_000, 'bolts for the far side')
  assert.equal(back?.x, 500)
  assert.equal(back?.y, 300)
})

test('a shy fish turns its back: retreats and keeps facing away', () => {
  const swimmer = { x: 400, y: 300, speed: 0.03 }
  const state = registerCreatureTap(null, 'angelfish', tapRight, swimmer, t0)
  const target = getCreatureMoveTarget(state.move, swimmer, 100, 1200, 700, t0 + 100)
  assert.ok((target?.x ?? 0) < 400)
  assert.equal(target?.facing, -1)
})

test('moves without motion have no target (the CSS does the work)', () => {
  const swimmer = { x: 400, y: 300, speed: 0.03 }
  for (const species of ['happy-jellyfish', 'benny-fish', 'starfish', 'clownfish']) {
    const state = registerCreatureTap(null, species, tapRight, swimmer, t0)
    assert.equal(getCreatureMoveTarget(state.move, swimmer, 100, 1200, 700, t0 + 10), null, species)
  }
})

test('only the big escalations get a kiosk notice', () => {
  assert.equal(describeCreatureMove('clam', 'blink'), null)
  assert.ok(describeCreatureMove('clam', 'shut'))
  assert.ok(describeCreatureMove('clam', 'sulk'))
  assert.ok(describeCreatureMove('lobster', 'charge'))
  assert.equal(describeCreatureMove('lobster', 'snap'), null)
  assert.equal(describeCreatureMove('benny-fish', 'flip'), null)
})

test('a tap lands on the nearest creature within its hit radius, or nothing', () => {
  const fish = [
    { id: 1, x: 100, y: 100, size: 100 },
    { id: 2, x: 160, y: 100, size: 100 },
    { id: 3, x: 800, y: 500, size: 100 },
  ]
  assert.equal(findTappedCreature(fish, 140, 100)?.id, 2)
  assert.equal(findTappedCreature(fish, 110, 100)?.id, 1)
  assert.equal(findTappedCreature(fish, 400, 400), null)
  assert.equal(findTappedCreature(fish, 800, 560), null) // 60px away, radius is 55
})
