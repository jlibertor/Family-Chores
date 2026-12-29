// Talking fish lab: making sound. The tablet's own speech (the browser's
// speech synthesis, or Fully Kiosk's when the page runs inside Fully) and the
// cloud voices (MP3 from the Worker, played through Web Audio so two voices
// can be matched for loudness and given a speed). Both cloud voices can be
// played while they arrive: Cloudflare's as MP3, OpenAI's as raw samples
// queued back to back, which is also how an OpenAI voice answers for itself.

import { cloudVoiceRequest, openAiVoicePrefix, type FishVoiceSettings, type VoiceEngine } from './fishVoices.ts'
import type { LabApi, OpenAiVoiceUsage } from './labApi'
import { SpokenStreamReader, StreamResampler, joinSamples, spokenSampleRate, type SpokenEvent } from './openAiStream.ts'
import { downmixToMono, matchingGain, peakLevel, resample, rmsLevel, speechSampleRate } from './wav.ts'

/** The parts of Fully Kiosk's JavaScript interface the lab uses. */
export type FullyBridge = {
  textToSpeech?: (text: string, localeOrVoice?: string) => void
  stopTextToSpeech?: () => void
  getSensorValue?: (type: number) => number
  getFullyVersion?: () => string
  getDeviceModel?: () => string
}

export const fullyBridge = (): FullyBridge | null =>
  (window as unknown as { fully?: FullyBridge }).fully ?? null

export type TabletSpeech = 'browser' | 'fully' | 'none'

export function tabletSpeech(): TabletSpeech {
  if ('speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') return 'browser'
  if (typeof fullyBridge()?.textToSpeech === 'function') return 'fully'
  return 'none'
}

type Clip = { buffer: AudioBuffer; gain: number }

/** Which cloud voice to ask for. `style` is the written direction an OpenAI voice takes. */
export type CloudVoiceAsk = { voice: string; style: string }

const isOpenAiVoice = (voice: string) => voice.startsWith(openAiVoicePrefix)

const clipKey = (ask: CloudVoiceAsk, text: string) => `${ask.voice}|${isOpenAiVoice(ask.voice) ? ask.style : ''}|${text}`

const quoted = (text: string) => `"${text.length > 60 ? `${text.slice(0, 57)}…` : text}"`

function bytesFromBase64(encoded: string): ArrayBuffer {
  const binary = atob(encoded)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes.buffer
}

/** What one freshly fetched clip cost: Cloudflare bills characters, OpenAI bills tokens. */
type ClipCost = { billedChars: number; openAi: OpenAiVoiceUsage | null; spoken: string | null }

const noCost: ClipCost = { billedChars: 0, openAi: null, spoken: null }

/**
 * Loudness for an OpenAI voice not heard yet this session. Its clips came back
 * at about -27 dBFS (measured 2026-12-28), well under the lab's -20 target.
 * After the first line the voice's own measured gain is used.
 */
const firstStreamGain = 2

/** How far ahead of now the first piece of a streamed line is scheduled. */
const streamLeadSeconds = 0.06

/** A fraction of a second of silence, played from a tap so later replies are allowed to start on their own. */
const silentWav =
  'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YSADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=='

/** True where an MP3 can be played while it is still downloading. */
export const canStreamVoice = (): boolean =>
  typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/mpeg')

function joinBytes(chunks: readonly Uint8Array[]): ArrayBuffer {
  const joined = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0))
  let offset = 0
  for (const chunk of chunks) {
    joined.set(chunk, offset)
    offset += chunk.length
  }
  return joined.buffer
}

/** The cloud calls the player makes. The lab's client and the talking tank's both provide them. */
export type VoiceApi = Pick<LabApi, 'speak' | 'speakStream' | 'speakOpenAi' | 'speakOpenAiStream'>

export type SpeakOutcome = {
  engine: VoiceEngine
  /** Characters sent to the Cloudflare voice for this line; 0 for any other voice or a replay from the cache. */
  billedChars: number
  /** What a fresh OpenAI clip used; null for any other voice or a replay from the cache. */
  openAi: OpenAiVoiceUsage | null
  /** The words an OpenAI voice actually said, when it was just asked. It can stray from the line. */
  spoken: string | null
  /** Milliseconds from asking to the sound starting. */
  startMs: number
  /** False when the line was cut off by Stop or by another line. */
  finished: boolean
}

