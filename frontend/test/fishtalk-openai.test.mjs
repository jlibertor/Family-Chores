import assert from 'node:assert/strict'
import test from 'node:test'

import {
  adoptOpenAiVoices,
  cloudVoiceRequest,
  defaultVoiceSettings,
  defaultVoiceStyles,
  describeVoice,
  engineNames,
  fishIds,
  openAiVoicePrefix,
  sanitizeVoiceSettings,
  styleLimit,
  voiceEngines,
} from '../src/components/fishtalk/fishVoices.ts'
import {
  addUsage,
  buildSummary,
  costPerTenTurns,
  dollarsFor,
  emptyDayUsage,
  emptyTrialLog,
  neuronsFor,
  openAiPrices,
  openAiTranscriptionDollars,
  openAiVoiceDollars,
  parseTrialLog,
  replyPrice,
  spokenUsage,
  totalUsage,
} from '../src/components/fishtalk/trialLog.ts'

const started = '2026-12-28T20:00:00.000Z'
const luna = 'gpt-6-luna'
// About six seconds of speech from the voice model: a short instruction in, the line and its audio out.
const clipUsage = { textInTokens: 80, textOutTokens: 20, audioInTokens: 0, audioOutTokens: 120 }

// ----------------------------------------------------------------- settings

test('each fish starts with an OpenAI voice and a cartoon direction, but keeps its chosen engine', () => {
  for (const fish of fishIds) {
    const settings = defaultVoiceSettings[fish]
    // Adding a key must not change what a fish sounds like until someone picks the new voice.
    assert.equal(settings.engine, 'cloud')
    assert.ok(settings.openai.voice.startsWith(openAiVoicePrefix))
    assert.equal(settings.openai.style, defaultVoiceStyles[fish])
    assert.ok(settings.openai.style.length > 40 && settings.openai.style.length <= styleLimit)
    assert.match(settings.openai.style, /cartoon/)
  }
  assert.notEqual(defaultVoiceSettings.benny.openai.voice, defaultVoiceSettings.pufferfish.openai.voice)
  assert.deepEqual([...voiceEngines], ['tablet', 'cloud', 'openai'])
})

test('settings saved before OpenAI existed gain the OpenAI defaults and lose nothing', () => {
  const saved = {
    benny: { engine: 'cloud', tablet: { voiceURI: 'x', rate: 1, pitch: 1, volume: 1 }, cloud: { voice: 'delia', rate: 1.2, volume: 0.8 } },
  }
  const result = sanitizeVoiceSettings(saved)
  assert.equal(result.benny.cloud.voice, 'delia')
  assert.equal(result.benny.cloud.rate, 1.2)
  assert.deepEqual(result.benny.openai, defaultVoiceSettings.benny.openai)
  assert.deepEqual(result.pufferfish, defaultVoiceSettings.pufferfish)
})

test('saved OpenAI settings are kept, clipped and repaired field by field', () => {
  const result = sanitizeVoiceSettings({
    benny: { engine: 'openai', openai: { voice: 'openai:marin', style: 'x'.repeat(900), rate: 9, volume: -1 } },
    pufferfish: { engine: 'robot', openai: { voice: 'helena', style: '', rate: 'fast' } },
  })
  assert.equal(result.benny.engine, 'openai')
  assert.equal(result.benny.openai.voice, 'openai:marin')
  assert.equal(result.benny.openai.style.length, styleLimit)
  assert.equal(result.benny.openai.rate, 1.4)
  assert.equal(result.benny.openai.volume, 0)

  // An unknown engine and a Cloudflare name in the OpenAI slot fall back; an emptied direction stays empty.
  assert.equal(result.pufferfish.engine, 'cloud')
  assert.equal(result.pufferfish.openai.voice, defaultVoiceSettings.pufferfish.openai.voice)
  assert.equal(result.pufferfish.openai.style, '')
  assert.equal(result.pufferfish.openai.rate, defaultVoiceSettings.pufferfish.openai.rate)
  assert.equal(sanitizeVoiceSettings({ benny: { openai: { voice: 'openai:' } } }).benny.openai.voice, defaultVoiceSettings.benny.openai.voice)
})

test('each cloud engine is asked for its own voice, and only OpenAI gets a direction', () => {
  const settings = defaultVoiceSettings.benny
  assert.deepEqual(cloudVoiceRequest(settings, 'cloud'), { voice: 'helena', style: '', rate: 1.32, volume: 1 })
  assert.deepEqual(cloudVoiceRequest(settings, 'openai'), settings.openai)
  assert.equal(describeVoice(settings), 'Cloudflare voice (helena)')
  assert.equal(describeVoice({ ...settings, engine: 'openai' }), 'OpenAI voice (coral)')
  assert.equal(describeVoice({ ...settings, engine: 'tablet' }), engineNames.tablet)
})

