// The plecostomus (2026-10-16, Jeremy): "an algae eater … there can be only one
// … sucking on the tank, sucker scraping the glass facing outwards … I don't
// want it to react to any tapping or anything … stay in place for a long time
// … slowly go up or down … after quite a long time, let's say 90 minutes, start
// swimming around for about 20 seconds and attach again … no affinity towards
// moving to the center."
//
// So the pleco is not a swimmer at all. It lives ON the glass, belly and
// sucker towards the family, and runs its own clock:
//
//   attached  — stuck to one spot for roughly 90 minutes. Every few minutes it
//               creeps a little way up or down the glass, then holds again.
//               The sucker rasps the whole time (CSS, see .pleco-mouth).
//   swimming  — about 20 seconds across to a new spot, picked uniformly over
//               the glass (no centre bias), then attached again.
//
// Nothing else in the tank gets a vote: AquariumView handles the pleco before
// the behaviour chain (feeds, taps, cat paw, conga, night…), so none of it
// applies. The clock is wall time and the state is saved, so a reload or a
// trip to Record chore and back finds him where he was.
//
// Positions are fractions of the visible glass (0..1) so a resize keeps him.

export type PlecoCreep = {
  /** +1 creeps down the glass, -1 creeps up. */
  direction: 1 | -1
  fromY: number
  toY: number
  since: number
  until: number
}

export type PlecoState =
  | {
      phase: 'attached'
      x: number
      y: number
      since: number
      until: number
      creep: PlecoCreep | null
      nextCreepAt: number
    }
  | {
      phase: 'swimming'
      fromX: number
      fromY: number
      toX: number
      toY: number
      since: number
      until: number
    }

export type PlecoPose = {
  x: number
  y: number
  /** Degrees; the art is upright at 0 and leans into the direction of travel while swimming. */
  heading: number
  swimming: boolean
  creeping: boolean
}

const secondMs = 1_000
const minuteMs = 60_000

/** How long one spot holds him. "Let's say 90 minutes." */
export const plecoAttachMinMs = 70 * minuteMs
export const plecoAttachMaxMs = 110 * minuteMs
/** The swim to the next spot. "About 20 seconds." */
export const plecoSwimMinMs = 17 * secondMs
export const plecoSwimMaxMs = 24 * secondMs
/** Between creeps while attached. */
export const plecoCreepGapMinMs = 90 * secondMs
export const plecoCreepGapMaxMs = 240 * secondMs
/** One creep up or down the glass. */
export const plecoCreepMinMs = 15 * secondMs
export const plecoCreepMaxMs = 40 * secondMs
/** Creep speed as a fraction of the glass height per second (~1.7 px/s on a 680 px tank). */
export const plecoCreepRatePerSecond = 0.0025

/** Where he may attach: anywhere on the glass, clear of the frame and the sand. */
export const plecoBounds = { minX: 0.08, maxX: 0.92, minY: 0.14, maxY: 0.82 }

type Random = () => number

