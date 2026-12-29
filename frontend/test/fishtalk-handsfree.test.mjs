import assert from 'node:assert/strict'
import test from 'node:test'

import {
  addressedFish,
  askedForAbsent,
  companionsOf,
  defaultFacingDegrees,
  defaultHandsFreeConfig,
  greetingFor,
  hasCompany,
  hasStranger,
  initialAttention,
  isFacing,
  judgeFaces,
  engage,
  judgeUtterance,
  micRefusedRetryMs,
  micRetryDue,
  micRetryMs,
  presentAt,
  stepAttention,
  pickAttendant,
  whoAnswers,
  whoAnswersAtTank,
} from '../src/components/fishtalk/handsFree.ts'
import { defaultThresholds } from '../src/components/fishtalk/recognition.ts'
import { UtteranceCollector, defaultVadConfig, initialVad, levelSwing, speechThreshold, stepVad } from '../src/components/fishtalk/vad.ts'

const face = (similarities, change = {}) => ({ score: 0.9, size: 0.3, yaw: 0, pitch: 0, similarities, ...change })
const jeremy = (change = {}) => face({ Jeremy: 0.85, Judy: 0.4 }, change)
const judy = (change = {}) => face({ Jeremy: 0.4, Judy: 0.85 }, change)
const stranger = (change = {}) => face({ Jeremy: 0.3, Judy: 0.35 }, change)
const adults = ['Jeremy', 'Judy']
const judge = (faces) => judgeFaces(faces, adults, defaultThresholds)

// ---------------------------------------------------------- who is in view

test('each face is judged on its own, so an enrolled adult is known even in company', () => {
  const verdicts = judge([jeremy(), stranger()])
  assert.deepEqual(verdicts.map((verdict) => [verdict.name, verdict.state]), [['Jeremy', 'match'], [null, 'unknown']])
  assert.equal(judge([]).length, 0)
})

test('a face that is not clearly one adult is never given a name', () => {
  // Close to both adults: the margin rule refuses to pick.
  assert.equal(judge([face({ Jeremy: 0.7, Judy: 0.68 })])[0].name, null)
  // Under the line.
  assert.equal(judge([face({ Jeremy: 0.58, Judy: 0.2 })])[0].state, 'uncertain')
  // Nobody enrolled at all.
  assert.equal(judgeFaces([jeremy()], [], defaultThresholds)[0].name, null)
})

test('one name is never given to two faces: the likelier one keeps it', () => {
  const verdicts = judge([jeremy({ similarities: { Jeremy: 0.7, Judy: 0.3 } }), jeremy({ similarities: { Jeremy: 0.9, Judy: 0.3 } })])
  assert.deepEqual(verdicts.map((verdict) => verdict.name), [null, 'Jeremy'])
  assert.equal(verdicts[0].state, 'uncertain')
})

test('faces too small or too doubtful to count are left out', () => {
  assert.equal(judge([jeremy({ size: 0.02 })]).length, 0)
  assert.equal(judge([jeremy({ score: 0.2 })]).length, 0)
})

test('facing the tablet means both head angles inside the tolerance', () => {
  assert.equal(isFacing({ yaw: 10, pitch: -12 }), true)
  assert.equal(isFacing({ yaw: defaultFacingDegrees + 1, pitch: 0 }), false)
  assert.equal(isFacing({ yaw: 0, pitch: -(defaultFacingDegrees + 1) }), false)
  assert.equal(isFacing({ yaw: -40, pitch: 0 }, 45), true)
  // No measurement: answer rather than go deaf.
  assert.equal(isFacing({ yaw: null, pitch: null }), true)
  assert.equal(judge([jeremy({ yaw: 50 })])[0].facing, false)
})

// ---------------------------------------------------------------- attention

/** Runs frames through the tracker. Each entry is [time in ms, faces, whether a character is answering]. */
function watch(frames, config = defaultHandsFreeConfig, start = initialAttention()) {
  let state = start
  const events = []
  for (const [at, faces, busy = false] of frames) {
    const step = stepAttention(state, judge(faces), at, config, busy)
    state = step.state
    for (const event of step.events) events.push({ at, ...event })
  }
  return { state, events }
}

test('nobody enrolled in view means nothing happens, however long they stay', () => {
  const frames = Array.from({ length: 80 }, (_, index) => [index * 150, [stranger()]])
  const { state, events } = watch(frames)
  assert.deepEqual(events, [])
  assert.equal(state.person, null)
})

test('an enrolled adult who lingers facing the tank is greeted once', () => {
  const frames = Array.from({ length: 60 }, (_, index) => [1000 + index * 150, [jeremy()]])
  const { state, events } = watch(frames)
  assert.deepEqual(events.map((event) => event.type), ['arrived', 'greet'])
  assert.equal(events[0].name, 'Jeremy')
  // Not before three seconds of lingering.
  assert.ok(events[1].at - 1000 >= defaultHandsFreeConfig.lingerMs)
  assert.ok(events[1].at - 1000 < defaultHandsFreeConfig.lingerMs + 300)
  assert.equal(state.greetedThisVisit, true)
})

