// Gus the Turtle (tank event V5, 2026-10-06) — the slow one.
//
// The Worker owns the crossing (worker/src/turtleCrossing.ts): phase, progress
// and the pearl all come down with every /api/aquarium poll, so every phone
// and every remount shows the same Gus in the same place. This module turns
// that state into a position on the sand, plus the little things the kiosk
// owns itself: tapping him makes him pull his head in and count under his
// breath; when he arrives he drops a pearl the fish chase until the first tap
// catches it.

export type TurtlePhase = 'away' | 'crossing' | 'arrived'

/** What /api/aquarium sends down as `aquarium.turtle`. */
export type AquariumTurtle = {
  phase: TurtlePhase
  progress: number
  progress_at: string | null
  phase_since: string | null
  next_start_at: string | null
  pearl_waiting: boolean
  crossings: number
  eta_hours: number | null
}

export type TurtleTap = {
  /** Animation-time ms when the head went in. */
  at: number
}

/** Head stays in this long; he counts "1… 2… 3…" meanwhile. */
export const turtleHideMs = 3_600
export const turtleCountBeats = 3

/** Where the crossing runs, as fractions of the visible width. */
export const turtleStartX = -0.08
export const turtleEndX = 0.8

export type TurtlePose = {
  visible: boolean
  phase: TurtlePhase
  x: number
  y: number
  /** 0..1 along the crossing. */
  progress: number
  /** Legs moving. */
  walking: boolean
  /** Head pulled into the shell. */
  hiding: boolean
  /** Napping by the far plant. */
  napping: boolean
  /** Which count beat is showing (0 = none). */
  countBeat: number
}

export function getTurtleSize(tankWidth: number) {
  return Math.round(Math.min(Math.max(tankWidth * 0.12, 84), 150))
}

/**
 * Progress right now, interpolated between polls. The crossing takes days,
 * so this is a hair's breadth per minute — the point is that he never jumps
 * when a poll lands, not that anyone can see him move.
 */
export function interpolatedTurtleProgress(turtle: AquariumTurtle, fetchedAt: number, now: number) {
  if (turtle.phase !== 'crossing') return turtle.phase === 'arrived' ? 1 : 0
  if (turtle.eta_hours === null || turtle.eta_hours <= 0) return turtle.progress
  const remaining = 1 - turtle.progress
  const ratePerMs = remaining / (turtle.eta_hours * 3_600_000)
  return Math.min(1, turtle.progress + Math.max(0, now - fetchedAt) * ratePerMs)
}

export function registerTurtleTap(current: TurtleTap | null, now: number): TurtleTap {
  if (current && now - current.at < turtleHideMs) return current
  return { at: now }
}

export function getTurtlePose(
  turtle: AquariumTurtle | null,
  tap: TurtleTap | null,
  fetchedAt: number,
  width: number,
  height: number,
  now: number,
): TurtlePose {
  if (!turtle || turtle.phase === 'away' || width <= 0 || height <= 0) {
    return { visible: false, phase: 'away', x: 0, y: 0, progress: 0, walking: false, hiding: false, napping: false, countBeat: 0 }
  }
  const progress = interpolatedTurtleProgress(turtle, fetchedAt, now)
  const hiding = tap !== null && now - tap.at < turtleHideMs
  const countBeat = hiding ? Math.min(turtleCountBeats, 1 + Math.floor(((now - tap!.at) / turtleHideMs) * turtleCountBeats)) : 0
  const napping = turtle.phase === 'arrived'
  const x = width * (turtleStartX + (turtleEndX - turtleStartX) * progress)
  // A slow plod: a faint bob while walking, flat while hiding or napping.
  const bob = !hiding && !napping ? Math.abs(Math.sin(now / 900)) * 2 : 0
  const y = height * 0.9 - bob
  return {
    visible: true,
    phase: turtle.phase,
    x,
    y,
    progress,
    walking: !hiding && !napping,
    hiding,
    napping,
    countBeat,
  }
}

export const turtleCountWords = ['one…', 'two…', 'three…'] as const

/**
 * The pearl Gus dropped lies just short of the far plant. It sits a little
 * above the sand line (2026-10-16: at 0.9 it hid among the clams, crab and
 * nursery egg) and bobs so the eye lands on it.
 */
export function getTurtlePearlPosition(width: number, height: number, now: number) {
  return {
    x: width * (turtleEndX - 0.04) + Math.sin(now / 1_300) * 1.5,
    y: height * 0.78 + Math.sin(now / 900) * 3,
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/** Fish circle the pearl, nosing in and backing off. */
export function getTurtlePearlChaseTarget(
  pearl: { x: number; y: number },
  index: number,
  creatureCount: number,
  spriteSize: number,
  width: number,
  height: number,
  time: number,
) {
  const minX = spriteSize * 0.58
  const maxX = Math.max(minX, width - spriteSize * 0.58)
  const minY = spriteSize * 0.64
  const maxY = Math.max(minY, height - spriteSize * 0.92)
  const angle = time / 1_600 + (index / Math.max(1, creatureCount)) * Math.PI * 2
  const radius = spriteSize * (1.1 + (index % 3) * 0.3) + Math.sin(time / 520 + index) * spriteSize * 0.2
  return {
    x: clamp(pearl.x + Math.cos(angle) * radius, minX, maxX),
    y: clamp(pearl.y - spriteSize * 0.7 + Math.sin(angle) * radius * 0.45, minY, maxY),
  }
}

/** "Gus is 38% across — about a day and a half to go." for the kiosk hint. */
export function describeTurtle(turtle: AquariumTurtle | null) {
  if (!turtle) return null
  if (turtle.phase === 'away') {
    // Gus has wandered off, but the pearl stays until somebody takes it.
    return turtle.pearl_waiting ? 'Gus left a pearl on the sand — first tap takes it.' : null
  }
  if (turtle.phase === 'arrived') {
    return turtle.pearl_waiting ? 'Gus made it! He dropped a pearl by the plant — first tap takes it.' : 'Gus made it across. Nap time.'
  }
  const percent = Math.round(turtle.progress * 100)
  if (turtle.eta_hours === null) return `Gus is ${percent}% of the way across.`
  const hours = turtle.eta_hours
  const when = hours < 1 ? 'almost there' : hours < 30 ? `about ${Math.max(1, Math.round(hours))} hours to go` : `about ${Math.round(hours / 24 * 2) / 2} days to go`
  return `Gus is ${percent}% of the way across — ${when}.`
}
