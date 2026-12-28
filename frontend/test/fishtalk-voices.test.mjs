import assert from 'node:assert/strict'
import test from 'node:test'

import {
  auditionLine,
  blindOrder,
  defaultVoiceSettings,
  emptyBlindTally,
  fishIds,
  longestRun,
  otherFish,
  pitchRange,
  rateRange,
  recordBlindPlay,
  sampleLines,
  sanitizeVoiceSettings,
} from '../src/components/fishtalk/fishVoices.ts'

/** Small deterministic generator so a failing order can be reproduced. */
function seeded(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

test('each fish has ten short lines that fit one cloud voice call', () => {
  for (const fish of fishIds) {
    assert.equal(sampleLines[fish].length, 10)
    assert.equal(new Set(sampleLines[fish]).size, 10)
    for (const line of sampleLines[fish]) assert.ok(line.length > 10 && line.length <= 120, line)
  }
  assert.ok(auditionLine.length <= 120)
  assert.equal(otherFish('benny'), 'pufferfish')
  assert.equal(otherFish('pufferfish'), 'benny')
})

test('both fish start pitched high, like small animals, and still differ from each other', () => {
  const { benny, pufferfish } = defaultVoiceSettings
  // Well above a natural voice on both engines.
  for (const fish of [benny, pufferfish]) {
    assert.ok(fish.cloud.rate >= 1.25 && fish.cloud.rate <= rateRange.max, 'cloud pitch')
    assert.ok(fish.tablet.pitch >= 1.25 && fish.tablet.pitch <= pitchRange.max, 'tablet pitch')
  }
  // Told apart by the voice itself on the cloud engine, and by pitch and pace on the tablet's.
  assert.notEqual(benny.cloud.voice, pufferfish.cloud.voice)
  assert.ok(benny.tablet.pitch > pufferfish.tablet.pitch)
  assert.ok(benny.tablet.rate > 1 && pufferfish.tablet.rate < 1)
  assert.deepEqual([benny.cloud.voice, benny.cloud.rate], ['helena', 1.32])
})

test('a blind round is balanced, shuffled and free of long streaks', () => {
  for (let seed = 1; seed <= 200; seed += 1) {
    const order = blindOrder(10, seeded(seed))
    assert.equal(order.length, 10)
    assert.equal(order.filter((fish) => fish === 'benny').length, 5, `seed ${seed}`)
    assert.ok(longestRun(order) <= 3, `seed ${seed}: ${order.join(',')}`)
  }
  const orders = new Set(Array.from({ length: 50 }, (_, index) => blindOrder(10, seeded(index + 1)).join(',')))
  assert.ok(orders.size > 20, 'orders vary from round to round')
})

test('an odd round gives one fish a single extra play', () => {
  const order = blindOrder(7, seeded(3))
  assert.equal(order.length, 7)
  const benny = order.filter((fish) => fish === 'benny').length
  assert.ok(benny === 3 || benny === 4)
  assert.deepEqual(blindOrder(0), [])
  assert.deepEqual(blindOrder(-2), [])
})

test('longestRun counts the longest streak', () => {
  assert.equal(longestRun([]), 0)
  assert.equal(longestRun(['benny']), 1)
  assert.equal(longestRun(['benny', 'benny', 'pufferfish', 'pufferfish', 'pufferfish', 'benny']), 3)
})

test('blind plays are tallied overall and per fish', () => {
  let tally = emptyBlindTally()
  tally = recordBlindPlay(tally, 'benny', 'benny')
  tally = recordBlindPlay(tally, 'benny', 'pufferfish')
  tally = recordBlindPlay(tally, 'pufferfish', 'pufferfish')
  assert.equal(tally.plays, 3)
  assert.equal(tally.correct, 2)
  assert.deepEqual(tally.byFish.benny, { plays: 2, correct: 1 })
  assert.deepEqual(tally.byFish.pufferfish, { plays: 1, correct: 1 })
  assert.deepEqual(emptyBlindTally().byFish.benny, { plays: 0, correct: 0 }, 'recording does not mutate a shared default')
})

test('saved voice settings are rebuilt field by field', () => {
  assert.deepEqual(sanitizeVoiceSettings(null), defaultVoiceSettings)
  assert.deepEqual(sanitizeVoiceSettings('garbage'), defaultVoiceSettings)

  const restored = sanitizeVoiceSettings({
    benny: {
      engine: 'tablet',
      tablet: { voiceURI: 'Google UK English Male', rate: 99, pitch: -4, volume: 0.5 },
      cloud: { voice: 'atlas', rate: 'fast' },
    },
    pufferfish: { engine: 'gramophone', cloud: { voice: '' } },
  })
  assert.equal(restored.benny.engine, 'tablet')
  assert.equal(restored.benny.tablet.voiceURI, 'Google UK English Male')
  assert.equal(restored.benny.tablet.rate, rateRange.max)
  assert.equal(restored.benny.tablet.pitch, pitchRange.min)
  assert.equal(restored.benny.tablet.volume, 0.5)
  assert.equal(restored.benny.cloud.voice, 'atlas')
  assert.equal(restored.benny.cloud.rate, defaultVoiceSettings.benny.cloud.rate)
  assert.deepEqual(restored.pufferfish, defaultVoiceSettings.pufferfish)
})