test('someone walking past is not greeted', () => {
  const frames = [
    ...Array.from({ length: 10 }, (_, index) => [index * 150, [jeremy()]]),
    ...Array.from({ length: 30 }, (_, index) => [1500 + index * 150, []]),
  ]
  const { state, events } = watch(frames)
  assert.deepEqual(events.map((event) => event.type), ['arrived', 'left'])
  assert.equal(state.person, null)
})

test('lingering with their back turned earns no greeting until they look over', () => {
  const away = Array.from({ length: 40 }, (_, index) => [index * 150, [jeremy({ yaw: 60 })]])
  assert.deepEqual(watch(away).events.map((event) => event.type), ['arrived'])

  const thenLooks = [...away, [6100, [jeremy()]]]
  assert.deepEqual(watch(thenLooks).events.map((event) => event.type), ['arrived', 'greet'])
})

test('a blink of the camera does not end the visit, but a real absence does', () => {
  const frames = [
    [0, [jeremy()]],
    [200, []],
    [1200, []],
    [1400, [jeremy()]],
    [1600, []],
    [1600 + defaultHandsFreeConfig.leaveGapMs + 100, []],
  ]
  const { events } = watch(frames)
  assert.deepEqual(events.map((event) => [event.type, event.at]), [['arrived', 0], ['left', 1600 + defaultHandsFreeConfig.leaveGapMs + 100]])
})

test('coming back within ten minutes is not greeted again; after that it is', () => {
  const visit = (from) => Array.from({ length: 30 }, (_, index) => [from + index * 150, [jeremy()]])
  // Long enough to be gone even for someone who had the fish's attention.
  const gone = (from) => [[from, []], [from + defaultHandsFreeConfig.engagedLeaveGapMs + 500, []]]
  const first = watch([...visit(0), ...gone(5000)])
  assert.deepEqual(first.events.map((event) => event.type), ['arrived', 'greet', 'left'])

  const soon = watch(visit(60_000), defaultHandsFreeConfig, first.state)
  assert.deepEqual(soon.events.map((event) => event.type), ['arrived'])

  const later = watch(visit(defaultHandsFreeConfig.regreetMs + 20_000), defaultHandsFreeConfig, first.state)
  assert.deepEqual(later.events.map((event) => event.type), ['arrived', 'greet'])
})

test('greeting can be switched off without affecting who is attended to', () => {
  const frames = Array.from({ length: 40 }, (_, index) => [index * 150, [jeremy()]])
  const { state, events } = watch(frames, { ...defaultHandsFreeConfig, greet: false })
  assert.deepEqual(events.map((event) => event.type), ['arrived'])
  assert.equal(state.person, 'Jeremy')
})

test('the fish stay with whoever arrived first, and pick the nearer of two who arrive together', () => {
  const stays = watch([[0, [jeremy()]], [300, [jeremy(), judy({ size: 0.5 })]], [600, [jeremy(), judy({ size: 0.5 })]]])
  assert.equal(stays.state.person, 'Jeremy')

  const together = watch([[0, [jeremy({ size: 0.2 }), judy({ size: 0.4 })]]])
  assert.equal(together.state.person, 'Judy')
})

test('other people in view count as company, and for a moment after they step out', () => {
  const { state } = watch([[0, [jeremy()]], [300, [jeremy(), stranger()]], [600, [jeremy()]]])
  assert.equal(hasCompany(state, 700), true)
  assert.equal(hasCompany(state, 300 + defaultHandsFreeConfig.companyHoldMs + 1), false)

  const alone = watch([[0, [jeremy()]], [300, [jeremy()]]])
  assert.equal(hasCompany(alone.state, 400), false)
})

test('a greeting given in company says so', () => {
  const frames = Array.from({ length: 30 }, (_, index) => [index * 150, [jeremy(), stranger()]])
  const greet = watch(frames).events.find((event) => event.type === 'greet')
  assert.equal(greet.company, true)
})

// ------------------------------------------------- several people at the glass

/** As at the tank, where the fish never speak first. */
const quiet = { ...defaultHandsFreeConfig, greet: false }

/** The same faces in view from `from` for `ms`, a frame every 150 ms. */
const steady = (from, ms, faces, busy = false) => Array.from({ length: Math.floor(ms / 150) + 1 }, (_, index) => [from + index * 150, faces, busy])

test('someone else the tank knows who comes up is at the glass too, and the first person keeps the visit', () => {
  const first = watch([[0, [jeremy()]], [300, [jeremy(), judy()]]])
  // One frame is not yet a person.
  assert.deepEqual(companionsOf(first.state, 300), [])

  const { state, events } = watch(steady(600, 900, [jeremy(), judy()]), quiet, first.state)
  assert.equal(state.person, 'Jeremy')
  assert.deepEqual(companionsOf(state, 1500), ['Judy'])
  assert.deepEqual(presentAt(state, 1500), ['Jeremy', 'Judy'])
  assert.equal(hasCompany(state, 1500), true)
  assert.equal(hasStranger(state, 1500), false)
  assert.deepEqual(events, [])
})

