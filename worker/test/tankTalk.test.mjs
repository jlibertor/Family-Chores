import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import {
  TANK_KEY_HEADER,
  TANK_TALK_ADMIN_PATH,
  TANK_TALK_PREFIX,
  addToDayCounterSql,
  applyTankTalkChange,
  capInForce,
  cleanDeviceName,
  cleanLogEntry,
  logBefore,
  logPageSize,
  tankTalkLogLimits,
  defaultTankTalkSettings,
  findTankDevice,
  firstOpenHouseUntil,
  handleTankTalkAdminRequest,
  handleTankTalkRequest,
  hashTankKey,
  hearingMicrodollars,
  householdNow,
  microdollarsPerCent,
  newTankKey,
  openHouseChange,
  openHouseFactor,
  openHouseUntil,
  parseDayCounter,
  parseOpenHouse,
  parseTankDevices,
  parseTankTalkSettings,
  tankTalkKeys,
  tankTalkLimits,
  tankTalkOpen,
  unknownTurnMicrodollars,
  usageFromStreamTail,
  usageMicrodollars,
  watchStreamTail,
  withinTankHours,
} from '../src/tankTalk.ts'
import { createTankTalkLogStore, listLogSql } from '../src/tankTalkLog.ts'

/** The record's table, exactly as the migration creates it. */
const logMigration = readFileSync(new URL('../../database/migrations/0035_tank_talk_log.sql', import.meta.url), 'utf8')

// 2026-12-28, 6:30 pm in the kitchen (02:30 UTC on the 29th).
const evening = Date.UTC(2026, 11, 29, 2, 30)
// 11 pm the same household day.
const lateNight = Date.UTC(2026, 11, 29, 7, 0)

// ------------------------------------------------------------------ settings

test('the starting rule is 7 am to 9 pm and three dollars a day', () => {
  assert.deepEqual(defaultTankTalkSettings, { from: '07:00', until: '21:00', cap_cents: 300 })
  assert.deepEqual(parseTankTalkSettings(null), defaultTankTalkSettings)
  assert.deepEqual(parseTankTalkSettings('not json'), defaultTankTalkSettings)
  assert.deepEqual(parseTankTalkSettings('[1]'), defaultTankTalkSettings)
})

test('stored settings are read back, and a bad value falls back without taking the others with it', () => {
  assert.deepEqual(parseTankTalkSettings('{"from":"15:00","until":"20:30","cap_cents":100}'), { from: '15:00', until: '20:30', cap_cents: 100 })
  assert.deepEqual(parseTankTalkSettings('{"from":"15:00","until":"20:30","cap_cents":"lots"}'), { from: '15:00', until: '20:30', cap_cents: 300 })
  assert.equal(parseTankTalkSettings('{"cap_cents":0}').cap_cents, 0, 'zero is a real setting: recorded lines only')
  // A window that does not run forwards falls back as a pair.
  assert.deepEqual(parseTankTalkSettings('{"from":"21:00","until":"07:00","cap_cents":50}'), { from: '07:00', until: '21:00', cap_cents: 50 })
})

test('a change from Parent setup alters only what it names, and refuses what is out of range', () => {
  assert.deepEqual(applyTankTalkChange(defaultTankTalkSettings, { cap_cents: 150 }).settings, { from: '07:00', until: '21:00', cap_cents: 150 })
  assert.deepEqual(applyTankTalkChange(defaultTankTalkSettings, { from: '15:00' }).settings, { from: '15:00', until: '21:00', cap_cents: 300 })
  assert.deepEqual(applyTankTalkChange(defaultTankTalkSettings, {}).settings, defaultTankTalkSettings)
  const refuse = (change, pattern) => {
    const result = applyTankTalkChange(defaultTankTalkSettings, change)
    assert.equal(result.ok, false, JSON.stringify(change))
    assert.match(result.error, pattern)
  }
  refuse({ from: '7am' }, /start of the talking hours/)
  refuse({ until: 'late' }, /end of the talking hours/)
  refuse({ from: '22:00' }, /end later in the day/)
  refuse({ cap_cents: -1 }, /daily cap must be from \$0 to \$20/)
  refuse({ cap_cents: 2001 }, /daily cap/)
  refuse({ cap_cents: 2.5 }, /daily cap/)
  refuse(null, /as an object/)
  assert.deepEqual(defaultTankTalkSettings, { from: '07:00', until: '21:00', cap_cents: 300 }, 'never altered in place')
})

// ------------------------------------------------------------------- devices

test('a tablet key is long, random, safe in a header, and only its hash is kept', async () => {
  const key = newTankKey()
  assert.match(key, /^[A-Za-z0-9_-]{43}$/)
  assert.notEqual(newTankKey(), key)
  const hash = await hashTankKey(key)
  assert.match(hash, /^[0-9a-f]{64}$/)
  assert.equal(await hashTankKey(key), hash)
  assert.ok(!hash.includes(key))

  const devices = [
    { id: 'aa', name: 'Kitchen tablet', hash, created_at: '2026-12-28T00:00:00.000Z' },
    { id: 'bb', name: 'Hall', hash: await hashTankKey(newTankKey()), created_at: '2026-12-28T00:00:00.000Z' },
  ]
  assert.equal((await findTankDevice(devices, key)).id, 'aa')
  assert.equal(await findTankDevice(devices, newTankKey()), null)
  assert.equal(await findTankDevice(devices, null), null)
  assert.equal(await findTankDevice(devices, ''), null)
  assert.equal(await findTankDevice(devices, 'short'), null)
  assert.equal(await findTankDevice(devices, hash), null, 'the stored hash is not a key')
  assert.equal(await findTankDevice([], key), null)
})

