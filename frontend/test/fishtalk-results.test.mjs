import assert from 'node:assert/strict'
import test from 'node:test'

import {
  androidLightSensorType,
  classifyMediaError,
  describeBrightness,
  describeHost,
  describeLux,
  unblockAdvice,
} from '../src/components/fishtalk/deviceInfo.ts'
import { emptyBlindTally, recordBlindPlay } from '../src/components/fishtalk/fishVoices.ts'
import {
  addUsage,
  buildSummary,
  conversationChecks,
  costPerTenTurns,
  delayStats,
  dollarsFor,
  emptyTrialLog,
  neuronsFor,
  parseTrialLog,
  prices,
  recognitionChecks,
  recordLimit,
  replyPrice,
  setRating,
  targets,
  totalUsage,
  voiceChecks,
} from '../src/components/fishtalk/trialLog.ts'

const started = '2026-12-27T20:00:00.000Z'
const llama = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

const turn = (change = {}) => ({
  fish: 'benny',
  input: 'voice',
  engine: 'cloud',
  totalMs: 2000,
  transcribeMs: 600,
  replyMs: 900,
  voiceMs: 500,
  spokenChars: 110,
  audioSeconds: 3,
  inputTokens: 400,
  outputTokens: 20,
  misheard: false,
  ...change,
})

const byLabel = (checks, text) => checks.find((check) => check.label.includes(text))

// ------------------------------------------------------------------ the log

test('a fresh scorecard has no verdicts, and nothing in it could hold what was said', () => {
  const log = emptyTrialLog(started)
  assert.deepEqual(log.verdicts, { voices: null, recognition: null, conversation: null })
  assert.deepEqual(log.turns, [])
  // A turn record is timings and sizes only.
  assert.deepEqual(Object.keys(turn()).sort(), [
    'audioSeconds', 'engine', 'fish', 'input', 'inputTokens', 'misheard', 'outputTokens',
    'replyMs', 'spokenChars', 'totalMs', 'transcribeMs', 'voiceMs',
  ])
})

test('a saved scorecard reads back, and a damaged or old one falls back to empty', () => {
  let log = emptyTrialLog(started)
  log = { ...log, turns: [turn()], verdicts: { ...log.verdicts, voices: 'proceed' }, notes: { ...log.notes, tablet: 'Warm after ten minutes.' } }
  const back = parseTrialLog(JSON.stringify(log), '2027-01-01T00:00:00.000Z')
  assert.deepEqual(back, log)

  for (const raw of [null, '', '{not json', '[]', '"text"', JSON.stringify({ version: 2 })]) {
    const empty = parseTrialLog(raw, started)
    assert.equal(empty.startedAt, started)
    assert.deepEqual(empty.turns, [])
  }

  // Missing parts are filled in rather than left undefined.
  const partial = parseTrialLog(JSON.stringify({ version: 1, verdicts: { voices: 'drop' } }), started)
  assert.deepEqual(partial.verdicts, { voices: 'drop', recognition: null, conversation: null })
  assert.deepEqual(partial.frames, { count: 0, totalMs: 0, worstMs: 0 })
  assert.equal(partial.notes.conversation, '')
})

test('only the most recent records are kept when reading a long scorecard back', () => {
  const many = { ...emptyTrialLog(started), turns: Array.from({ length: recordLimit + 40 }, (_, index) => turn({ totalMs: index })) }
  const back = parseTrialLog(JSON.stringify(many), started)
  assert.equal(back.turns.length, recordLimit)
  assert.equal(back.turns.at(-1).totalMs, recordLimit + 39)
})

test('usage adds up by day and across days, and survives an older saved shape', () => {
  let log = emptyTrialLog(started)
  log = addUsage(log, '2026-12-27', { speakChars: 100, speakCalls: 1 })
  log = addUsage(log, '2026-12-27', { speakChars: 50, speakCalls: 1, replyCalls: 1, inputTokens: 400, outputTokens: 20 })
  log = addUsage(log, '2026-12-28', { transcribeSeconds: 6, transcribeCalls: 2 })
  assert.equal(log.usage['2026-12-27'].speakChars, 150)
  assert.equal(log.usage['2026-12-27'].speakCalls, 2)
  assert.deepEqual(
    [totalUsage(log).speakChars, totalUsage(log).transcribeSeconds, totalUsage(log).replyCalls],
    [150, 6, 1],
  )

  // A day saved before a field existed must not turn the totals into NaN.
  const old = { ...emptyTrialLog(started), usage: { '2026-12-26': { speakChars: 10 } } }
  const added = addUsage(old, '2026-12-26', { replyCalls: 1 })
  assert.equal(added.usage['2026-12-26'].replyCalls, 1)
  assert.equal(added.usage['2026-12-26'].speakChars, 10)
  assert.ok(Number.isFinite(totalUsage(added).inputTokens))
})