test('when OpenAI first appears, fish on the Cloudflare voice move to OpenAI and a tablet-voice fish stays put', () => {
  const settings = { ...defaultVoiceSettings, pufferfish: { ...defaultVoiceSettings.pufferfish, engine: 'tablet' } }
  const adopted = adoptOpenAiVoices(settings)
  assert.equal(adopted.benny.engine, 'openai')
  assert.equal(adopted.pufferfish.engine, 'tablet')
  for (const fish of ['gus', 'sheldon', 'crab', 'jellyfish']) assert.equal(adopted[fish].engine, 'openai', fish)
  // Settings from before the later characters existed do not trip it up.
  assert.equal(adoptOpenAiVoices({ benny: defaultVoiceSettings.benny }).benny.engine, 'openai')
  // Nothing else about a fish changes, so going back to Cloudflare finds helena at 1.32 as before.
  assert.deepEqual(adopted.benny.cloud, defaultVoiceSettings.benny.cloud)
  assert.deepEqual(adopted.benny.openai, defaultVoiceSettings.benny.openai)
  assert.equal(settings.benny.engine, 'cloud')
  assert.deepEqual(adoptOpenAiVoices(adopted), adopted)
})

// --------------------------------------------------------------------- cost

test('an OpenAI clip is priced from its four kinds of token', () => {
  // 80 text in at $2.50, 20 text out at $10, 120 audio out at $64, per million.
  const expected = (80 * 2.5 + 20 * 10 + 120 * 64) / 1_000_000
  assert.ok(Math.abs(openAiVoiceDollars(clipUsage) - expected) < 1e-12)
  assert.ok(openAiVoiceDollars(clipUsage) > 0.007 && openAiVoiceDollars(clipUsage) < 0.009)
  assert.equal(openAiVoiceDollars({ textInTokens: 0, textOutTokens: 0, audioInTokens: 0, audioOutTokens: 0 }), 0)
  assert.ok(Math.abs(openAiVoiceDollars({ ...clipUsage, audioInTokens: 1000 }) - expected - 0.032) < 1e-12)
  assert.ok(Math.abs(openAiTranscriptionDollars(60) - openAiPrices.transcriptionPerMinute) < 1e-12)
  assert.equal(openAiPrices.checkedOn, '2026-12-28')
})

test('a spoken line is booked to whichever cloud made it, and a replay or the tablet voice to neither', () => {
  assert.deepEqual(spokenUsage({ billedChars: 110, openAi: null }), { speakChars: 110, speakCalls: 1 })
  const openAi = spokenUsage({ billedChars: 0, openAi: clipUsage })
  assert.equal(openAi.speakCalls, 1)
  assert.equal(openAi.speakChars, undefined)
  assert.equal(openAi.openAiDollars, openAiVoiceDollars(clipUsage))
  assert.equal(spokenUsage({ billedChars: 0, openAi: null }), null)
})

test('OpenAI use adds dollars but never Workers AI neurons', () => {
  let log = emptyTrialLog(started)
  log = addUsage(log, '2026-12-28', { ...spokenUsage({ billedChars: 0, openAi: clipUsage }) })
  log = addUsage(log, '2026-12-28', { openAiTranscribeSeconds: 4, openAiDollars: openAiTranscriptionDollars(4), transcribeCalls: 1 })
  log = addUsage(log, '2026-12-28', { replyCalls: 1, inputTokens: 400, outputTokens: 20 })
  const total = totalUsage(log)
  assert.equal(total.speakChars, 0)
  assert.equal(total.transcribeSeconds, 0)
  assert.equal(total.openAiTranscribeSeconds, 4)
  assert.equal(total.speakCalls, 1)

  const price = replyPrice(luna)
  assert.deepEqual(price, { inputPerMillion: 0.1, outputPerMillion: 0.5, onWorkersAi: false })
  assert.equal(neuronsFor(total, price), 0)
  const expected = openAiVoiceDollars(clipUsage) + openAiTranscriptionDollars(4) + (400 * 0.1 + 20 * 0.5) / 1_000_000
  assert.ok(Math.abs(dollarsFor(total, price) - expected) < 1e-12)
})

