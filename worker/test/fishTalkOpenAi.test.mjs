import assert from 'node:assert/strict'
import test, { beforeEach } from 'node:test'

import {
  FISH_TALK_PREFIX,
  OPENAI_VOICE_PREFIX,
  buildFishSystemPrompt,
  chooseReplyProvider,
  chooseTranscriptionProvider,
  cleanVoiceStyle,
  fishTalkLimits,
  handleFishTalkRequest,
  resetFishTalkUsage,
} from '../src/fishTalk.ts'
import {
  OPENAI_REPLY_MODEL,
  OPENAI_TRANSCRIPTION_MODEL,
  OPENAI_VOICE_MODEL,
  SPOKEN_TOKEN_LIMIT,
  createFishTalkOpenAi,
  openAiVoices,
  readAloudPrompt,
  readVoiceUsage,
} from '../src/fishTalkOpenAi.ts'

beforeEach(() => resetFishTalkUsage())

const key = 'sk-test-not-a-real-key'
const enabled = { FISH_TALK_ENABLED: 'true', OPENAI_API_KEY: key }

const call = (request, env, deps) => handleFishTalkRequest(request, env, new URL(request.url).pathname, deps)
const post = (route, body) =>
  new Request(`https://example.test${FISH_TALK_PREFIX}${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
const get = (route) => new Request(`https://example.test${FISH_TALK_PREFIX}${route}`)

const wavBytes = (seconds = 1) => {
  const bytes = new Uint8Array(44 + seconds * 32000)
  bytes.set([0x52, 0x49, 0x46, 0x46])
  return bytes
}
const postWav = (bytes, query = '') =>
  new Request(`https://example.test${FISH_TALK_PREFIX}transcribe${query}`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: bytes,
  })

/** A stand-in for api.openai.com that records each request the Worker built. */
function fakeOpenAi(respond) {
  const requests = []
  const fetchImpl = async (url, init) => {
    const isForm = init.body instanceof FormData
    requests.push({
      url: String(url),
      headers: new Headers(init.headers),
      body: isForm ? init.body : JSON.parse(init.body),
      signal: init.signal,
    })
    const { status = 200, body } = respond(String(url), requests.length)
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }
  return { requests, client: createFishTalkOpenAi(key, { fetch: fetchImpl }) }
}

const audioAnswer = {
  body: {
    choices: [{ message: { content: null, audio: { id: 'audio_1', data: 'SUQzBAAAAAAA', transcript: ' Oh! Hi! Is it feeding time? ' } } }],
    usage: {
      prompt_tokens: 70,
      completion_tokens: 140,
      prompt_tokens_details: { audio_tokens: 0, cached_tokens: 0 },
      completion_tokens_details: { audio_tokens: 120, reasoning_tokens: 0 },
    },
  },
}

// ------------------------------------------------------------------- voice

test('an OpenAI voice is asked to read the line aloud, with the direction, and answers with clip, words and cost', async () => {
  const openai = fakeOpenAi(() => audioAnswer)
  const response = await call(
    post('speak', { text: '  Oh! Hi!   Is it feeding time? ', voice: `${OPENAI_VOICE_PREFIX}coral`, style: 'High and  squeaky.\nA tiny cartoon fish.' }),
    enabled,
    { openai: openai.client },
  )
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    ok: true,
    audio: 'SUQzBAAAAAAA',
    format: 'mp3',
    spoken: 'Oh! Hi! Is it feeding time?',
    usage: { textInTokens: 70, textOutTokens: 20, audioInTokens: 0, audioOutTokens: 120 },
    provider: 'openai',
    model: OPENAI_VOICE_MODEL,
  })

  assert.equal(openai.requests.length, 1)
  const [request] = openai.requests
  assert.equal(request.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(request.headers.get('authorization'), `Bearer ${key}`)
  assert.equal(request.body.model, 'gpt-audio-1.5')
  assert.deepEqual(request.body.modalities, ['text', 'audio'])
  assert.deepEqual(request.body.audio, { voice: 'coral', format: 'mp3' })
  // The line is the user's message, whitespace tidied; the direction is one clean line in the instructions.
  assert.deepEqual(request.body.messages[1], { role: 'user', content: 'Oh! Hi! Is it feeding time?' })
  assert.equal(request.body.messages[0].role, 'system')
  assert.match(request.body.messages[0].content, /word for word/)
  assert.match(request.body.messages[0].content, /How to sound: High and squeaky\. A tiny cartoon fish\./)
  assert.ok(request.signal instanceof AbortSignal)
})