// --------------------------------------------------------------------- cost

test('the reply model in use has a price, and unknown models say so', () => {
  assert.deepEqual(replyPrice(llama), { inputPerMillion: 0.293, outputPerMillion: 2.253, onWorkersAi: true })
  assert.equal(replyPrice('claude-haiku-5-5').onWorkersAi, false)
  assert.equal(replyPrice('@cf/example/unknown'), null)
  assert.equal(replyPrice(''), null)
})

test('ten typical turns cost a few cents, nearly all of it the cloud voice', () => {
  const price = replyPrice(llama)
  const cost = costPerTenTurns([turn(), turn(), turn()], price)
  // 110 characters of voice is 0.33 cents; the reply and transcription add little.
  assert.ok(cost > 0.033 && cost < 0.04, `cost ${cost}`)
  assert.ok(cost <= targets.dollarsPerTenTurns)

  const voiceOnly = dollarsFor({ speakChars: 1100, transcribeSeconds: 0, inputTokens: 0, outputTokens: 0 }, price)
  assert.ok(Math.abs(voiceOnly - 0.033) < 1e-9)

  // The tablet's own voice costs nothing to speak.
  const tabletVoice = costPerTenTurns([turn({ spokenChars: 0, engine: 'tablet' })], price)
  assert.ok(tabletVoice < 0.005)

  assert.equal(costPerTenTurns([], price), null)
  assert.equal(costPerTenTurns([turn()], null), null)
})

test('neurons count the reply only when the reply model runs on Workers AI', () => {
  const use = { speakChars: 1000, transcribeSeconds: 60, inputTokens: 1_000_000, outputTokens: 0 }
  const speechOnly = prices.voiceNeuronsPerThousandChars + prices.transcriptionNeuronsPerMinute
  assert.ok(Math.abs(neuronsFor(use) - speechOnly) < 1e-6)
  assert.ok(Math.abs(neuronsFor(use, replyPrice('claude-haiku-5-5')) - speechOnly) < 1e-6)
  // A million Llama input tokens is $0.293, which is about 26,636 neurons.
  const withReply = neuronsFor(use, replyPrice(llama))
  assert.ok(Math.abs(withReply - speechOnly - 26_636) < 5, `neurons ${withReply}`)
})

test('a short spoken reply uses about three percent of the free daily allowance', () => {
  const oneReply = neuronsFor({ speakChars: 110, transcribeSeconds: 3, inputTokens: 400, outputTokens: 20 }, replyPrice(llama))
  const share = oneReply / prices.freeNeuronsPerDay
  assert.ok(share > 0.025 && share < 0.04, `share ${share}`)
})

// ------------------------------------------------------------------ timings

test('reply delay is judged on spoken turns, by the typical and the worst', () => {
  const turns = [turn({ totalMs: 1800 }), turn({ totalMs: 2400 }), turn({ totalMs: 6100 }), turn({ input: 'typed', totalMs: 300 })]
  assert.deepEqual(delayStats(turns), { count: 3, medianMs: 2400, worstMs: 6100 })
  // With no spoken turns the typed ones are better than nothing.
  assert.deepEqual(delayStats([turn({ input: 'typed', totalMs: 900 })]), { count: 1, medianMs: 900, worstMs: 900 })
  assert.equal(delayStats([]), null)
})

// ------------------------------------------------------------------ targets