function between(min: number, max: number, random: Random) {
  return min + (max - min) * random()
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

function easeInOut(t: number) {
  const x = clamp(t, 0, 1)
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2
}

/** A fresh spot on the glass, uniform — the pleco has no favourite place. */
export function pickPlecoSpot(random: Random = Math.random) {
  return {
    x: between(plecoBounds.minX, plecoBounds.maxX, random),
    y: between(plecoBounds.minY, plecoBounds.maxY, random),
  }
}

function attachAt(x: number, y: number, now: number, random: Random): PlecoState {
  return {
    phase: 'attached',
    x: clamp(x, plecoBounds.minX, plecoBounds.maxX),
    y: clamp(y, plecoBounds.minY, plecoBounds.maxY),
    since: now,
    until: now + between(plecoAttachMinMs, plecoAttachMaxMs, random),
    creep: null,
    nextCreepAt: now + between(plecoCreepGapMinMs, plecoCreepGapMaxMs, random),
  }
}

function swimFrom(x: number, y: number, now: number, random: Random): PlecoState {
  const to = pickPlecoSpot(random)
  return {
    phase: 'swimming',
    fromX: x,
    fromY: y,
    toX: to.x,
    toY: to.y,
    since: now,
    until: now + between(plecoSwimMinMs, plecoSwimMaxMs, random),
  }
}

/**
 * A pleco that just appeared (hatched, or no saved state): he swims from where
 * he is to his first spot. `start` is where the sprite already is, as fractions.
 */
export function createPlecoState(now: number, random: Random = Math.random, start?: { x: number; y: number }): PlecoState {
  const from = start ?? pickPlecoSpot(random)
  return swimFrom(from.x, from.y, now, random)
}

function startCreep(state: Extract<PlecoState, { phase: 'attached' }>, now: number, random: Random): PlecoCreep {
  // Near the top he creeps down, near the sand he creeps up, otherwise a coin flip.
  const direction: 1 | -1 = state.y < 0.3 ? 1 : state.y > 0.66 ? -1 : random() < 0.5 ? 1 : -1
  const duration = between(plecoCreepMinMs, plecoCreepMaxMs, random)
  const distance = plecoCreepRatePerSecond * (duration / secondMs)
  return {
    direction,
    fromY: state.y,
    toY: clamp(state.y + direction * distance, plecoBounds.minY, plecoBounds.maxY),
    since: now,
    until: now + duration,
  }
}

/**
 * Move the clock forward. Returns the same object when nothing changed, so the
 * caller can save only on a transition. Handles a long absence (tank closed
 * overnight) by settling him somewhere new rather than replaying every cycle.
 */
export function advancePleco(state: PlecoState, now: number, random: Random = Math.random): PlecoState {
  if (state.phase === 'swimming') {
    if (now < state.until) return state
    const landed = attachAt(state.toX, state.toY, now, random)
    // Came back long after the swim ended: he has been sitting there a while.
    return now - state.until > plecoAttachMaxMs ? advancePleco(landed, now, random) : landed
  }

  if (now >= state.until) {
    // Away longer than a whole cycle: skip the replay, he is just somewhere else now.
    if (now - state.until > plecoAttachMaxMs) {
      const spot = pickPlecoSpot(random)
      return attachAt(spot.x, spot.y, now, random)
    }
    const y = state.creep ? state.creep.toY : state.y
    return swimFrom(state.x, y, now, random)
  }

  if (state.creep && now >= state.creep.until) {
    return {
      ...state,
      y: state.creep.toY,
      creep: null,
      nextCreepAt: now + between(plecoCreepGapMinMs, plecoCreepGapMaxMs, random),
    }
  }

  if (!state.creep && now >= state.nextCreepAt) {
    return { ...state, creep: startCreep(state, now, random) }
  }

  return state
}

/** Where he is and how he is holding himself, right now. */
export function getPlecoPose(state: PlecoState, now: number): PlecoPose {
  if (state.phase === 'attached') {
    if (!state.creep) return { x: state.x, y: state.y, heading: 0, swimming: false, creeping: false }
    const t = easeInOut((now - state.creep.since) / Math.max(1, state.creep.until - state.creep.since))
    return {
      x: state.x,
      y: state.creep.fromY + (state.creep.toY - state.creep.fromY) * t,
      heading: 0,
      swimming: false,
      creeping: true,
    }
  }

  const t = easeInOut((now - state.since) / Math.max(1, state.until - state.since))
  const dx = state.toX - state.fromX
  const dy = state.toY - state.fromY
  // A gentle arc: bulge away from the straight line, most at mid-swim.
  const bulge = Math.sin(t * Math.PI) * 0.06
  const x = state.fromX + dx * t - dy * bulge
  const y = state.fromY + dy * t + dx * bulge
  // Lean into the travel: up to ±28°, by how horizontal the trip is.
  const heading = Math.max(-28, Math.min(28, Math.atan2(dx, Math.max(0.2, Math.abs(dy)) + 0.4) * (180 / Math.PI))) * (1 - Math.abs(2 * t - 1) * 0.4)
  return {
    x: clamp(x, 0.02, 0.98),
    y: clamp(y, 0.06, 0.9),
    heading,
    swimming: true,
    creeping: false,
  }
}

// ---- persistence -----------------------------------------------------------

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>

const storageKeyPrefix = 'family-chores:pleco:v1:'

function isFinitePair(...values: unknown[]) {
  return values.every((value) => typeof value === 'number' && Number.isFinite(value))
}

export function parsePlecoState(raw: string | null): PlecoState | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<PlecoState> & { phase?: string }
    if (value.phase === 'attached') {
      const v = value as Partial<Extract<PlecoState, { phase: 'attached' }>>
      if (!isFinitePair(v.x, v.y, v.since, v.until, v.nextCreepAt)) return null
      const creep = v.creep && isFinitePair(v.creep.fromY, v.creep.toY, v.creep.since, v.creep.until) && (v.creep.direction === 1 || v.creep.direction === -1)
        ? v.creep
        : null
      return { phase: 'attached', x: v.x!, y: v.y!, since: v.since!, until: v.until!, creep, nextCreepAt: v.nextCreepAt! }
    }
    if (value.phase === 'swimming') {
      const v = value as Partial<Extract<PlecoState, { phase: 'swimming' }>>
      if (!isFinitePair(v.fromX, v.fromY, v.toX, v.toY, v.since, v.until)) return null
      return { phase: 'swimming', fromX: v.fromX!, fromY: v.fromY!, toX: v.toX!, toY: v.toY!, since: v.since!, until: v.until! }
    }
  } catch {
    // fall through
  }
  return null
}

export function loadPlecoState(storage: KeyValueStorage | null, creatureId: number): PlecoState | null {
  try {
    return parsePlecoState(storage?.getItem(storageKeyPrefix + creatureId) ?? null)
  } catch {
    return null
  }
}

export function savePlecoState(storage: KeyValueStorage | null, creatureId: number, state: PlecoState) {
  try {
    storage?.setItem(storageKeyPrefix + creatureId, JSON.stringify(state))
  } catch {
    // private mode / full storage: the in-memory state still carries the session
  }
}
