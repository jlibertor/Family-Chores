import assert from 'node:assert/strict'
import test from 'node:test'

import { defaultGuestConfig, initialGuestWatch, stepGuestWatch } from '../src/components/fishtalk/handsFree.ts'
import {
  addKidLogEntry,
  clockLabel,
  kidLogLimit,
  parseKidLog,
  parseTankDevice,
  readTankDevice,
  tankDeviceKey,
  tankMarkText,
  tankMode,
  tankModeWatches,
  tankPauseMs,
  openHouseEnds,
  tankAttendHoldMs,
  tankGuestHoldMs,
  tankGuestLook,
  tankSpeaksFirst,
} from '../src/components/fishtalk/tankTalk.ts'

const settings = { from: '07:00', until: '21:00', cap_cents: 300 }
const open = { open: true, reason: 'ok', settings, spent_cents: 12, turns: 9, day: '2026-12-28' }
const quiet = { person: null, micOpen: false, hearing: false, busy: false, needsTap: false, problem: '' }

test("a tablet's key is read back only when it is whole", () => {
  const device = { id: 'a1b2c3', name: 'Kitchen tablet', key: 'k'.repeat(43) }
  assert.deepEqual(parseTankDevice(JSON.stringify(device)), device)
  assert.deepEqual(parseTankDevice(JSON.stringify({ id: 'a1', key: 'k'.repeat(43) })), { id: 'a1', name: '', key: 'k'.repeat(43) })
  for (const raw of [null, '', 'nonsense', '[]', '{"id":"a1"}', '{"id":"a1","key":"short"}', '{"key":"' + 'k'.repeat(43) + '"}']) {
    assert.equal(parseTankDevice(raw), null, String(raw))
  }
  const storage = { getItem: (key) => (key === tankDeviceKey ? JSON.stringify(device) : null) }
  assert.deepEqual(readTankDevice(storage), device)
  assert.equal(readTankDevice({ getItem: () => null }), null)
  assert.equal(readTankDevice(null), null)
  assert.equal(
    readTankDevice({
      getItem: () => {
        throw new Error('storage is blocked')
      },
    }),
    null,
  )
})

test('the tank is in exactly one state, and the camera is on in only two of them', () => {
  const at = (change) => tankMode({ status: open, revoked: false, unreachable: false, pausedUntil: 0, now: 1_000_000, ...change })
  assert.equal(at({}), 'live')
  assert.equal(at({ status: null }), 'starting')
  assert.equal(at({ status: null, unreachable: true }), 'offline')
  assert.equal(at({ revoked: true }), 'revoked')
  assert.equal(at({ status: { ...open, open: false, reason: 'hours' } }), 'closed')
  assert.equal(at({ status: { ...open, open: false, reason: 'not_set_up' } }), 'unready')
  assert.equal(at({ status: { ...open, open: false, reason: 'cap' } }), 'recorded')
  assert.equal(at({ pausedUntil: 1_000_001 }), 'paused')
  assert.equal(at({ pausedUntil: 1_000_000 }), 'live', 'the pause is over at its minute')
  // Outside the hours it is asleep whether or not someone paused it; over the cap it can still be paused.
  assert.equal(at({ status: { ...open, open: false, reason: 'hours' }, pausedUntil: 2_000_000 }), 'closed')
  assert.equal(at({ status: { ...open, open: false, reason: 'cap' }, pausedUntil: 2_000_000 }), 'paused')
  // A key that no longer works beats everything.
  assert.equal(at({ revoked: true, pausedUntil: 2_000_000 }), 'revoked')

  const watching = ['revoked', 'offline', 'starting', 'closed', 'unready', 'paused', 'recorded', 'live'].filter(tankModeWatches)
  assert.deepEqual(watching, ['recorded', 'live'])
  assert.equal(tankPauseMs, 60 * 60 * 1000)
})

