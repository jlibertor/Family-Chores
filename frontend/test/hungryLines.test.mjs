import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  hungryLineCaption,
  hungryLineCue,
  hungryLineDelayMs,
  hungryLinePace,
  hungryLines,
  hungryTiers,
  nextHungryTalker,
  presentTalkers,
  talkerIds,
  talkerNames,
} from '../src/components/aquarium/hungryLines.ts'
import { fishIds, fishNames } from '../src/components/fishtalk/fishVoices.ts'
import { eagerTankSources, tankCue, tankCueSources, tankCues } from '../src/components/aquarium/tankSounds.ts'
import { getTankMoodBehavior, hungryTankCries } from '../src/components/aquarium/tankMood.ts'

const soundsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sounds', 'fish')
const minute = 60_000

test("the tank's talkers are the talking fish lab's six characters, by the same names", () => {
  assert.deepEqual([...talkerIds], [...fishIds])
  for (const talker of talkerIds) assert.equal(talkerNames[talker], fishNames[talker])
})

test('every character has four short lines for each tier, none repeated anywhere', () => {
  const all = []
  for (const talker of talkerIds) {
    for (const tier of hungryTiers) {
      const lines = hungryLines[talker][tier]
      assert.equal(lines.length, 4, `${talker} ${tier}`)
      for (const line of lines) {
        assert.ok(line.length >= 12 && line.length <= 60, `${talker} ${tier}: "${line}" should be one short breath`)
        assert.match(line, /[.!?]$/, line)
        all.push(line)
      }
    }
  }
  assert.equal(all.length, 48)
  assert.equal(new Set(all).size, 48)
})

test('the lines nudge, they do not scold or frighten', () => {
  const all = talkerIds.flatMap((talker) => hungryTiers.flatMap((tier) => hungryLines[talker][tier]))
  for (const line of all) {
    assert.doesNotMatch(line, /\b(die|dying|dead|starv\w*|your fault|bad|lazy|hate|cry|crying)\b/i, line)
  }
  // Enough of them point at the fix: chores are what feed the tank.
  assert.ok(all.filter((line) => /chore|dishes|trash/i.test(line)).length >= 10)
})

test('each cue is one character and tier, with a clip on disk for every line', () => {
  for (const talker of talkerIds) {
    for (const tier of hungryTiers) {
      const id = hungryLineCue(talker, tier)
      assert.equal(id, `voice-${talker}-${tier}`)
      const cue = tankCue(id)
      assert.equal(cue.lazy, true)
      assert.equal(cue.files.length, hungryLines[talker][tier].length)
      assert.ok(cue.label.startsWith(talkerNames[talker]))
      cue.files.forEach((file, index) => {
        assert.equal(file, `${id}-${index + 1}.mp3`)
        const size = fs.statSync(path.join(soundsDir, file)).size
        assert.ok(size > 8_000 && size < 400_000, `${file} is ${size} bytes`)
      })
    }
  }
  assert.equal(tankCues.filter((cue) => cue.lazy).length, 12)
})

test('spoken lines are fetched when played, not warmed up with everything else on the first touch', () => {
  const eager = eagerTankSources()
  assert.ok(eager.length > 60, 'the ordinary cues are still warmed up')
  assert.ok(eager.every((source) => !source.includes('/voice-')))
  assert.ok(tankCueSources(tankCue('voice-gus-urgent')).every((source) => !eager.includes(source)))
  assert.ok(eager.includes('/sounds/fish/fish-delight-1.mp3'))
})

test('the caption names who is speaking and carries the words of that take', () => {
  assert.equal(hungryLineCaption('gus', 'hungry', 0), 'Gus: “No rush. But I could eat.”')
  assert.equal(hungryLineCaption('crab', 'urgent', 3), `Crab: “${hungryLines.crab.urgent[3]}”`)
  assert.equal(hungryLineCaption('benny', 'hungry', 4), null)
  assert.equal(hungryLineCaption('benny', 'hungry', -1), null)
})

