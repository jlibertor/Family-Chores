import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  defaultHungryLineSchedule,
  householdClock,
  hungryLineCaption,
  hungryLineCheckMs,
  hungryLineCue,
  hungryLineDue,
  hungryLines,
  hungryTier,
  hungryTiers,
  movingTalkers,
  nextHungryTalker,
  noteHungryLine,
  parseHungryLineLog,
  presentTalkers,
  readHungryLineSchedule,
  talkerIds,
  talkerNames,
  talkerSpeciesId,
} from '../src/components/aquarium/hungryLines.ts'
import { guestHellos, helloCaption, helloCue } from '../src/components/aquarium/tankHellos.ts'
import { fishIds, fishNames } from '../src/components/fishtalk/fishVoices.ts'
import { eagerTankSources, tankCue, tankCueSources, tankCues } from '../src/components/aquarium/tankSounds.ts'
import { hungryTankCries } from '../src/components/aquarium/tankMood.ts'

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
  // Twelve hungry cues and the six hello cues.
  // 12 hungry cues, 6 hellos, and the 42 small-talk cues (tankSmallTalk.ts).
  assert.equal(tankCues.filter((cue) => cue.lazy).length, 60)
})

test("each character has two short hellos for a guest, recorded, with the speaker's name on the caption", () => {
  const all = []
  for (const talker of talkerIds) {
    const lines = guestHellos[talker]
    assert.equal(lines.length, 2, talker)
    const cue = tankCue(helloCue(talker))
    assert.equal(cue.id, `voice-${talker}-hello`)
    assert.equal(cue.lazy, true)
    assert.equal(cue.files.length, 2)
    lines.forEach((line, index) => {
      assert.ok(line.length >= 12 && line.length <= 45, line)
      assert.match(line, /hello|welcome|good day/i, `${line} should plainly be a greeting`)
      // A guest is nobody the tank knows: no names, nothing personal, and no asking for chores.
      assert.doesNotMatch(line, /chore|hungry|feed/i, line)
      assert.equal(helloCaption(talker, index), `${talkerNames[talker]}: “${line}”`)
      const size = fs.statSync(path.join(soundsDir, cue.files[index])).size
      assert.ok(size > 8_000 && size < 400_000, `${cue.files[index]} is ${size} bytes`)
      all.push(line)
    })
    assert.equal(helloCaption(talker, 2), null)
  }
  assert.equal(new Set(all).size, 12)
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

test('only a hungry tank speaks, and a very hungry or starving one uses the urgent lines', () => {
  for (const mood of ['happy', 'content', 'peckish']) assert.equal(hungryTier(mood), null, mood)
  assert.equal(hungryTier('hungry'), 'hungry')
  assert.equal(hungryTier('very_hungry'), 'urgent')
  assert.equal(hungryTier('sad'), 'urgent')
  assert.equal(hungryTankCries, false, 'and the crying itself is still off')
})

test('the starting rule is six a day, half an hour apart, from 6 pm to 9 pm', () => {
  assert.deepEqual(defaultHungryLineSchedule, { max: 6, from: '18:00', until: '21:00', gapMinutes: 30 })
  // What the Worker sends is read as it is.
  assert.deepEqual(readHungryLineSchedule({ max: 4, from: '16:30', until: '19:00', gap_minutes: 45 }), {
    max: 4,
    from: '16:30',
    until: '19:00',
    gapMinutes: 45,
  })
  assert.equal(readHungryLineSchedule({ max: 0, from: '18:00', until: '21:00', gap_minutes: 30 }).max, 0)
  // An older Worker sends nothing, and anything odd falls back.
  for (const raw of [undefined, null, 'six', {}, { from: '21:00', until: '18:00' }, { max: 2.5, gap_minutes: 0 }]) {
    assert.deepEqual(readHungryLineSchedule(raw), defaultHungryLineSchedule, JSON.stringify(raw))
  }
})

test('the household clock is Pacific time, whatever the screen thinks', () => {
  // 02:30 UTC on 29 December is 6:30 pm on the 28th in the kitchen.
  assert.deepEqual(householdClock(Date.UTC(2026, 11, 29, 2, 30)), { day: '2026-12-28', minutes: 18 * 60 + 30 })
  // Summer time: 01:00 UTC on 2 July is 6 pm on the 1st.
  assert.deepEqual(householdClock(Date.UTC(2026, 6, 2, 1, 0)), { day: '2026-07-01', minutes: 18 * 60 })
  // Midnight is 0, not 24.
  assert.deepEqual(householdClock(Date.UTC(2026, 11, 29, 8, 0)), { day: '2026-12-29', minutes: 0 })
})

/** A whole household day on the default rule, checked as often as the tank checks, with the tank hungry throughout. */
function runDay(schedule, hungryFrom = 0, startLog = parseHungryLineLog(null)) {
  const midnight = Date.UTC(2026, 11, 28, 8, 0) // 00:00 Pacific
  let log = startLog
  const said = []
  for (let at = midnight; at < midnight + 24 * 3_600_000; at += hungryLineCheckMs) {
    const clock = householdClock(at)
    if (clock.minutes < hungryFrom) continue
    if (hungryLineDue(schedule, log, clock, at)) {
      log = noteHungryLine(log, clock, at)
      said.push(clock.minutes)
    }
  }
  return { said, log }
}
const asClock = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`

test('a tank that is hungry all day speaks six times, from 6 pm, half an hour apart, and stops', () => {
  const { said, log } = runDay(defaultHungryLineSchedule)
  assert.deepEqual(said.map(asClock), ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'])
  assert.equal(log.count, 6)
  assert.equal(log.day, '2026-12-28')
})

test('a tank that turns hungry part way through the window starts then, and keeps the spacing', () => {
  const { said } = runDay(defaultHungryLineSchedule, 19 * 60 + 47)
  assert.deepEqual(said.map(asClock), ['19:47', '20:17', '20:47'])
})

test('the count, the spacing and the window each hold on their own', () => {
  // Fewer allowed than fit: it stops at the allowance.
  assert.deepEqual(runDay({ ...defaultHungryLineSchedule, max: 2 }).said.map(asClock), ['18:00', '18:30'])
  // More allowed than fit: the window ends it.
  assert.equal(runDay({ ...defaultHungryLineSchedule, max: 24 }).said.length, 6)
  // A wider gap leaves room for fewer.
  assert.deepEqual(runDay({ ...defaultHungryLineSchedule, gapMinutes: 60 }).said.map(asClock), ['18:00', '19:00', '20:00'])
  // A different window moves everything.
  assert.deepEqual(runDay({ max: 3, from: '07:15', until: '08:00', gapMinutes: 20 }).said.map(asClock), ['7:15', '7:35', '7:55'])
  // Zero is off.
  assert.deepEqual(runDay({ ...defaultHungryLineSchedule, max: 0 }).said, [])
})

test('a reload does not start the count again, and a new day does', () => {
  const firstHalf = runDay({ ...defaultHungryLineSchedule, until: '19:30' })
  assert.equal(firstHalf.said.length, 3)
  // The page reloads: the log comes back from storage exactly as it was written.
  const restored = parseHungryLineLog(JSON.stringify(firstHalf.log))
  assert.deepEqual(restored, firstHalf.log)
  const sevenThirty = Date.UTC(2026, 11, 29, 3, 30)
  assert.equal(hungryLineDue(defaultHungryLineSchedule, restored, householdClock(sevenThirty), sevenThirty), true)
  const quarterPast = Date.UTC(2026, 11, 29, 3, 15) // only 15 minutes after the 7:00 line
  assert.equal(hungryLineDue(defaultHungryLineSchedule, restored, householdClock(quarterPast), quarterPast), false)

  // A full day behind it: nothing more today, six again tomorrow.
  const full = runDay(defaultHungryLineSchedule).log
  const tonight = Date.UTC(2026, 11, 29, 4, 55) // 8:55 pm
  assert.equal(hungryLineDue(defaultHungryLineSchedule, full, householdClock(tonight), tonight), false)
  const tomorrow = Date.UTC(2026, 11, 30, 2, 0) // 6 pm the next day
  assert.equal(hungryLineDue(defaultHungryLineSchedule, full, householdClock(tomorrow), tomorrow), true)
  assert.deepEqual(noteHungryLine(full, householdClock(tomorrow), tomorrow), { day: '2026-12-29', count: 1, lastAt: tomorrow })
})

test('a missing or damaged log is an empty one', () => {
  const empty = { day: '', count: 0, lastAt: null }
  for (const raw of [null, '', 'not json', '[]', '42', '{"count":3}', 'null']) assert.deepEqual(parseHungryLineLog(raw), empty, String(raw))
  assert.deepEqual(parseHungryLineLog('{"day":"2026-12-28","count":-2,"lastAt":"soon"}'), { day: '2026-12-28', count: 0, lastAt: null })
  assert.ok(hungryLineCheckMs <= 30_000, 'a line lands within half a minute of coming due')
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

test('four of the characters are creatures that can come to the middle; Gus and Sheldon are not', () => {
  assert.equal(talkerSpeciesId('benny'), 'benny-fish')
  assert.equal(talkerSpeciesId('jellyfish'), 'happy-jellyfish')
  assert.equal(talkerSpeciesId('gus'), null)
  assert.equal(talkerSpeciesId('sheldon'), null)
  assert.deepEqual(movingTalkers(['clownfish', 'crab', 'danio', 'benny-fish', 'benny-fish']), ['benny', 'crab'])
  assert.deepEqual(movingTalkers(['pufferfish', 'happy-jellyfish', 'crab', 'benny-fish']), ['benny', 'pufferfish', 'crab', 'jellyfish'])
  assert.deepEqual(movingTalkers(['clownfish', 'danio']), [])
})