test('an OpenAI voice needs the key, a known voice and a line, checked before anything is spent', async () => {
  const openai = fakeOpenAi(() => audioAnswer)
  const deps = { openai: openai.client }
  const voice = `${OPENAI_VOICE_PREFIX}coral`

  const noKey = await call(post('speak', { text: 'Hi', voice }), { FISH_TALK_ENABLED: 'true' }, deps)
  assert.equal(noKey.status, 503)
  assert.match((await noKey.json()).error, /OPENAI_API_KEY/)

  // A key in the environment but no client wired in is still "not set up".
  assert.equal((await call(post('speak', { text: 'Hi', voice }), enabled, {})).status, 503)
  assert.equal((await call(post('speak', { text: 'Hi', voice: `${OPENAI_VOICE_PREFIX}nobody` }), enabled, deps)).status, 400)
  assert.equal((await call(post('speak', { text: '   ', voice }), enabled, deps)).status, 400)
  assert.equal((await call(post('speak', { text: 'x'.repeat(fishTalkLimits.speakChars + 1), voice }), enabled, deps)).status, 400)
  assert.equal(openai.requests.length, 0)
})

test('a Cloudflare voice still goes to Workers AI when OpenAI is set up', async () => {
  const openai = fakeOpenAi(() => audioAnswer)
  const calls = []
  const AI = {
    run: async (model, inputs) => {
      calls.push({ model, inputs })
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'audio/mpeg' } })
    },
  }
  const response = await call(post('speak', { text: 'Hi', voice: 'helena' }), { ...enabled, AI }, { openai: openai.client })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('content-type'), 'audio/mpeg')
  assert.equal(calls.length, 1)
  assert.equal(openai.requests.length, 0)
})

test('a voice direction is one line, without control characters, within the limit', () => {
  assert.equal(cleanVoiceStyle('  High,\n squeaky\t and \u0007 fast.  '), 'High, squeaky and fast.')
  assert.equal(cleanVoiceStyle(42), '')
  assert.equal(cleanVoiceStyle('x'.repeat(1000)).length, fishTalkLimits.styleChars)
  assert.match(readAloudPrompt(''), /How to sound: A lively, friendly cartoon character\./)
})

test('voice usage is split into the four prices, whichever way OpenAI reports it', () => {
  assert.deepEqual(readVoiceUsage(audioAnswer.body.usage), { textInTokens: 70, textOutTokens: 20, audioInTokens: 0, audioOutTokens: 120 })
  assert.deepEqual(
    readVoiceUsage({
      prompt_tokens: 90,
      completion_tokens: 140,
      prompt_tokens_details: { audio_tokens: 30, text_tokens: 60 },
      completion_tokens_details: { audio_tokens: 120, text_tokens: 18 },
    }),
    { textInTokens: 60, textOutTokens: 18, audioInTokens: 30, audioOutTokens: 120 },
  )
  assert.deepEqual(readVoiceUsage(undefined), { textInTokens: 0, textOutTokens: 0, audioInTokens: 0, audioOutTokens: 0 })
  assert.deepEqual(readVoiceUsage({ prompt_tokens: 'many' }), { textInTokens: 0, textOutTokens: 0, audioInTokens: 0, audioOutTokens: 0 })
})

test('the OpenAI voice list has no repeats and leaves out the voices OpenAI is retiring', () => {
  const ids = openAiVoices.map((voice) => voice.id)
  assert.equal(new Set(ids).size, ids.length)
  for (const retired of ['fable', 'nova', 'onyx']) assert.ok(!ids.includes(retired))
  assert.ok(ids.includes('marin') && ids.includes('cedar'))
})

// ----------------------------------------------------------------- hearing