test('one odd frame that looks like somebody else is not a person', () => {
  const { state } = watch([[0, [jeremy()]], [150, [jeremy(), judy()]], ...steady(300, 3000, [jeremy()])])
  assert.deepEqual(presentAt(state, 3300), ['Jeremy'])
  assert.deepEqual(state.companions, {})
})

test('whoever is with them stays counted through a turned head, and is gone after a while', () => {
  const together = watch(steady(0, 1500, [jeremy(), judy()]), quiet)
  const hold = defaultHandsFreeConfig.companionHoldMs
  const { state } = watch(steady(1650, hold - 500, [jeremy()]), quiet, together.state)
  assert.deepEqual(presentAt(state, 1500 + hold - 350), ['Jeremy', 'Judy'])

  const later = watch(steady(1650, hold + 600, [jeremy()]), quiet, together.state)
  assert.deepEqual(presentAt(later.state, 1650 + hold + 600), ['Jeremy'])
  assert.equal(hasCompany(later.state, 1650 + hold + 600), false)
})

test('when the one who leads steps away, whoever was with them carries the visit on', () => {
  const together = watch(steady(0, 2100, [jeremy(), judy()]), quiet)
  assert.equal(together.state.engaged, true)

  // Jeremy walks off; Judy is still looking at the tank.
  const { state, events } = watch(steady(2250, 3000, [judy()]), quiet, together.state)
  assert.deepEqual(
    events.map((event) => [event.type, event.from, event.to]),
    [['handover', 'Jeremy', 'Judy']],
  )
  assert.ok(events[0].at >= 2100 + defaultHandsFreeConfig.leaveGapMs)
  assert.equal(state.person, 'Judy')
  assert.equal(state.engaged, true)
  // The one who stepped away is still counted for a while, then not.
  assert.deepEqual(presentAt(state, 5250), ['Judy', 'Jeremy'])
  assert.deepEqual(presentAt(state, 2100 + defaultHandsFreeConfig.companionHoldMs + 100), ['Judy'])
})

test('a glance away by the one who leads does not hand the visit over', () => {
  const together = watch(steady(0, 2100, [jeremy(), judy()]), quiet)
  const { state, events } = watch(
    [...steady(2250, defaultHandsFreeConfig.leaveGapMs - 400, [judy()]), ...steady(2250 + defaultHandsFreeConfig.leaveGapMs - 200, 600, [jeremy(), judy()])],
    quiet,
    together.state,
  )
  assert.deepEqual(events, [])
  assert.equal(state.person, 'Jeremy')
})

test('when the one who stepped away comes back, they are with whoever carried on', () => {
  const together = watch(steady(0, 2100, [jeremy(), judy()]), quiet)
  const handed = watch(steady(2250, 3000, [judy()]), quiet, together.state)
  const { state, events } = watch(steady(5400, 900, [jeremy(), judy()]), quiet, handed.state)
  assert.deepEqual(events, [])
  assert.deepEqual(presentAt(state, 6300), ['Judy', 'Jeremy'])
})

test('someone who only passed behind them does not inherit the fish\'s attention', () => {
  // Judy crosses the kitchen without ever looking at the tank.
  const together = watch(steady(0, 2100, [jeremy(), judy({ yaw: 70 })]))
  const handed = watch(steady(2250, 2700, [judy({ yaw: 70 })]), quiet, together.state)
  assert.equal(handed.state.person, 'Judy')
  assert.equal(handed.state.engaged, false)
  // So she is let go as someone only passing is.
  const gone = watch(steady(5100, defaultHandsFreeConfig.leaveGapMs + 300, []), quiet, handed.state)
  assert.deepEqual(gone.events.map((event) => [event.type, event.name]), [['left', 'Judy']])
})

test('when they all go, the visit ends as it does for one', () => {
  const together = watch(steady(0, 2100, [jeremy(), judy()]), quiet)
  const { state, events } = watch(steady(2250, defaultHandsFreeConfig.engagedLeaveGapMs + 300, []), quiet, together.state)
  assert.deepEqual(events.map((event) => [event.type, event.name]), [['left', 'Jeremy']])
  assert.equal(state.person, null)
  assert.deepEqual(state.companions, {})
})

test('either of them facing the tank is enough for a sentence to be answered, and it says who was there', () => {
  // Jeremy turns to the stove for ten seconds while Judy goes on looking at the tank.
  const { state } = watch([...steady(0, 2100, [jeremy(), judy()]), ...steady(2250, 10_000, [jeremy({ yaw: 70 }), judy()])])
  const verdict = judgeUtterance(state, { startedAt: 11_000, endedAt: 12_200 })
  assert.deepEqual(verdict, { accept: true, reason: 'ok', speaker: null, company: true, present: ['Jeremy', 'Judy'], strangers: false })

  // With neither of them looking, it is still ignored.
  const away = watch([...steady(0, 2100, [jeremy(), judy()]), ...steady(2250, 10_000, [jeremy({ yaw: 70 }), judy({ yaw: -70 })])])
  assert.equal(judgeUtterance(away.state, { startedAt: 11_000, endedAt: 12_200 }).reason, 'not_facing')
})