test('the saved device list is read back, and anything damaged is dropped', async () => {
  const good = { id: 'aa', name: 'Kitchen tablet', hash: await hashTankKey('k'.repeat(30)), created_at: '2026-12-28T00:00:00.000Z' }
  assert.deepEqual(parseTankDevices(JSON.stringify([good, { id: 'x' }, null, { ...good, hash: 'nope' }])), [good])
  assert.deepEqual(parseTankDevices(null), [])
  assert.deepEqual(parseTankDevices('{'), [])
  assert.deepEqual(parseTankDevices('{"id":"aa"}'), [])
  assert.equal(parseTankDevices(JSON.stringify(Array.from({ length: 9 }, (_, index) => ({ ...good, id: String(index) })))).length, 5)
  assert.equal(cleanDeviceName('  Kitchen\n tablet  '), 'Kitchen tablet')
  assert.equal(cleanDeviceName('x'.repeat(100)).length, 40)
  assert.equal(cleanDeviceName(7), '')
})

// ------------------------------------------------------------ hours and spend

test('the hours are household time, start included and end excluded', () => {
  assert.deepEqual(householdNow(evening), { day: '2026-12-28', minutes: 18 * 60 + 30 })
  assert.deepEqual(householdNow(Date.UTC(2026, 6, 2, 1, 0)), { day: '2026-07-01', minutes: 18 * 60 }, 'summer time')
  assert.equal(withinTankHours(defaultTankTalkSettings, 7 * 60), true)
  assert.equal(withinTankHours(defaultTankTalkSettings, 7 * 60 - 1), false)
  assert.equal(withinTankHours(defaultTankTalkSettings, 21 * 60 - 1), true)
  assert.equal(withinTankHours(defaultTankTalkSettings, 21 * 60), false)
})

test('the tank is open only with a key for OpenAI, inside its hours and under its cap', () => {
  const noon = 12 * 60
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, noon, 0, true), { open: true, reason: 'ok' })
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, noon, 0, false), { open: false, reason: 'not_set_up' })
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, 23 * 60, 0, true), { open: false, reason: 'hours' })
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, noon, 300 * microdollarsPerCent, true), { open: false, reason: 'cap' })
  assert.equal(tankTalkOpen(defaultTankTalkSettings, noon, 300 * microdollarsPerCent - 1, true).open, true)
  assert.equal(tankTalkOpen({ ...defaultTankTalkSettings, cap_cents: 0 }, noon, 0, true).reason, 'cap', 'a zero cap is recorded lines only')
})

test('an answer is priced from the four kinds of token, and hearing from its seconds', () => {
  // The first real one-call reply: 435 text in, 42 text out, 133 audio out. About a cent.
  const usage = {
    prompt_tokens: 435,
    completion_tokens: 175,
    prompt_tokens_details: { audio_tokens: 0, text_tokens: 435 },
    completion_tokens_details: { audio_tokens: 133, text_tokens: 42 },
  }
  assert.equal(usageMicrodollars(usage), Math.round(435 * 2.5 + 42 * 10 + 133 * 64))
  assert.ok(usageMicrodollars(usage) > 9_000 && usageMicrodollars(usage) < 11_000)
  // Without the per-kind text counts, text is whatever is not audio.
  assert.equal(usageMicrodollars({ prompt_tokens: 100, completion_tokens: 60, completion_tokens_details: { audio_tokens: 50 } }), 100 * 2.5 + 10 * 10 + 50 * 64)
  assert.equal(usageMicrodollars({}), 0)
  // A five-second sentence costs well under a tenth of a cent to hear.
  assert.equal(hearingMicrodollars(60), 4500)
  assert.equal(hearingMicrodollars(5), 375)
  assert.equal(hearingMicrodollars(-3), 0)
})

test('a day counter is today or nothing', () => {
  assert.equal(parseDayCounter('2026-12-28:1234', '2026-12-28'), 1234)
  assert.equal(parseDayCounter('2026-12-27:1234', '2026-12-28'), 0)
  for (const value of [null, undefined, '', 'nonsense', '2026-12-28:', '2026-12-28:-5', '2026-12-28:1.5']) {
    assert.equal(parseDayCounter(value, '2026-12-28'), 0, String(value))
  }
})

// --------------------------------------------------------------- the stream

const usageEvent =
  'data: {"id":"c1","object":"chat.completion.chunk","choices":[],"usage":{"prompt_tokens":435,"completion_tokens":175,"total_tokens":610,' +
  '"prompt_tokens_details":{"cached_tokens":0,"audio_tokens":0,"text_tokens":435,"image_tokens":0},' +
  '"completion_tokens_details":{"reasoning_tokens":0,"audio_tokens":133,"accepted_prediction_tokens":0,"rejected_prediction_tokens":0,"text_tokens":42}},"obfuscation":"abc"}\n\n' +
  'data: [DONE]\n\n'

test('what an answer used is read from the end of its stream', () => {
  const usage = usageFromStreamTail(`data: {"choices":[{"delta":{"audio":{"data":"AAAA"}}}],"usage":null}\n\n${usageEvent}`)
  assert.equal(usage.prompt_tokens, 435)
  assert.equal(usage.completion_tokens_details.audio_tokens, 133)
  assert.equal(usageMicrodollars(usage), Math.round(435 * 2.5 + 42 * 10 + 133 * 64))
  // No usage at all, a null one, or one cut off part way: nothing to read.
  assert.equal(usageFromStreamTail('data: {"choices":[],"usage":null}\n\ndata: [DONE]\n\n'), null)
  assert.equal(usageFromStreamTail(''), null)
  assert.equal(usageFromStreamTail(usageEvent.slice(0, 200)), null)
})

