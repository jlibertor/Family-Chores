import assert from 'node:assert/strict'
import test from 'node:test'

import {
  algaeDayEndMinute,
  algaeDayStartMinute,
  algaeFadeMs,
  algaeMinCountOnceUnderway,
  algaeRegrowMinutes,
  algaeTargetCounts,
  createWindowWasherResident,
  getWindowWasherInspectMs,
  getWindowWasherLoiterMs,
  getWindowWasherNapMs,
  getWindowWasherRetryMs,
  getAlgaeSmudges,
  getAlgaeTargetCount,
  getWindowWasherFinishNotice,
  getWindowWasherLineupTarget,
  getWindowWasherScrubMs,
  getWindowWasherState,
  getWindowWasherWorkingNotice,
  isWindowWasherBusy,
  planWindowWasherPath,
  registerWindowWasherHelp,
  shouldCelebrateWindowWasherFinish,
  wakeWindowWasher,
  windowWasherCelebrateMinScrubs,
  windowWasherCopy,
  windowWasherFinishWiggleMs,
  windowWasherFirstNapMinMs,
  windowWasherFirstNapSpanMs,
  windowWasherHome,
  windowWasherLoiterSpotlessMinMs,
  windowWasherLoiterSpotlessSpanMs,
  windowWasherLoiterWorkedMinMs,
  windowWasherLoiterWorkedSpanMs,
  windowWasherLookAroundMs,
  windowWasherNapMinMs,
  windowWasherNapSpanMs,
  windowWasherRetryMaxMs,
  windowWasherRetryMinMs,
} from '../src/components/aquarium/windowWasher.ts'

const minuteMs = 60_000
const moods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']
const dateKey = '2026-08-17'

test('Sheldon is a resident: first nap 20–40 s, later naps 5–9 min, dozes 15–30 s when the floor is taken', () => {
  assert.equal(windowWasherFirstNapMinMs, 20_000)
  assert.equal(windowWasherFirstNapMinMs + windowWasherFirstNapSpanMs, 40_000)
  assert.equal(windowWasherNapMinMs, 5 * minuteMs)
  assert.equal(windowWasherNapMinMs + windowWasherNapSpanMs, 9 * minuteMs)
  assert.equal(windowWasherRetryMinMs, 15_000)
  assert.equal(windowWasherRetryMaxMs, 30_000)
  for (const id of [0, 1_000, 987_654]) {
    const first = getWindowWasherNapMs(id, 0)
    assert.equal(first, getWindowWasherNapMs(id, 0))
    assert.ok(first >= windowWasherFirstNapMinMs && first <= windowWasherFirstNapMinMs + windowWasherFirstNapSpanMs, `first nap ${first}`)
    for (const index of [1, 2, 17]) {
      const nap = getWindowWasherNapMs(id, index)
      assert.ok(nap >= windowWasherNapMinMs && nap <= windowWasherNapMinMs + windowWasherNapSpanMs, `nap ${nap}`)
    }
    const retry = getWindowWasherRetryMs(id, 12_345)
    assert.ok(retry >= windowWasherRetryMinMs && retry <= windowWasherRetryMaxMs, `retry ${retry}`)
  }
})

test('a fresh resident is asleep at home, visible, and not "busy" for the other events', () => {
  const sheldon = createWindowWasherResident(1_000, 'peckish')
  assert.equal(sheldon.phase, 'nap')
  assert.deepEqual(sheldon.to, windowWasherHome)
  const state = getWindowWasherState(sheldon, 1_000, [])
  assert.ok(state.visible)
  assert.ok(state.napping)
  assert.equal(state.notice, windowWasherCopy.napping)
  assert.ok(Math.abs(state.x - windowWasherHome.x) < 1e-9 && Math.abs(state.y - windowWasherHome.y) < 1e-9)
  assert.equal(isWindowWasherBusy(sheldon), false)
  assert.equal(isWindowWasherBusy(null), false)
  for (const phase of ['travel', 'inspect', 'scrub', 'finish-wiggle', 'amble', 'look-around']) {
    assert.ok(isWindowWasherBusy({ ...sheldon, phase }), `${phase} is busy`)
  }
  for (const phase of ['nap', 'loiter', 'head-home']) {
    assert.equal(isWindowWasherBusy({ ...sheldon, phase }), false, `${phase} is ambient`)
  }
})

