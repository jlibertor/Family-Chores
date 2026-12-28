import assert from 'node:assert/strict'
import test from 'node:test'

import {
  heardPassScore,
  heardScore,
  selfTestLine,
  selfTestSteps,
  selfTestVerdict,
  skipWaiting,
  spokenWords,
  updateStep,
} from '../src/components/fishtalk/selfTest.ts'
import {
  bytesToBase64,
  downmixToMono,
  encodeWav,
  matchingGain,
  peakLevel,
  resample,
  rmsLevel,
  speechSampleRate,
  targetRms,
} from '../src/components/fishtalk/wav.ts'

const tone = (hz, seconds, rate, amplitude = 0.5) =>
  Float32Array.from({ length: Math.round(seconds * rate) }, (_, index) => amplitude * Math.sin((2 * Math.PI * hz * index) / rate))

// ------------------------------------------------------------------------ wav

test('a WAV starts with the header the Worker checks for and declares its own size', () => {
  const samples = tone(440, 0.25, speechSampleRate)
  const wav = encodeWav(samples, speechSampleRate)
  const view = new DataView(wav.buffer)
  const text = (offset, length) => String.fromCharCode(...wav.subarray(offset, offset + length))

  assert.equal(wav.length, 44 + samples.length * 2)
  assert.equal(text(0, 4), 'RIFF')
  assert.equal(text(8, 4), 'WAVE')
  assert.equal(text(36, 4), 'data')
  assert.equal(view.getUint32(4, true), wav.length - 8)
  assert.equal(view.getUint16(20, true), 1, 'PCM')
  assert.equal(view.getUint16(22, true), 1, 'mono')
  assert.equal(view.getUint32(24, true), speechSampleRate)
  assert.equal(view.getUint16(34, true), 16, 'bits')
  assert.equal(view.getUint32(40, true), samples.length * 2)
  // The Worker accepts only base64 that begins "UklGR", which is "RIFF".
  assert.ok(bytesToBase64(wav).startsWith('UklGR'))
})

test('samples survive the trip to 16-bit and loud ones are clipped, not wrapped', () => {
  const wav = encodeWav(Float32Array.from([0, 0.5, -0.5, 1, -1, 3, -3]), speechSampleRate)
  const view = new DataView(wav.buffer)
  const read = (index) => view.getInt16(44 + index * 2, true)
  assert.equal(read(0), 0)
  assert.equal(read(1), Math.round(0.5 * 0x7fff))
  assert.equal(read(2), -0x4000)
  assert.equal(read(3), 0x7fff)
  assert.equal(read(4), -0x8000)
  assert.equal(read(5), 0x7fff)
  assert.equal(read(6), -0x8000)
})

test('base64 matches the platform for sizes around the chunk boundary', () => {
  for (const size of [0, 1, 2, 3, 0x7fff, 0x8000, 0x8001, 70_000]) {
    const bytes = Uint8Array.from({ length: size }, (_, index) => (index * 31 + 7) % 256)
    assert.equal(bytesToBase64(bytes), Buffer.from(bytes).toString('base64'), `size ${size}`)
  }
})

test('downmix averages the channels and passes a single channel through', () => {
  const left = Float32Array.from([1, 0, -1, 0.5])
  const right = Float32Array.from([0, 0, 1, 0.5])
  assert.deepEqual([...downmixToMono([left, right])], [0.5, 0, 0, 0.5])
  assert.equal(downmixToMono([left]), left)
  assert.equal(downmixToMono([]).length, 0)
})