test('voice targets: nine of ten blind, good ratings from both adults, nobody annoyed', () => {
  let log = emptyTrialLog(started)
  const people = ['Jeremy', 'Judy']
  assert.ok(voiceChecks(log, people).every((check) => check.pass === null), 'no data is not a failure')

  // A round is two plays of each of the six characters: eleven of the twelve right meets nine in ten.
  const cast = ['benny', 'pufferfish', 'gus', 'sheldon', 'crab', 'jellyfish']
  let tally = emptyBlindTally()
  for (let play = 0; play < 12; play += 1) {
    const actual = cast[play % 6]
    tally = recordBlindPlay(tally, actual, play === 0 ? 'pufferfish' : actual)
  }
  log = { ...log, blind: { Jeremy: tally } }
  const named = byLabel(voiceChecks(log, people), 'Jeremy names')
  assert.equal(named.pass, true)
  assert.equal(named.value, '11 of 12')
  assert.equal(named.target, 'at least 11 of 12')
  assert.equal(byLabel(voiceChecks(log, people), 'Judy names').pass, null)

  // Ten of twelve is short of the target.
  const worse = recordBlindPlay({ ...tally, plays: 11, correct: 10 }, 'benny', 'pufferfish')
  assert.equal(byLabel(voiceChecks({ ...log, blind: { Jeremy: worse } }, people), 'Jeremy names').pass, false)

  // Fewer than a full round is not yet a result, however well it went.
  const early = { ...emptyBlindTally(), plays: 10, correct: 10 }
  assert.equal(byLabel(voiceChecks({ ...log, blind: { Jeremy: early } }, people), 'Jeremy names').pass, null)

  log = setRating(log, 'Jeremy', 'benny', { clarity: 5, naturalness: 4, personality: 4, annoying: false })
  log = setRating(log, 'Judy', 'benny', { clarity: 3, naturalness: 3, personality: 4, annoying: true })
  const checks = voiceChecks(log, people)
  assert.equal(byLabel(checks, 'Benny: clarity').pass, true, 'mean 4.0 meets 4')
  assert.equal(byLabel(checks, 'Benny: naturalness').pass, true, 'mean 3.5 meets 3.5')
  assert.equal(byLabel(checks, 'Benny: annoying').pass, false, 'one annoyed adult is enough')
  assert.equal(byLabel(checks, 'Pufferfish: clarity').pass, null)
  // Every character is on the card, rated or not.
  for (const name of ['Gus', 'Sheldon', 'Crab', 'Jellyfish']) assert.equal(byLabel(checks, `${name}: clarity`).pass, null)
  // Ratings saved when there were two fish gain the later characters without losing anything.
  const older = { ...log, ratings: { Judy: { benny: log.ratings.Judy.benny, pufferfish: log.ratings.Judy.pufferfish } } }
  const rated = setRating(older, 'Judy', 'gus', { clarity: 4 })
  assert.equal(rated.ratings.Judy.gus.clarity, 4)
  assert.equal(rated.ratings.Judy.benny.clarity, 3)
  assert.equal(rated.ratings.Judy.crab.clarity, null)
})

const approach = (id, first, actual, profiles = ['Jeremy', 'Judy']) => ({
  id,
  startedAt: id * 10_000,
  endedAt: id * 10_000 + 4000,
  first,
  last: first,
  changes: 0,
  frames: 20,
  brightness: 120,
  profiles,
  actual,
})
const said = (name, atMs = 1200) => ({ state: 'match', name, atMs })

test('recognition targets: a single confident wrong name fails the bet outright', () => {
  const good = Array.from({ length: 9 }, (_, index) => approach(index + 1, said('Jeremy'), { kind: 'person', name: 'Jeremy' }))
  let log = { ...emptyTrialLog(started), approaches: good, frames: { count: 100, totalMs: 18_000, worstMs: 420 } }
  let checks = recognitionChecks(log)
  assert.equal(byLabel(checks, 'Confident wrong names').pass, true)
  assert.equal(byLabel(checks, 'Correct name').pass, true)
  assert.equal(byLabel(checks, 'typical').pass, true)
  assert.equal(byLabel(checks, 'Analysis time').pass, true)
  assert.equal(byLabel(checks, 'Two people').pass, null)

  // Judy walks up and the tablet calls her Jeremy.
  log = { ...log, approaches: [...good, approach(10, said('Jeremy'), { kind: 'person', name: 'Judy' })] }
  checks = recognitionChecks(log)
  assert.equal(byLabel(checks, 'Confident wrong names').pass, false)
  assert.equal(byLabel(checks, 'Confident wrong names').value, '1')
  assert.equal(byLabel(checks, 'Correct name').pass, true, '9 of 10 still meets 80%')
})

test('recognition targets: an unknown visitor given a name counts as a confident wrong name', () => {
  const visitor = approach(1, said('Judy'), { kind: 'someone_else' })
  const withheld = approach(2, said('Jeremy'), { kind: 'person', name: 'Judy' }, ['Jeremy'])
  const log = { ...emptyTrialLog(started), approaches: [visitor, withheld] }
  assert.equal(byLabel(recognitionChecks(log), 'Confident wrong names').value, '2')
})