test('end-of-day smudge counts by mood are 3/4/6/8/10/12', () => {
  const expected = { happy: 3, content: 4, peckish: 6, hungry: 8, very_hungry: 10, sad: 12 }
  for (const mood of moods) {
    assert.equal(algaeTargetCounts[mood], expected[mood])
    assert.equal(getAlgaeSmudges(dateKey, mood, algaeDayEndMinute).length, expected[mood], `${mood} at 22:00`)
    assert.equal(getAlgaeSmudges(dateKey, mood, 23 * 60 + 30).length, expected[mood], `${mood} late evening`)
  }
})

test('algae grows with the day: none before 6am, at least two once underway, target by 10pm', () => {
  for (const mood of moods) {
    assert.equal(getAlgaeSmudges(dateKey, mood, 5 * 60).length, 0, `${mood} before dawn`)
    assert.equal(getAlgaeSmudges(dateKey, mood, algaeDayStartMinute + 5).length, algaeMinCountOnceUnderway, `${mood} early morning`)
    const noon = getAlgaeSmudges(dateKey, mood, 12 * 60).length
    const evening = getAlgaeSmudges(dateKey, mood, 19 * 60).length
    assert.ok(noon >= algaeMinCountOnceUnderway && noon <= algaeTargetCounts[mood], `${mood} noon count ${noon}`)
    assert.ok(evening >= noon, `${mood} count never shrinks through the day`)
    // The count function and the smudge list always agree.
    for (const minute of [7 * 60, 10 * 60, 14 * 60, 18 * 60, 21 * 60]) {
      assert.equal(getAlgaeSmudges(dateKey, mood, minute).length, getAlgaeTargetCount(mood, minute))
    }
  }
  // Hungrier tanks carry more algae at the same moment.
  assert.ok(getAlgaeSmudges(dateKey, 'sad', 15 * 60).length > getAlgaeSmudges(dateKey, 'happy', 15 * 60).length)
})

test('smudges are deterministic for a date and stay in place across moods', () => {
  const first = getAlgaeSmudges(dateKey, 'hungry', 16 * 60)
  const second = getAlgaeSmudges(dateKey, 'hungry', 16 * 60)
  assert.deepEqual(first, second)
  assert.ok(first.length >= 4)
  for (const smudge of first) {
    assert.ok(smudge.x > 0 && smudge.x < 1 && smudge.y > 0 && smudge.y < 1, 'positions are fractions of the tank')
    assert.ok(smudge.size > 0 && smudge.size < 0.2)
    assert.ok(smudge.appearsAtMinute <= 16 * 60)
    assert.match(smudge.id, /^2026-08-17-\d+$/)
  }
  // Same date, other mood: the shared prefix of smudges is identical.
  const happy = getAlgaeSmudges(dateKey, 'happy', 16 * 60)
  for (const smudge of happy) {
    const twin = first.find((item) => item.id === smudge.id)
    assert.ok(twin, 'happy smudges are a subset of hungry smudges')
    assert.equal(twin.x, smudge.x)
    assert.equal(twin.y, smudge.y)
  }
  // A different date shuffles the glass.
  const otherDay = getAlgaeSmudges('2026-08-18', 'hungry', 16 * 60)
  assert.notDeepEqual(otherDay.map((smudge) => [smudge.x, smudge.y]), first.map((smudge) => [smudge.x, smudge.y]))
})

test('legacy cleaned records (plain id sets) stay gone for the day', () => {
  const all = getAlgaeSmudges(dateKey, 'sad', algaeDayEndMinute)
  const cleaned = new Set([all[0].id, all[3].id])
  const remaining = getAlgaeSmudges(dateKey, 'sad', algaeDayEndMinute, cleaned)
  assert.equal(remaining.length, all.length - 2)
  assert.ok(remaining.every((smudge) => !cleaned.has(smudge.id)))
  // Iterables work too (the old localStorage format gives back arrays).
  assert.equal(getAlgaeSmudges(dateKey, 'sad', algaeDayEndMinute, [all[0].id]).length, all.length - 1)
})