test('a face it cannot name is someone else only beside their own face', () => {
  // Jeremy with his head turned may be a face without a name: that is not a second person.
  const turned = watch([[0, [jeremy()]], ...steady(150, 900, [stranger()])])
  assert.equal(hasStranger(turned.state, 1050), false)
  assert.equal(hasCompany(turned.state, 1050), false)

  const { state } = watch(steady(1200, 600, [jeremy(), stranger()]), quiet, turned.state)
  assert.equal(hasStranger(state, 1800), true)
  const verdict = judgeUtterance(state, { startedAt: 1300, endedAt: 1800 })
  assert.deepEqual([verdict.speaker, verdict.company, verdict.present, verdict.strangers], [null, true, ['Jeremy'], true])
  assert.equal(hasStranger(state, 1800 + defaultHandsFreeConfig.companyHoldMs + 1), false)
})

test('time spent listening to an answer is not time away for whoever is with them, either', () => {
  const together = watch(steady(0, 1500, [jeremy(), judy()]), quiet)
  // A long answer, with Judy turned to listen to Jeremy laughing.
  const hold = defaultHandsFreeConfig.companionHoldMs
  const { state } = watch(steady(1650, hold + 4000, [jeremy()], true), quiet, together.state)
  assert.deepEqual(presentAt(state, 1650 + hold + 4000), ['Jeremy', 'Judy'])
})

// ------------------------------------------------ having the fish's attention

/** Facing the tank from `from` for `ms`, a frame every 150 ms. */
const looking = (from, ms) => Array.from({ length: Math.floor(ms / 150) + 1 }, (_, index) => [from + index * 150, [jeremy()]])

test('a proper look gives them the fish\'s attention, and a glance away no longer ends the visit', () => {
  // Jeremy, 2026-12-29: looking away for half a second and back was ending the conversation.
  const look = looking(1000, 2000)
  assert.equal(watch(look).state.engaged, true)

  // Out of view for five seconds, then back: one visit throughout.
  const quietly = { ...defaultHandsFreeConfig, greet: false }
  const glance = [...look, [3500, []], [5500, []], [8000, []], [8200, [jeremy()]]]
  const held = watch(glance, quietly)
  assert.deepEqual(held.events.map((event) => event.type), ['arrived'])
  assert.equal(held.state.person, 'Jeremy')

  // Gone for good: the visit ends, later than it would for someone passing.
  const goneAt = 3000 + defaultHandsFreeConfig.engagedLeaveGapMs + 100
  const left = watch([...look, [3500, []], [3000 + defaultHandsFreeConfig.leaveGapMs + 100, []], [goneAt, []]], quietly)
  assert.deepEqual(left.events.map((event) => [event.type, event.at]), [['arrived', 1000], ['left', goneAt]])
  assert.equal(left.state.engaged, false)
})

test('a passing look is not attention: two short looks do not add up to a long one', () => {
  const frames = [
    ...looking(1000, 600),
    ...Array.from({ length: 10 }, (_, index) => [1750 + index * 150, [jeremy({ yaw: 60 })]]),
    ...looking(3400, 600),
  ]
  const { state } = watch(frames)
  assert.equal(state.person, 'Jeremy')
  assert.equal(state.engaged, false)
  // One frame missed in the middle of a look does not break it.
  const blink = [...looking(1000, 600), ...looking(1900, 900)]
  assert.equal(watch(blink).state.engaged, true)
})

test('with the fish\'s attention they may look away and go on talking, though not for ever', () => {
  const turned = (from, ms) => Array.from({ length: Math.floor(ms / 200) + 1 }, (_, index) => [from + index * 200, [jeremy({ yaw: 70 })]])
  const { state } = watch([...looking(1000, 2000), ...turned(3200, 12_000)])
  const soon = 3000 + defaultHandsFreeConfig.engagedFacingGraceMs - 500
  assert.equal(judgeUtterance(state, { startedAt: soon, endedAt: soon + 1500 }).accept, true)
  const late = 3000 + defaultHandsFreeConfig.engagedFacingGraceMs + 500
  assert.deepEqual(judgeUtterance(state, { startedAt: late, endedAt: late + 1500 }).reason, 'not_facing')
})

test('being answered gives attention, however briefly they looked', () => {
  const { state } = watch(looking(1000, 300))
  assert.equal(state.engaged, false)
  assert.equal(engage(state).engaged, true)
  // Nobody there: nothing to hold on to.
  assert.equal(engage(initialAttention()).engaged, false)
})