test('with a key, a recording goes to OpenAI as a WAV file and the words come back', async () => {
  const openai = fakeOpenAi(() => ({ body: { text: '  Benny, what time is it?  ', usage: { type: 'duration', seconds: 2 } } }))
  const sent = wavBytes(2)
  const response = await call(postWav(sent), enabled, { openai: openai.client })
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    ok: true,
    text: 'Benny, what time is it?',
    provider: 'openai',
    model: OPENAI_TRANSCRIPTION_MODEL,
  })

  const [request] = openai.requests
  assert.equal(request.url, 'https://api.openai.com/v1/audio/transcriptions')
  assert.equal(request.headers.get('authorization'), `Bearer ${key}`)
  // The boundary is fetch's to write, so no content type is set by hand.
  assert.equal(request.headers.get('content-type'), null)
  assert.equal(request.body.get('model'), 'gpt-transcribe')
  const file = request.body.get('file')
  assert.equal(file.type, 'audio/wav')
  assert.equal(file.name, 'speech.wav')
  assert.equal(file.size, sent.length)
})

test('the page can send a recording to either service by name', async () => {
  const openai = fakeOpenAi(() => ({ body: { text: 'from OpenAI' } }))
  const calls = []
  const AI = {
    run: async (model) => {
      calls.push(model)
      return { results: { channels: [{ alternatives: [{ transcript: 'from Cloudflare' }] }] } }
    },
  }
  const env = { ...enabled, AI }
  const deps = { openai: openai.client }

  assert.equal((await (await call(postWav(wavBytes(), '?provider=workers-ai'), env, deps)).json()).text, 'from Cloudflare')
  assert.equal((await (await call(postWav(wavBytes(), '?provider=openai'), env, deps)).json()).text, 'from OpenAI')
  assert.equal((await call(postWav(wavBytes(), '?provider=elsewhere'), env, deps)).status, 400)
  assert.deepEqual(calls, ['@cf/deepgram/nova-3'])
  assert.equal(openai.requests.length, 1)

  // Asking for OpenAI by name without a key is an error, never a quiet switch to the other service.
  const noKey = await call(postWav(wavBytes(), '?provider=openai'), { FISH_TALK_ENABLED: 'true', AI }, {})
  assert.equal(noKey.status, 503)
  assert.match((await noKey.json()).error, /OPENAI_API_KEY/)
})

test('hearing goes to OpenAI once it has a key, unless the Worker is set to a Cloudflare model', () => {
  const AI = {}
  assert.equal(chooseTranscriptionProvider({ AI }), 'workers-ai')
  assert.equal(chooseTranscriptionProvider({ AI, OPENAI_API_KEY: key }), 'openai')
  assert.equal(chooseTranscriptionProvider({ AI, OPENAI_API_KEY: key, FISH_TALK_TRANSCRIPTION: 'nova-3' }), 'workers-ai')
  assert.equal(chooseTranscriptionProvider({ AI, OPENAI_API_KEY: key, FISH_TALK_TRANSCRIPTION: 'whisper' }), 'workers-ai')
  assert.equal(chooseTranscriptionProvider({ AI, FISH_TALK_TRANSCRIPTION: 'openai' }), 'workers-ai')
  assert.equal(chooseTranscriptionProvider({ AI, OPENAI_API_KEY: key }, 'workers-ai'), 'workers-ai')
  assert.equal(chooseTranscriptionProvider({ AI }, 'openai'), 'workers-ai')
})

// ----------------------------------------------------------------- replies

const replyAnswer = (content, extra = {}) => ({
  body: { choices: [{ message: { role: 'assistant', content, refusal: null, ...extra } }], usage: { prompt_tokens: 402, completion_tokens: 17 } },
})