test('timestamped scrubs regrow in place — faster the hungrier the tank', () => {
  const expected = { happy: 90, content: 75, peckish: 60, hungry: 45, very_hungry: 35, sad: 25 }
  for (const mood of moods) assert.equal(algaeRegrowMinutes[mood], expected[mood])

  const noon = 12 * 60
  const all = getAlgaeSmudges(dateKey, 'sad', noon)
  const target = all[0]
  const cleaned = new Map([[target.id, noon]])
  // Gone right after the scrub, and still gone one minute before regrowth.
  assert.ok(!getAlgaeSmudges(dateKey, 'sad', noon + 1, cleaned).some((smudge) => smudge.id === target.id))
  assert.ok(!getAlgaeSmudges(dateKey, 'sad', noon + algaeRegrowMinutes.sad - 1, cleaned).some((smudge) => smudge.id === target.id))
  // Back at the same spot once the regrow window passes.
  const regrown = getAlgaeSmudges(dateKey, 'sad', noon + algaeRegrowMinutes.sad, cleaned)
  const twin = regrown.find((smudge) => smudge.id === target.id)
  assert.ok(twin, 'smudge regrows')
  assert.equal(twin.x, target.x)
  assert.equal(twin.y, target.y)
  // A happy tank keeps the glass clean far longer than a sad one.
  assert.ok(!getAlgaeSmudges(dateKey, 'happy', noon + algaeRegrowMinutes.sad, cleaned).some((smudge) => smudge.id === target.id))
  // Plain records (parsed JSON objects) work like Maps.
  assert.ok(getAlgaeSmudges(dateKey, 'sad', noon + 30, { [target.id]: noon - 30 }).some((smudge) => smudge.id === target.id))
  // The mood target cap still holds after regrowth.
  assert.ok(getAlgaeSmudges(dateKey, 'sad', algaeDayEndMinute, cleaned).length <= algaeTargetCounts.sad)
})

test('inspect and loiter durations are deterministic and in range', () => {
  for (const id of ['2026-08-17-0', '2026-08-17-5', 'anything']) {
    const ms = getWindowWasherInspectMs(id)
    assert.equal(ms, getWindowWasherInspectMs(id))
    assert.ok(ms >= 1_500 && ms <= 3_000, `inspect ${ms}`)
  }
  for (const visitId of [0, 1_000, 987_654]) {
    const worked = getWindowWasherLoiterMs(visitId, true)
    assert.equal(worked, getWindowWasherLoiterMs(visitId, true))
    assert.ok(worked >= windowWasherLoiterWorkedMinMs && worked <= windowWasherLoiterWorkedMinMs + windowWasherLoiterWorkedSpanMs, `worked loiter ${worked}`)
    const spotless = getWindowWasherLoiterMs(visitId, false)
    assert.ok(spotless >= windowWasherLoiterSpotlessMinMs && spotless <= windowWasherLoiterSpotlessMinMs + windowWasherLoiterSpotlessSpanMs, `spotless loiter ${spotless}`)
  }
})

test('scrub time grows as the tank gets hungrier', () => {
  const times = moods.map((mood) => getWindowWasherScrubMs(mood))
  for (let index = 1; index < times.length; index += 1) {
    assert.ok(times[index] > times[index - 1], `${moods[index]} slower than ${moods[index - 1]}`)
  }
  assert.equal(getWindowWasherScrubMs('happy'), 2_200)
  assert.equal(getWindowWasherScrubMs('sad'), 5_200)
})