test('time spent listening to an answer is not time spent away', () => {
  // A proper look, then eleven seconds with their back turned while a character answers.
  const answer = Array.from({ length: 56 }, (_, index) => [3200 + index * 200, [], true])
  const answered = watch([...looking(1000, 2000), ...answer])
  assert.deepEqual(answered.events.map((event) => event.type), ['arrived'])
  // The answer ends at 14.2 s. They reply two seconds later without looking round: still theirs.
  const reply = 14_200 + 2000
  assert.equal(judgeUtterance(answered.state, { startedAt: reply, endedAt: reply + 1200 }).accept, true)

  // The same eleven seconds with nobody answering: they have gone.
  const silence = answer.map(([at, faces]) => [at, faces, false])
  assert.deepEqual(watch([...looking(1000, 2000), ...silence]).events.map((event) => event.type), ['arrived', 'left'])

  // And once the answer is over the clock runs again.
  const after = watch([...looking(1000, 2000), ...answer, [14_400, []], [14_200 + defaultHandsFreeConfig.engagedLeaveGapMs + 300, []]])
  assert.deepEqual(after.events.map((event) => event.type), ['arrived', 'left'])
})

// ------------------------------------------------------- was it meant for us

test('speech is answered only while an enrolled adult is attended to and facing the tablet', () => {
  const { state } = watch([[0, [jeremy()]], [1000, [jeremy()]], [2000, [jeremy()]]])
  const verdict = judgeUtterance(state, { startedAt: 1500, endedAt: 2600 })
  assert.deepEqual(verdict, { accept: true, reason: 'ok', speaker: 'Jeremy', company: false, present: ['Jeremy'], strangers: false })

  assert.equal(judgeUtterance(initialAttention(), { startedAt: 0, endedAt: 900 }).reason, 'nobody')
})

test('talking while turned away is ignored, and nothing is sent', () => {
  // Faced the tank at 0, then turned to the stove and spoke from 6 to 8 seconds.
  const frames = [[0, [jeremy()]], ...Array.from({ length: 40 }, (_, index) => [200 + index * 200, [jeremy({ yaw: 70 })]])]
  const { state } = watch(frames)
  const verdict = judgeUtterance(state, { startedAt: 6000, endedAt: 8000 })
  assert.equal(verdict.accept, false)
  assert.equal(verdict.reason, 'not_facing')
})

test('a glance at the tank as the sentence starts is enough', () => {
  const frames = [
    [0, [jeremy({ yaw: 70 })]],
    [4000, [jeremy()]], // looks over
    [4300, [jeremy({ yaw: 70 })]], // and back to the pan
  ]
  const { state } = watch(frames)
  assert.equal(judgeUtterance(state, { startedAt: 4800, endedAt: 6500 }).accept, true)
  assert.equal(judgeUtterance(state, { startedAt: 4000 + defaultHandsFreeConfig.facingGraceMs + 100, endedAt: 9000 }).accept, false)
})

test('in company the fish still answer, but do not presume who spoke', () => {
  const { state } = watch([[0, [jeremy(), stranger()]], [500, [jeremy(), stranger()]]])
  const verdict = judgeUtterance(state, { startedAt: 300, endedAt: 900 })
  assert.equal(verdict.accept, true)
  assert.equal(verdict.speaker, null)
  assert.equal(verdict.company, true)
})

// --------------------------------------------------------------- which fish

test('the fish that is named answers; with both named, the first', () => {
  assert.equal(addressedFish('Benny, what time is it?'), 'benny')
  assert.equal(addressedFish('hey pufferfish are you awake'), 'pufferfish')
  assert.equal(addressedFish('Puffer fish, tell me a joke.'), 'pufferfish')
  assert.equal(addressedFish('What do you think, Bennie?'), 'benny')
  assert.equal(addressedFish('Pufferfish, is Benny always like this?'), 'pufferfish')
  assert.equal(addressedFish('Benny, ask the pufferfish.'), 'benny')
  assert.equal(addressedFish('What time is it?'), null)
  // Not fooled by words that merely contain the name.
  assert.equal(addressedFish('I spent a penny on Bennyhill.'), null)
})

test('each of the six is heard by name, however the transcription spells it', () => {
  assert.equal(addressedFish('Gus, how far across are you?'), 'gus')
  assert.equal(addressedFish('how is it going guss'), 'gus')
  assert.equal(addressedFish('Sheldon, are you awake?'), 'sheldon')
  assert.equal(addressedFish('Hey Shelton, you missed a spot.'), 'sheldon')
  assert.equal(addressedFish('Crab, who is in charge?'), 'crab')
  assert.equal(addressedFish('What does Crabby think?'), 'crab')
  assert.equal(addressedFish('Jellyfish, how are the bubbles?'), 'jellyfish')
  assert.equal(addressedFish('jelly fish what are you doing'), 'jellyfish')
  assert.equal(addressedFish('Good night, Jelly.'), 'jellyfish')
  // With several named, the first one is the one being spoken to.
  assert.equal(addressedFish('Gus, is the crab always this bossy?'), 'gus')
  assert.equal(addressedFish('Crab, wake Sheldon up.'), 'crab')
  // Words that only contain a name do not count.
  assert.equal(addressedFish('I was disgusted by the crabgrass.'), null)
  assert.equal(addressedFish('Pass the jellybeans, August.'), null)
})