const streamOf = (chunks) =>
  new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk)
      controller.close()
    },
  })

async function drain(stream) {
  const reader = stream.getReader()
  const parts = []
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    parts.push(value)
  }
  return Buffer.concat(parts).toString()
}

test('a stream passes through untouched while its tail is kept for the bookkeeping', async () => {
  // A megabyte of "sound" in odd-sized pieces, then the usage event.
  const sound = Array.from({ length: 300 }, (_, index) => `data: {"choices":[{"delta":{"audio":{"data":"${'A'.repeat(3000 + index)}"}}}]}\n\n`)
  let tail = null
  const passed = await drain(watchStreamTail(streamOf([...sound, usageEvent]), (text) => (tail = text)))
  assert.equal(passed, sound.join('') + usageEvent)
  assert.ok(tail.length <= 4096, `kept ${tail.length} bytes of ${passed.length}`)
  assert.equal(usageFromStreamTail(tail).completion_tokens, 175)

  // The usage event split across pieces is still found.
  let split = null
  await drain(watchStreamTail(streamOf([sound[0], usageEvent.slice(0, 150), usageEvent.slice(150)]), (text) => (split = text)))
  assert.equal(usageFromStreamTail(split).prompt_tokens, 435)

  // A short stream is kept whole; an empty one reports an empty tail.
  let whole = null
  await drain(watchStreamTail(streamOf(['abc', 'def']), (text) => (whole = text)))
  assert.equal(whole, 'abcdef')
  let empty = null
  await drain(watchStreamTail(streamOf([]), (text) => (empty = text)))
  assert.equal(empty, '')
})

test('a listener who stops part way still gets the bookkeeping, once', async () => {
  let calls = 0
  let tail = null
  const reader = watchStreamTail(streamOf(['first piece', 'second piece', usageEvent]), (text) => {
    calls += 1
    tail = text
  }).getReader()
  await reader.read()
  await reader.cancel('the fish was cut off')
  assert.equal(calls, 1)
  assert.equal(usageFromStreamTail(tail), null, 'the usage never arrived')
})

// ------------------------------------------------------------------- routes

/** The store over real SQLite (D1 is SQLite), the lab stood in, and deferred work collected. */
// `openHouse` is what is stored for the open house: 0, the default here, is
// "a parent ended it", so the ordinary rules are what these tests see even
// though their clock falls inside the first, built-in open house. Null stores
// nothing, which is how production stood when that one began.
function harness({ now = evening, openAiReady = true, lab, openHouse = 0 } = {}) {
  const sqlite = new DatabaseSync(':memory:')
  sqlite.exec(`CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`)
  if (openHouse !== null) sqlite.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run(tankTalkKeys.openHouse, String(openHouse))
  sqlite.exec(logMigration)
  // The slice of the D1 API the record's store uses, over the same SQLite database.
  const logDb = {
    prepare: (query) => ({
      bind: (...values) => ({
        run: async () => sqlite.prepare(query).run(...values),
        all: async () => ({ results: sqlite.prepare(query).all(...values) }),
      }),
    }),
  }
  const calls = []
  const deferred = []
  let seed = 0
  const deps = {
    read: async (key) => sqlite.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value ?? null,
    write: async (key, value) => {
      sqlite.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value)
    },
    addToDay: async (key, day, amount) => {
      sqlite.prepare(addToDayCounterSql).run(key, day, amount)
    },
    lab: async (route, request) => {
      calls.push({ route, url: request.url, type: request.headers.get('content-type'), body: route === 'transcribe' ? (await request.arrayBuffer()).byteLength : await request.json() })
      return lab ? lab(route) : Response.json({ ok: true, text: 'hello benny' })
    },
    defer: (work) => deferred.push(work),
    openAiReady,
    log: createTankTalkLogStore(logDb),
    now: () => harnessNow.value,
    random: (count) => Uint8Array.from({ length: count }, () => (seed = (seed * 31 + 17) % 251)),
  }
  const harnessNow = { value: now }
  const value = (key) => sqlite.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value ?? null
  return { deps, calls, deferred, value, sqlite, clock: harnessNow, settle: () => Promise.all(deferred) }
}

const admin = (path, init) => new Request(`https://example.test${TANK_TALK_ADMIN_PATH}${path}`, init)
const tank = (route, key, init = {}) =>
  new Request(`https://example.test${TANK_TALK_PREFIX}${route}`, { ...init, headers: { ...(key ? { [TANK_KEY_HEADER]: key } : {}), ...init.headers } })
const jsonBody = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
const callAdmin = (h, request) => handleTankTalkAdminRequest(request, new URL(request.url).pathname, h.deps)
const callTank = (h, request) => handleTankTalkRequest(request, new URL(request.url).pathname, h.deps)

async function switchOn(h, name = 'Kitchen tablet') {
  const response = await callAdmin(h, admin('/devices', jsonBody({ name })))
  assert.equal(response.status, 200)
  return response.json()
}