export class VoicePlayer {
  private context: AudioContext | null = null
  private clips = new Map<string, Clip>()
  private source: AudioBufferSourceNode | null = null
  private element: HTMLAudioElement | null = null
  private elementBusy = false
  private stopCurrent: (() => void) | null = null
  private generation = 0
  /** The loudness-matching gain of each OpenAI voice's last finished line. */
  private streamGains = new Map<string, number>()
  private readonly api: VoiceApi
  private readonly onSpeaking: (speaking: boolean) => void
  private readonly onSent: (what: string | null) => void

  constructor(api: VoiceApi, onSpeaking: (speaking: boolean) => void, onSent: (what: string | null) => void) {
    this.api = api
    this.onSpeaking = onSpeaking
    this.onSent = onSent
  }

  /** Call from a tap: browsers only let audio start after one. */
  async audio(): Promise<AudioContext> {
    if (!this.context) this.context = new AudioContext()
    if (this.context.state === 'suspended') await this.context.resume()
    return this.context
  }

  /**
   * Call from a tap before a reply is due. Browsers and kiosk apps only let
   * sound start by itself on a player the person has already started once.
   */
  prime(): void {
    void this.audio().catch(() => {})
    if (this.elementBusy) return
    if (!this.element) this.element = new Audio()
    const element = this.element
    element.src = silentWav
    void element.play().catch(() => {})
  }

  private async keepClip(key: string, bytes: ArrayBuffer): Promise<Clip> {
    const context = await this.audio()
    return this.keepBuffer(key, await context.decodeAudioData(bytes))
  }