test('hands-free they take turns, and a name jumps the queue', () => {
  // Nobody named: the one after whoever spoke last, starting with Benny.
  assert.equal(whoAnswers('What time is it?', null), 'benny')
  assert.equal(whoAnswers('What time is it?', 'benny'), 'pufferfish')
  assert.equal(whoAnswers('And then?', 'pufferfish'), 'gus')
  assert.equal(whoAnswers('Really?', 'jellyfish'), 'benny')
  // A name wins, even when it is that character's turn to wait.
  assert.equal(whoAnswers('Sheldon, are you awake?', 'benny'), 'sheldon')
  assert.equal(whoAnswers('Benny, again!', 'benny'), 'benny')

  // A run of unnamed sentences goes all the way round, and a name in the middle moves where it carries on from.
  const order = []
  let last = null
  for (const heard of ['one', 'two', 'three', 'Crab, four', 'five', 'six', 'seven']) order.push((last = whoAnswers(heard, last)))
  assert.deepEqual(order, ['benny', 'pufferfish', 'gus', 'crab', 'jellyfish', 'benny', 'pufferfish'])
})

test('greetings use the name, vary, and fit the time of day', () => {
  const lines = [0, 1, 2, 3].map((pick) => greetingFor('Jeremy', 15, pick))
  assert.equal(new Set(lines).size, 4)
  assert.ok(lines.every((line) => line.includes('Jeremy')))
  assert.equal(greetingFor('Jeremy', 15, 4), lines[0], 'a small fixed set, so the cloud voice is fetched once each')
  assert.match(greetingFor('Judy', 8, 1), /Good morning Judy/)
  assert.match(greetingFor('Judy', 23, 1), /up late/)
  assert.ok(lines.every((line) => line.length <= 60), 'short: the cloud voice is billed by the character')
})

// ------------------------------------------------ finding speech in the room

const frameMs = defaultVadConfig.frameMs
/** Feeds loudness levels to the detector and collects the events with their times. */
function listen(levels, from = initialVad()) {
  let state = from
  const events = []
  levels.forEach((level, index) => {
    const step = stepVad(state, level, defaultVadConfig)
    state = step.state
    if (step.event) events.push([step.event, (index + 1) * frameMs])
  })
  return { state, events }
}
const hold = (level, ms) => Array.from({ length: Math.round(ms / frameMs) }, () => level)
const room = 0.002
const voice = 0.08
/** Speech as loudness: syllables with the short dips between them that real talking has. */
const speech = (ms, loud = voice, quiet = room * 2) => {
  const levels = []
  while (levels.length * frameMs < ms) levels.push(...hold(loud, 160), ...hold(quiet, 60))
  return levels.slice(0, Math.round(ms / frameMs))
}

test('a quiet room produces nothing', () => {
  assert.deepEqual(listen(hold(room, 10_000)).events, [])
})

test('a sentence is found once, starting promptly and ending after the pause', () => {
  const { events } = listen([...hold(room, 1000), ...speech(1800), ...hold(room, 1500)])
  assert.deepEqual(events.map(([name]) => name), ['start', 'end'])
  assert.equal(events[0][1], 1000 + defaultVadConfig.startMs)
  // The sentence ends on a syllable, at about 2.76 s; the end is called one pause later.
  assert.ok(Math.abs(events[1][1] - (1000 + 1760 + defaultVadConfig.endMs)) <= 60, `ended at ${events[1][1]}`)
})

test('short pauses between words do not split a sentence', () => {
  const levels = [...hold(room, 500), ...speech(600), ...hold(room, 400), ...speech(700), ...hold(room, 1200)]
  assert.deepEqual(listen(levels).events.map(([name]) => name), ['start', 'end'])
})

test('a knock or a cough is cancelled, not sent', () => {
  const { events } = listen([...hold(room, 500), ...hold(voice, 160), ...hold(room, 1500)])
  assert.deepEqual(events.map(([name]) => name), ['start', 'cancel'])
})

test('someone who never stops talking is cut off at the limit', () => {
  const { events } = listen([...hold(room, 500), ...speech(defaultVadConfig.maxMs + 4000)])
  assert.equal(events[0][0], 'start')
  assert.equal(events[1][0], 'end')
  assert.ok(events[1][1] - events[0][1] <= defaultVadConfig.maxMs)
})

