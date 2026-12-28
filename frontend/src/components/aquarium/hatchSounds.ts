// The hatch's soundtrack, synthesised on the spot so there are no audio files
// to ship or cache: a soft bell at five minutes, a brighter one at one minute,
// a woodblock tick for each of the last ten seconds (sharper for 3-2-1), and a
// rising shimmer when the shell finally opens.
//
// Browsers refuse to make a sound until the page has been touched, so
// primeHatchAudio() is called from the first pointer tap on the tank and from
// the sound toggle; until then every cue is a silent no-op — never an error.

import type { HatchCue } from './eggHatch'

export const hatchSoundStorageKey = 'aquarium-hatch-sound'

type AudioContextCtor = typeof AudioContext

let context: AudioContext | null = null

function audioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as Window & { webkitAudioContext?: AudioContextCtor }
  return window.AudioContext ?? w.webkitAudioContext ?? null
}

/** Create / resume the audio context. Safe to call on every tap. */
export function primeHatchAudio() {
  try {
    const Ctor = audioContextCtor()
    if (!Ctor) return
    context ??= new Ctor()
    if (context.state === 'suspended') void context.resume()
  } catch {
    context = null
  }
}

/** The shared, user-primed context — other tank sounds (the rave) play through it too. */
export function tankAudioContext(): AudioContext | null {
  return context && context.state === 'running' ? context : null
}

export function isHatchSoundEnabled() {
  try {
    return window.localStorage.getItem(hatchSoundStorageKey) !== 'off'
  } catch {
    return true
  }
}

export function setHatchSoundEnabled(enabled: boolean) {
  try {
    window.localStorage.setItem(hatchSoundStorageKey, enabled ? 'on' : 'off')
  } catch {
    // A kiosk with storage disabled just forgets the preference on reload.
  }
}

type Tone = {
  frequency: number
  startAt: number
  duration: number
  gain: number
  type?: OscillatorType
  glideTo?: number
}

function playTones(ctx: AudioContext, tones: Tone[]) {
  const now = ctx.currentTime
  for (const tone of tones) {
    const osc = ctx.createOscillator()
    const amp = ctx.createGain()
    osc.type = tone.type ?? 'sine'
    osc.frequency.setValueAtTime(tone.frequency, now + tone.startAt)
    if (tone.glideTo) {
      osc.frequency.exponentialRampToValueAtTime(tone.glideTo, now + tone.startAt + tone.duration)
    }
    amp.gain.setValueAtTime(0.0001, now + tone.startAt)
    amp.gain.exponentialRampToValueAtTime(tone.gain, now + tone.startAt + 0.012)
    amp.gain.exponentialRampToValueAtTime(0.0001, now + tone.startAt + tone.duration)
    osc.connect(amp)
    amp.connect(ctx.destination)
    osc.start(now + tone.startAt)
    osc.stop(now + tone.startAt + tone.duration + 0.05)
  }
}

// Note frequencies, so the cues read as music rather than magic numbers.
const C5 = 523.25
const E5 = 659.25
const G5 = 783.99
const C6 = 1046.5
const E6 = 1318.5
const A5 = 880

export function playHatchCue(cue: HatchCue) {
  if (!context || context.state !== 'running') return
  const ctx = context

  try {
    switch (cue.kind) {
      case 'soon':
        // Two soft bells: "something is coming".
        playTones(ctx, [
          { frequency: E5, startAt: 0, duration: 0.7, gain: 0.09 },
          { frequency: G5, startAt: 0.32, duration: 0.9, gain: 0.08 },
        ])
        return

      case 'imminent':
        // Three rising bells: "one minute — come to the tank".
        playTones(ctx, [
          { frequency: C5, startAt: 0, duration: 0.5, gain: 0.11 },
          { frequency: E5, startAt: 0.2, duration: 0.5, gain: 0.11 },
          { frequency: G5, startAt: 0.4, duration: 1.1, gain: 0.12 },
          { frequency: C6, startAt: 0.4, duration: 1.1, gain: 0.05 },
        ])
        return

      case 'tick': {
        // Woodblock for 10..4, brighter and longer for 3, 2, 1.
        const urgent = cue.second <= 3
        playTones(ctx, [
          {
            frequency: urgent ? E6 : A5,
            startAt: 0,
            duration: urgent ? 0.16 : 0.08,
            gain: urgent ? 0.16 : 0.1,
            type: 'triangle',
          },
        ])
        return
      }

      case 'hatch':
        // A rising sweep into a shimmering major chord: the shell opens.
        playTones(ctx, [
          { frequency: 220, glideTo: 880, startAt: 0, duration: 0.7, gain: 0.08, type: 'sawtooth' },
          { frequency: C5, startAt: 0.55, duration: 1.8, gain: 0.1 },
          { frequency: E5, startAt: 0.62, duration: 1.8, gain: 0.09 },
          { frequency: G5, startAt: 0.7, duration: 1.9, gain: 0.09 },
          { frequency: C6, startAt: 0.8, duration: 2.1, gain: 0.07 },
          { frequency: E6, startAt: 1.0, duration: 2.0, gain: 0.04 },
        ])
        return
    }
  } catch {
    // Audio is garnish. Never let it take the ceremony down with it.
  }
}