test('switching a tablet on hands its key over once, and keeps only the hash', async () => {
  const h = harness()
  const first = await (await callAdmin(h, admin(''))).json()
  assert.deepEqual(first.devices, [])
  assert.deepEqual(first.settings, defaultTankTalkSettings)
  assert.deepEqual(first.today, { day: '2026-12-28', spent_cents: 0, turns: 0 })
  assert.equal(first.openai, true)

  const made = await switchOn(h)
  assert.match(made.key, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(made.device.name, 'Kitchen tablet')
  assert.deepEqual(made.devices, [made.device])
  assert.ok(!('hash' in made.device))

  const stored = h.value(tankTalkKeys.devices)
  assert.ok(!stored.includes(made.key), 'the key itself is not in the database')
  assert.equal(JSON.parse(stored)[0].hash, await hashTankKey(made.key))
  // Reading the list back never returns the key or the hash.
  const again = await (await callAdmin(h, admin(''))).text()
  assert.ok(!again.includes(made.key) && !again.includes(JSON.parse(stored)[0].hash))
})

test('a tablet with its key is told the rule; without one, or after being switched off, it is turned away', async () => {
  const h = harness()
  const { key, device } = await switchOn(h)

  const status = await callTank(h, tank('status', key))
  assert.equal(status.status, 200)
  const body = await status.json()
  assert.deepEqual({ open: body.open, reason: body.reason, settings: body.settings, spent: body.spent_cents }, { open: true, reason: 'ok', settings: defaultTankTalkSettings, spent: 0 })
  assert.equal(body.device.id, device.id)

  for (const wrong of [null, 'x'.repeat(43), newTankKey()]) {
    const refused = await callTank(h, tank('status', wrong))
    assert.equal(refused.status, 401)
    assert.match((await refused.json()).error, /not set up for the talking tank/)
  }
  assert.equal((await callTank(h, tank('reply', null, jsonBody({ fish: 'benny' })))).status, 401)
  assert.equal(h.calls.length, 0, 'nothing reaches the lab without a key')

  const off = await callAdmin(h, admin(`/devices/${device.id}`, { method: 'DELETE' }))
  assert.deepEqual((await off.json()).devices, [])
  assert.equal((await callTank(h, tank('status', key))).status, 401)
  assert.equal((await callAdmin(h, admin('/devices/nope', { method: 'DELETE' }))).status, 404)
})

test('no more than five tablets, each with a key of its own', async () => {
  const h = harness()
  const keys = []
  for (let index = 0; index < 5; index += 1) keys.push((await switchOn(h, `Tablet ${index}`)).key)
  assert.equal(new Set(keys).size, 5)
  const sixth = await callAdmin(h, admin('/devices', jsonBody({ name: 'One more' })))
  assert.equal(sixth.status, 400)
  assert.match((await sixth.json()).error, /already on for 5 devices/)
  for (const key of keys) assert.equal((await callTank(h, tank('status', key))).status, 200)
})

test('hearing goes to the lab as a WAV for OpenAI, and its seconds are charged', async () => {
  const h = harness()
  const { key } = await switchOn(h)
  // Five seconds of 16 kHz, 16-bit mono.
  const wav = new Uint8Array(44 + 5 * 32_000)
  const response = await callTank(h, tank('hear', key, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav }))
  assert.equal(response.status, 200)
  assert.equal((await response.json()).text, 'hello benny')
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].route, 'transcribe')
  assert.match(h.calls[0].url, /\/api\/admin\/fish-talk\/transcribe\?provider=openai$/)
  assert.equal(h.calls[0].body, wav.byteLength)
  await h.settle()
  assert.equal(h.value(tankTalkKeys.spend), `2026-12-28:${hearingMicrodollars(5)}`)
  assert.equal(h.value(tankTalkKeys.turns), null, 'hearing is not a turn')

  assert.equal((await callTank(h, tank('hear', key, jsonBody({ audio: 'x' })))).status, 400)
})

test('a spoken reply streams straight through, and what it used is charged when it has gone', async () => {
  const sound = 'data: {"choices":[{"delta":{"audio":{"data":"AAAA"}}}],"usage":null}\n\n'
  const h = harness({ lab: () => new Response(sound + usageEvent, { headers: { 'Content-Type': 'text/event-stream' } }) })
  const { key } = await switchOn(h)
  const ask = {
    fish: 'gus',
    speaker: 'Max',
    text: 'How far across are you?',
    history: [{ role: 'user', text: 'Hi' }],
    bystanders: false,
    child: true,
    spoken: { voice: 'openai:cedar', style: 'Slow.' },
    provider: 'claude',
    stream: false,
  }
  const response = await callTank(h, tank('reply', key, jsonBody(ask)))
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /text\/event-stream/)
  assert.equal(await response.text(), sound + usageEvent)

  // Only what the tank is allowed to ask for reaches the lab: no choosing another provider.
  assert.deepEqual(h.calls[0].body, { fish: 'gus', speaker: 'Max', text: 'How far across are you?', history: [{ role: 'user', text: 'Hi' }], bystanders: false, child: true, spoken: ask.spoken })
  await h.settle()
  assert.equal(h.value(tankTalkKeys.spend), `2026-12-28:${Math.round(435 * 2.5 + 42 * 10 + 133 * 64)}`)
  assert.equal(h.value(tankTalkKeys.turns), '2026-12-28:1')

  // A second one adds to the same day.
  await (await callTank(h, tank('reply', key, jsonBody(ask)))).text()
  await h.settle()
  assert.equal(h.value(tankTalkKeys.turns), '2026-12-28:2')
  assert.equal(h.value(tankTalkKeys.spend), `2026-12-28:${2 * Math.round(435 * 2.5 + 42 * 10 + 133 * 64)}`)

  // A reply that is not the spoken kind is not something the tank asks for.
  assert.equal((await callTank(h, tank('reply', key, jsonBody({ fish: 'gus', text: 'Hi' })))).status, 400)

  // With several people at the glass, who they are goes along too.
  const group = { ...ask, speaker: null, bystanders: true, present: ['Dad', 'Max'], strangers: true, askedFor: 'benny' }
  await (await callTank(h, tank('reply', key, jsonBody(group)))).text()
  await h.settle()
  assert.deepEqual(h.calls[2].body, {
    fish: 'gus',
    speaker: null,
    text: 'How far across are you?',
    history: [{ role: 'user', text: 'Hi' }],
    bystanders: true,
    present: ['Dad', 'Max'],
    strangers: true,
    askedFor: 'benny',
    child: true,
    spoken: ask.spoken,
  })
})