test('the path visits smudges nearest-next', () => {
  const smudges = [
    { id: 'far', x: 0.9, y: 0.2, size: 0.08, rotation: 0, appearsAtMinute: 0, variant: 0 },
    { id: 'near', x: 0.15, y: 0.8, size: 0.08, rotation: 0, appearsAtMinute: 0, variant: 0 },
    { id: 'mid', x: 0.5, y: 0.5, size: 0.08, rotation: 0, appearsAtMinute: 0, variant: 0 },
  ]
  const path = planWindowWasherPath({ x: 0.05, y: 0.9 }, smudges)
  assert.deepEqual(path.map((smudge) => smudge.id), ['near', 'mid', 'far'])
  assert.deepEqual(planWindowWasherPath({ x: 0, y: 0 }, []), [])
})

test('mood picks the working patter and finishing copy', () => {
  assert.equal(getWindowWasherWorkingNotice('happy'), windowWasherCopy.workingLight)
  assert.equal(getWindowWasherWorkingNotice('content'), windowWasherCopy.workingLight)
  assert.equal(getWindowWasherWorkingNotice('peckish'), windowWasherCopy.workingMedium)
  assert.equal(getWindowWasherWorkingNotice('hungry'), windowWasherCopy.workingHeavy)
  assert.equal(getWindowWasherWorkingNotice('sad'), windowWasherCopy.workingHeavy)
  assert.equal(getWindowWasherFinishNotice(true), 'Squeaky clean! The fish approve. ✨')
  assert.equal(getWindowWasherFinishNotice(true, 5), windowWasherCopy.finished)
  assert.equal(getWindowWasherFinishNotice(true, 1), windowWasherCopy.finishedOne)
  assert.equal(getWindowWasherFinishNotice(false), 'Spotless. Sheldon is suspicious.')
  assert.equal(windowWasherCelebrateMinScrubs, 2)
  const sheldon = createWindowWasherResident(0, 'happy')
  assert.equal(shouldCelebrateWindowWasherFinish({ ...sheldon, sawAlgae: true, scrubbedIds: ['a'] }), false)
  assert.equal(shouldCelebrateWindowWasherFinish({ ...sheldon, sawAlgae: true, scrubbedIds: ['a', 'b'] }), true)
  assert.equal(shouldCelebrateWindowWasherFinish({ ...sheldon, sawAlgae: false, scrubbedIds: [] }), false)
})