test('the mark says what the tank is doing in a few words', () => {
  const text = (mode, activity = {}, status = open) => tankMarkText(mode, status, { ...quiet, ...activity }).text
  assert.equal(text('live'), 'Watching')
  assert.equal(text('live', { person: 'Max' }), 'Hi, Max')
  assert.equal(text('live', { person: 'Max', micOpen: true }), 'Hi, Max. Listening')
  assert.equal(text('live', { person: 'Max', micOpen: true, hearing: true }), 'Listening…')
  assert.equal(text('live', { person: 'Max', micOpen: true, busy: true }), 'Talking')
  // Over the day's cap the tank stops listening. Nothing is said first, so there are no hellos to promise.
  assert.equal(text('recorded'), 'Not listening until tomorrow')
  assert.equal(text('closed'), 'Asleep until 7 AM')
  assert.equal(text('closed', {}, { ...open, settings: { ...settings, from: '15:30' } }), 'Asleep until 3:30 PM')
  assert.equal(text('paused'), 'Paused. Tap to wake')
  assert.match(text('revoked'), /switched off for this tablet/)
  assert.match(text('offline'), /cannot reach/)
  assert.match(text('unready'), /not set up/)
  // Something a person has to do comes before what the tank is doing.
  assert.equal(text('live', { person: 'Max', needsTap: true }), 'Tap the tank once so the fish can talk')
  assert.equal(text('live', { needsTap: true, problem: 'Talking: the camera is blocked' }), 'Talking: the camera is blocked')
  assert.equal(tankMarkText('live', open, { ...quiet, needsTap: true }).alert, true)
  assert.equal(tankMarkText('live', open, quiet).alert, false)
  assert.equal(tankMarkText('revoked', null, quiet).alert, true)

  assert.equal(clockLabel('07:00'), '7 AM')
  assert.equal(clockLabel('21:00'), '9 PM')
  assert.equal(clockLabel('12:00'), '12 PM')
  assert.equal(clockLabel('00:15'), '12:15 AM')
  assert.equal(clockLabel('late'), 'late')
})

test("the day's talk with children is kept for the day, and no longer", () => {
  const entry = (at, heard) => ({ at, child: 'Max', heard, fish: 'Gus', reply: 'No rush.' })
  let log = parseKidLog(null, '2026-12-28')
  assert.deepEqual(log, { day: '2026-12-28', entries: [] })
  log = addKidLogEntry(log, '2026-12-28', entry(1, 'Hi Gus'))
  log = addKidLogEntry(log, '2026-12-28', entry(2, 'How far across are you?'))
  assert.equal(log.entries.length, 2)
  // Saved and read back the same day.
  assert.deepEqual(parseKidLog(JSON.stringify(log), '2026-12-28'), log)
  // The next day it reads as empty, and the first exchange of the new day starts it again.
  assert.deepEqual(parseKidLog(JSON.stringify(log), '2026-12-29').entries, [])
  const next = addKidLogEntry(log, '2026-12-29', entry(3, 'Good morning'))
  assert.deepEqual(next, { day: '2026-12-29', entries: [entry(3, 'Good morning')] })
})

test("the children's log has a ceiling, clips long text and shrugs off damage", () => {
  let log = { day: '2026-12-28', entries: [] }
  for (let index = 0; index < kidLogLimit + 25; index += 1) {
    log = addKidLogEntry(log, '2026-12-28', { at: index, child: 'Max', heard: `said ${index}`, fish: 'Benny', reply: 'x' })
  }
  assert.equal(log.entries.length, kidLogLimit)
  assert.equal(log.entries.at(-1).heard, `said ${kidLogLimit + 24}`)
  const long = addKidLogEntry({ day: 'd', entries: [] }, 'd', { at: 1, child: 'Max', heard: 'h'.repeat(5000), fish: 'Benny', reply: 'r'.repeat(5000) })
  assert.equal(long.entries[0].heard.length, 600)
  assert.equal(long.entries[0].reply.length, 600)
  for (const raw of ['not json', '[]', '{"day":"2026-12-28"}', '{"day":"2026-12-28","entries":"many"}']) {
    assert.deepEqual(parseKidLog(raw, '2026-12-28').entries, [], raw)
  }
  const mixed = JSON.stringify({ day: 'd', entries: [{ at: 1, child: 'Max', heard: 'a', fish: 'Gus', reply: 'b' }, { child: 'Max' }, null] })
  assert.equal(parseKidLog(mixed, 'd').entries.length, 1)
})