test('a stream that ends without saying what it used is still charged something', async () => {
  const h = harness({ lab: () => new Response('data: {"choices":[],"usage":null}\n\n', { headers: { 'Content-Type': 'text/event-stream' } }) })
  const { key } = await switchOn(h)
  await (await callTank(h, tank('speak', key, jsonBody({ text: 'Hi Max!', voice: 'openai:coral', style: '' })))).text()
  await h.settle()
  assert.equal(h.value(tankTalkKeys.spend), `2026-12-28:${unknownTurnMicrodollars}`)
  assert.equal(h.value(tankTalkKeys.turns), null, 'a greeting is not a turn')
  assert.deepEqual(h.calls[0].body, { text: 'Hi Max!', voice: 'openai:coral', style: '', stream: true })
  // The tank has no Cloudflare voice.
  assert.equal((await callTank(h, tank('speak', key, jsonBody({ text: 'Hi', voice: 'helena' })))).status, 400)
})

test('a failure from the lab is passed on as it is, and nothing is charged', async () => {
  const h = harness({ lab: () => Response.json({ ok: false, error: 'The OpenAI account has no credit left for this key.' }, { status: 429 }) })
  const { key } = await switchOn(h)
  const response = await callTank(h, tank('reply', key, jsonBody({ fish: 'benny', text: 'Hi', spoken: { voice: 'openai:coral', style: '' } })))
  assert.equal(response.status, 429)
  assert.match((await response.json()).error, /no credit left/)
  await h.settle()
  assert.equal(h.value(tankTalkKeys.spend), null)
})

test('outside its hours, over its cap, or with no OpenAI key, the tank is told why and the lab is not called', async () => {
  const h = harness()
  const { key } = await switchOn(h)
  const ask = () => callTank(h, tank('reply', key, jsonBody({ fish: 'benny', text: 'Hi', spoken: { voice: 'openai:coral', style: '' } })))

  h.clock.value = lateNight
  const late = await ask()
  assert.equal(late.status, 403)
  assert.deepEqual(await late.json(), { ok: false, error: 'The talking tank is outside its hours.', reason: 'hours' })
  const status = await (await callTank(h, tank('status', key))).json()
  assert.deepEqual({ open: status.open, reason: status.reason }, { open: false, reason: 'hours' }, 'status still answers, so the tablet knows when to come back')

  h.clock.value = evening
  await h.deps.addToDay(tankTalkKeys.spend, '2026-12-28', 300 * microdollarsPerCent)
  const capped = await ask()
  assert.equal(capped.status, 429)
  assert.equal((await capped.json()).reason, 'cap')
  assert.equal((await (await callTank(h, tank('status', key))).json()).spent_cents, 300)

  // Tomorrow the spend starts again.
  h.clock.value = evening + 24 * 3_600_000
  assert.equal((await ask()).status, 200)

  const noKey = harness({ openAiReady: false })
  const made = await switchOn(noKey)
  const unready = await callTank(noKey, tank('hear', made.key, { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: new Uint8Array(100) }))
  assert.equal(unready.status, 503)
  assert.equal((await unready.json()).reason, 'not_set_up')

  assert.equal(h.calls.length, 1, 'only the one allowed reply reached the lab')
})