test('he wakes from the first nap, inspects and scrubs every smudge nearest-first, wiggles, loiters and goes back to bed', () => {
  const smudges = getAlgaeSmudges(dateKey, 'happy', algaeDayEndMinute)
  assert.equal(smudges.length, 3)
  const remaining = smudges.slice()
  const visit = createWindowWasherResident(1_000, 'happy')
  let now = 1_000

  let state = getWindowWasherState(visit, now, remaining)
  assert.equal(state.phase, 'nap')
  assert.ok(state.visible)
  assert.ok(state.napping)
  assert.equal(state.woke, false)
  assert.equal(state.speech, null)

  now += visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, remaining)
  assert.equal(state.phase, 'travel')
  assert.ok(state.woke, 'announces the job')
  assert.equal(state.notice, windowWasherCopy.workingLight)
  assert.deepEqual(state.entered, ['travel'])
  assert.ok(state.targetId, 'has a target smudge')
  assert.equal(state.visit.naps, 1)

  const cleanedOrder = []
  for (let guard = 0; guard < 20 && remaining.length > 0; guard += 1) {
    // Let the travel leg finish: he squints at the smudge first.
    now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
    state = getWindowWasherState(state.visit, now, remaining)
    assert.equal(state.phase, 'inspect')
    assert.equal(state.visit.phaseDurationMs, getWindowWasherInspectMs(state.targetId))
    // Then the scrub proper.
    now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
    state = getWindowWasherState(state.visit, now, remaining)
    assert.equal(state.phase, 'scrub')
    const target = smudges.find((smudge) => smudge.id === state.targetId)
    assert.ok(target)
    assert.ok(Math.abs(state.x - target.x) < 1e-9 && Math.abs(state.y - target.y) < 1e-9, 'scrubs on the smudge')
    // Mid-scrub: not fading yet; near the end: fading.
    const mid = getWindowWasherState(state.visit, now + 200, remaining)
    assert.equal(mid.phase, 'scrub')
    assert.equal(mid.fadingSmudgeId, null)
    assert.ok(mid.scrubProgress > 0 && mid.scrubProgress < 1)
    const late = getWindowWasherState(state.visit, now + state.visit.scrubMs - algaeFadeMs / 2, remaining)
    assert.equal(late.fadingSmudgeId, state.targetId)
    // Scrub done.
    now += state.visit.scrubMs
    state = getWindowWasherState(state.visit, now, remaining)
    assert.equal(state.justCleanedId, target.id)
    cleanedOrder.push(target.id)
    remaining.splice(remaining.findIndex((smudge) => smudge.id === target.id), 1)
    if (remaining.length > 0) {
      assert.equal(state.phase, 'travel')
    }
  }
  assert.equal(cleanedOrder.length, 3)
  assert.deepEqual(new Set(cleanedOrder), new Set(smudges.map((smudge) => smudge.id)))
  assert.equal(state.phase, 'finish-wiggle')
  assert.equal(state.boutScrubbedCount, 3)
  assert.ok(shouldCelebrateWindowWasherFinish(state.visit), 'three smudges earn the fanfare')
  assert.equal(state.notice, windowWasherCopy.finished)

  // Work's done: amble to a plant corner and hang out for a good while.
  now += windowWasherFinishWiggleMs
  state = getWindowWasherState(state.visit, now, remaining)
  assert.equal(state.phase, 'amble')
  assert.deepEqual(state.entered, ['amble'])

  now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, remaining)
  assert.equal(state.phase, 'loiter')
  assert.equal(state.visit.phaseDurationMs, getWindowWasherLoiterMs(state.visit.id + state.visit.naps, true))
  assert.ok(state.visit.phaseDurationMs >= windowWasherLoiterWorkedMinMs)
  assert.equal(state.notice, windowWasherCopy.finished)
  assert.equal(isWindowWasherBusy(state.visit), false, 'loitering lets other events run')

  now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, remaining)
  assert.equal(state.phase, 'head-home')
  assert.deepEqual(state.entered, ['head-home'])

  now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, remaining)
  assert.equal(state.phase, 'nap')
  assert.ok(state.napping)
  assert.ok(state.visible, 'a resident never disappears')
  assert.equal(state.boutScrubbedCount, 0, 'the bout resets for next time')
  assert.equal(state.visit.phaseDurationMs, getWindowWasherNapMs(state.visit.id, 1))
  assert.ok(state.visit.phaseDurationMs >= windowWasherNapMinMs, 'a proper nap after a job')
  const bout = now - (1_000 + visit.phaseDurationMs)
  assert.ok(bout > 45_000 && bout < 180_000, `happy bout takes ${bout}ms — a proper hang-out`)
})

test('a quiet glass just means more naps — no patrol, no announcement', () => {
  const sheldon = createWindowWasherResident(0, 'happy')
  const napEnd = sheldon.phaseDurationMs
  const state = getWindowWasherState(sheldon, napEnd + 1, [])
  assert.equal(state.phase, 'nap')
  assert.equal(state.woke, false)
  assert.deepEqual(state.entered, [])
  assert.equal(state.visit.naps, 1)
  assert.equal(state.visit.phaseStartedAt, napEnd)
  assert.equal(state.visit.phaseDurationMs, getWindowWasherNapMs(sheldon.id, 1))
  // Hours of nothing: still asleep, still at home, still catching up cleanly.
  const later = getWindowWasherState(state.visit, 6 * 60 * minuteMs, [])
  assert.equal(later.phase, 'nap')
  assert.ok(later.visit.naps > 10)
  assert.ok(Math.abs(later.x - windowWasherHome.x) < 1e-9)
})

test('algae that shows up while he sleeps gets dealt with on the next wake-up, at the current mood', () => {
  const sheldon = createWindowWasherResident(0, 'happy')
  const smudges = getAlgaeSmudges(dateKey, 'sad', algaeDayEndMinute)
  const state = getWindowWasherState(sheldon, sheldon.phaseDurationMs, smudges, { mood: 'sad' })
  assert.equal(state.phase, 'travel')
  assert.ok(state.woke)
  assert.equal(state.visit.mood, 'sad')
  assert.equal(state.visit.scrubMs, getWindowWasherScrubMs('sad'))
  assert.equal(state.notice, windowWasherCopy.workingHeavy)
})