// ------------------------------------------------------------------- guests

const face = (name, facing = true) => ({ name, state: name ? 'match' : 'unknown', best: 0.4, size: 0.3, facing, yaw: 0, pitch: 0 })
/** Feeds the same faces every 200 ms for a while and counts the hellos. */
function watchFor(ms, faces, { start = initialGuestWatch(), from = 0, attending = false } = {}) {
  let state = start
  const hellos = []
  for (let now = from; now <= from + ms; now += 200) {
    const step = stepGuestWatch(state, typeof faces === 'function' ? faces(now - from) : faces, attending, now)
    state = step.state
    if (step.hello) hellos.push(now - from)
  }
  return { state, hellos }
}

test('someone the tank cannot name gets one hello after lingering, not straight away', () => {
  const { hellos } = watchFor(20_000, [face(null)])
  assert.deepEqual(hellos, [defaultGuestConfig.lingerMs])
  assert.ok(defaultGuestConfig.lingerMs > 3000, 'longer than the wait for an enrolled person, so a name has time to settle')
})

test('nobody is greeted as a guest while someone enrolled is there', () => {
  assert.deepEqual(watchFor(20_000, [face(null), face('Dad')]).hellos, [])
  assert.deepEqual(watchFor(20_000, [face(null)], { attending: true }).hellos, [])
  // The enrolled person leaves: the guest's wait starts from then, not from when they first appeared.
  const { hellos } = watchFor(20_000, (t) => (t < 8_000 ? [face(null), face('Dad')] : [face(null)]))
  assert.deepEqual(hellos, [8_000 + defaultGuestConfig.lingerMs])
})

test('a guest who is not facing the tablet, or only passes by, is left alone', () => {
  assert.deepEqual(watchFor(20_000, [face(null, false)]).hellos, [])
  assert.deepEqual(watchFor(20_000, (t) => (t < 3_000 ? [face(null)] : [])).hellos, [])
  // A blink does not start the wait again; walking off and coming back does.
  assert.deepEqual(watchFor(20_000, (t) => (t >= 2_000 && t < 2_800 ? [] : [face(null)])).hellos, [defaultGuestConfig.lingerMs])
  assert.deepEqual(watchFor(20_000, (t) => (t >= 2_000 && t < 6_000 ? [] : [face(null)])).hellos, [6_000 + defaultGuestConfig.lingerMs])
})

test('guests are greeted at most once every ten minutes, whoever they are', () => {
  const first = watchFor(60_000, [face(null)])
  assert.equal(first.hellos.length, 1)
  // A different guest two minutes later: nothing yet.
  const soon = watchFor(30_000, [face(null)], { start: { ...first.state, since: null }, from: 120_000 })
  assert.deepEqual(soon.hellos, [])
  // Eleven minutes after the first hello: a hello again, after the usual wait.
  const later = watchFor(30_000, [face(null)], { start: { ...first.state, since: null }, from: 11 * 60_000 })
  assert.deepEqual(later.hellos, [defaultGuestConfig.lingerMs])
})

test('the fish do not speak first, and a character stays up for a guest for as long as they stand there', () => {
  assert.equal(tankSpeaksFirst, false)
  // The guest look is repeated sooner than the character's stay runs out, so it never drops away mid-visit.
  assert.ok(tankGuestLook.againMs < tankGuestHoldMs)
  assert.ok(tankGuestLook.lingerMs >= 1_000, 'someone walking past is not a visitor')
  // The character at the glass is told once a second that its person is still there.
  assert.ok(tankAttendHoldMs >= 3_000)
})

test('the end of an open house is given in household time', () => {
  // 04:00 UTC on the 31st is 8 pm Pacific on the 30th.
  assert.equal(openHouseEnds(Date.UTC(2026, 11, 31, 4, 0)), 'Wednesday, December 30 at 8:00 PM')
  assert.equal(openHouseEnds(Date.UTC(2027, 6, 4, 19, 30)), 'Sunday, July 4 at 12:30 PM')
})