test('a steady noise becomes the room within a few seconds, and speech over it is still found', () => {
  // A dishwasher comes on: steady, and fifteen times louder than the quiet room.
  const dishwasher = 0.03
  const { state, events } = listen([...hold(room, 1000), ...hold(dishwasher, 60_000)])
  // Its onset is taken for a sound once. It is not taken for a sound again all minute.
  assert.equal(events.filter(([name]) => name === 'start').length, 1)
  assert.ok(events.at(-1)[1] < 6000, `settled by ${events.at(-1)[1]} ms`)
  assert.ok(speechThreshold(state) > dishwasher, 'the threshold has risen above the noise')

  const over = listen([...speech(1500, 0.25, dishwasher), ...hold(dishwasher, 1500)], state)
  assert.deepEqual(over.events.map(([name]) => name), ['start', 'end'])
})

test('when the noise stops, the room is quiet again at once', () => {
  const { state } = listen([...hold(room, 1000), ...hold(0.03, 20_000), ...hold(room, 200)])
  assert.ok(speechThreshold(state) <= defaultVadConfig.minLevel + 1e-9)
})

test('a long sentence does not teach the detector that speech is the normal level', () => {
  const quiet = listen(hold(room, 1000)).state
  const before = speechThreshold(quiet)
  const after = listen([...speech(8000), ...hold(room, 1000)], quiet).state
  assert.ok(Math.abs(speechThreshold(after) - before) < 0.005)
})

test('swing tells a voice from a machine', () => {
  assert.ok(levelSwing(speech(2000)) > 10)
  assert.ok(levelSwing(hold(0.03, 3000)) < 1.1)
  assert.equal(levelSwing([]), 0)
})

// --------------------------------------------- collecting what was said

const rate = 16_000
const samplesPerFrame = (rate * frameMs) / 1000
const block = (amplitude) => Float32Array.from({ length: samplesPerFrame }, (_, index) => (index % 2 ? amplitude : -amplitude))

/** Plays a plan of [what, milliseconds] through a collector. `what` is a level, or 'speech'. */
function collect(plan) {
  const collector = new UtteranceCollector(rate)
  const heard = []
  let clock = 0
  for (const [what, ms] of plan) {
    const levels = what === 'speech' ? speech(ms) : hold(what, ms)
    for (const level of levels) {
      clock += frameMs
      const utterance = collector.push(block(level))
      if (utterance) heard.push({ ...utterance, at: clock })
    }
  }
  return { collector, heard }
}

test('an utterance comes back whole, with the start that came before it was noticed', () => {
  const { heard } = collect([[room, 1000], ['speech', 2000], [room, 1500]])
  assert.equal(heard.length, 1)
  const seconds = heard[0].samples.length / rate
  // Two seconds of speech, plus the lead-in kept from before the start, plus a short tail.
  assert.ok(seconds >= 2.3 && seconds <= 2.8, `seconds ${seconds}`)
  // The lead-in is room tone, then the speech itself.
  assert.ok(Math.abs(heard[0].samples[0]) < 0.01)
  const loudest = heard[0].samples.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0)
  assert.ok(loudest > 0.05)
  // Timing, for the "were they facing the tablet when it began" check.
  assert.ok(Math.abs(heard[0].startedMsAgo - (2000 + defaultVadConfig.endMs)) <= 100, `started ${heard[0].startedMsAgo} ms ago`)
  assert.equal(heard[0].endedMsAgo, defaultVadConfig.endMs)
})

test('two sentences come back as two utterances, and a cough as none', () => {
  const { heard } = collect([[room, 600], ['speech', 1200], [room, 1500], [voice, 140], [room, 1500], ['speech', 900], [room, 1500]])
  assert.equal(heard.length, 2)
})

test('a machine starting up is never handed over as an utterance', () => {
  // A blender for four seconds, then a fan that stays on.
  const { heard } = collect([[room, 1000], [0.2, 4000], [room, 2000], [0.03, 30_000]])
  assert.equal(heard.length, 0)
})

test('pausing drops whatever was being said, so the fish never hear themselves', () => {
  const collector = new UtteranceCollector(rate)
  for (const level of hold(room, 1200)) collector.push(block(level))
  for (const level of speech(800)) collector.push(block(level))
  assert.equal(collector.speaking, true)
  collector.pause()
  assert.equal(collector.speaking, false)
  // Quiet follows: nothing from before the pause comes back.
  let heard = null
  for (const level of hold(room, 2000)) heard = heard ?? collector.push(block(level))
  assert.equal(heard, null)
})

test('an utterance cut off for length reports that it ended just now', () => {
  const { heard } = collect([[room, 500], ['speech', defaultVadConfig.maxMs + 2000]])
  assert.equal(heard[0].endedMsAgo, 0)
  assert.ok(heard[0].samples.length / rate <= defaultVadConfig.maxMs / 1000 + 0.5)
})

