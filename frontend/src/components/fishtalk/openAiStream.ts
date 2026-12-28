// Talking fish lab: reading an OpenAI spoken answer while it is still being
// made. The Worker hands OpenAI's event stream to the page untouched; this
// turns it into sound samples, the words said so far and what the answer
// cost. No DOM and no Web Audio here, so it can be tested with plain text.
//
// Shape of the stream, as OpenAI sent it on 2026-12-28 (gpt-audio-1.5 through
// /v1/chat/completions with "stream": true and pcm16 audio):
//
//   data: {"choices":[{"delta":{"audio":{"transcript":"Oh"}}}], ...}
//   data: {"choices":[{"delta":{"audio":{"data":"<base64 samples>"}}}], ...}
//   data: {"usage":null,"obfuscation":"..."}          (padding: nothing to read)
//   data: {"choices":[],"usage":{"prompt_tokens":...}}  (last, with the cost)
//   data: [DONE]

import type { OpenAiVoiceUsage } from './labApi'

/** OpenAI streams raw 16-bit mono samples at this rate. */
export const spokenSampleRate = 24_000

export type SpokenEvent =
  | { kind: 'audio'; samples: Float32Array }
  | { kind: 'text'; text: string }
  | { kind: 'usage'; usage: OpenAiVoiceUsage }
  | { kind: 'error'; message: string }

/**
 * Base64 16-bit little-endian samples as floats. A piece can end half way
 * through a sample: that byte is handed back as `carry` for the next piece.
 */
export function pcm16FromBase64(encoded: string, carry: number | null = null): { samples: Float32Array; carry: number | null } {
  let binary: string
  try {
    binary = atob(encoded)
  } catch {
    return { samples: new Float32Array(0), carry }
  }
  const offset = carry === null ? 0 : 1
  const total = binary.length + offset
  const byteAt = (index: number) => (index < offset ? (carry as number) : binary.charCodeAt(index - offset))
  const samples = new Float32Array(total >> 1)
  for (let index = 0; index < samples.length; index += 1) {
    const value = (byteAt(2 * index + 1) << 8) | byteAt(2 * index)
    samples[index] = (value >= 0x8000 ? value - 0x10000 : value) / 0x8000
  }
  return { samples, carry: total % 2 === 1 ? byteAt(total - 1) : null }
}

const count = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

type RawUsage = {
  prompt_tokens?: unknown
  completion_tokens?: unknown
  prompt_tokens_details?: { audio_tokens?: unknown; text_tokens?: unknown } | null
  completion_tokens_details?: { audio_tokens?: unknown; text_tokens?: unknown } | null
}

/** Splits OpenAI's usage block into the four kinds of token the voice model bills separately. */
export function readSpokenUsage(usage: RawUsage): OpenAiVoiceUsage {
  const audioIn = count(usage.prompt_tokens_details?.audio_tokens)
  const audioOut = count(usage.completion_tokens_details?.audio_tokens)
  const textIn = usage.prompt_tokens_details?.text_tokens
  const textOut = usage.completion_tokens_details?.text_tokens
  return {
    textInTokens: textIn === undefined ? Math.max(0, count(usage.prompt_tokens) - audioIn) : count(textIn),
    textOutTokens: textOut === undefined ? Math.max(0, count(usage.completion_tokens) - audioOut) : count(textOut),
    audioInTokens: audioIn,
    audioOutTokens: audioOut,
  }
}

type RawChunk = {
  choices?: { delta?: { audio?: { data?: unknown; transcript?: unknown } | null } | null }[] | null
  usage?: RawUsage | null
  error?: { message?: unknown } | null
}

/** Reads the event stream from text that arrives in pieces of any size. */
export class SpokenStreamReader {
  private pending = ''
  private carry: number | null = null
  /** True once OpenAI has said the answer is complete. */
  done = false

  /** Takes the next piece of the response and returns whatever it completed, in order. */
  push(text: string): SpokenEvent[] {
    this.pending += text
    const events: SpokenEvent[] = []
    for (;;) {
      const end = this.pending.indexOf('\n')
      if (end < 0) break
      const line = this.pending.slice(0, end)
      this.pending = this.pending.slice(end + 1)
      this.readLine(line, events)
    }
    return events
  }

  /** Call when the response ends: a last line may have arrived without its line break. */
  finish(): SpokenEvent[] {
    const events: SpokenEvent[] = []
    const rest = this.pending
    this.pending = ''
    this.readLine(rest, events)
    return events
  }

  private readLine(raw: string, events: SpokenEvent[]): void {
    const line = raw.trim()
    if (!line.startsWith('data:')) return
    const data = line.slice(5).trim()
    if (data === '[DONE]') {
      this.done = true
      return
    }
    let chunk: RawChunk
    try {
      chunk = JSON.parse(data) as RawChunk
    } catch {
      return
    }
    if (!chunk || typeof chunk !== 'object') return

    if (chunk.error) {
      const message = typeof chunk.error.message === 'string' ? chunk.error.message.slice(0, 240) : ''
      events.push({ kind: 'error', message: message ? `The voice failed at OpenAI: ${message}` : 'The voice failed at OpenAI.' })
      return
    }
    const audio = chunk.choices?.[0]?.delta?.audio
    if (audio && typeof audio.transcript === 'string' && audio.transcript) events.push({ kind: 'text', text: audio.transcript })
    if (audio && typeof audio.data === 'string' && audio.data) {
      const decoded = pcm16FromBase64(audio.data, this.carry)
      this.carry = decoded.carry
      if (decoded.samples.length > 0) events.push({ kind: 'audio', samples: decoded.samples })
    }
    if (chunk.usage && typeof chunk.usage === 'object') events.push({ kind: 'usage', usage: readSpokenUsage(chunk.usage) })
  }
}

/**
 * Changes sample rate and speed across pieces that arrive one at a time, so
 * the joins between them cannot be heard. A speed above 1 is faster and
 * higher, the same as playing a finished clip at that rate.
 */
export class StreamResampler {
  private readonly step: number
  /** Where the next output sample falls, counted in input samples from the start of the next piece. */
  private position = 0
  /** The sample just before the next piece. */
  private last = 0

  constructor(fromRate: number, toRate: number, speed = 1) {
    this.step = (fromRate * speed) / toRate
  }

  push(samples: Float32Array): Float32Array {
    const length = samples.length
    if (length === 0) return new Float32Array(0)
    const output = new Float32Array(Math.max(0, Math.ceil((length - this.position) / this.step) + 1))
    let made = 0
    let position = this.position
    while (position <= length - 1) {
      const before = Math.floor(position)
      const blend = position - before
      const from = before < 0 ? this.last : samples[before]
      const to = before + 1 < length ? samples[before + 1] : from
      output[made] = from + (to - from) * blend
      made += 1
      position += this.step
    }
    this.last = samples[length - 1]
    this.position = position - length
    return output.subarray(0, made)
  }
}

/** Several pieces of sound as one. */
export function joinSamples(pieces: readonly Float32Array[]): Float32Array {
  const joined = new Float32Array(pieces.reduce((total, piece) => total + piece.length, 0))
  let offset = 0
  for (const piece of pieces) {
    joined.set(piece, offset)
    offset += piece.length
  }
  return joined
}
