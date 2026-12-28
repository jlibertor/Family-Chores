import assert from 'node:assert/strict'
import test from 'node:test'

import {
  auditionLine,
  blindOrder,
  blindPlays,
  defaultVoiceSettings,
  defaultVoiceStyles,
  describeBlindTally,
  emptyBlindTally,
  fishIds,
  fishKinds,
  fishNames,
  forEachFish,
  isFishId,
  longestRun,
  nextFish,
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
})

test('there are six characters, and going round the tank visits each in turn', () => {
  assert.deepEqual([...fishIds], ['benny', 'pufferfish', 'gus', 'sheldon', 'crab', 'jellyfish'])
  for (const fish of fishIds) {
    assert.ok(fishNames[fish])
    assert.ok(fishKinds[fish].length > 5 && fishKinds[fish].length < 30, fish)
    assert.equal(isFishId(fish), true)
  }
  assert.equal(isFishId('shark'), false)
  assert.equal(isFishId(null), false)

  // With nobody having spoken, Benny goes first; after the last one it comes back round to him.
  assert.equal(nextFish(null), 'benny')
  const round = []
  let last = null
  for (let turn = 0; turn < 7; turn += 1) round.push((last = nextFish(last)))
  assert.deepEqual(round, [...fishIds, 'benny'])

  const fresh = forEachFish(() => [])
  assert.deepEqual(Object.keys(fresh), [...fishIds])
  assert.notEqual(fresh.benny, fresh.gus, 'each character gets its own value')
})

test('every character starts on a voice and a direction of its own', () => {
  const settings = fishIds.map((fish) => defaultVoiceSettings[fish])
  assert.equal(new Set(settings.map((entry) => entry.cloud.voice)).size, fishIds.length, 'Cloudflare voices')
  assert.equal(new Set(settings.map((entry) => entry.openai.voice)).size, fishIds.length, 'OpenAI voices')
  assert.equal(new Set(fishIds.map((fish) => defaultVoiceStyles[fish])).size, fishIds.length, 'directions')
  for (const fish of fishIds) {
    const entry = defaultVoiceSettings[fish]
    assert.equal(entry.engine, 'cloud', fish)
    assert.equal(entry.openai.style, defaultVoiceStyles[fish])
    assert.ok(entry.openai.style.length > 40 && entry.openai.style.length <= 400, fish)
    assert.match(entry.openai.voice, /^openai:[a-z]+$/)
    for (const rate of [entry.cloud.rate, entry.openai.rate, entry.tablet.rate]) {
      assert.ok(rate >= rateRange.min && rate <= rateRange.max, `${fish} rate ${rate}`)
    }
    assert.ok(entry.tablet.pitch >= pitchRange.min && entry.tablet.pitch <= pitchRange.max, fish)
  }
  // Gus is the slow, low one: the only voice that is not lifted.
  const lifted = fishIds.filter((fish) => defaultVoiceSettings[fish].openai.rate < 1)
  assert.deepEqual(lifted, ['gus'])
  assert.ok(defaultVoiceSettings.gus.tablet.rate < 1 && defaultVoiceSettings.gus.tablet.pitch < 1)
  assert.ok(defaultVoiceSettings.crab.tablet.rate > 1, 'the crab is the brisk one')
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
  assert.equal(blindPlays, 12, 'two plays of each of the six')
  for (let seed = 1; seed <= 200; seed += 1) {
    const order = blindOrder(blindPlays, seeded(seed))
    assert.equal(order.length, 12)
    for (const fish of fishIds) assert.equal(order.filter((entry) => entry === fish).length, 2, `seed ${seed}: ${fish}`)
    assert.ok(longestRun(order) <= 3, `seed ${seed}: ${order.join(',')}`)
  }
  const orders = new Set(Array.from({ length: 50 }, (_, index) => blindOrder(blindPlays, seeded(index + 1)).join(',')))
  assert.ok(orders.size > 20, 'orders vary from round to round')

  // A round among just two of them still splits evenly and avoids streaks.
  const pair = ['benny', 'pufferfish']
  for (let seed = 1; seed <= 200; seed += 1) {
    const order = blindOrder(10, seeded(seed), pair)
    assert.equal(order.filter((fish) => fish === 'benny').length, 5, `seed ${seed}`)
    assert.ok(longestRun(order) <= 3, `seed ${seed}: ${order.join(',')}`)
  }
})

test('a round that does not divide evenly gives the spare plays to different fish', () => {
  for (let seed = 1; seed <= 50; seed += 1) {
    const order = blindOrder(9, seeded(seed))
    assert.equal(order.length, 9)
    const counts = fishIds.map((fish) => order.filter((entry) => entry === fish).length)
    assert.ok(counts.every((count) => count === 1 || count === 2), `seed ${seed}: ${counts}`)
    assert.equal(counts.filter((count) => count === 2).length, 3)
  }
  const odd = blindOrder(7, seeded(3), ['benny', 'pufferfish'])
  const benny = odd.filter((fish) => fish === 'benny').length
  assert.ok(benny === 3 || benny === 4)
  // Fewer plays than fish: nobody is heard twice.
  assert.equal(new Set(blindOrder(4, seeded(9))).size, 4)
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
  assert.deepEqual(Object.keys(emptyBlindTally().byFish), [...fishIds])
  assert.equal(describeBlindTally(tally), 'Benny 1/2, Pufferfish 1/1')
  assert.equal(describeBlindTally(emptyBlindTally()), '')

  // A tally saved when there were only two fish takes a play for a later character.
  const old = { plays: 2, correct: 2, byFish: { benny: { plays: 1, correct: 1 }, pufferfish: { plays: 1, correct: 1 } } }
  const grown = recordBlindPlay(old, 'gus', 'crab')
  assert.deepEqual(grown.byFish.gus, { plays: 1, correct: 0 })
  assert.equal(describeBlindTally(grown), 'Benny 1/1, Pufferfish 1/1, Gus 0/1')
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

test('a character added after settings were saved starts on the engine Benny was left on', () => {
  // A device that had moved its two fish to the OpenAI voices, saved before the other four existed.
  const moved = sanitizeVoiceSettings({
    benny: { ...defaultVoiceSettings.benny, engine: 'openai' },
    pufferfish: { ...defaultVoiceSettings.pufferfish, engine: 'tablet' },
  })
  assert.equal(moved.pufferfish.engine, 'tablet', 'a saved choice is kept')
  for (const fish of ['gus', 'sheldon', 'crab', 'jellyfish']) {
    assert.equal(moved[fish].engine, 'openai', fish)
    // Everything else about the newcomer is its own starting point.
    assert.deepEqual({ ...moved[fish], engine: 'cloud' }, defaultVoiceSettings[fish])
  }
  // Saved again, the newcomers keep whatever they are then set to.
  const again = sanitizeVoiceSettings({ ...moved, gus: { ...moved.gus, engine: 'cloud' } })
  assert.equal(again.gus.engine, 'cloud')
  assert.equal(again.crab.engine, 'openai')
  // With nothing saved for Benny there is nothing to follow.
  assert.equal(sanitizeVoiceSettings({ pufferfish: { engine: 'openai' } }).gus.engine, 'cloud')
})
