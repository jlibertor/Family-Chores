import assert from 'node:assert/strict'
import test from 'node:test'

import { defaultGuestConfig, initialGuestWatch, stepGuestWatch } from '../src/components/fishtalk/handsFree.ts'
import {
  addKidLogEntry,
  clockLabel,
  kidLogLabel,
  kidLogLimit,
  talkLogText,
  talkOutcomeNotes,
  listNames,
  parseKidLog,
  parseTankDevice,
  readTankDevice,
  tankDeviceKey,
  attendantOnReturn,
  tankInitial,
  tankMark,
  tankMarkText,
  tankSameFishMs,
  tankMode,
  tankModeWatches,
  tankGuestVisits,
  tankNotes,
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

  // The camera is on only while it is for something. Over the cap nothing is
  // listened to and nobody is greeted, so it is let go.
  const watching = ['revoked', 'offline', 'starting', 'closed', 'unready', 'paused', 'recorded', 'live'].filter(tankModeWatches)
  assert.deepEqual(watching, ['live'])
  assert.equal(tankPauseMs, 60 * 60 * 1000)
})

test('the mark says what the tank is doing in a few words', () => {
  const text = (mode, activity = {}, status = open) => tankMarkText(mode, status, { ...quiet, ...activity }).text
  assert.equal(text('live'), 'Watching')
  // Recognised, and the microphone not open yet: it does not claim to be listening.
  assert.equal(text('live', { person: 'Max' }), 'Hi, Max. One moment…')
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
  assert.equal(text('live', { person: 'Max', needsTap: true }), 'Hi, Max. Tap the tank once so the fish can hear you')
  assert.equal(text('live', { needsTap: true }), 'Tap the tank once so the fish can hear you')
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

test('when the tank is not listening, the mark says why instead of going quiet', () => {
  const mark = (activity) => tankMarkText('live', open, { ...quiet, ...activity })
  // A face the camera cannot name gets no character and no listening: the mark owns up to it.
  assert.equal(mark({ guest: true }).text, "Someone is here, but I can't tell who")
  assert.equal(mark({ guest: true }).alert, false)
  // Someone recognised always comes before a stranger beside them.
  assert.equal(mark({ person: 'Max', micOpen: true, guest: true }).text, 'Hi, Max. Listening')
  // The browser is asking whether the microphone may be used, and nobody has answered.
  assert.equal(mark({ person: 'Max', micWaiting: true }).text, 'Hi, Max. Allow the microphone on this tablet')
  assert.equal(mark({ person: 'Max', micWaiting: true }).alert, true)
  // Once the microphone is open, a late "waiting" is not believed.
  assert.equal(mark({ person: 'Max', micOpen: true, micWaiting: true }).text, 'Hi, Max. Listening')
  // Something said that went nowhere is answered on the mark, for a moment.
  assert.equal(mark({ person: 'Max', micOpen: true, note: tankNotes.noWords }).text, tankNotes.noWords)
  assert.equal(mark({ person: 'Max', micOpen: true, note: tankNotes.lookedAway }).text, tankNotes.lookedAway)
  // What is happening now comes before what just happened.
  assert.equal(mark({ person: 'Max', micOpen: true, hearing: true, note: tankNotes.noWords }).text, 'Listening…')
  assert.equal(mark({ person: 'Max', micOpen: true, busy: true, note: tankNotes.failed }).text, 'Talking')
  for (const text of Object.values(tankNotes)) assert.ok(text.length <= 40, `"${text}" fits on the mark`)
})

test('a character comes up only for someone the tank is listening to', () => {
  // A character at the glass means "I am listening". Nobody the camera cannot name is listened to, so none comes for them.
  assert.equal(tankGuestVisits, false)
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

// ------------------------------------------------------ the letter and picture

test('the mark is a letter and a small picture in the ordinary run of things', () => {
  const open = { ok: true, reason: null, settings: { from: '07:00', to: '21:00' } }
  const quiet = { person: null, micOpen: false, hearing: false, busy: false, needsTap: false, problem: '' }
  const mark = (activity = {}, mode = 'live') => tankMark(mode, open, { ...quiet, ...activity })
  const glyph = (activity, mode) => {
    const { letter, icon, spelled, faint } = mark(activity, mode)
    return [letter, icon, spelled, faint]
  }

  // Jeremy, 2026-12-29: "D for Dad, Q for Quinn, and then some icons if it's listening or talking or waiting".
  assert.equal(tankInitial('Dad'), 'D')
  assert.equal(tankInitial(' quinn'), 'Q')
  assert.equal(tankInitial(''), '')

  assert.deepEqual(glyph(), ['', 'eye', false, false])
  assert.deepEqual(glyph({ guest: true }), ['?', 'eye', false, false])
  assert.deepEqual(glyph({ person: 'Dad' }), ['D', 'clock', false, false])
  assert.deepEqual(glyph({ person: 'Dad', micOpen: true }), ['D', 'mic', false, false])
  assert.deepEqual(glyph({ person: 'Dad', micOpen: true, hearing: true }), ['D', 'hearing', false, false])
  assert.deepEqual(glyph({ person: 'Quinn', busy: true }), ['Q', 'dots', false, false])
  assert.deepEqual(glyph({ person: 'Quinn', busy: true, speaking: true }), ['Q', 'speaker', false, false])
  // Held on to through a look away: the letter goes faint.
  assert.deepEqual(glyph({ person: 'Dad', micOpen: true, away: true }), ['D', 'mic', false, true])
  assert.equal(mark({ away: true }).faint, false)

  assert.equal(mark({ person: 'Dad', micOpen: true, note: tankNotes.noWords }).icon, 'question')
  assert.equal(mark({ person: 'Dad', micOpen: true, note: tankNotes.lookedAway }).icon, 'eye-off')
  assert.equal(mark({ person: 'Dad', micOpen: true, note: tankNotes.failed }).icon, 'cross')
  assert.equal(mark({}, 'closed').icon, 'moon')
  assert.equal(mark({}, 'starting').icon, 'clock')
})

test('with several people at the glass the mark shows a letter for each', () => {
  const open = { ok: true, reason: null, settings: { from: '07:00', to: '21:00' } }
  const quiet = { person: null, micOpen: false, hearing: false, busy: false, needsTap: false, problem: '' }
  const mark = (activity = {}) => tankMark('live', open, { ...quiet, ...activity })
  /** The first letter, then the others' in a row, each followed by "~" when it is shown faint. */
  const letters = (activity) => {
    const { letter, others } = mark(activity)
    return [letter, others.map((other) => other.letter + (other.faint ? '~' : '')).join('')]
  }

  // Jeremy, 2026-12-29: "if 2 people show up, possibly tell me who they are".
  assert.deepEqual(letters({ person: 'Dad', micOpen: true }), ['D', ''])
  assert.deepEqual(letters({ person: 'Dad', micOpen: true, others: ['Quinn'] }), ['D', 'Q'])
  assert.deepEqual(letters({ person: 'Dad', micOpen: true, others: ['Quinn', 'Mom'] }), ['D', 'QM'])
  // A face it cannot name beside them is a question mark.
  assert.deepEqual(letters({ person: 'Dad', micOpen: true, strangers: true }), ['D', '?'])
  assert.deepEqual(letters({ person: 'Dad', micOpen: true, others: ['Quinn'], strangers: true }), ['D', 'Q?'])
  // Someone held on to through a look away, or out of view for a moment, is shown faint, as the first person is.
  assert.deepEqual(letters({ person: 'Dad', micOpen: true, others: ['Quinn', 'Mom'], othersAway: ['Quinn'], strangers: true }), ['D', 'Q~M?'])
  // Nobody is with nobody.
  assert.deepEqual(letters({ others: ['Quinn'], strangers: true }), ['', ''])
  assert.deepEqual(letters({ guest: true, others: ['Quinn'] }), ['?', ''])

  // The words, for a screen reader and the tooltip, name them all.
  assert.equal(mark({ person: 'Dad', micOpen: true, others: ['Quinn'] }).text, 'Hi, Dad and Quinn. Listening')
  assert.equal(mark({ person: 'Dad', micOpen: true, others: ['Quinn'], strangers: true }).text, 'Hi, Dad, Quinn and someone else. Listening')
  assert.equal(mark({ person: 'Dad', needsTap: true, others: ['Quinn'] }).text, 'Hi, Dad and Quinn. Tap the tank once so the fish can hear you')
  // The mark stays a letter and a picture, however many are there.
  assert.equal(mark({ person: 'Dad', micOpen: true, others: ['Quinn', 'Mom'] }).spelled, false)

  assert.equal(listNames([]), '')
  assert.equal(listNames(['Dad']), 'Dad')
  assert.equal(listNames(['Dad', 'Quinn']), 'Dad and Quinn')
  assert.equal(listNames(['Dad', 'Quinn', 'Mom']), 'Dad, Quinn and Mom')
})

test('talk is kept for a parent whenever a child was at the glass, and says who was with them', () => {
  const isChild = (name) => name === 'Quinn' || name === 'Lizzy'
  assert.equal(kidLogLabel(['Quinn'], isChild), 'Quinn')
  assert.equal(kidLogLabel(['Quinn', 'Lizzy'], isChild), 'Quinn and Lizzy')
  // With several there the tank cannot tell who spoke, so the entry says who it might have been.
  assert.equal(kidLogLabel(['Dad', 'Quinn'], isChild), 'Quinn (with Dad)')
  assert.equal(kidLogLabel(['Quinn'], isChild, true), 'Quinn (with someone else)')
  assert.equal(kidLogLabel(['Dad', 'Quinn', 'Lizzy'], isChild, true), 'Quinn and Lizzy (with Dad and someone else)')
  // No child there: nothing is kept.
  assert.equal(kidLogLabel(['Dad', 'Mom'], isChild), '')
  assert.equal(kidLogLabel(['Dad'], isChild, true), '')
  assert.equal(kidLogLabel([], isChild), '')
})

test('the words are spelled out when somebody has to do something, or the tank is not running', () => {
  const open = { ok: true, reason: null, settings: { from: '07:00', to: '21:00' } }
  const quiet = { person: null, micOpen: false, hearing: false, busy: false, needsTap: false, problem: '' }
  const mark = (activity = {}, mode = 'live') => tankMark(mode, open, { ...quiet, ...activity })

  for (const activity of [{ needsTap: true }, { person: 'Dad', needsTap: true }, { problem: 'Talking: the camera did not start' }, { person: 'Dad', micWaiting: true }]) {
    const shown = mark(activity)
    assert.deepEqual([shown.alert, shown.spelled, shown.icon], [true, true, 'alert'], JSON.stringify(activity))
  }
  assert.equal(mark({ person: 'Dad', needsTap: true }).letter, 'D')
  for (const mode of ['revoked', 'offline', 'unready', 'paused', 'recorded']) assert.equal(mark({}, mode).spelled, true, mode)
  assert.equal(mark({}, 'paused').icon, 'pause')
  assert.equal(mark({}, 'recorded').icon, 'mic-off')

  // The words are the same ones as ever, shown or not: a screen reader gets them either way.
  for (const activity of [{}, { person: 'Dad', micOpen: true }, { guest: true }, { person: 'Dad', busy: true }]) {
    assert.deepEqual(tankMarkText('live', open, { ...quiet, ...activity }), { text: mark(activity).text, alert: mark(activity).alert })
  }
  assert.equal(mark({ person: 'Dad', micOpen: true }).text, 'Hi, Dad. Listening')
})

test('someone who has only just gone gets the character they were talking to back', () => {
  const movers = ['benny', 'pufferfish', 'crab', 'jellyfish']
  assert.equal(attendantOnReturn('crab', 10_000, 10_000 + tankSameFishMs, movers), 'crab')
  // Too long ago: a new one is picked.
  assert.equal(attendantOnReturn('crab', 10_000, 10_001 + tankSameFishMs, movers), null)
  // Nobody came before, or the one who did no longer lives here.
  assert.equal(attendantOnReturn(null, 10_000, 11_000, movers), null)
  assert.equal(attendantOnReturn('gus', 10_000, 11_000, movers), null)
  assert.equal(attendantOnReturn('crab', Number.NEGATIVE_INFINITY, 11_000, movers), null)
})

test('the record of what was said copies out as plain text, oldest first', () => {
  const names = { crab: 'Crab', pufferfish: 'Pufferfish' }
  // 20:05 UTC on 29 December is 12:05 pm Pacific.
  const at = Date.UTC(2026, 11, 29, 20, 5)
  const entries = [
    { id: 4, at: at + 180_000, who: 'Quinn', child: true, fish: 'crab', heard: 'Tell me a joke', reply: '', outcome: 'failed' },
    { id: 3, at: at + 120_000, who: 'Quinn', child: true, fish: '', heard: 'Benny', reply: '', outcome: 'no_words' },
    { id: 2, at: at + 60_000, who: 'Dad and Quinn', child: true, fish: 'pufferfish', heard: 'Hi pufferfish', reply: 'Hello. I see we have company.', outcome: 'recorded' },
    { id: 1, at, who: '', child: false, fish: 'crab', heard: 'Why is the sky blue?', reply: 'Ask the jellyfish.', outcome: 'answered' },
  ]
  assert.equal(
    talkLogText(entries, names),
    [
      'Dec 29, 12:05 PM | Someone: Why is the sky blue?',
      '  Crab: Ask the jellyfish.',
      'Dec 29, 12:06 PM | Dad and Quinn (child): Hi pufferfish',
      '  Pufferfish (recorded line): Hello. I see we have company.',
      'Dec 29, 12:07 PM | Quinn (child): Benny',
      `  ${talkOutcomeNotes.no_words}`,
      'Dec 29, 12:08 PM | Quinn (child): Tell me a joke',
      `  ${talkOutcomeNotes.failed}`,
    ].join('\n'),
  )
  assert.equal(talkLogText([], names), '')
})