test('a day saved before OpenAI was an option still adds up', () => {
  const saved = JSON.stringify({
    version: 1,
    startedAt: started,
    usage: { '2026-12-27': { speakChars: 740, speakCalls: 9, transcribeSeconds: 13, transcribeCalls: 3, replyCalls: 4, inputTokens: 1600, outputTokens: 80 } },
  })
  const log = addUsage(parseTrialLog(saved, started), '2026-12-28', { openAiDollars: 0.01, speakCalls: 1 })
  const total = totalUsage(log)
  assert.equal(total.speakChars, 740)
  assert.equal(total.speakCalls, 10)
  assert.equal(total.openAiDollars, 0.01)
  assert.equal(total.openAiTranscribeSeconds, 0)
  assert.deepEqual(Object.keys(emptyDayUsage()).sort(), Object.keys(total).sort())
})

test('ten turns on OpenAI are priced from what each turn reported, not as Cloudflare seconds and characters', () => {
  const turn = {
    fish: 'benny',
    input: 'voice',
    engine: 'openai',
    totalMs: 2400,
    transcribeMs: 700,
    replyMs: 600,
    voiceMs: 1100,
    spokenChars: 0,
    audioSeconds: 4,
    inputTokens: 400,
    outputTokens: 20,
    misheard: false,
    openAiDollars: openAiTranscriptionDollars(4) + openAiVoiceDollars(clipUsage),
    heardByOpenAi: true,
  }
  const perTurn = turn.openAiDollars + (400 * 0.1 + 20 * 0.5) / 1_000_000
  assert.ok(Math.abs(costPerTenTurns([turn, turn], replyPrice(luna)) - perTurn * 10) < 1e-12)
  // The same turn heard by Cloudflare would add Nova-3's price for the four seconds.
  const mixed = { ...turn, heardByOpenAi: false, openAiDollars: openAiVoiceDollars(clipUsage) }
  assert.ok(costPerTenTurns([mixed], replyPrice(luna)) > costPerTenTurns([{ ...mixed, audioSeconds: 0 }], replyPrice(luna)))
})

test('the write-up says what went to OpenAI, and only when something did', () => {
  const context = { listeners: [], host: 'Chrome', model: luna, today: '2026-12-28' }
  assert.ok(!buildSummary(emptyTrialLog(started), context).includes('OpenAI'))

  let log = emptyTrialLog(started)
  log = addUsage(log, '2026-12-28', { openAiTranscribeSeconds: 12, openAiDollars: 0.0312, transcribeCalls: 3, speakCalls: 3 })
  const summary = buildSummary(log, context)
  assert.match(summary, /OpenAI hearing and voice: about \$0\.03 \(12 s transcribed; \$0\.03 today\)/)
  assert.match(summary, /About 0 of 10000 free Workers AI neurons/)
})

test('a turn the OpenAI voice answered by itself costs only what that one call reported', () => {
  // The figures from the first real one-call reply (2026-12-28): 435 text in, 42 text out, 133 audio out.
  const answered = { textInTokens: 435, textOutTokens: 42, audioInTokens: 0, audioOutTokens: 133 }
  const turn = {
    fish: 'benny',
    input: 'voice',
    engine: 'openai',
    totalMs: 1900,
    transcribeMs: 1000,
    replyMs: 0,
    voiceMs: 900,
    spokenChars: 0,
    audioSeconds: 4,
    inputTokens: 0,
    outputTokens: 0,
    misheard: false,
    openAiDollars: openAiTranscriptionDollars(4) + openAiVoiceDollars(answered),
    heardByOpenAi: true,
    direct: true,
  }
  // No reply model was asked, so whichever one is selected adds nothing.
  const tenTurns = costPerTenTurns([turn], replyPrice(luna))
  assert.ok(Math.abs(tenTurns - turn.openAiDollars * 10) < 1e-12)
  assert.ok(Math.abs(tenTurns - costPerTenTurns([turn], replyPrice('@cf/meta/llama-3.3-70b-instruct-fp8-fast'))) < 1e-12)
  // About a cent a reply: ten turns land near ten cents.
  assert.ok(tenTurns > 0.09 && tenTurns < 0.12, `ten turns cost ${tenTurns}`)

  const context = { listeners: [], host: 'Chrome', model: luna, today: '2026-12-28' }
  const log = { ...emptyTrialLog(started), turns: [turn, { ...turn, direct: undefined }] }
  assert.match(buildSummary(log, context), /Answered by the OpenAI voice itself, in one call: 1 of 2 turns/)
  assert.ok(!buildSummary({ ...log, turns: [{ ...turn, direct: undefined }] }, context).includes('in one call'))
})
