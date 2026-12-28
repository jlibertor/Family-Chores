// The rave's soundtrack, synthesised on the shared tank AudioContext: a
// four-on-the-floor kick, offbeat hats, claps on two and four, a filtered saw
// bass riff, stabs in the back half, a riser while the lights drop, and a fade
// at the end. Everything is scheduled on the audio clock up front, so it stays
// locked to the beat no matter what the main thread is doing.
//
// Kept deliberately modest in level: it is a kitchen kiosk, not a warehouse.

import { raveBpm, raveDurationMs } from './discoRave.ts'
import { tankAudioContext } from './hatchSounds.ts'

const beatSec = 60 / raveBpm
const barSec = beatSec * 4
const masterLevel = 0.32

let noiseBuffer: AudioBuffer | null = null
function noise(ctx: AudioContext) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer
  const seconds = 1.5
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  noiseBuffer = buffer
  return buffer
}

function env(gain: GainNode, at: number, peak: number, attack: number, decay: number) {
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
}

function kick(ctx: AudioContext, out: AudioNode, at: number) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(165, at)
  osc.frequency.exponentialRampToValueAtTime(42, at + 0.11)
  env(gain, at, 1.0, 0.004, 0.33)
  osc.connect(gain).connect(out)
  osc.start(at)
  osc.stop(at + 0.4)
}

function hat(ctx: AudioContext, out: AudioNode, at: number, open = false) {
  const src = ctx.createBufferSource()
  src.buffer = noise(ctx)
  const filter = ctx.createBiquadFilter()
  filter.type = 'highpass'
  filter.frequency.value = 7_500
  const gain = ctx.createGain()
  env(gain, at, open ? 0.22 : 0.16, 0.002, open ? 0.16 : 0.045)
  src.connect(filter).connect(gain).connect(out)
  src.start(at)
  src.stop(at + 0.25)
}

function clap(ctx: AudioContext, out: AudioNode, at: number) {
  const src = ctx.createBufferSource()
  src.buffer = noise(ctx)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 1_600
  filter.Q.value = 0.9
  const gain = ctx.createGain()
  env(gain, at, 0.28, 0.003, 0.13)
  src.connect(filter).connect(gain).connect(out)
  src.start(at)
  src.stop(at + 0.2)
}

function bassNote(ctx: AudioContext, out: AudioNode, at: number, hz: number, length: number) {
  const osc = ctx.createOscillator()
  osc.type = 'sawtooth'
  osc.frequency.value = hz
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 6
  filter.frequency.setValueAtTime(1_900, at)
  filter.frequency.exponentialRampToValueAtTime(260, at + length * 0.9)
  const gain = ctx.createGain()
  env(gain, at, 0.24, 0.006, length * 0.95)
  osc.connect(filter).connect(gain).connect(out)
  osc.start(at)
  osc.stop(at + length + 0.05)
}

function stab(ctx: AudioContext, out: AudioNode, at: number, chord: number[]) {
  for (const hz of chord) {
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.value = hz
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(3_200, at)
    filter.frequency.exponentialRampToValueAtTime(600, at + 0.22)
    const gain = ctx.createGain()
    env(gain, at, 0.05, 0.004, 0.24)
    osc.connect(filter).connect(gain).connect(out)
    osc.start(at)
    osc.stop(at + 0.3)
  }
}

function riser(ctx: AudioContext, out: AudioNode, at: number, length: number) {
  const src = ctx.createBufferSource()
  src.buffer = noise(ctx)
  src.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(320, at)
  filter.frequency.exponentialRampToValueAtTime(9_000, at + length)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.09, at + length)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length + 0.12)
  src.connect(filter).connect(gain).connect(out)
  src.start(at)
  src.stop(at + length + 0.2)
}

// A minor riff, 16 sixteenths, in Hz (A1 = 55).
const A1 = 55, C2 = 65.41, E2 = 82.41, G2 = 98, A2 = 110
const bassRiff = [A1, A1, A2, A1, C2, A1, E2, A1, A1, A1, G2, A1, E2, A1, C2, A1]
// Stabs: Am, F, C, G (upper voicings).
const stabs = [
  [440, 523.25, 659.25],
  [349.23, 440, 523.25],
  [392, 523.25, 659.25],
  [392, 493.88, 587.33],
]

export type RaveTrack = { stop: () => void }