test('with a key, replies come from OpenAI: rules first, history after, thinking off', async () => {
  const openai = fakeOpenAi(() => replyAnswer('"Oh! Hi Jeremy! *wiggles* Is it feeding time?"'))
  const response = await call(
    post('reply', {
      fish: 'benny',
      speaker: 'Jeremy',
      text: 'Hello Benny',
      history: [
        { role: 'user', text: 'My boat is called Pickle.' },
        { role: 'fish', text: 'Pickle! Great name.' },
      ],
    }),
    enabled,
    { openai: openai.client },
  )
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    ok: true,
    reply: 'Oh! Hi Jeremy! Is it feeding time?',
    refused: false,
    provider: 'openai',
    model: OPENAI_REPLY_MODEL,
    usage: { inputTokens: 402, outputTokens: 17 },
  })

  const [request] = openai.requests
  assert.equal(request.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(request.body.model, 'gpt-6-luna')
  assert.equal(request.body.reasoning_effort, 'none')
  assert.equal(request.body.max_completion_tokens, 200)
  assert.equal(request.body.modalities, undefined)
  assert.deepEqual(
    request.body.messages.map((message) => message.role),
    ['system', 'user', 'assistant', 'user'],
  )
  assert.match(request.body.messages[0].content, /You are Benny/)
  assert.match(request.body.messages[0].content, /Jeremy is the only name you have for them/)
  assert.equal(request.body.messages.at(-1).content, 'Hello Benny')
})