test('Parent setup can change the hours and the cap, and a bad change saves nothing', async () => {
  const h = harness()
  const saved = await callAdmin(h, admin('/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: '15:00', cap_cents: 100 }) }))
  assert.deepEqual((await saved.json()).settings, { from: '15:00', until: '21:00', cap_cents: 100 })
  const bad = await callAdmin(h, admin('/settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ until: '09:00' }) }))
  assert.equal(bad.status, 400)
  assert.deepEqual(JSON.parse(h.value(tankTalkKeys.settings)), { from: '15:00', until: '21:00', cap_cents: 100 })
  assert.equal((await callAdmin(h, admin('/nothing'))).status, 404)
})

test('the day counter adds within a day and starts again on the next, even with many at once', async () => {
  const h = harness()
  await Promise.all(Array.from({ length: 25 }, () => h.deps.addToDay(tankTalkKeys.spend, '2026-12-28', 400)))
  assert.equal(h.value(tankTalkKeys.spend), '2026-12-28:10000')
  await h.deps.addToDay(tankTalkKeys.spend, '2026-12-29', 7)
  assert.equal(h.value(tankTalkKeys.spend), '2026-12-29:7')
})

// ---------------------------------------------------------------- open house

const hour = 3_600_000
const putJson = (body) => ({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

test('the first open house is built in: 48 hours from the evening it was asked for, ending 8 pm on 30 December', () => {
  assert.equal(new Date(firstOpenHouseUntil).toISOString(), '2026-12-31T04:00:00.000Z')
  assert.deepEqual(householdNow(firstOpenHouseUntil), { day: '2026-12-30', minutes: 20 * 60 })
  // Nothing stored: it applies until it ends, and never again.
  assert.equal(openHouseUntil(null, evening), firstOpenHouseUntil)
  assert.equal(openHouseUntil(null, firstOpenHouseUntil - 1), firstOpenHouseUntil)
  assert.equal(openHouseUntil(null, firstOpenHouseUntil), null)
  assert.equal(openHouseUntil(null, firstOpenHouseUntil + 400 * 24 * hour), null)
})

test('what a parent stored replaces the built-in one: ended, or another end', () => {
  assert.equal(parseOpenHouse(null), null)
  assert.equal(parseOpenHouse(''), null)
  assert.equal(parseOpenHouse('soon'), null)
  assert.equal(parseOpenHouse('-5'), null)
  assert.equal(parseOpenHouse('0'), 0)
  assert.equal(parseOpenHouse('1798600000000'), 1798600000000)
  assert.equal(openHouseUntil(0, evening), null, 'ended by a parent, though the built-in one would still be running')
  assert.equal(openHouseUntil(evening + hour, evening), evening + hour)
  assert.equal(openHouseUntil(evening + hour, evening + hour), null)
})

test('an open house is asked for in hours, up to three days; zero ends it', () => {
  assert.deepEqual(openHouseChange({ hours: 48 }, evening), { ok: true, until: evening + 48 * hour })
  assert.deepEqual(openHouseChange({ hours: 1.5 }, evening), { ok: true, until: evening + 1.5 * hour })
  assert.deepEqual(openHouseChange({ hours: 0 }, evening), { ok: true, until: 0 })
  assert.equal(tankTalkLimits.maxOpenHouseHours, 72)
  for (const bad of [{ hours: 73 }, { hours: -1 }, { hours: '48' }, { hours: Number.NaN }, {}, null, [48]]) {
    const result = openHouseChange(bad, evening)
    assert.equal(result.ok, false, JSON.stringify(bad))
    assert.match(result.error, /1 to 72 hours/)
  }
})

test('during an open house the hours do not apply and the cap is doubled, and there is still a cap', () => {
  assert.equal(openHouseFactor, 2)
  assert.equal(capInForce(defaultTankTalkSettings, false), 300)
  assert.equal(capInForce(defaultTankTalkSettings, true), 600)
  const threeAm = 3 * 60
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, threeAm, 0, true, false), { open: false, reason: 'hours' })
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, threeAm, 0, true, true), { open: true, reason: 'ok' })
  assert.equal(tankTalkOpen(defaultTankTalkSettings, threeAm, 300 * microdollarsPerCent, true, true).open, true)
  assert.equal(tankTalkOpen(defaultTankTalkSettings, threeAm, 600 * microdollarsPerCent - 1, true, true).open, true)
  assert.deepEqual(tankTalkOpen(defaultTankTalkSettings, threeAm, 600 * microdollarsPerCent, true, true), { open: false, reason: 'cap' })
  // It does not stand in for the OpenAI key, and a zero cap stays zero.
  assert.equal(tankTalkOpen(defaultTankTalkSettings, threeAm, 0, false, true).reason, 'not_set_up')
  assert.equal(tankTalkOpen({ ...defaultTankTalkSettings, cap_cents: 0 }, threeAm, 0, true, true).reason, 'cap')
})

test('with nothing stored the tank is open at any hour until the first open house ends, on a doubled cap', async () => {
  const h = harness({ now: lateNight, openHouse: null })
  const { key } = await switchOn(h)
  const ask = () => callTank(h, tank('reply', key, jsonBody({ fish: 'benny', text: 'Hi', spoken: { voice: 'openai:coral', style: '' } })))

  const status = await (await callTank(h, tank('status', key))).json()
  assert.deepEqual(
    { open: status.open, reason: status.reason, until: status.open_house_until, cap: status.cap_cents_today, settings: status.settings },
    { open: true, reason: 'ok', until: firstOpenHouseUntil, cap: 600, settings: defaultTankTalkSettings },
  )
  assert.equal((await ask()).status, 200, '11 pm, and it answers')

  // The ordinary $3 is not the limit; $6 is.
  await h.deps.addToDay(tankTalkKeys.spend, '2026-12-28', 300 * microdollarsPerCent)
  assert.equal((await ask()).status, 200)
  await h.deps.addToDay(tankTalkKeys.spend, '2026-12-28', 300 * microdollarsPerCent)
  const capped = await ask()
  assert.equal(capped.status, 429)
  assert.equal((await capped.json()).reason, 'cap')

  // 3 am on the 30th: a new day, still the open house.
  h.clock.value = Date.UTC(2026, 11, 30, 11, 0)
  assert.equal((await ask()).status, 200)

  // The moment it ends, 8 pm on the 30th, the ordinary rules are back: inside the hours it still answers...
  h.clock.value = firstOpenHouseUntil
  const after = await (await callTank(h, tank('status', key))).json()
  assert.deepEqual({ open: after.open, until: after.open_house_until, cap: after.cap_cents_today }, { open: true, until: null, cap: 300 })
  // ...and at 11 pm that night it does not.
  h.clock.value = firstOpenHouseUntil + 3 * hour
  const late = await ask()
  assert.equal(late.status, 403)
  assert.equal((await late.json()).reason, 'hours')
})

test('a parent can end the open house, and start another that ends by itself', async () => {
  const h = harness({ now: lateNight, openHouse: null })
  const { key } = await switchOn(h)
  const open = async () => (await (await callTank(h, tank('status', key))).json()).open

  const first = await (await callAdmin(h, admin(''))).json()
  assert.deepEqual(first.open_house, { until: firstOpenHouseUntil, cap_cents: 600, max_hours: 72 })
  assert.equal(await open(), true)

  const ended = await callAdmin(h, admin('/open-house', putJson({ hours: 0 })))
  assert.equal(ended.status, 200)
  assert.deepEqual((await ended.json()).open_house, { until: null, cap_cents: 300, max_hours: 72 })
  assert.equal(h.value(tankTalkKeys.openHouse), '0')
  assert.equal(await open(), false, '11 pm again means closed')

  // Weeks later, another one, for two days.
  const later = Date.UTC(2027, 0, 16, 7, 0)
  h.clock.value = later
  assert.equal(await open(), false)
  const started = await (await callAdmin(h, admin('/open-house', putJson({ hours: 48 })))).json()
  assert.deepEqual(started.open_house, { until: later + 48 * hour, cap_cents: 600, max_hours: 72 })
  assert.equal(await open(), true)
  h.clock.value = later + 48 * hour - 1
  assert.equal(await open(), true)
  h.clock.value = later + 48 * hour
  assert.equal(await open(), false, 'it went back by itself')

  // A bad request changes nothing, and the hours and the cap are still the ones set.
  const bad = await callAdmin(h, admin('/open-house', putJson({ hours: 500 })))
  assert.equal(bad.status, 400)
  assert.equal(h.value(tankTalkKeys.openHouse), String(later + 48 * hour))
  assert.equal(h.value(tankTalkKeys.settings), null, 'the settings themselves were never touched')
})

test('an open house doubles whatever cap is set, not just the default', async () => {
  const h = harness({ openHouse: evening + hour })
  const { key } = await switchOn(h)
  await callAdmin(h, admin('/settings', putJson({ cap_cents: 100 })))
  const status = await (await callTank(h, tank('status', key))).json()
  assert.equal(status.cap_cents_today, 200)
  await h.deps.addToDay(tankTalkKeys.spend, '2026-12-28', 199 * microdollarsPerCent)
  assert.equal((await (await callTank(h, tank('status', key))).json()).open, true)
  await h.deps.addToDay(tankTalkKeys.spend, '2026-12-28', microdollarsPerCent)
  assert.equal((await (await callTank(h, tank('status', key))).json()).reason, 'cap')
})

// ------------------------------------------------ the record of what was said

test('an entry for the record is kept to what was said, by whom and how it ended', () => {
  // Jeremy, 2026-12-29: save the questions that are asked, on the server, with who was at the tank.
  const sent = { present: ['Dad', ' Quinn '], strangers: false, child: true, fish: 'crab', heard: '  Why is the\nsky blue? ', reply: 'Ask the jellyfish.', outcome: 'answered' }
  assert.deepEqual(cleanLogEntry(sent), {
    ok: true,
    entry: { who: 'Dad and Quinn', child: true, fish: 'crab', heard: 'Why is the sky blue?', reply: 'Ask the jellyfish.', outcome: 'answered' },
  })
  // Names are kept to names, nobody twice; someone the tablet could not name is "someone else".
  assert.equal(cleanLogEntry({ ...sent, present: ['Dad<3>', 'dad', 7, null, 'Mom'], strangers: true }).entry.who, 'Dad, Mom and someone else')
  assert.equal(cleanLogEntry({ ...sent, present: undefined, strangers: true }).entry.who, '')
  // The character is one of the six or nobody; only a plain true marks a child.
  assert.equal(cleanLogEntry({ ...sent, fish: 'shark' }).entry.fish, '')
  assert.equal(cleanLogEntry({ ...sent, child: 'yes' }).entry.child, false)
  // What was dropped as too short has no answer to keep.
  assert.equal(cleanLogEntry({ ...sent, outcome: 'no_words', reply: 'x' }).entry.reply, '')
  // Long sentences are cut, not refused.
  assert.equal(cleanLogEntry({ ...sent, heard: 'a'.repeat(5000) }).entry.heard.length, tankTalkLogLimits.heardChars)
  assert.equal(cleanLogEntry({ ...sent, reply: 'b'.repeat(5000) }).entry.reply.length, tankTalkLogLimits.replyChars)

  assert.equal(cleanLogEntry(null).ok, false)
  assert.equal(cleanLogEntry({ ...sent, outcome: 'ignored' }).ok, false)
  assert.equal(cleanLogEntry({ ...sent, heard: '   ' }).ok, false)
  assert.equal(cleanLogEntry({ ...sent, heard: 12 }).ok, false)

  assert.equal(logPageSize(null), tankTalkLogLimits.pageSize)
  assert.equal(logPageSize('20'), 20)
  assert.equal(logPageSize('99999'), tankTalkLogLimits.maxPageSize)
  assert.equal(logPageSize('-3'), tankTalkLogLimits.pageSize)
  assert.equal(logBefore(null), null)
  assert.equal(logBefore('41'), 41)
  assert.equal(logBefore('x'), null)
})

test('a tablet adds to the record with its key, and only a parent reads it back', async () => {
  const h = harness()
  const { key } = await switchOn(h)
  const said = { present: ['Quinn'], child: true, fish: 'pufferfish', heard: 'Hey pufferfish, what is happening?', reply: 'Very little. I prefer it that way.', outcome: 'answered' }

  assert.equal((await callTank(h, tank('log', key, jsonBody(said)))).status, 200)
  h.clock.value += 60_000
  assert.equal((await callTank(h, tank('log', key, jsonBody({ present: ['Quinn'], child: true, heard: 'Benny', outcome: 'no_words' })))).status, 200)
  await h.settle()

  // The key that added them cannot read them, and no key adds nothing.
  assert.equal((await callTank(h, tank('log', key))).status, 404)
  assert.equal((await callTank(h, tank('log', 'k'.repeat(43), jsonBody(said)))).status, 401)
  assert.equal((await callTank(h, tank('log', key, jsonBody({ ...said, outcome: 'nonsense' })))).status, 400)
  assert.equal((await callTank(h, tank('log', key, jsonBody({ ...said, heard: '' })))).status, 400)

  const record = await (await callAdmin(h, admin('/log'))).json()
  assert.equal(record.keep_days, 30)
  assert.equal(record.more, false)
  assert.deepEqual(
    record.entries.map((entry) => [entry.who, entry.child, entry.fish, entry.heard, entry.reply, entry.outcome]),
    [
      ['Quinn', true, '', 'Benny', '', 'no_words'],
      ['Quinn', true, 'pufferfish', 'Hey pufferfish, what is happening?', 'Very little. I prefer it that way.', 'answered'],
    ],
  )
  assert.equal(record.entries[1].at, evening)
  assert.equal(record.entries[0].at, evening + 60_000)
  // Which tablet heard it is kept, never its key.
  const row = h.sqlite.prepare('SELECT * FROM tank_talk_log ORDER BY id LIMIT 1').get()
  assert.equal(typeof row.device_id, 'string')
  assert.ok(row.device_id.length > 0 && !JSON.stringify(row).includes(key))
  assert.equal(h.value(tankTalkKeys.logged), '2026-12-28:2')
})

test('the record is added to outside the talking hours too, since it was still said', async () => {
  // 11 pm Pacific with no open house: the tank is closed, and its last sentence is still recorded.
  const h = harness({ now: Date.UTC(2026, 11, 29, 7, 0) })
  const { key } = await switchOn(h)
  assert.equal((await (await callTank(h, tank('status', key))).json()).open, false)
  assert.equal((await callTank(h, tank('log', key, jsonBody({ present: ['Dad'], heard: 'Good night, Gus', fish: 'gus', reply: 'Mm. Good night.', outcome: 'recorded' })))).status, 200)
  assert.equal((await (await callAdmin(h, admin('/log'))).json()).entries.length, 1)
})

test('the record comes back newest first, a page at a time, and a parent can clear it', async () => {
  const h = harness()
  const { key } = await switchOn(h)
  for (let index = 1; index <= 7; index += 1) {
    await callTank(h, tank('log', key, jsonBody({ present: ['Dad'], heard: `Question ${index}`, fish: 'benny', reply: `Answer ${index}`, outcome: 'answered' })))
  }
  const first = await (await callAdmin(h, admin('/log?limit=3'))).json()
  assert.deepEqual(first.entries.map((entry) => entry.heard), ['Question 7', 'Question 6', 'Question 5'])
  assert.equal(first.more, true)
  const next = await (await callAdmin(h, admin(`/log?limit=3&before=${first.entries.at(-1).id}`))).json()
  assert.deepEqual(next.entries.map((entry) => entry.heard), ['Question 4', 'Question 3', 'Question 2'])
  const last = await (await callAdmin(h, admin(`/log?limit=3&before=${next.entries.at(-1).id}`))).json()
  assert.deepEqual(last.entries.map((entry) => entry.heard), ['Question 1'])
  assert.equal(last.more, false)

  // Reading a page walks the primary key backwards: no sort, and no more rows than it returns.
  const plan = h.sqlite.prepare(`EXPLAIN QUERY PLAN ${listLogSql}`).all(null, 3).map((step) => step.detail).join(' | ')
  assert.ok(!/TEMP B-TREE/i.test(plan), plan)

  const cleared = await (await callAdmin(h, admin('/log', { method: 'DELETE' }))).json()
  assert.deepEqual(cleared.entries, [])
  assert.equal((await (await callAdmin(h, admin('/log'))).json()).entries.length, 0)
})

test('entries older than thirty days go as new ones arrive, and a day holds only so many', async () => {
  const h = harness()
  const { key } = await switchOn(h)
  const said = (heard) => jsonBody({ present: ['Dad'], heard, fish: 'benny', reply: 'Oh!', outcome: 'answered' })
  await callTank(h, tank('log', key, said('An old question')))
  await h.settle()
  h.clock.value += 29 * 24 * 60 * 60 * 1000
  await callTank(h, tank('log', key, said('A newer question')))
  await h.settle()
  assert.equal((await (await callAdmin(h, admin('/log'))).json()).entries.length, 2)
  h.clock.value += 2 * 24 * 60 * 60 * 1000
  await callTank(h, tank('log', key, said('A new question')))
  await h.settle()
  assert.deepEqual((await (await callAdmin(h, admin('/log'))).json()).entries.map((entry) => entry.heard), ['A new question', 'A newer question'])

  // A stuck tablet cannot fill the database: the day's count is checked before anything is written.
  const day = householdNow(h.clock.value).day
  await h.deps.write(tankTalkKeys.logged, `${day}:${tankTalkLogLimits.perDay}`)
  assert.equal((await callTank(h, tank('log', key, said('One too many')))).status, 429)
  assert.equal((await (await callAdmin(h, admin('/log'))).json()).entries.length, 2)
})
