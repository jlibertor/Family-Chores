// Talking fish lab: finding speech in an open microphone.
//
// Hands-free mode has no Talk button, so something has to decide where a
// sentence starts and stops. This follows the loudness of short frames
// against a slowly learned room level. Pure: it is handed one loudness
// number at a time and says when speech began, ended or turned out to be
// nothing.

export type VadConfig = {
  /** Length of one frame of loudness. */
  frameMs: number
  /** This much continuous sound starts an utterance. */
  startMs: number
  /** This much quiet ends one. */
  endMs: number
  /** Audio kept from before the start, so the first syllable is not clipped. */
  preRollMs: number
  /** Less sound than this in total is a knock or a cough, not speech. */
  minSpeechMs: number
  /** An utterance is cut off here however long the talking goes on. */
  maxMs: number
  /** Speech has to be this many times louder than the room. */
  ratio: number
  /** ...and at least this loud outright (RMS, 0..1). */
  minLevel: number
  /** The room level is the quietest moment of the last `floorBlocks` stretches of `floorBlockMs`. */
  floorBlockMs: number
  floorBlocks: number
  /**
   * Speech rises and falls between syllables; a fan or a dishwasher does
   * not. An utterance whose loud moments are not at least this many times
   * its quiet ones is steady noise and is dropped.
   */
  minSwing: number
}

export const defaultVadConfig: VadConfig = {
  frameMs: 20,
  startMs: 120,
  endMs: 700,
  preRollMs: 300,
  minSpeechMs: 350,
  maxMs: 15_000,
  ratio: 3,
  minLevel: 0.008,
  floorBlockMs: 500,
  floorBlocks: 6,
  minSwing: 2.5,
}

export type VadState = {
  /** The learned room level (RMS): the quietest moment of the last few seconds. */
  floor: number
  /** The quietest moment of each recent stretch, oldest first. */
  blocks: number[]
  blockMin: number
  blockMs: number
  speaking: boolean
  /** Continuous sound so far, while waiting for a start. */
  loudMs: number
  /** Continuous quiet so far, while speaking. */
  quietMs: number
  /** Sound heard inside the current utterance. */
  voicedMs: number
  /** Length of the current utterance. */
  lengthMs: number
}

export const initialVad = (): VadState => ({
  floor: 0,
  blocks: [],
  blockMin: Number.POSITIVE_INFINITY,
  blockMs: 0,
  speaking: false,
  loudMs: 0,
  quietMs: 0,
  voicedMs: 0,
  lengthMs: 0,
})

export const speechThreshold = (state: VadState, config: VadConfig = defaultVadConfig) =>
  Math.max(config.minLevel, state.floor * config.ratio)

export type VadEvent = 'start' | 'end' | 'cancel' | null

/**
 * The room level. Speech has gaps between words that fall back to the room,
 * so the quietest moment of the last few seconds is the room even in the
 * middle of a sentence. A steady noise has no gaps, so within those few
 * seconds it becomes the room, and stops counting as speech.
 */
function trackFloor(state: VadState, level: number, config: VadConfig): Pick<VadState, 'floor' | 'blocks' | 'blockMin' | 'blockMs'> {
  let blocks = state.blocks
  let blockMin = Math.min(state.blockMin, level)
  let blockMs = state.blockMs + config.frameMs
  const floor = Math.min(blockMin, ...blocks)
  if (blockMs >= config.floorBlockMs) {
    blocks = [...blocks, blockMin].slice(-config.floorBlocks)
    blockMin = Number.POSITIVE_INFINITY
    blockMs = 0
  }
  return { floor, blocks, blockMin, blockMs }
}

/**
 * One frame. `start` means an utterance began `startMs` ago; `end` means it
 * is over and worth a look; `cancel` means it was too slight to be speech.
 */
export function stepVad(state: VadState, level: number, config: VadConfig = defaultVadConfig): { state: VadState; event: VadEvent } {
  const next: VadState = { ...state, ...trackFloor(state, level, config) }
  const threshold = speechThreshold(next, config)

  if (!next.speaking) {
    next.loudMs = level > threshold ? next.loudMs + config.frameMs : 0
    if (next.loudMs >= config.startMs) {
      next.speaking = true
      next.quietMs = 0
      next.voicedMs = next.loudMs
      next.lengthMs = next.loudMs
      next.loudMs = 0
      return { state: next, event: 'start' }
    }
    return { state: next, event: null }
  }

  next.lengthMs += config.frameMs
  // A little slack on the way down, so the quiet ends of words do not count as silence.
  if (level > threshold * 0.6) {
    next.quietMs = 0
    next.voicedMs += config.frameMs
  } else {
    next.quietMs += config.frameMs
  }

  if (next.quietMs >= config.endMs || next.lengthMs >= config.maxMs) {
    const event: VadEvent = next.voicedMs >= config.minSpeechMs ? 'end' : 'cancel'
    return { state: resetVad(next), event }
  }
  return { state: next, event: null }
}