test('at the tank the character at the glass answers, until another is named', () => {
  // Nobody named: the one that came up answers, whoever spoke last.
  assert.equal(whoAnswersAtTank('What time is it?', 'pufferfish', null), 'pufferfish')
  assert.equal(whoAnswersAtTank('And then?', 'pufferfish', 'pufferfish'), 'pufferfish')
  assert.equal(whoAnswersAtTank('Really?', 'jellyfish', 'benny'), 'jellyfish')
  // A name switches, even to a character that cannot come to the glass.
  assert.equal(whoAnswersAtTank('Benny, what time is it?', 'pufferfish', 'pufferfish'), 'benny')
  assert.equal(whoAnswersAtTank('What do you think, Gus?', 'crab', 'crab'), 'gus')
  // A tank with none of the characters in it: they take turns, as in the lab.
  assert.equal(whoAnswersAtTank('What time is it?', null, null), 'benny')
  assert.equal(whoAnswersAtTank('What time is it?', null, 'benny'), 'pufferfish')
})

test('calling a character by name brings that one over, if it is in the tank', () => {
  // Jeremy, 2026-12-29: talking to the crab, "Hey, pufferfish, what's happening?" and the pufferfish comes over.
  const here = ['benny', 'pufferfish', 'sheldon', 'crab', 'jellyfish']
  assert.equal(whoAnswersAtTank("Hey, pufferfish, what's happening?", 'crab', 'crab', here), 'pufferfish')
  assert.equal(askedForAbsent("Hey, pufferfish, what's happening?", here), null)
  // And it stays the one being talked to.
  assert.equal(whoAnswersAtTank('And what about you?', 'pufferfish', 'pufferfish', here), 'pufferfish')

  // Gus is not crossing just now: he cannot come, so whoever is at the glass answers for him.
  assert.equal(whoAnswersAtTank('Gus, are you there?', 'crab', 'crab', here), 'crab')
  assert.equal(askedForAbsent('Gus, are you there?', here), 'gus')
  // Nobody called: nobody is missing.
  assert.equal(askedForAbsent('Are you there?', here), null)
  // With nobody at the glass either, they take turns.
  assert.equal(whoAnswersAtTank('Gus?', null, 'benny', here), 'pufferfish')

  // The ways a name comes out of transcription.
  for (const said of ['Puffer-fish, come here', 'hey puffers', 'Puffy!']) assert.equal(addressedFish(said), 'pufferfish', said)
  for (const said of ['Benney?', 'beny come here']) assert.equal(addressedFish(said), 'benny', said)
  for (const said of ['Hey crabs', 'crabbie!']) assert.equal(addressedFish(said), 'crab', said)
  assert.equal(addressedFish('jelly-fish, hello'), 'jellyfish')
  assert.equal(addressedFish('Sheldin, wake up'), 'sheldon')
})

test('who comes up to the glass is random, and not the same one twice running', () => {
  const movers = ['benny', 'pufferfish', 'crab', 'jellyfish']
  assert.equal(pickAttendant(movers, null, 0), 'benny')
  assert.equal(pickAttendant(movers, null, 0.999), 'jellyfish')
  assert.equal(pickAttendant(movers, null, 1), 'jellyfish')
  // Benny came last time: the roll is over the other three.
  assert.equal(pickAttendant(movers, 'benny', 0), 'pufferfish')
  assert.equal(pickAttendant(movers, 'benny', 0.5), 'crab')
  assert.equal(pickAttendant(movers, 'benny', 0.99), 'jellyfish')
  const seen = new Set()
  for (let roll = 0; roll < 1; roll += 0.05) seen.add(pickAttendant(movers, 'crab', roll))
  assert.deepEqual([...seen].sort(), ['benny', 'jellyfish', 'pufferfish'])
  // One character in the tank comes every time; none, and nobody comes.
  assert.equal(pickAttendant(['crab'], 'crab', 0.4), 'crab')
  assert.equal(pickAttendant([], null, 0.4), null)
})

test('a microphone that did not open is tried again while its person is still there', () => {
  const never = Number.NEGATIVE_INFINITY
  const mic = (change = {}) => ({ wanted: true, open: false, opening: false, triedAt: never, problem: '', ...change })
  // The first try of a visit is at once.
  assert.equal(micRetryDue(mic(), 1_000), true)
  // Not wanted (nobody enrolled is here), already open, or a try already under way: nothing to do.
  assert.equal(micRetryDue(mic({ wanted: false }), 1_000), false)
  assert.equal(micRetryDue(mic({ open: true }), 1_000), false)
  assert.equal(micRetryDue(mic({ opening: true }), 1_000), false)
  // A try that failed is made again after a gap, not on every camera frame.
  assert.equal(micRetryDue(mic({ triedAt: 1_000, problem: 'audio' }), 1_000 + micRetryMs - 1), false)
  assert.equal(micRetryDue(mic({ triedAt: 1_000, problem: 'audio' }), 1_000 + micRetryMs), true)
  // A refusal is asked about less often: it will not change by itself.
  assert.ok(micRefusedRetryMs > micRetryMs)
  assert.equal(micRetryDue(mic({ triedAt: 1_000, problem: 'refused' }), 1_000 + micRetryMs), false)
  assert.equal(micRetryDue(mic({ triedAt: 1_000, problem: 'refused' }), 1_000 + micRefusedRetryMs), true)
})