test('recognition targets: slow answers, slow frames and a pair read as one all show', () => {
  const slow = approach(1, said('Jeremy', 4600), { kind: 'person', name: 'Jeremy' })
  const pairSeenAsOne = approach(2, said('Jeremy'), { kind: 'several' })
  const log = { ...emptyTrialLog(started), approaches: [slow, pairSeenAsOne], frames: { count: 10, totalMs: 4000, worstMs: 900 } }
  const checks = recognitionChecks(log)
  assert.equal(byLabel(checks, 'worst').pass, false)
  assert.equal(byLabel(checks, 'Two people').pass, false)
  assert.equal(byLabel(checks, 'Analysis time').pass, false)
})

test('conversation targets: delay, understanding, memory and cost', () => {
  const price = replyPrice(llama)
  let log = { ...emptyTrialLog(started), turns: Array.from({ length: 20 }, () => turn()) }
  let checks = conversationChecks(log, price)
  assert.equal(byLabel(checks, 'Turns tried').pass, true)
  assert.equal(byLabel(checks, 'typical').pass, true)
  assert.equal(byLabel(checks, 'worst').pass, true)
  assert.equal(byLabel(checks, 'Understood').pass, true)
  assert.equal(byLabel(checks, 'Memory test').pass, null, 'not run yet')
  assert.equal(byLabel(checks, 'Cost per ten turns').pass, true)

  // Three misheard in twenty is 85%, short of nine in ten.
  log = { ...log, turns: log.turns.map((entry, index) => (index < 3 ? { ...entry, misheard: true } : entry)) }
  assert.equal(byLabel(conversationChecks(log, price), 'Understood').pass, false)

  // One slow turn fails "worst" without moving "typical".
  log = { ...log, turns: [...log.turns.slice(1), turn({ totalMs: 7000 })] }
  checks = conversationChecks(log, price)
  assert.equal(byLabel(checks, 'worst').pass, false)
  assert.equal(byLabel(checks, 'typical').pass, true)

  // The memory test passes once two characters have passed; one mix-up anywhere fails it.
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').value, 'not run')
  log = { ...log, memoryTest: { benny: 'pass', pufferfish: null } }
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').pass, null)
  log = { ...log, memoryTest: { benny: 'pass', pufferfish: 'pass' } }
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').pass, true)
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').value, 'Benny pass, Pufferfish pass')
  log = { ...log, memoryTest: { ...emptyTrialLog(started).memoryTest, benny: 'pass', crab: 'pass' } }
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').pass, true, 'any two characters will do')
  log = { ...log, memoryTest: { benny: 'pass', pufferfish: 'mixup' } }
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').pass, false)
  log = { ...log, memoryTest: { benny: 'pass', pufferfish: 'pass', jellyfish: 'mixup' } }
  assert.equal(byLabel(conversationChecks(log, price), 'Memory test').pass, false)
  // A fresh scorecard has a slot for every character.
  assert.deepEqual(Object.keys(emptyTrialLog(started).memoryTest), ['benny', 'pufferfish', 'gus', 'sheldon', 'crab', 'jellyfish'])
})

// ----------------------------------------------------------------- write-up