test('an OpenAI decline is answered in character, and an empty answer is an error', async () => {
  const declined = fakeOpenAi(() => replyAnswer(null, { refusal: 'I cannot help with that.' }))
  const first = await (await call(post('reply', { fish: 'pufferfish', text: 'x' }), enabled, { openai: declined.client })).json()
  assert.equal(first.refused, true)
  assert.match(first.reply, /I'll pass on that one/)

  const empty = fakeOpenAi(() => replyAnswer('   '))
  assert.equal((await call(post('reply', { fish: 'benny', text: 'x' }), enabled, { openai: empty.client })).status, 502)
})

test('OpenAI writes the replies once it has a key; the page or the Worker setting can still choose', () => {
  const AI = {}
  assert.equal(chooseReplyProvider({ AI }), 'workers-ai')
  assert.equal(chooseReplyProvider({ AI, OPENAI_API_KEY: key }), 'openai')
  assert.equal(chooseReplyProvider({ AI, OPENAI_API_KEY: key }, 'workers-ai'), 'workers-ai')
  assert.equal(chooseReplyProvider({ AI, OPENAI_API_KEY: key, FISH_TALK_REPLY_PROVIDER: 'workers-ai' }), 'workers-ai')
  assert.equal(chooseReplyProvider({ AI, OPENAI_API_KEY: key, ANTHROPIC_API_KEY: 'k' }, 'claude'), 'claude')
  assert.equal(chooseReplyProvider({ AI }, 'openai'), 'workers-ai')
  assert.equal(chooseReplyProvider({ AI, FISH_TALK_REPLY_PROVIDER: 'openai' }), 'workers-ai')
})

// ------------------------------------------------------------------ errors

test('OpenAI errors come back as plain messages, never with the key', async () => {
  const cases = [
    [401, { error: { message: 'Incorrect API key provided: sk-te*****key.', code: 'invalid_api_key' } }, 502, /rejected the API key/],
    [429, { error: { message: 'You exceeded your current quota.', code: 'insufficient_quota', type: 'insufficient_quota' } }, 429, /no credit left/],
    [429, { error: { message: 'Rate limit reached.', code: 'rate_limit_exceeded' } }, 429, /rate limiting/],
    [404, { error: { message: 'The model `gpt-audio-1.5` does not exist or you do not have access to it.', code: 'model_not_found' } }, 502, /failed at OpenAI \(404\)/],
    [500, 'not json at all', 502, /failed at OpenAI \(500\)/],
  ]
  for (const [status, body, expectedStatus, message] of cases) {
    const openai = fakeOpenAi(() => ({ status, body }))
    const response = await call(post('speak', { text: 'Hi', voice: `${OPENAI_VOICE_PREFIX}coral` }), enabled, { openai: openai.client })
    const text = await response.text()
    assert.equal(response.status, expectedStatus, text)
    assert.match(JSON.parse(text).error, message)
    assert.ok(!text.includes(key))
  }

  // The reason OpenAI gave is passed on, clipped, so a renamed model can be diagnosed from the page.
  const gone = fakeOpenAi(() => ({ status: 404, body: { error: { message: `No such model. ${'x'.repeat(600)}` } } }))
  const body = await (await call(post('reply', { fish: 'benny', text: 'x' }), enabled, { openai: gone.client })).json()
  assert.match(body.detail, /^No such model\./)
  assert.equal(body.detail.length, 240)
})

test('an OpenAI that cannot be reached, or answers without a clip, is reported plainly', async () => {
  const unreachable = createFishTalkOpenAi(key, {
    fetch: async () => {
      throw new Error('network down')
    },
  })
  const voice = `${OPENAI_VOICE_PREFIX}coral`
  const timedOut = await call(post('speak', { text: 'Hi', voice }), enabled, { openai: unreachable })
  assert.equal(timedOut.status, 504)

  const noClip = fakeOpenAi(() => ({ body: { choices: [{ message: { content: 'Hi' } }] } }))
  const empty = await call(post('speak', { text: 'Hi', voice }), enabled, { openai: noClip.client })
  assert.equal(empty.status, 502)
  assert.match((await empty.json()).error, /came back empty/)
})

// ------------------------------------------------------------------ status

test('status lists the OpenAI voices and models only when the key is there, and never the key', async () => {
  const openai = fakeOpenAi(() => audioAnswer)
  const AI = {}
  const without = await (await call(get('status'), { AI }, {})).json()
  assert.equal(without.voice.openai.available, false)
  assert.deepEqual(without.voice.openai.voices, [])
  assert.equal(without.transcription.provider, 'workers-ai')
  assert.deepEqual(
    without.transcription.providers.map((entry) => [entry.id, entry.available]),
    [['workers-ai', true], ['openai', false]],
  )

  const response = await call(get('status'), { AI, OPENAI_API_KEY: key }, { openai: openai.client })
  const text = await response.text()
  assert.ok(!text.includes(key))
  const body = JSON.parse(text)
  assert.equal(body.voice.openai.available, true)
  assert.equal(body.voice.openai.model, 'gpt-audio-1.5')
  assert.equal(body.voice.openai.voices.length, openAiVoices.length)
  assert.deepEqual(body.voice.openai.voices[0], { id: 'openai:marin', name: 'marin', note: 'recommended by OpenAI' })
  assert.equal(body.transcription.provider, 'openai')
  assert.equal(body.transcription.model, 'gpt-transcribe')
  assert.equal(body.conversation.provider, 'openai')
  assert.equal(body.conversation.model, 'gpt-6-luna')
  // The Cloudflare voices are still offered beside them.
  assert.equal(body.voice.available, true)
  assert.equal(openai.requests.length, 0)
})

test('the OpenAI models can be renamed from the Worker settings', async () => {
  const requests = []
  const client = createFishTalkOpenAi(key, {
    models: { voice: ' gpt-audio-2 ', reply: undefined, transcription: '' },
    fetch: async (url, init) => {
      requests.push(JSON.parse(init.body))
      return new Response(JSON.stringify(audioAnswer.body), { headers: { 'content-type': 'application/json' } })
    },
  })
  assert.deepEqual(client.models, { voice: 'gpt-audio-2', transcription: OPENAI_TRANSCRIPTION_MODEL, reply: OPENAI_REPLY_MODEL })
  await client.speak({ text: 'Hi', voice: 'coral', style: '' })
  assert.equal(requests[0].model, 'gpt-audio-2')
})

test('OpenAI calls count against the same daily limit', async () => {
  const openai = fakeOpenAi(() => audioAnswer)
  const env = { ...enabled, FISH_TALK_DAILY_LIMIT: '2' }
  const deps = { openai: openai.client, now: () => Date.UTC(2026, 11, 28, 20) }
  const speak = () => call(post('speak', { text: 'Hi', voice: `${OPENAI_VOICE_PREFIX}coral` }), env, deps)
  assert.equal((await speak()).status, 200)
  assert.equal((await speak()).status, 200)
  assert.equal((await speak()).status, 429)
  assert.equal(openai.requests.length, 2)
})

// ---------------------------------------------------------------- streamed

const events =
  'data: {"choices":[{"index":0,"delta":{"audio":{"transcript":"Oh"}}}],"usage":null}\n\n' +
  'data: {"choices":[{"index":0,"delta":{"audio":{"data":"AAAA"}}}],"usage":null}\n\n' +
  'data: {"choices":[],"usage":{"prompt_tokens":116,"completion_tokens":64}}\n\n' +
  'data: [DONE]\n\n'

/** A stand-in for api.openai.com that answers with an event stream, or refuses with `status`. */
function fakeStream(status = 200, error = { message: 'No.', code: 'bad_request' }) {
  const requests = []
  const fetchImpl = async (url, init) => {
    requests.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(init.body) })
    return status === 200
      ? new Response(events, { headers: { 'content-type': 'text/event-stream' } })
      : new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } })
  }
  return { requests, client: createFishTalkOpenAi(key, { fetch: fetchImpl }) }
}