/** Forgets any utterance in progress but keeps what was learned about the room. */
export const resetVad = (state: VadState): VadState => ({
  ...initialVad(),
  floor: state.floor,
  blocks: state.blocks,
  blockMin: state.blockMin,
  blockMs: state.blockMs,
})

/** How many times louder an utterance's loud moments are than its quiet ones. */
export function levelSwing(levels: readonly number[]): number {
  if (levels.length === 0) return 0
  const sorted = [...levels].sort((a, b) => a - b)
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.round(share * (sorted.length - 1)))]
  return at(0.9) / Math.max(at(0.1), 1e-6)
}

/**
 * Collects the samples of each utterance from a stream of audio blocks,
 * driven by the detector above. Keeps a short tail of recent audio so the
 * start of a sentence is not lost. Still pure: it does no audio work itself.
 */
export class UtteranceCollector {
  private state = initialVad()
  private recent: Float32Array[] = []
  private recentSamples = 0
  private current: Float32Array[] | null = null
  private currentLevels: number[] = []
  private startedAtMs = 0
  private clockMs = 0
  private readonly config: VadConfig
  private readonly sampleRate: number

  constructor(sampleRate: number, config: VadConfig = defaultVadConfig) {
    this.sampleRate = sampleRate
    this.config = config
  }

  get speaking(): boolean {
    return this.state.speaking
  }

  /** The room level and the level speech must reach, for the page's readout. */
  get levels(): { floor: number; threshold: number } {
    return { floor: this.state.floor, threshold: speechThreshold(this.state, this.config) }
  }

  /** Drops any utterance in progress, for while a fish is talking. */
  pause(): void {
    this.state = resetVad(this.state)
    this.current = null
    this.currentLevels = []
    this.recent = []
    this.recentSamples = 0
  }

  /**
   * Feeds one frame of samples (frameMs long). Returns a finished utterance,
   * with how long ago in milliseconds it started and ended, or null.
   */
  push(frame: Float32Array): { samples: Float32Array; startedMsAgo: number; endedMsAgo: number } | null {
    let sum = 0
    for (let index = 0; index < frame.length; index += 1) sum += frame[index] * frame[index]
    const level = frame.length > 0 ? Math.sqrt(sum / frame.length) : 0
    this.clockMs += this.config.frameMs

    const before = this.state
    const { state, event } = stepVad(before, level, this.config)
    this.state = state

    if (this.current) {
      this.current.push(frame)
      this.currentLevels.push(level)
    } else {
      this.recent.push(frame)
      this.recentSamples += frame.length
      const keep = Math.ceil(((this.config.preRollMs + this.config.startMs) / 1000) * this.sampleRate)
      while (this.recent.length > 1 && this.recentSamples - this.recent[0].length >= keep) {
        this.recentSamples -= this.recent[0].length
        this.recent.shift()
      }
    }

    if (event === 'start') {
      this.current = this.recent
      this.currentLevels = []
      this.recent = []
      this.recentSamples = 0
      this.startedAtMs = this.clockMs - this.config.startMs
      return null
    }
    if (event === 'cancel') {
      this.current = null
      return null
    }
    if (event === 'end' && this.current) {
      const frames = this.current
      this.current = null
      // Cut off for length while still talking: there is no closing silence to trim.
      const cutShort = before.quietMs + this.config.frameMs < this.config.endMs
      // Otherwise leave a short tail of the closing silence, not all of it.
      const tailFrames = cutShort ? 0 : Math.max(0, Math.round((this.config.endMs - 200) / this.config.frameMs))
      const kept = frames.slice(0, Math.max(1, frames.length - tailFrames))
      // Loudness with no rise and fall is a machine, not a voice.
      const closing = cutShort ? 0 : Math.round(this.config.endMs / this.config.frameMs)
      const spoken = this.currentLevels.slice(0, Math.max(1, this.currentLevels.length - closing))
      this.currentLevels = []
      if (levelSwing(spoken) < this.config.minSwing) return null
      const samples = new Float32Array(kept.reduce((total, part) => total + part.length, 0))
      let offset = 0
      for (const part of kept) {
        samples.set(part, offset)
        offset += part.length
      }
      return { samples, startedMsAgo: this.clockMs - this.startedAtMs, endedMsAgo: cutShort ? 0 : this.config.endMs }
    }
    return null
  }
}