test('the write-up carries the verdicts, the wrong-name examples and the notes, and nothing that was said', () => {
  let log = emptyTrialLog(started)
  log = {
    ...log,
    verdicts: { voices: 'proceed', recognition: 'revise', conversation: null },
    notes: { ...log.notes, recognition: 'Backlit by the window after 4 pm.', tablet: 'Fully Kiosk 1.57.' },
    approaches: [approach(7, said('Jeremy', 1500), { kind: 'person', name: 'Judy' })],
    turns: [turn()],
  }
  log = addUsage(log, '2026-12-27', { speakChars: 110, speakCalls: 1, replyCalls: 1, inputTokens: 400, outputTokens: 20 })

  const text = buildSummary(log, { listeners: ['Jeremy', 'Judy'], host: 'Fully Kiosk Browser', model: llama, today: '2026-12-27' })
  assert.match(text, /## Voices: PROCEED/)
  assert.match(text, /## Recognition: REVISE/)
  assert.match(text, /## Conversation: not decided/)
  assert.match(text, /Wrong name, approach 7: said Jeremy, was Judy, after 1\.5 s, brightness 120 of 255/)
  assert.match(text, /Backlit by the window/)
  assert.match(text, /Tablet: Fully Kiosk Browser/)
  assert.match(text, /Reply model: @cf\/meta\/llama/)
  assert.match(text, /110 characters of cloud voice/)
  assert.match(text, /free Workers AI neurons/)
  assert.match(text, /## Tablet notes\nFully Kiosk 1\.57\./)
})

// ------------------------------------------------------------------- device

const chromeTablet = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const webViewTablet =
  'Mozilla/5.0 (Linux; Android 14; SM-X210 Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.135 Safari/537.36'

test('Chrome on the tablet is recognised and needs no warning', () => {
  const host = describeHost({ userAgent: chromeTablet, hasFullyBridge: false, standalone: false })
  assert.equal(host.host, 'Chrome')
  assert.equal(host.engine, 'Chrome 131')
  assert.equal(host.android, '10')
  assert.equal(host.device, null, 'Chrome hides the model behind "K"')
  assert.equal(host.isWebView, false)
  assert.equal(host.advice, '')
})

test('Fully Kiosk is recognised by its bridge and gets the settings it needs', () => {
  const host = describeHost({ userAgent: webViewTablet, hasFullyBridge: true, standalone: false })
  assert.equal(host.host, 'Fully Kiosk Browser')
  assert.equal(host.device, 'SM-X210')
  assert.equal(host.android, '14')
  assert.equal(host.isWebView, true)
  assert.match(host.advice, /Enable Webcam Access/)
  assert.match(host.advice, /Enable Microphone Access/)
})

test('a WebView without the bridge is told how to turn the bridge on', () => {
  const host = describeHost({ userAgent: webViewTablet, hasFullyBridge: false, standalone: false })
  assert.match(host.host, /WebView/)
  assert.equal(host.isWebView, true)
  assert.match(host.advice, /Enable JavaScript Interface/)
})

test('other browsers are named, and an installed app says so', () => {
  const samsung = 'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-X210) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Safari/537.36'
  assert.equal(describeHost({ userAgent: samsung, hasFullyBridge: false, standalone: false }).host, 'Samsung Internet')
  const desktop = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'
  assert.equal(describeHost({ userAgent: desktop, hasFullyBridge: false, standalone: false }).host, 'Microsoft Edge')
  assert.equal(describeHost({ userAgent: chromeTablet, hasFullyBridge: false, standalone: true }).host, 'Chrome, installed as an app')
  assert.equal(describeHost({ userAgent: '', hasFullyBridge: false, standalone: false }).host, 'Unknown browser')
})

test('light readings are put into words', () => {
  assert.equal(androidLightSensorType, 5)
  assert.deepEqual([2, 40, 200, 900, 9000].map(describeLux), ['dark', 'dim', 'indoor light', 'bright indoors', 'daylight'])
  assert.deepEqual([10, 50, 120, 220].map(describeBrightness), ['very dark', 'dim', 'well lit', 'very bright'])
})

test('a refused camera or microphone is told apart from a missing or busy one', () => {
  assert.equal(classifyMediaError('NotAllowedError'), 'blocked')
  assert.equal(classifyMediaError('SecurityError'), 'blocked')
  assert.equal(classifyMediaError('NotFoundError'), 'missing')
  assert.equal(classifyMediaError('OverconstrainedError'), 'missing')
  assert.equal(classifyMediaError('NotReadableError'), 'busy')
  assert.equal(classifyMediaError('TypeError'), 'other')
  assert.equal(classifyMediaError(''), 'other')
})

test('the way to unblock a device is worded for whatever is showing the page', () => {
  const desktop = describeHost({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36',
    hasFullyBridge: false,
    standalone: false,
  })
  const onDesktop = unblockAdvice('camera', desktop)
  assert.match(onDesktop, /Chrome or Edge/)
  assert.match(onDesktop, /Site settings, set Camera to Allow/)
  assert.match(onDesktop, /Privacy & security, Camera/)
  // A browser inside another app can never be unblocked: say so, since the page cannot tell it apart.
  assert.match(onDesktop, /built into another app.*never allows the camera/)
  assert.match(unblockAdvice('microphone', desktop), /set Microphone to Allow/)

  const fully = describeHost({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X210 Build/UP1A; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    hasFullyBridge: true,
    standalone: false,
  })
  assert.match(unblockAdvice('camera', fully), /In Fully Kiosk: Settings, Web Content Settings, turn on "Enable Webcam Access"/)
  assert.match(unblockAdvice('microphone', fully), /"Enable Microphone Access".*Permissions, Microphone/)

  const webView = describeHost({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-X210 Build/UP1A; wv) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    hasFullyBridge: false,
    standalone: false,
  })
  assert.match(unblockAdvice('camera', webView), /built into another app/)

  const chromeOnAndroid = describeHost({
    userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    hasFullyBridge: false,
    standalone: false,
  })
  const onTablet = unblockAdvice('microphone', chromeOnAndroid)
  assert.match(onTablet, /Tap the icon at the left of the address bar, then Permissions, and allow the Microphone/)
  assert.ok(!onTablet.includes('Windows'))
})