test('resampling keeps the length of time and the pitch of a voice-range tone', () => {
  const original = tone(300, 1, 48_000)
  const down = resample(original, 48_000, speechSampleRate)
  assert.equal(down.length, speechSampleRate)

  // Count upward zero crossings: a 300 Hz tone still crosses about 300 times a second.
  let crossings = 0
  for (let index = 1; index < down.length; index += 1) if (down[index - 1] < 0 && down[index] >= 0) crossings += 1
  assert.ok(Math.abs(crossings - 300) <= 2, `crossings ${crossings}`)
  assert.ok(Math.abs(rmsLevel(down) - rmsLevel(original)) < 0.02)

  assert.equal(resample(original, 48_000, 48_000), original)
  assert.equal(resample(tone(300, 0.5, 8000), 8000, speechSampleRate).length, 8000)
  assert.equal(resample(new Float32Array(0), 48_000, speechSampleRate).length, 0)
})

test('two clips of very different loudness come out matched', () => {
  const quiet = tone(220, 0.5, speechSampleRate, 0.03)
  const loud = tone(220, 0.5, speechSampleRate, 0.4)
  const level = (clip) => rmsLevel(clip) * matchingGain(rmsLevel(clip), peakLevel(clip))
  assert.ok(Math.abs(level(quiet) - targetRms) < 0.005)
  assert.ok(Math.abs(level(loud) - targetRms) < 0.005)
})

test('matching never clips a peaky clip, roars up near-silence, or mutes a clip', () => {
  // Mostly quiet with one full-scale spike: the gain is held back by the spike.
  const spiky = new Float32Array(16_000).fill(0.01)
  spiky[100] = 1
  assert.ok(peakLevel(spiky) * matchingGain(rmsLevel(spiky), peakLevel(spiky)) <= 0.98 + 1e-9)

  assert.equal(matchingGain(0, 0), 1, 'silence is left alone')
  assert.ok(matchingGain(0.001, 0.002) <= 6, 'a whisper is not boosted without limit')
  assert.ok(matchingGain(0.9, 1) >= 0.25, 'a very loud clip is turned down, not off')
})

// ------------------------------------------------------------- the cloud check

test('words are compared without case or punctuation', () => {
  assert.deepEqual(spokenWords("Judy, DID you hear that? It's dinner!"), ['judy', 'did', 'you', 'hear', 'that', 'its', 'dinner'])
  assert.deepEqual(spokenWords('  '), [])
})

test('a faithful transcription passes the cloud check and a wrong one fails', () => {
  assert.equal(heardScore(selfTestLine, selfTestLine), 1)
  assert.equal(heardScore(selfTestLine, 'the fish in the kitchen tank would like their dinner now'), 1)
  assert.ok(heardScore(selfTestLine, 'The fish in the kitchen tank would like the dinner now.') >= heardPassScore)

  assert.ok(heardScore(selfTestLine, 'Thank you for watching.') < heardPassScore)
  assert.equal(heardScore(selfTestLine, ''), 0)
  // The right words in the wrong order are not the sentence that was said.
  assert.ok(heardScore(selfTestLine, 'now dinner their like would tank kitchen the in fish the') < heardPassScore)
  // Padding the answer with extra words costs too.
  assert.ok(heardScore('feed the fish', 'feed the fish and then feed the cat and the dog and the bird') < heardPassScore)
})

test('the cloud check reports a failure and skips what depended on it', () => {
  let steps = selfTestSteps()
  assert.equal(selfTestVerdict(steps), 'idle')

  steps = updateStep(steps, 'voice', { state: 'running' })
  assert.equal(selfTestVerdict(steps), 'running')

  steps = updateStep(steps, 'voice', { state: 'passed', ms: 900 })
  steps = skipWaiting(updateStep(steps, 'transcription', { state: 'failed', detail: 'Heard nothing.' }))
  assert.deepEqual(steps.map((step) => step.state), ['passed', 'failed', 'skipped'])
  assert.equal(selfTestVerdict(steps), 'failed')

  const allPassed = selfTestSteps().map((step) => ({ ...step, state: 'passed' }))
  assert.equal(selfTestVerdict(allPassed), 'passed')
})

test('the cloud check line is short, because the cloud voice is billed by the character', () => {
  assert.ok(selfTestLine.length <= 80)
  assert.ok(spokenWords(selfTestLine).length >= 8, 'long enough that a pass is not luck')
})