/** Start the twenty-second track now. Returns null if audio is not unlocked yet. */
export function startRaveTrack(): RaveTrack | null {
  const ctx = tankAudioContext()
  if (!ctx) return null

  const master = ctx.createGain()
  master.gain.value = masterLevel
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -12
  limiter.ratio.value = 6
  limiter.attack.value = 0.003
  limiter.release.value = 0.12
  master.connect(limiter).connect(ctx.destination)

  const t0 = ctx.currentTime + 0.05
  const total = raveDurationMs / 1000
  const bars = Math.ceil(total / barSec)

  try {
    // The lights are dropping for the first bar and a half: riser + kick only.
    riser(ctx, master, t0, barSec * 1.5)

    for (let bar = 0; bar < bars; bar += 1) {
      const barAt = t0 + bar * barSec
      if (barAt >= t0 + total) break
      const groove = bar >= 1
      const bigRoom = bar >= 5

      for (let beat = 0; beat < 4; beat += 1) {
        const at = barAt + beat * beatSec
        if (at >= t0 + total) break
        kick(ctx, master, at)
        if (groove) hat(ctx, master, at + beatSec / 2, bigRoom && beat === 3)
        if (bigRoom) {
          hat(ctx, master, at + beatSec / 4)
          hat(ctx, master, at + (3 * beatSec) / 4)
        }
        if (groove && (beat === 1 || beat === 3)) clap(ctx, master, at)
      }

      if (groove) {
        const sixteenth = beatSec / 4
        for (let i = 0; i < 16; i += 1) {
          const at = barAt + i * sixteenth
          if (at >= t0 + total) break
          bassNote(ctx, master, at, bassRiff[i], sixteenth * 0.9)
        }
      }

      if (bigRoom) {
        const chord = stabs[bar % stabs.length]
        for (const beat of [0.5, 1.5, 2.5, 3.5]) {
          const at = barAt + beat * beatSec
          if (at < t0 + total) stab(ctx, master, at, chord)
        }
      }
    }

    // Fade the last 1.2 s so the lights lifting is the end of the song.
    master.gain.setValueAtTime(masterLevel, t0 + total - 1.2)
    master.gain.linearRampToValueAtTime(0.0001, t0 + total)
  } catch {
    // If scheduling fails mid-way we still return a stop handle; silence is fine.
  }

  const hardStop = window.setTimeout(() => {
    try {
      master.disconnect()
    } catch {
      // already gone
    }
  }, raveDurationMs + 300)

  return {
    stop() {
      window.clearTimeout(hardStop)
      try {
        const now = ctx.currentTime
        master.gain.cancelScheduledValues(now)
        master.gain.setValueAtTime(master.gain.value, now)
        master.gain.linearRampToValueAtTime(0.0001, now + 0.25)
        window.setTimeout(() => {
          try {
            master.disconnect()
          } catch {
            // already gone
          }
        }, 400)
      } catch {
        // nothing to stop
      }
    },
  }
}

/** One blip per tap on the ball, rising with the charge; the last one is a little fanfare. */
export function playRaveChargeBlip(level: number) {
  const ctx = tankAudioContext()
  if (!ctx) return
  try {
    const at = ctx.currentTime
    const base = 392 * Math.pow(2, Math.min(1, Math.max(0, level)) * 1.0) // G4 up to G5
    const notes = level >= 1 ? [base, base * 1.25, base * 1.5] : [base]
    notes.forEach((hz, i) => {
      const osc = ctx.createOscillator()
      osc.type = 'triangle'
      osc.frequency.value = hz
      const gain = ctx.createGain()
      env(gain, at + i * 0.07, 0.12, 0.005, level >= 1 ? 0.5 : 0.18)
      osc.connect(gain).connect(ctx.destination)
      osc.start(at + i * 0.07)
      osc.stop(at + i * 0.07 + 0.7)
    })
  } catch {
    // audio is garnish
  }
}

/** The ball arriving: a soft descending whoosh so eyes go up. */
export function playDiscoBallDrop() {
  const ctx = tankAudioContext()
  if (!ctx) return
  try {
    const at = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(880, at)
    osc.frequency.exponentialRampToValueAtTime(220, at + 1.1)
    const gain = ctx.createGain()
    env(gain, at, 0.07, 0.05, 1.1)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + 1.3)
  } catch {
    // audio is garnish
  }
}
