import assert from 'node:assert/strict'
import test from 'node:test'

import {
  getTankMoodBehavior,
  hungryTankCries,
  moodHasVocal,
  moodVocalCue,
  tankMoodBehaviors,
} from '../src/components/aquarium/tankMood.ts'

const moods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']

test('every aquarium mood has a centralized behavior profile', () => {
  assert.deepEqual(Object.keys(tankMoodBehaviors), moods)
  for (const mood of moods) {
    assert.strictEqual(getTankMoodBehavior(mood), tankMoodBehaviors[mood])
  }
})

test('motion becomes strongly slower and more lethargic as the tank worsens', () => {
  const behaviors = moods.map(getTankMoodBehavior)

  for (let index = 1; index < behaviors.length; index += 1) {
    const better = behaviors[index - 1]
    const worse = behaviors[index]
    assert.ok(better.cruiseSpeedMultiplier > worse.cruiseSpeedMultiplier)
    assert.ok(better.reactionSpeedMultiplier > worse.reactionSpeedMultiplier)
    assert.ok(better.pauseMinMs < worse.pauseMinMs)
    assert.ok(better.pauseMaxMs < worse.pauseMaxMs)
    assert.ok(better.bubbleIntervalMs < worse.bubbleIntervalMs)
  }

  assert.ok(behaviors[0].cruiseSpeedMultiplier >= behaviors.at(-1).cruiseSpeedMultiplier * 9)
  assert.ok(behaviors[0].reactionSpeedMultiplier >= behaviors.at(-1).reactionSpeedMultiplier * 5)
})

test('visual atmosphere moves monotonically from sparkle to gloom', () => {
  const behaviors = moods.map(getTankMoodBehavior)

  for (let index = 1; index < behaviors.length; index += 1) {
    const better = behaviors[index - 1]
    const worse = behaviors[index]
    assert.ok(better.sparkleIntensity >= worse.sparkleIntensity)
    assert.ok(better.gloomIntensity <= worse.gloomIntensity)
  }

  assert.equal(behaviors[0].sparkleIntensity, 1)
  assert.equal(behaviors[0].gloomIntensity, 0)
  assert.equal(behaviors.at(-1).sparkleIntensity, 0)
  assert.equal(behaviors.at(-1).gloomIntensity, 1)
})

test('the emotional extremes use delight and moan ambience', () => {
  const happy = getTankMoodBehavior('happy')
  const sad = getTankMoodBehavior('sad')

  assert.equal(happy.vocalStyle, 'delight')
  assert.equal(sad.vocalStyle, 'moan')
  assert.ok(sad.vocalVolume > happy.vocalVolume)
  assert.ok(sad.vocalIntervalMaxMs <= happy.vocalIntervalMinMs)
})

test('a hungry tank does not cry, at any level of hunger', () => {
  assert.equal(hungryTankCries, false)
  for (const mood of ['hungry', 'very_hungry', 'sad']) {
    const { vocalStyle } = getTankMoodBehavior(mood)
    assert.notEqual(vocalStyle, 'quiet', `${mood} still has its timing in the table, for spoken lines later`)
    assert.equal(moodHasVocal(vocalStyle), false, mood)
    for (const roll of [0, 0.3, 0.64, 0.66, 0.99]) assert.equal(moodVocalCue(vocalStyle, roll), null, `${mood} at ${roll}`)
  }
  // Content and peckish tanks were already quiet.
  for (const mood of ['content', 'peckish']) assert.equal(moodVocalCue(getTankMoodBehavior(mood).vocalStyle, 0.5), null, mood)
})

test('a happy tank still cheers, mostly with the delight clips', () => {
  const { vocalStyle } = getTankMoodBehavior('happy')
  assert.equal(moodHasVocal(vocalStyle), true)
  assert.equal(moodVocalCue(vocalStyle, 0), 'fish-delight')
  assert.equal(moodVocalCue(vocalStyle, 0.69), 'fish-delight')
  assert.equal(moodVocalCue(vocalStyle, 0.7), 'small-creature-happy')
  assert.equal(moodVocalCue(vocalStyle, 0.99), 'small-creature-happy')
})

test('with the cries switched back on, the hungry moods sound as they did', () => {
  assert.equal(moodHasVocal('complaint', true), true)
  assert.equal(moodHasVocal('moan', true), true)
  assert.equal(moodHasVocal('quiet', true), false)
  // Hungry: mostly the complaint. Very hungry and starving: mostly the grumble.
  assert.equal(moodVocalCue('complaint', 0.69, true), 'hungry-complaint')
  assert.equal(moodVocalCue('complaint', 0.7, true), 'tank-grumble')
  assert.equal(moodVocalCue('moan', 0.64, true), 'tank-grumble')
  assert.equal(moodVocalCue('moan', 0.65, true), 'hungry-complaint')
  assert.equal(moodVocalCue('quiet', 0.1, true), null)
  assert.equal(moodVocalCue('delight', 0.1, true), 'fish-delight')
})