  private keepBuffer(key: string, buffer: AudioBuffer): Clip {
    const mono = downmixToMono(Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index)))
    const clip = { buffer, gain: matchingGain(rmsLevel(mono), peakLevel(mono)) }
    this.clips.set(key, clip)
    // A long session should not hold every line ever spoken.
    if (this.clips.size > 80) this.clips.delete(this.clips.keys().next().value as string)
    return clip
  }

  /**
   * Plays an OpenAI event stream while it arrives. The samples are brought to
   * the speaker's rate (and the voice's speed) piece by piece and queued back
   * to back, so the first word is heard as soon as it exists. `keepAs` keeps
   * the finished line for replays.
   */
  private async playSpoken(
    open: (signal: AbortSignal) => Promise<Response>,
    ask: { voice: string; rate: number; volume: number },
    started: () => void,
    options: { what: string; signal?: AbortSignal; onText?: (soFar: string) => void; keepAs?: string },
  ): Promise<{ finished: boolean; spoken: string; usage: OpenAiVoiceUsage | null }> {
    const abort = new AbortController()
    const sources = new Set<AudioBufferSourceNode>()
    const heard: Float32Array[] = []
    let spoken = ''
    let usage: OpenAiVoiceUsage | null = null
    let cut = false
    let begun = false
    let allQueued = false
    let startTimer: number | null = null
    let settle: (finished: boolean) => void = () => {}
    const ended = new Promise<boolean>((resolve) => {
      settle = resolve
    })
    const silence = () => {
      if (startTimer !== null) window.clearTimeout(startTimer)
      startTimer = null
      for (const source of sources) {
        source.onended = null
        try {
          source.stop()
        } catch {
          // Not started yet, or already over.
        }
      }
      sources.clear()
    }
    const stopNow = () => {
      cut = true
      abort.abort()
      silence()
      settle(false)
    }
    this.stopCurrent = stopNow
    options.signal?.addEventListener('abort', stopNow, { once: true })
    const result = () => ({ finished: false, spoken: spoken.trim(), usage })

    this.onSent(options.what)
    try {
      const context = await this.audio()
      if (cut) return result()
      const gain = context.createGain()
      gain.gain.value = (this.streamGains.get(ask.voice) ?? firstStreamGain) * ask.volume
      gain.connect(context.destination)
      const resampler = new StreamResampler(spokenSampleRate, context.sampleRate, ask.rate)
      // Counted in whole frames from `base`, so each piece starts exactly where the last one stopped.
      let base = 0
      let queuedFrames = 0

      const queue = (samples: Float32Array) => {
        heard.push(samples)
        const shaped = resampler.push(samples)
        if (shaped.length === 0 || cut) return
        const buffer = context.createBuffer(1, shaped.length, context.sampleRate)
        buffer.getChannelData(0).set(shaped)
        const source = context.createBufferSource()
        source.buffer = buffer
        source.connect(gain)
        let at = base + queuedFrames / context.sampleRate
        if (at < context.currentTime + 0.005) {
          // The first piece, or the sound ran dry while more was on its way: start a moment from now.
          base = Math.ceil((context.currentTime + streamLeadSeconds) * context.sampleRate) / context.sampleRate
          queuedFrames = 0
          at = base
        }
        source.start(at)
        queuedFrames += shaped.length
        sources.add(source)
        source.onended = () => {
          sources.delete(source)
          if (allQueued && sources.size === 0) settle(true)
        }
        if (!begun) {
          begun = true
          startTimer = window.setTimeout(() => {
            startTimer = null
            if (!cut) started()
          }, Math.max(0, (at - context.currentTime) * 1000))
        }
      }
      const take = (events: SpokenEvent[]) => {
        for (const event of events) {
          if (event.kind === 'audio') queue(event.samples)
          else if (event.kind === 'usage') usage = event.usage
          else if (event.kind === 'error') throw new Error(event.message)
          else {
            spoken += event.text
            options.onText?.(spoken)
          }
        }
      }

      const response = await open(abort.signal)
      const body = response.body?.getReader()
      if (!body) throw new Error('The voice came back empty.')
      const reader = new SpokenStreamReader()
      const decoder = new TextDecoder()
      for (;;) {
        const { value, done } = await body.read()
        if (done) break
        take(reader.push(decoder.decode(value, { stream: true })))
      }
      take(reader.finish())
      this.onSent(null)
      if (cut) return result()
      if (!begun) throw new Error('The voice came back empty.')

      allQueued = true
      if (sources.size === 0) settle(true)
      const finished = await ended
      gain.disconnect()
      if (!finished) return result()

      // The whole line is here now: learn how loud this voice is, and keep the line if it may be said again.
      const all = joinSamples(heard)
      this.streamGains.set(ask.voice, matchingGain(rmsLevel(all), peakLevel(all)))
      if (options.keepAs && all.length > 0) {
        const buffer = context.createBuffer(1, all.length, spokenSampleRate)
        buffer.getChannelData(0).set(all)
        this.keepBuffer(options.keepAs, buffer)
      }
      return { finished: true, spoken: spoken.trim(), usage }
    } catch (error) {
      if (cut) return result()
      silence()
      throw error
    } finally {
      this.onSent(null)
      options.signal?.removeEventListener('abort', stopNow)
      if (startTimer !== null) window.clearTimeout(startTimer)
    }
  }

  /** The cloud clip for a line, fetched once and loudness-matched. */
  private async clip(text: string, ask: CloudVoiceAsk, signal?: AbortSignal): Promise<{ clip: Clip } & ClipCost> {
    const key = clipKey(ask, text)
    const cached = this.clips.get(key)
    if (cached) return { clip: cached, ...noCost }

    if (isOpenAiVoice(ask.voice)) {
      this.onSent(`${quoted(text)} to the OpenAI voice`)
      try {
        const speech = await this.api.speakOpenAi(text, ask.voice, ask.style, signal)
        const clip = await this.keepClip(key, bytesFromBase64(speech.audio))
        return { clip, billedChars: 0, openAi: speech.usage, spoken: speech.spoken }
      } finally {
        this.onSent(null)
      }
    }

    this.onSent(`${quoted(text)} to the cloud voice`)
    let bytes: ArrayBuffer
    try {
      bytes = await this.api.speak(text, ask.voice, signal)
    } finally {
      this.onSent(null)
    }
    return { clip: await this.keepClip(key, bytes), billedChars: text.length, openAi: null, spoken: null }
  }

  /**
   * Plays the cloud voice while it is still arriving. The voice is generated
   * at about the speed it is spoken, so waiting for the whole clip would add
   * its full length to the delay before the first word. Resolves `null` when
   * this browser will not start the sound, so the caller can fall back.
   */
  private async streamClip(
    text: string,
    voice: string,
    rate: number,
    volume: number,
    started: () => void,
    signal?: AbortSignal,
  ): Promise<{ finished: boolean } | null> {
    if (!canStreamVoice() || this.elementBusy) return null
    if (!this.element) this.element = new Audio()
    const element = this.element
    const key = clipKey({ voice, style: '' }, text)
    const abort = new AbortController()
    const onOuterAbort = () => abort.abort()
    signal?.addEventListener('abort', onOuterAbort, { once: true })

    this.elementBusy = true
    this.onSent(`${quoted(text)} to the cloud voice`)
    const mediaSource = new MediaSource()
    const url = URL.createObjectURL(mediaSource)
    const chunks: Uint8Array[] = []
    let cut = false
    let refused = false
    let settle: (finished: boolean) => void = () => {}
    const ended = new Promise<boolean>((resolve) => {
      settle = resolve
    })

    this.stopCurrent = () => {
      cut = true
      abort.abort()
      element.pause()
      settle(false)
    }

    try {
      const response = await this.api.speakStream(text, voice, abort.signal)
      const reader = response.body?.getReader()
      if (!reader) throw new Error('The voice came back empty.')

      element.src = url
      element.playbackRate = rate
      // Speed and pitch move together, the same as the loudness-matched clips.
      element.preservesPitch = false
      element.volume = volume
      element.onplaying = () => {
        element.onplaying = null
        started()
      }
      element.onended = () => settle(true)
      element.onerror = () => settle(false)

      if (mediaSource.readyState !== 'open') {
        await new Promise<void>((resolve) => mediaSource.addEventListener('sourceopen', () => resolve(), { once: true }))
      }
      const buffer = mediaSource.addSourceBuffer('audio/mpeg')
      const append = (bytes: Uint8Array) =>
        new Promise<void>((resolve, reject) => {
          buffer.addEventListener('updateend', () => resolve(), { once: true })
          buffer.addEventListener('error', () => reject(new Error('The voice could not be played.')), { once: true })
          buffer.appendBuffer(bytes as BufferSource)
        })

      let asked = false
      const pump = (async () => {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) break
          chunks.push(value)
          await append(value)
          if (!asked) {
            asked = true
            element.play().catch((error: unknown) => {
              if (cut) return
              // The browser wants a tap first: hand back to the caller.
              refused = error instanceof DOMException && error.name === 'NotAllowedError'
              settle(false)
            })
          }
        }
        if (mediaSource.readyState === 'open') mediaSource.endOfStream()
      })()
      pump.catch(() => settle(false))

      const finished = await ended
      this.onSent(null)
      if (cut) return { finished: false }

      // Keep the whole clip for replays, whether or not it could be played now.
      await pump.catch(() => {})
      if (chunks.length > 0) await this.keepClip(key, joinBytes(chunks)).catch(() => {})
      return refused ? null : { finished }
    } catch (error) {
      if (cut) return { finished: false }
      throw error
    } finally {
      this.onSent(null)
      signal?.removeEventListener('abort', onOuterAbort)
      element.onplaying = null
      element.onended = null
      element.onerror = null
      element.removeAttribute('src')
      element.load()
      URL.revokeObjectURL(url)
      this.elementBusy = false
    }
  }

  /** A cloud voice saying a line, as 16 kHz mono samples: what the cloud check feeds to transcription. */
  async cloudSamples(
    text: string,
    ask: CloudVoiceAsk,
    signal?: AbortSignal,
  ): Promise<{ samples: Float32Array; billedChars: number; openAi: OpenAiVoiceUsage | null; spoken: string | null }> {
    const { clip, ...cost } = await this.clip(text, ask, signal)
    const mono = downmixToMono(
      Array.from({ length: clip.buffer.numberOfChannels }, (_, index) => clip.buffer.getChannelData(index)),
    )
    return { samples: resample(mono, clip.buffer.sampleRate, speechSampleRate), ...cost }
  }

  /** Speaks a line and resolves when it ends (or is cut off). `onStart` fires as the sound begins. */
  async speak(
    text: string,
    settings: FishVoiceSettings,
    options: { engine?: VoiceEngine; onStart?: () => void; signal?: AbortSignal; stream?: boolean } = {},
  ): Promise<SpeakOutcome> {
    this.stop()
    const turn = (this.generation += 1)
    const engine = options.engine ?? settings.engine
    const asked = performance.now()
    let startMs = 0
    const started = () => {
      startMs = performance.now() - asked
      this.onSpeaking(true)
      options.onStart?.()
    }

    try {
      if (engine !== 'tablet') {
        const ask = cloudVoiceRequest(settings, engine)
        const key = clipKey(ask, text)
        // A Cloudflare line not heard before, where the delay matters: play it as it arrives.
        if (engine === 'cloud' && options.stream && !this.clips.has(key)) {
          const streamedCost = { billedChars: text.length, openAi: null, spoken: null }
          const streamed = await this.streamClip(text, ask.voice, ask.rate, ask.volume, started, options.signal)
          if (streamed) return { engine, ...streamedCost, startMs, finished: streamed.finished }
          if (turn !== this.generation) return { engine, ...streamedCost, startMs: 0, finished: false }
          // Not allowed to start by itself here: the clip is already kept, so play it the other way.
          const kept = this.clips.get(key)
          if (kept) {
            const finished = await this.playClip(kept, ask.rate, ask.volume, started)
            return { engine, ...streamedCost, startMs, finished }
          }
        }
        // The same for an OpenAI line: it is made faster than it is spoken, so it can start almost at once.
        if (engine === 'openai' && options.stream && !this.clips.has(key)) {
          const streamed = await this.playSpoken(
            (signal) => this.api.speakOpenAiStream(text, ask.voice, ask.style, signal),
            ask,
            started,
            { what: `${quoted(text)} to the OpenAI voice`, signal: options.signal, keepAs: key },
          )
          return { engine, billedChars: 0, openAi: streamed.usage, spoken: streamed.spoken || null, startMs, finished: streamed.finished }
        }
        const { clip, ...cost } = await this.clip(text, ask, options.signal)
        if (turn !== this.generation) return { engine, ...cost, startMs: 0, finished: false }
        const finished = await this.playClip(clip, ask.rate, ask.volume, started)
        return { engine, ...cost, startMs, finished }
      }
      const finished = await this.speakOnTablet(text, settings, started)
      return { engine, ...noCost, startMs, finished }
    } finally {
      if (turn === this.generation) this.onSpeaking(false)
    }
  }

  /**
   * An OpenAI voice answering for itself. `open` starts the streamed reply;
   * `onText` gets the words said so far, and the outcome's `spoken` is the
   * whole reply. Resolves when the fish stops talking (or is cut off).
   */
  async answer(
    open: (signal: AbortSignal) => Promise<Response>,
    settings: FishVoiceSettings,
    options: { onStart?: () => void; onText?: (soFar: string) => void; signal?: AbortSignal } = {},
  ): Promise<SpeakOutcome> {
    this.stop()
    const turn = (this.generation += 1)
    const asked = performance.now()
    let startMs = 0
    const started = () => {
      startMs = performance.now() - asked
      this.onSpeaking(true)
      options.onStart?.()
    }
    try {
      const streamed = await this.playSpoken(open, cloudVoiceRequest(settings, 'openai'), started, {
        what: 'what was said to the OpenAI voice',
        signal: options.signal,
        onText: options.onText,
      })
      return { engine: 'openai', billedChars: 0, openAi: streamed.usage, spoken: streamed.spoken || null, startMs, finished: streamed.finished }
    } finally {
      if (turn === this.generation) this.onSpeaking(false)
    }
  }

  /**
   * Plays a recorded line the page serves (an MP3) through the same sound
   * system as the live voices, brought to the same loudness. `onStart` fires
   * as the sound begins. It throws when the file cannot be had or sound has
   * not started on this page, so the caller can answer another way instead
   * of standing there silent.
   */
  async playRecording(url: string, volume: number, options: { onStart?: () => void; signal?: AbortSignal } = {}): Promise<{ finished: boolean }> {
    this.stop()
    const turn = (this.generation += 1)
    try {
      // Not `audio()`: on a page that may not make sound yet, that waits for a touch that may never come.
      const context = this.context ?? (this.context = new AudioContext())
      if (context.state !== 'running') {
        void context.resume().catch(() => {})
        throw new Error('Sound has not started on this page yet.')
      }
      const key = `file|${url}`
      let clip = this.clips.get(key)
      if (!clip) {
        const response = await fetch(url, { signal: options.signal })
        if (!response.ok) throw new Error(`The recording could not be fetched (${response.status}).`)
        clip = this.keepBuffer(key, await context.decodeAudioData(await response.arrayBuffer()))
      }
      if (turn !== this.generation || options.signal?.aborted) return { finished: false }
      const cutOff = () => {
        if (turn === this.generation) this.stop()
      }
      options.signal?.addEventListener('abort', cutOff, { once: true })
      try {
        const finished = await this.playClip(clip, 1, volume, () => {
          this.onSpeaking(true)
          options.onStart?.()
        })
        return { finished }
      } finally {
        options.signal?.removeEventListener('abort', cutOff)
      }
    } finally {
      if (turn === this.generation) this.onSpeaking(false)
    }
  }

  private async playClip(clip: Clip, rate: number, volume: number, started: () => void): Promise<boolean> {
    const context = await this.audio()
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = clip.buffer
    source.playbackRate.value = rate
    gain.gain.value = clip.gain * volume
    source.connect(gain).connect(context.destination)

    return new Promise<boolean>((resolve) => {
      let cut = false
      source.onended = () => {
        if (this.source === source) this.source = null
        resolve(!cut)
      }
      this.source = source
      this.stopCurrent = () => {
        cut = true
        try {
          source.stop()
        } catch {
          // Already stopped.
        }
      }
      source.start()
      started()
    })
  }

  private speakOnTablet(text: string, settings: FishVoiceSettings, started: () => void): Promise<boolean> {
    const kind = tabletSpeech()
    if (kind === 'browser') {
      return new Promise<boolean>((resolve, reject) => {
        const utterance = new SpeechSynthesisUtterance(text)
        const voice = window.speechSynthesis.getVoices().find((candidate) => candidate.voiceURI === settings.tablet.voiceURI)
        if (voice) utterance.voice = voice
        utterance.rate = settings.tablet.rate
        utterance.pitch = settings.tablet.pitch
        utterance.volume = settings.tablet.volume
        let cut = false
        utterance.onstart = started
        utterance.onend = () => resolve(!cut)
        utterance.onerror = (event) => {
          if (event.error === 'canceled' || event.error === 'interrupted') resolve(false)
          else reject(new Error(`The tablet voice failed (${event.error}).`))
        }
        this.stopCurrent = () => {
          cut = true
          window.speechSynthesis.cancel()
        }
        window.speechSynthesis.speak(utterance)
      })
    }

    if (kind === 'fully') {
      // Fully's speech has no events, so the end is estimated from the length.
      return new Promise<boolean>((resolve) => {
        const bridge = fullyBridge()
        bridge?.textToSpeech?.(text)
        started()
        const timer = window.setTimeout(() => resolve(true), Math.max(900, (text.length * 70) / settings.tablet.rate))
        this.stopCurrent = () => {
          window.clearTimeout(timer)
          bridge?.stopTextToSpeech?.()
          resolve(false)
        }
      })
    }

    return Promise.reject(new Error('This browser has no built-in voice. Use the cloud voice.'))
  }

  /** A short tone, to check the speaker without any speech. */
  async testTone(): Promise<void> {
    const context = await this.audio()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = 523.25
    gain.gain.setValueAtTime(0.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.2, context.currentTime + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.6)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.65)
  }

  stop(): void {
    this.generation += 1
    const stop = this.stopCurrent
    this.stopCurrent = null
    stop?.()
    this.onSpeaking(false)
  }

  /** Whether replies can start before the whole clip has arrived. */
  streams(): boolean {
    return canStreamVoice()
  }

  /** Stops everything and lets go of the audio hardware. */
  dispose(): void {
    this.stop()
    this.clips.clear()
    this.element?.removeAttribute('src')
    this.element = null
    void this.context?.close().catch(() => {})
    this.context = null
  }
}