test('when another event has the floor he dozes 15–30 s and checks again', () => {
  const sheldon = createWindowWasherResident(0, 'peckish')
  const smudges = getAlgaeSmudges(dateKey, 'peckish', algaeDayEndMinute)
  const napEnd = sheldon.phaseDurationMs
  const blocked = getWindowWasherState(sheldon, napEnd + 5, smudges, { canWork: false })
  assert.equal(blocked.phase, 'nap')
  assert.equal(blocked.woke, false)
  assert.equal(blocked.visit.phaseStartedAt, napEnd)
  assert.ok(blocked.visit.phaseDurationMs >= windowWasherRetryMinMs && blocked.visit.phaseDurationMs <= windowWasherRetryMaxMs)
  const dozeEnd = blocked.visit.phaseStartedAt + blocked.visit.phaseDurationMs
  const freed = getWindowWasherState(blocked.visit, dozeEnd, smudges, { canWork: true })
  assert.equal(freed.phase, 'travel')
  assert.ok(freed.woke)
})

test('a single-smudge touch-up gets a nod, not the fanfare', () => {
  const sheldon = createWindowWasherResident(0, 'happy')
  const [one] = getAlgaeSmudges(dateKey, 'happy', algaeDayEndMinute)
  let state = getWindowWasherState(sheldon, sheldon.phaseDurationMs, [one])
  assert.equal(state.phase, 'travel')
  for (const expected of ['inspect', 'scrub']) {
    state = getWindowWasherState(state.visit, state.visit.phaseStartedAt + state.visit.phaseDurationMs, [one])
    assert.equal(state.phase, expected)
  }
  state = getWindowWasherState(state.visit, state.visit.phaseStartedAt + state.visit.phaseDurationMs, [one])
  assert.equal(state.phase, 'finish-wiggle')
  assert.equal(state.justCleanedId, one.id)
  assert.equal(state.boutScrubbedCount, 1)
  assert.equal(shouldCelebrateWindowWasherFinish(state.visit), false)
  assert.equal(state.notice, windowWasherCopy.finishedOne)
})

test('tapping a sleeping Sheldon wakes him now; with nothing to scrub he does the suspicious patrol, then goes home', () => {
  const sheldon = createWindowWasherResident(0, 'content')
  const poked = wakeWindowWasher(sheldon, 5_000)
  assert.equal(poked.ohUntil, 5_000 + 900)
  assert.ok(poked.wokenByTap)
  const smudges = getAlgaeSmudges(dateKey, 'content', algaeDayEndMinute)
  // With algae: straight to work, speech bubble up.
  const working = getWindowWasherState(poked, 5_000, smudges)
  assert.equal(working.phase, 'travel')
  assert.equal(working.speech, windowWasherCopy.oh)
  assert.ok(working.woke)
  // Without algae: patrol → look-around → loiter → head-home → nap.
  let state = getWindowWasherState(poked, 5_000, [])
  assert.equal(state.phase, 'amble')
  assert.equal(state.woke, false)
  const expected = ['look-around', 'loiter', 'head-home', 'nap']
  for (const phase of expected) {
    state = getWindowWasherState(state.visit, state.visit.phaseStartedAt + state.visit.phaseDurationMs, [])
    assert.equal(state.phase, phase)
  }
  assert.equal(state.visit.wokenByTap, false)
  assert.ok(state.visit.phaseDurationMs >= windowWasherNapMinMs, 'a full nap after the patrol')
  // Tapping him mid-job is just an "oh!".
  const busy = { ...working.visit }
  const tappedBusy = wakeWindowWasher(busy, 6_000)
  assert.equal(tappedBusy.phase, 'travel')
  assert.equal(tappedBusy.phaseDurationMs, busy.phaseDurationMs)
  assert.equal(tappedBusy.ohUntil, 6_900)
})

