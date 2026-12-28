// The Fish Tank Rave.
//
// Feed the fish while the tank is at its happiest and a disco ball drops from
// the ceiling, dark. Tap it and it starts to spin; keep tapping and it lights
// up, one notch per tap. On the fifth tap the rave starts on its own: a truss
// of stage lights descends, red / green / orange beams sweep the water, the
// fish take the floor and bop and pull 360s, a techno track plays, and a soft
// strobe pulses. Twenty seconds later the lights lift, the ball retracts, and
// the tank is a tank again.
//
// This module is the pure part: the state machine, the timings, and the
// dance-floor layout. AquariumView renders it; raveMusic.ts plays it.

import type { AquariumMood } from './CreatureArt'
// Explicit .ts so `node --test` can resolve it too (tsconfig allows it; Vite is fine).
import { visibleRange } from './wideTank.ts'

export type RavePhase = 'hidden' | 'arriving' | 'idle' | 'charging' | 'raving' | 'retracting'

export type RaveState = {
  phase: RavePhase
  /** Taps landed so far while charging (0 … raveTapsToStart). */
  taps: number
  /** When the current phase began (ms, same clock as the ticks). */
  since: number
  /** Increments each time a rave actually starts; keys the render so animations restart. */
  raveId: number
}

export const raveTapsToStart = 5
export const discoBallArriveMs = 1_400
/** An untouched ball hangs this long before giving up and retracting. */
export const discoBallIdleMs = 90_000
export const raveDurationMs = 20_000
export const raveLightsDropMs = 1_200
export const discoBallRetractMs = 1_600
/** A feed counts toward a rave for this long — long enough for the next poll to report "happy". */
export const raveFeedMemoryMs = 90_000
export const raveBpm = 128

export const raveLightColors = ['#ff2d55', '#30d158', '#ff9f0a', '#30d158', '#ff2d55'] as const

export const idleRaveState: RaveState = { phase: 'hidden', taps: 0, since: 0, raveId: 0 }

/** Only the top of the mood ladder earns a rave. */
export function raveMoodEligible(mood: AquariumMood) {
  return mood === 'happy'
}

/**
 * Should the ball drop right now? A feed has to have happened recently AND the
 * tank has to be happy — in either order, because the mood flip arrives with
 * the next poll, up to 30 s after the food does.
 */
export function shouldOfferDiscoBall(input: { mood: AquariumMood; lastFeedEndedAt: number | null; now: number; phase: RavePhase }) {
  if (input.phase !== 'hidden') return false
  if (!raveMoodEligible(input.mood)) return false
  if (input.lastFeedEndedAt === null) return false
  return input.now - input.lastFeedEndedAt <= raveFeedMemoryMs
}

/** 0 … 1: how lit the ball is. */
export function raveChargeLevel(taps: number) {
  return Math.min(1, Math.max(0, taps / raveTapsToStart))
}

export type RaveEvent = { kind: 'offer' } | { kind: 'tap' } | { kind: 'tick' } | { kind: 'dismiss' }

/** The whole lifecycle as one pure step. */
export function reduceRave(state: RaveState, event: RaveEvent, now: number): RaveState {
  switch (event.kind) {
    case 'offer':
      return state.phase === 'hidden' ? { ...state, phase: 'arriving', taps: 0, since: now } : state

    case 'tap': {
      if (state.phase !== 'idle' && state.phase !== 'charging') return state
      const taps = state.taps + 1
      if (taps >= raveTapsToStart) return { phase: 'raving', taps, since: now, raveId: state.raveId + 1 }
      return { ...state, phase: 'charging', taps }
    }

    case 'dismiss':
      return state.phase === 'hidden' || state.phase === 'retracting' ? state : { ...state, phase: 'retracting', since: now }

    case 'tick': {
      const elapsed = now - state.since
      switch (state.phase) {
        case 'arriving':
          return elapsed >= discoBallArriveMs ? { ...state, phase: 'idle', since: now } : state
        case 'idle':
          return elapsed >= discoBallIdleMs ? { ...state, phase: 'retracting', since: now } : state
        case 'charging':
          // A half-charged ball nobody comes back to also gives up, more slowly.
          return elapsed >= discoBallIdleMs * 2 ? { ...state, phase: 'retracting', since: now } : state
        case 'raving':
          return elapsed >= raveDurationMs ? { ...state, phase: 'retracting', since: now } : state
        case 'retracting':
          return elapsed >= discoBallRetractMs ? { ...idleRaveState, raveId: state.raveId } : state
        default:
          return state
      }
    }
  }
}

/** Ms until the next scheduled phase change, so the view can sleep instead of polling. */
export function msUntilNextRaveChange(state: RaveState, now: number): number | null {
  const elapsed = now - state.since
  const remaining = (total: number) => Math.max(0, total - elapsed)
  switch (state.phase) {
    case 'arriving':
      return remaining(discoBallArriveMs)
    case 'idle':
      return remaining(discoBallIdleMs)
    case 'charging':
      return remaining(discoBallIdleMs * 2)
    case 'raving':
      return remaining(raveDurationMs)
    case 'retracting':
      return remaining(discoBallRetractMs)
    default:
      return null
  }
}

export function isRaveActive(state: RaveState) {
  return state.phase === 'raving'
}

/** The ball is on screen in any of these phases. */
export function isDiscoBallVisible(state: RaveState) {
  return state.phase !== 'hidden'
}

/**
 * Dance-floor spots: every swimmer gets its own place across the visible
 * width, mid-water, in two loose rows so nobody stands behind anybody. Order
 * is by creature id so the layout is stable across renders.
 */
export function danceFloorSpots(
  count: number,
  width: number,
  height: number,
  spriteSize: number,
): Array<{ x: number; y: number }> {
  if (count <= 0) return []
  const { left, right } = visibleRange(width, spriteSize)
  const span = Math.max(0, right - left)
  const rowA = height * 0.42
  const rowB = height * 0.6
  return Array.from({ length: count }, (_, index) => {
    const t = count === 1 ? 0.5 : index / (count - 1)
    // Alternate rows; nudge odd rows inward so the two rows interleave.
    const row = index % 2 === 0 ? rowA : rowB
    const x = left + span * t
    return { x, y: row }
  })
}

/** Per-fish stagger so the floor does not bop in lockstep. */
export function danceDelayMs(creatureId: number) {
  const beatMs = 60_000 / raveBpm
  return (creatureId * 137) % Math.round(beatMs)
}

/** When (ms into the rave) each fish pulls its 360s — two per fish, never all at once. */
export function spinTimesMs(creatureId: number) {
  const first = 3_000 + ((creatureId * 911) % 5_000)
  const second = first + 7_000 + ((creatureId * 389) % 4_000)
  return [first, second].filter((t) => t < raveDurationMs - 1_500)
}
