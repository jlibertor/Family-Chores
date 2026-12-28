import assert from 'node:assert/strict'
import test from 'node:test'

import {
  SpokenStreamReader,
  StreamResampler,
  joinSamples,
  pcm16FromBase64,
  readSpokenUsage,
  spokenSampleRate,
} from '../src/components/fishtalk/openAiStream.ts'

const base64 = (bytes) => Buffer.from(bytes).toString('base64')
const pcm = (values) => {
  const buffer = Buffer.alloc(values.length * 2)
  values.forEach((value, index) => buffer.writeInt16LE(value, index * 2))
  return buffer
}
const audioEvent = (bytes) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { audio: { data: base64(bytes) } } }], usage: null })}\n\n`
const textEvent = (text) => `data: ${JSON.stringify({ choices: [{ index: 0, delta: { audio: { transcript: text } } }], usage: null })}\n\n`

test('OpenAI streams 24 kHz samples', () => {
  assert.equal(spokenSampleRate, 24000)
})

test('16-bit samples decode to floats between -1 and 1', () => {
  const { samples, carry } = pcm16FromBase64(base64(pcm([0, 16384, -16384, 32767, -32768])))
  assert.equal(carry, null)
  assert.deepEqual([...samples].map((value) => Number(value.toFixed(4))), [0, 0.5, -0.5, 1, -1])
})

test('a sample split across two pieces is put back together', () => {
  const bytes = pcm([1000, -2000, 3000])
  const first = pcm16FromBase64(base64(bytes.subarray(0, 3)))
  assert.equal(first.samples.length, 1)
  assert.notEqual(first.carry, null)
  const second = pcm16FromBase64(base64(bytes.subarray(3)), first.carry)
  assert.equal(second.carry, null)
  const all = [...first.samples, ...second.samples].map((value) => Math.round(value * 32768))
  assert.deepEqual(all, [1000, -2000, 3000])
})

test('text that is not base64 gives no sound and does not throw', () => {
  const { samples, carry } = pcm16FromBase64('***not base64***')
  assert.equal(samples.length, 0)
  assert.equal(carry, null)
})

test('usage splits into the four kinds of token', () => {
  assert.deepEqual(
    readSpokenUsage({
      prompt_tokens: 435,
      completion_tokens: 175,
      prompt_tokens_details: { audio_tokens: 0, text_tokens: 435 },
      completion_tokens_details: { audio_tokens: 133, text_tokens: 42 },
    }),
    { textInTokens: 435, textOutTokens: 42, audioInTokens: 0, audioOutTokens: 133 },
  )
  // Without the per-kind text counts, text is whatever is not audio.
  assert.deepEqual(readSpokenUsage({ prompt_tokens: 100, completion_tokens: 60, completion_tokens_details: { audio_tokens: 50 } }), {
    textInTokens: 100,
    textOutTokens: 10,
    audioInTokens: 0,
    audioOutTokens: 50,
  })
  assert.deepEqual(readSpokenUsage({}), { textInTokens: 0, textOutTokens: 0, audioInTokens: 0, audioOutTokens: 0 })
})

test('the reader returns words, sound and cost in the order they came', () => {
  const reader = new SpokenStreamReader()
  const stream =
    `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: 'assistant', refusal: null } }], usage: null })}\n\n` +
    textEvent('Oh') +
    textEvent(' hi') +
    audioEvent(pcm([100, 200])) +
    `data: ${JSON.stringify({ usage: null, obfuscation: 'abc' })}\n\n` +
    audioEvent(pcm([300])) +
    `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 6, completion_tokens_details: { audio_tokens: 4, text_tokens: 2 } } })}\n\n` +
    'data: [DONE]\n\n'
  const events = reader.push(stream)
  assert.deepEqual(
    events.map((event) => event.kind),
    ['text', 'text', 'audio', 'audio', 'usage'],
  )
  assert.equal(events[0].text + events[1].text, 'Oh hi')
  assert.deepEqual([...events[2].samples, ...events[3].samples].map((value) => Math.round(value * 32768)), [100, 200, 300])
  assert.deepEqual(events[4].usage, { textInTokens: 10, textOutTokens: 2, audioInTokens: 0, audioOutTokens: 4 })
  assert.equal(reader.done, true)
})

test('the reader gives the same result however the response is cut up', () => {
  const values = Array.from({ length: 400 }, (_, index) => Math.round(Math.sin(index / 9) * 12000))
  const bytes = pcm(values)
  // Odd-sized pieces, so samples straddle the events.
  const stream =
    textEvent('Feeding') + audioEvent(bytes.subarray(0, 301)) + textEvent(' time?') + audioEvent(bytes.subarray(301, 512)) + audioEvent(bytes.subarray(512)) + 'data: [DONE]\n'
  for (const size of [1, 7, 64, 1000, stream.length]) {
    const reader = new SpokenStreamReader()
    const events = []
    for (let at = 0; at < stream.length; at += size) events.push(...reader.push(stream.slice(at, at + size)))
    events.push(...reader.finish())
    const heard = joinSamples(events.filter((event) => event.kind === 'audio').map((event) => event.samples))
    assert.deepEqual([...heard].map((value) => Math.round(value * 32768)), values, `pieces of ${size}`)
    assert.equal(events.filter((event) => event.kind === 'text').map((event) => event.text).join(''), 'Feeding time?')
    assert.equal(reader.done, true)
  }
})

test('a last line with no line break is still read', () => {
  const reader = new SpokenStreamReader()
  assert.deepEqual(reader.push(textEvent('Hi').trimEnd()), [])
  assert.deepEqual(reader.finish(), [{ kind: 'text', text: 'Hi' }])
})

test('an error inside the stream is reported, in plain words', () => {
  const reader = new SpokenStreamReader()
  const events = reader.push(`data: ${JSON.stringify({ error: { message: 'The server had an error.', type: 'server_error' } })}\n\n`)
  assert.equal(events.length, 1)
  assert.equal(events[0].kind, 'error')
  assert.match(events[0].message, /failed at OpenAI: The server had an error\./)
})

test('lines that are not events, and broken JSON, are skipped', () => {
  const reader = new SpokenStreamReader()
  assert.deepEqual(reader.push(': keep-alive\n\nevent: ping\ndata: {not json\n\ndata: null\n\n'), [])
  assert.equal(reader.done, false)
})

test('resampling keeps a steady level steady and makes the right amount of sound', () => {
  const resampler = new StreamResampler(24000, 48000)
  const output = resampler.push(new Float32Array(2400).fill(0.25))
  // Twice the rate: twice the samples, give or take the join.
  assert.ok(Math.abs(output.length - 4800) <= 2, `made ${output.length}`)
  assert.ok(output.every((value) => Math.abs(value - 0.25) < 1e-6))
})

test('a faster speed makes the sound shorter by that much', () => {
  const resampler = new StreamResampler(24000, 48000, 1.25)
  const output = resampler.push(new Float32Array(24000))
  assert.ok(Math.abs(output.length - 48000 / 1.25) <= 2, `made ${output.length}`)
})

test('resampling in pieces matches resampling all at once', () => {
  const input = Float32Array.from({ length: 5000 }, (_, index) => Math.sin(index / 13) * 0.6 + Math.sin(index / 3.1) * 0.2)
  for (const [toRate, speed] of [
    [48000, 1],
    [44100, 1.1],
    [48000, 1.32],
    [16000, 0.8],
  ]) {
    const whole = new StreamResampler(24000, toRate, speed).push(input)
    for (const size of [1, 37, 480, 1201]) {
      const resampler = new StreamResampler(24000, toRate, speed)
      const pieces = []
      for (let at = 0; at < input.length; at += size) pieces.push(resampler.push(input.subarray(at, at + size)))
      const joined = joinSamples(pieces)
      assert.equal(joined.length, whole.length, `${toRate} Hz x${speed}, pieces of ${size}`)
      for (let index = 0; index < whole.length; index += 1) {
        assert.ok(Math.abs(joined[index] - whole[index]) < 1e-5, `${toRate} Hz x${speed}, pieces of ${size}, sample ${index}`)
      }
    }
  }
})

test('an empty piece changes nothing', () => {
  const resampler = new StreamResampler(24000, 48000)
  assert.equal(resampler.push(new Float32Array(0)).length, 0)
  assert.equal(joinSamples([]).length, 0)
})