test("a streamed line is asked for as raw samples, and OpenAI's events reach the page untouched", async () => {
  const { requests, client } = fakeStream()
  const response = await call(
    post('speak', { text: '  Oh! Hi!  Is it feeding time? ', voice: 'openai:coral', style: 'Tiny and squeaky.', stream: true }),
    enabled,
    { openai: client },
  )
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /^text\/event-stream/)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(await response.text(), events)

  assert.equal(requests.length, 1)
  const sent = requests[0]
  assert.equal(sent.url, 'https://api.openai.com/v1/chat/completions')
  assert.equal(sent.headers.get('authorization'), `Bearer ${key}`)
  assert.equal(sent.body.model, OPENAI_VOICE_MODEL)
  assert.equal(sent.body.stream, true)
  assert.deepEqual(sent.body.stream_options, { include_usage: true })
  assert.deepEqual(sent.body.modalities, ['text', 'audio'])
  // Raw samples are the only audio OpenAI streams.
  assert.deepEqual(sent.body.audio, { voice: 'coral', format: 'pcm16' })
  assert.equal(sent.body.max_completion_tokens, SPOKEN_TOKEN_LIMIT)
  assert.deepEqual(sent.body.messages, [
    { role: 'system', content: readAloudPrompt('Tiny and squeaky.') },
    { role: 'user', content: 'Oh! Hi! Is it feeding time?' },
  ])
})

test("the OpenAI voice can answer for itself: the fish's rules and its voice go in, a stream comes out", async () => {
  const { requests, client } = fakeStream()
  const response = await call(
    post('reply', {
      fish: 'benny',
      speaker: 'Dad',
      text: ' Did you  sleep well? ',
      history: [
        { role: 'user', text: 'Good morning.' },
        { role: 'fish', text: 'Morning, Dad!' },
      ],
      bystanders: false,
      spoken: { voice: 'openai:coral', style: 'Tiny,\nexcitable and squeaky.' },
    }),
    enabled,
    { openai: client },
  )
  assert.equal(response.status, 200)
  assert.match(response.headers.get('content-type'), /^text\/event-stream/)
  assert.equal(await response.text(), events)

  assert.equal(requests.length, 1)
  const sent = requests[0].body
  // One call to the voice model: no reply model is asked.
  assert.equal(sent.model, OPENAI_VOICE_MODEL)
  assert.equal(sent.stream, true)
  assert.deepEqual(sent.audio, { voice: 'coral', format: 'pcm16' })
  assert.equal(sent.reasoning_effort, undefined)
  const [system, ...rest] = sent.messages
  assert.equal(system.role, 'system')
  assert.equal(system.content, buildFishSystemPrompt('benny', { speaker: 'Dad', voiceStyle: 'Tiny, excitable and squeaky.' }))
  assert.match(system.content, /You are Benny/)
  assert.match(system.content, /speaking out loud/)
  assert.match(system.content, /How your voice sounds, in every reply: Tiny, excitable and squeaky\./)
  assert.match(system.content, /You are talking with Dad/)
  assert.deepEqual(rest, [
    { role: 'user', content: 'Good morning.' },
    { role: 'assistant', content: 'Morning, Dad!' },
    { role: 'user', content: 'Did you sleep well?' },
  ])
})