test('only a hungry tank speaks, more often the hungrier it is, and far less often than it used to cry', () => {
  for (const mood of ['happy', 'content', 'peckish']) assert.equal(hungryLinePace(mood), null, mood)
  const hungry = hungryLinePace('hungry')
  const very = hungryLinePace('very_hungry')
  const starving = hungryLinePace('sad')
  assert.equal(hungry.tier, 'hungry')
  assert.equal(very.tier, 'urgent')
  assert.equal(starving.tier, 'urgent')
  assert.ok(hungry.minMs > very.minMs && very.minMs > starving.minMs)
  assert.ok(hungry.maxMs > very.maxMs && very.maxMs > starving.maxMs)

  // Against the crying each mood used to do: on average at least four times rarer, and never under three minutes apart.
  for (const [mood, pace] of [['hungry', hungry], ['very_hungry', very], ['sad', starving]]) {
    const old = getTankMoodBehavior(mood)
    assert.ok(pace.minMs >= 3 * minute, mood)
    assert.ok(pace.minMs > old.vocalIntervalMaxMs, `${mood}: the shortest wait is longer than the longest gap between cries was`)
    assert.ok(pace.minMs + pace.maxMs >= 4 * (old.vocalIntervalMinMs + old.vocalIntervalMaxMs), `${mood}: four times rarer on average`)
  }
  assert.equal(hungryTankCries, false, 'and the crying itself is still off')
})

test('the wait is spread across the range, and the first one is sooner but never at once', () => {
  const pace = hungryLinePace('hungry')
  assert.equal(hungryLineDelayMs(pace, 0, false), 8 * minute)
  assert.equal(hungryLineDelayMs(pace, 1, false), 14 * minute)
  assert.equal(hungryLineDelayMs(pace, 0.5, false), 11 * minute)
  assert.equal(hungryLineDelayMs(pace, 0, true), 3.2 * minute)
  assert.equal(hungryLineDelayMs(pace, 1, true), 8 * minute)
  // A roll outside 0..1 cannot produce a wait outside the range.
  assert.equal(hungryLineDelayMs(pace, -3, false), 8 * minute)
  assert.equal(hungryLineDelayMs(pace, 7, false), 14 * minute)
  for (const mood of ['hungry', 'very_hungry', 'sad']) assert.ok(hungryLineDelayMs(hungryLinePace(mood), 0, true) >= minute, mood)
})

test('only characters that are in the tank speak', () => {
  // A young tank: Benny and a crab, Gus away. Sheldon is always by the plants.
  assert.deepEqual(presentTalkers({ speciesIds: ['benny-fish', 'crab', 'clownfish'], turtlePhase: 'away' }), ['benny', 'sheldon', 'crab'])
  // Everyone in, Gus crossing.
  assert.deepEqual(
    presentTalkers({ speciesIds: new Set(['benny-fish', 'pufferfish', 'crab', 'happy-jellyfish', 'danio']), turtlePhase: 'crossing' }),
    [...talkerIds],
  )
  assert.ok(presentTalkers({ speciesIds: [], turtlePhase: 'arrived' }).includes('gus'))
  // An older Worker sends no turtle at all; an empty tank still has Sheldon.
  assert.deepEqual(presentTalkers({ speciesIds: [], turtlePhase: undefined }), ['sheldon'])
  assert.deepEqual(presentTalkers({ speciesIds: [], turtlePhase: null }), ['sheldon'])
})

test('they take turns round the tank, skipping anyone who is away', () => {
  const everyone = [...talkerIds]
  let last = 'benny'
  const order = []
  for (let turn = 0; turn < 7; turn += 1) order.push((last = nextHungryTalker(everyone, last, 0.5)))
  assert.deepEqual(order, ['pufferfish', 'gus', 'sheldon', 'crab', 'jellyfish', 'benny', 'pufferfish'])

  const some = ['benny', 'sheldon', 'crab']
  assert.equal(nextHungryTalker(some, 'benny', 0), 'sheldon')
  assert.equal(nextHungryTalker(some, 'sheldon', 0), 'crab')
  assert.equal(nextHungryTalker(some, 'crab', 0), 'benny')
  // Whoever spoke last has since left the tank: carry on from where they were.
  assert.equal(nextHungryTalker(some, 'gus', 0), 'sheldon')
  // Alone in the tank, Sheldon keeps the floor.
  assert.equal(nextHungryTalker(['sheldon'], 'sheldon', 0), 'sheldon')
  assert.equal(nextHungryTalker([], 'benny', 0), null)
})

test('with nobody having spoken yet, chance picks who starts', () => {
  const everyone = [...talkerIds]
  assert.equal(nextHungryTalker(everyone, null, 0), 'benny')
  assert.equal(nextHungryTalker(everyone, null, 0.5), 'sheldon')
  assert.equal(nextHungryTalker(everyone, null, 0.999), 'jellyfish')
  assert.equal(nextHungryTalker(everyone, null, 1), 'jellyfish')
  assert.equal(nextHungryTalker(['crab'], null, 0.7), 'crab')
  const starts = new Set(Array.from({ length: 60 }, (_, index) => nextHungryTalker(everyone, null, index / 60)))
  assert.equal(starts.size, 6)
})