test('woken to a spotless tank he patrols, looks around suspiciously and loiters briefly', () => {
  const visit = wakeWindowWasher(createWindowWasherResident(0, 'sad'), 1_000)
  let state = getWindowWasherState(visit, 1_000, [])
  assert.equal(state.phase, 'amble')
  assert.deepEqual(state.entered, ['amble'])
  assert.equal(state.notice, windowWasherCopy.spotless)
  assert.equal(state.justCleanedId, null)

  let now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, [])
  assert.equal(state.phase, 'look-around')
  assert.deepEqual(state.entered, ['look-around'])
  assert.equal(state.visit.phaseDurationMs, windowWasherLookAroundMs)
  // He patrols to the middle of the glass before glaring at it.
  assert.ok(Math.abs(state.x - 0.5) < 0.01, `look-around happens mid-tank (${state.x})`)

  now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, [])
  assert.equal(state.phase, 'loiter')
  assert.equal(state.visit.phaseDurationMs, getWindowWasherLoiterMs(state.visit.id + state.visit.naps, false))
  assert.equal(state.notice, windowWasherCopy.spotless)

  now = state.visit.phaseStartedAt + state.visit.phaseDurationMs
  state = getWindowWasherState(state.visit, now, [])
  assert.equal(state.phase, 'head-home')
  const home = getWindowWasherState(state.visit, state.visit.phaseStartedAt + state.visit.phaseDurationMs + 1, [])
  assert.equal(home.phase, 'nap')
  assert.ok(home.visible)
  const total = state.visit.phaseStartedAt + state.visit.phaseDurationMs - 1_000
  assert.ok(total > 25_000 && total < 60_000, `spotless patrol still hangs around ${total}ms`)
})

test('a tapped smudge earns an "oh!" and Sheldon re-targets the next nearest', () => {
  const smudges = getAlgaeSmudges(dateKey, 'peckish', algaeDayEndMinute)
  const sheldon = createWindowWasherResident(0, 'peckish')
  let state = getWindowWasherState(sheldon, sheldon.phaseDurationMs + 10, smudges)
  assert.equal(state.phase, 'travel')
  const firstTarget = state.targetId
  const now = sheldon.phaseDurationMs + 100
  const helped = registerWindowWasherHelp(state.visit, now)
  const remaining = smudges.filter((smudge) => smudge.id !== firstTarget)
  state = getWindowWasherState(helped, now, remaining)
  assert.equal(state.speech, windowWasherCopy.oh)
  assert.equal(state.phase, 'travel')
  assert.notEqual(state.targetId, firstTarget)
  assert.ok(remaining.some((smudge) => smudge.id === state.targetId))
  const later = getWindowWasherState(state.visit, now + 1_000, remaining)
  assert.equal(later.speech, null)
})

test('a bout that gets skipped for a long time (hidden tab) still finishes cleanly', () => {
  const smudges = getAlgaeSmudges(dateKey, 'sad', algaeDayEndMinute)
  const sheldon = createWindowWasherResident(0, 'sad')
  const state = getWindowWasherState(sheldon, 10 * minuteMs, smudges)
  // Without the caller persisting cleaned ids the bout still terminates:
  // Sheldon's own scrubbedIds carry it through, every smudge reported once,
  // and he is back in bed (a nap wipes the bout so the next wake re-plans
  // from whatever the caller says is on the glass).
  assert.equal(state.phase, 'nap')
  assert.equal(new Set(state.justCleanedIds).size, smudges.length)
  assert.equal(state.visit.naps >= 1, true)
})

test('the finish line-up spreads the fish across the middle third of the tank', () => {
  const width = 1000
  const height = 600
  const xs = []
  for (let index = 0; index < 5; index += 1) {
    const target = getWindowWasherLineupTarget(index, 5, width, height, 80, 0)
    assert.ok(target.y > height * 0.3 && target.y < height * 0.7, `fish ${index} sits in the middle band (${target.y})`)
    assert.ok(target.x > 0 && target.x < width)
    xs.push(target.x)
  }
  for (let index = 1; index < xs.length; index += 1) {
    assert.ok(xs[index] > xs[index - 1], 'fish are spread left to right')
  }
})