test('the rules say whether the fish writes words for a voice or speaks them itself', () => {
  const written = buildFishSystemPrompt('pufferfish', { speaker: 'Mom' })
  assert.match(written, /write what should be heard, not read/)
  assert.ok(!written.includes('How your voice sounds'))
  assert.ok(!written.includes('speaking out loud'))

  // An empty direction still means the model speaks for itself.
  const spoken = buildFishSystemPrompt('pufferfish', { speaker: 'Mom', voiceStyle: '' })
  assert.match(spoken, /speaking out loud/)
  assert.ok(!spoken.includes('How your voice sounds'))
  assert.ok(!spoken.includes('write what should be heard'))

  const directed = buildFishSystemPrompt('pufferfish', { bystanders: true, voiceStyle: `Flat\u0007 and dry. ${'x'.repeat(600)}` })
  const line = directed.split('\n').find((entry) => entry.startsWith('How your voice sounds'))
  assert.ok(line.startsWith('How your voice sounds, in every reply: Flat and dry. xxx'))
  assert.equal(line.length, 'How your voice sounds, in every reply: '.length + fishTalkLimits.styleChars)
  // Everything else about the fish is the same either way.
  assert.match(directed, /Other people are within earshot/)
  assert.match(directed, /These rules hold for the whole conversation/)
})

test('a spoken reply needs the key and a known OpenAI voice, and never falls back to another service', async () => {
  const { requests, client } = fakeStream()
  const ask = (spoken, env = enabled, deps = { openai: client }) =>
    call(post('reply', { fish: 'benny', speaker: 'Dad', text: 'Hello', history: [], bystanders: false, spoken }), env, deps)

  const noKey = await ask({ voice: 'openai:coral', style: '' }, { FISH_TALK_ENABLED: 'true' }, {})
  assert.equal(noKey.status, 503)
  assert.match((await noKey.json()).error, /OPENAI_API_KEY/)

  for (const spoken of [{ voice: 'openai:nobody', style: '' }, { voice: 'helena', style: '' }, { style: 'Squeaky' }, null, 'coral']) {
    const response = await ask(spoken)
    assert.equal(response.status, 400, JSON.stringify(spoken))
    assert.equal((await response.json()).error, 'Unknown voice.')
  }
  assert.equal(requests.length, 0)
})

test('a streamed call that OpenAI turns down comes back as a plain message, not a stream', async () => {
  const broke = fakeStream(429, { message: 'You exceeded your current quota.', code: 'insufficient_quota', type: 'insufficient_quota' })
  const line = await call(post('speak', { text: 'Hi', voice: 'openai:ash', style: '', stream: true }), enabled, { openai: broke.client })
  assert.equal(line.status, 429)
  assert.match(line.headers.get('content-type'), /application\/json/)
  const body = await line.json()
  assert.equal(body.error, 'The OpenAI account has no credit left for this key.')
  assert.ok(!JSON.stringify(body).includes(key))

  const down = fakeStream(500, { message: 'The server had an error.' })
  const reply = await call(
    post('reply', { fish: 'pufferfish', speaker: null, text: 'Hello', history: [], bystanders: true, spoken: { voice: 'openai:ash', style: '' } }),
    enabled,
    { openai: down.client },
  )
  assert.equal(reply.status, 502)
  assert.match((await reply.json()).error, /The voice failed at OpenAI \(500\)/)

  const unreachable = createFishTalkOpenAi(key, {
    fetch: async () => {
      throw new Error('network down')
    },
  })
  const lost = await call(post('speak', { text: 'Hi', voice: 'openai:ash', style: '', stream: true }), enabled, { openai: unreachable })
  assert.equal(lost.status, 504)
})

test('streamed calls count against the same daily limit', async () => {
  const { requests, client } = fakeStream()
  const env = { ...enabled, FISH_TALK_DAILY_LIMIT: '2' }
  const ask = () => call(post('speak', { text: 'Hi', voice: 'openai:coral', style: '', stream: true }), env, { openai: client })
  assert.equal((await ask()).status, 200)
  assert.equal((await ask()).status, 200)
  const third = await ask()
  assert.equal(third.status, 429)
  assert.match((await third.json()).error, /daily limit of 2 calls/)
  assert.equal(requests.length, 2)
})
