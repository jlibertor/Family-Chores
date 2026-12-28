// Tap personalities (2026-10-27, Jeremy: "more interesting interaction for
// tapping… different fish produce different reactions… some follow the tap and
// some run away… multiple taps do different things… clams and lobsters have
// different reactions… get creative").
//
// Two layers, both pure here and driven from AquariumView's frame loop:
//
// 1. A knock on the GLASS still runs the old whole-school machine
//    (tankInteraction.ts: startled → wary → curious → engaged as taps add up),
//    but every species now reads that mood through its own temperament:
//    the bold ones (Benny, the danio, the clownfish) come straight over,
//    the shy ones (angelfish, seahorse, pufferfish) bolt and then keep a
//    standoff, the calm ones (jellyfish, starfish) barely notice, the floor
//    crew keeps to the floor, the clam is rooted and the pleco answers to nobody.
//
// 2. A tap ON a creature is personal. Each species has its own set of moves
//    and the moves escalate with repeated taps (cooling off over a few
//    seconds): the clam blinks, then snaps shut, then scoots off in a huff,
//    then sulks shut; the lobster snaps its claws and backs off, then charges
//    the finger; the pufferfish puffs; Benny does a barrel roll; the danio
//    zooms a lap; the jellyfish glows; the seahorse turns its back…
//
// Nothing here touches the DOM: AquariumView toggles a `move-<kind>` class on
// the sprite for the CSS part and moves the body for the motion part.

import type { TankReactionMode } from './tankInteraction'

// ---- Glass knocks: temperament ----------------------------------------------

export type TapTemperament = 'bold' | 'shy' | 'calm' | 'floor' | 'rooted' | 'aloof'

export function getTapTemperament(speciesId: string): TapTemperament {
  switch (speciesId) {
    case 'benny-fish':
    case 'danio':
    case 'clownfish':
      return 'bold'
    case 'angelfish':
    case 'seahorse':
    case 'pufferfish':
      return 'shy'
    case 'happy-jellyfish':
    case 'starfish':
      return 'calm'
    case 'crab':
    case 'lobster':
      return 'floor'
    case 'clam':
      return 'rooted'
    case 'pleco':
      return 'aloof'
    default:
      return 'shy'
  }
}

/**
 * How a species reads the school's reaction mode. Bold fish treat the first
 * knock as an invitation; shy fish flee twice and then only ever sidle up to
 * a standoff; calm drifters never flinch and never join the bustle.
 */
export function getSpeciesReactionMode(temperament: TapTemperament, mode: TankReactionMode): TankReactionMode {
  switch (temperament) {
    case 'bold':
      if (mode === 'startled' || mode === 'wary') return 'curious'
      return 'engaged'
    case 'shy':
      if (mode === 'startled' || mode === 'wary') return 'startled'
      return 'wary'
    case 'calm':
      if (mode === 'engaged') return 'curious'
      if (mode === 'startled') return 'wary'
      return mode
    default:
      return mode
  }
}

/** Speed relative to the stock reaction speed: drifters dawdle, the bold hustle. */
export function getSpeciesReactionSpeedScale(temperament: TapTemperament) {
  switch (temperament) {
    case 'bold':
      return 1.15
    case 'calm':
      return 0.5
    case 'floor':
      return 0.8
    default:
      return 1
  }
}

// ---- Taps on a creature: moves ----------------------------------------------

export type CreatureMoveKind =
  | 'blink'
  | 'shut'
  | 'scoot'
  | 'sulk'
  | 'puff'
  | 'flip'
  | 'zoom'
  | 'glow'
  | 'snap'
  | 'charge'
  | 'sidestep'
  | 'turn-away'
  | 'twirl'
  | 'wiggle'

export type CreatureMove = {
  kind: CreatureMoveKind
  startedAt: number
  until: number
  /** Where the finger landed, tank-local px. */
  tapX: number
  tapY: number
  /** Where the creature was when it started (hops and laps are measured from here). */
  anchorX: number
  anchorY: number
  /** -1 = the tap was to the right of the creature, so "away" is left. */
  away: 1 | -1
}

export type CreatureTapState = {
  /** Taps that still count (one cools off every creatureTapCoolingMs). */
  count: number
  lastTapAt: number
  move: CreatureMove | null
}

export const creatureTapCoolingMs = 3_000
export const creatureTapMemoryMs = 12_000
export const creatureTapMaxCount = 6

/** Hit radius for a tap on a creature, as a fraction of its sprite size. */
export const creatureTapHitRadius = 0.55

export const creatureMoveDurationsMs: Readonly<Record<CreatureMoveKind, number>> = {
  blink: 700,
  shut: 2_200,
  scoot: 1_800,
  sulk: 8_000,
  puff: 1_800,
  flip: 850,
  zoom: 2_200,
  glow: 2_400,
  snap: 900,
  charge: 2_600,
  sidestep: 1_200,
  'turn-away': 1_500,
  twirl: 1_600,
  wiggle: 900,
}

/** Moves that take the body somewhere (the rest are CSS on the art). */
export const creatureMovesWithMotion: ReadonlySet<CreatureMoveKind> = new Set([
  'scoot', 'puff', 'zoom', 'snap', 'charge', 'sidestep', 'turn-away',
])

/** A move the whole family should be told about on the kiosk (only the big escalations). */
export function describeCreatureMove(speciesId: string, kind: CreatureMoveKind): string | null {
  switch (kind) {
    case 'shut':
      return 'The clam snapped shut! 🐚'
    case 'scoot':
      return 'The clam is scooting off in a huff. 🐚💨'
    case 'sulk':
      return "The clam has had enough. It's sulking. 🐚"
    case 'charge':
      return speciesId === 'lobster' ? 'The lobster is coming for your finger! 🦞' : null
    case 'zoom':
      return speciesId === 'danio' ? 'Zoom! 🐟💨' : null
    default:
      return null
  }
}

/**
 * Which move a species makes on its Nth tap (count ≥ 1). The table IS the
 * personality; keep it readable.
 */
export function getCreatureMoveKind(speciesId: string, count: number): CreatureMoveKind | null {
  const n = Math.max(1, count)
  switch (speciesId) {
    case 'clam':
      // Blink → snap shut → scoot off (twice, opposite ways) → sulk shut.
      if (n === 1) return 'blink'
      if (n === 2) return 'shut'
      if (n <= 4) return 'scoot'
      return 'sulk'
    case 'lobster':
      // Snap the claws and back off; keep poking and he comes for you.
      return n <= 2 ? 'snap' : 'charge'
    case 'crab':
      // Scuttles off sideways; cornered enough times, stands its ground.
      return n <= 2 ? 'sidestep' : 'snap'
    case 'pufferfish':
      return 'puff'
    case 'benny-fish':
      return n <= 2 ? 'flip' : 'zoom'
    case 'danio':
      return 'zoom'
    case 'clownfish':
      if (n === 1) return 'wiggle'
      return n === 2 ? 'flip' : 'zoom'
    case 'angelfish':
      return 'turn-away'
    case 'seahorse':
      return n === 1 ? 'wiggle' : 'turn-away'
    case 'happy-jellyfish':
      return 'glow'
    case 'starfish':
      return n === 1 ? 'wiggle' : 'twirl'
    case 'pleco':
      // Answers to nobody (Jeremy's rule, 2026-10-16).
      return null
    default:
      return 'wiggle'
  }
}

/** Repeated taps stretch some moves: a third poke keeps the puffer puffed longer. */
export function getCreatureMoveDurationMs(kind: CreatureMoveKind, count: number) {
  const base = creatureMoveDurationsMs[kind]
  if (kind === 'puff') return base + Math.min(3, count - 1) * 900
  if (kind === 'glow') return base + Math.min(3, count - 1) * 500
  if (kind === 'zoom') return base + Math.min(2, count - 2) * 600
  if (kind === 'turn-away') return base + Math.min(3, count - 1) * 600
  return base
}

export function registerCreatureTap(
  current: CreatureTapState | null,
  speciesId: string,
  tap: { x: number; y: number },
  creature: { x: number; y: number },
  now: number,
): CreatureTapState {
  const elapsed = current === null ? Number.POSITIVE_INFINITY : Math.max(0, now - current.lastTapAt)
  const remembered = current !== null && elapsed <= creatureTapMemoryMs
  const cooled = remembered ? Math.max(0, current.count - Math.floor(elapsed / creatureTapCoolingMs)) : 0
  const count = Math.min(creatureTapMaxCount, cooled + 1)
  const kind = getCreatureMoveKind(speciesId, count)
  const move: CreatureMove | null = kind === null
    ? null
    : {
      kind,
      startedAt: now,
      until: now + getCreatureMoveDurationMs(kind, count),
      tapX: tap.x,
      tapY: tap.y,
      anchorX: creature.x,
      anchorY: creature.y,
      // Scoots alternate direction so the clam does not walk off the glass.
      away: kind === 'scoot' && count === 4
        ? (tap.x > creature.x ? 1 : -1)
        : tap.x > creature.x ? -1 : 1,
    }
  return { count, lastTapAt: now, move }
}

export function isCreatureMoveActive(move: CreatureMove | null, now: number): move is CreatureMove {
  return move !== null && now >= move.startedAt && now < move.until
}

/** 0..1 through the move. */
export function getCreatureMoveProgress(move: CreatureMove, now: number) {
  const span = Math.max(1, move.until - move.startedAt)
  return Math.min(Math.max((now - move.startedAt) / span, 0), 1)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

export type CreatureMoveTarget = {
  x: number
  y: number
  /** px per ms the body should head there at. */
  speed: number
  /** Face this way regardless of travel (a sulking fish keeps its back turned). */
  facing?: 1 | -1
}

/**
 * Where a moving creature should be heading right now. Floor crew (and the
 * clam) keep their y; hops and laps are measured from the anchor so the
 * motion is the same wherever the finger landed.
 */
export function getCreatureMoveTarget(
  move: CreatureMove,
  swimmer: { x: number; y: number; speed: number },
  spriteSize: number,
  width: number,
  height: number,
  now: number,
): CreatureMoveTarget | null {
  const minX = spriteSize * 0.58
  const maxX = Math.max(minX, width - spriteSize * 0.58)
  const minY = spriteSize * 0.64
  const maxY = Math.max(minY, height - spriteSize * 0.92)
  const progress = getCreatureMoveProgress(move, now)
  const cruise = Math.max(0.02, swimmer.speed)

  switch (move.kind) {
    case 'scoot': {
      // Three hops away from the finger, half a sprite each, with a little
      // bounce (the loop adds the bounce from getScootBounce).
      const hop = Math.min(3, Math.floor(progress * 3.6))
      return {
        x: clamp(move.anchorX + move.away * hop * spriteSize * 0.5, minX, maxX),
        y: move.anchorY,
        speed: 0.16,
      }
    }
    case 'sidestep':
      return {
        x: clamp(move.anchorX + move.away * spriteSize * 1.6, minX, maxX),
        y: move.anchorY,
        speed: cruise * 5,
      }
    case 'snap':
      // Half a step back in the first beat, then hold the ground, facing it.
      return {
        x: clamp(move.anchorX + move.away * spriteSize * 0.4, minX, maxX),
        y: move.anchorY,
        speed: cruise * 3,
        facing: move.away === 1 ? -1 : 1,
      }
    case 'charge':
      // Straight at the finger along the floor; the last stretch is a snap.
      if (progress < 0.75) {
        return { x: clamp(move.tapX, minX, maxX), y: move.anchorY, speed: cruise * 6 }
      }
      return {
        x: clamp(move.tapX + move.away * spriteSize * 0.3, minX, maxX),
        y: move.anchorY,
        speed: cruise * 3,
        facing: move.tapX >= move.anchorX ? 1 : -1,
      }
    case 'puff':
      // Puffed fish float up a little; a well-poked one goes to the surface band.
      return {
        x: move.anchorX,
        y: clamp(move.anchorY - spriteSize * (0.5 + Math.min(2, (move.until - move.startedAt - creatureMoveDurationsMs.puff) / 900) * 0.9), minY, maxY),
        speed: cruise * 1.2,
      }
    case 'zoom': {
      // A lap: bolt for the far end of the glass, then come tearing back to
      // the finger.
      const farX = move.anchorX < width / 2 ? maxX : minX
      if (progress < 0.5) return { x: farX, y: clamp(move.anchorY, minY, maxY), speed: cruise * 9 }
      return { x: clamp(move.tapX, minX, maxX), y: clamp(move.tapY, minY, maxY), speed: cruise * 9 }
    }
    case 'turn-away':
      return {
        x: clamp(move.anchorX + move.away * spriteSize * 1.3, minX, maxX),
        y: clamp(move.anchorY + spriteSize * 0.2, minY, maxY),
        speed: cruise * 3,
        facing: move.away,
      }
    default:
      return null
  }
}

/** The scoot's hop arc, px upward (0 between hops). */
export function getScootBounce(move: CreatureMove, spriteSize: number, now: number) {
  const progress = getCreatureMoveProgress(move, now)
  const hopPhase = (progress * 3.6) % 1
  if (progress * 3.6 >= 3) return 0
  return Math.sin(hopPhase * Math.PI) * spriteSize * 0.16
}

/** Which creature, if any, a tap landed on: the nearest within its hit radius. */
export function findTappedCreature<T extends { x: number; y: number; size: number }>(
  candidates: readonly T[],
  x: number,
  y: number,
): T | null {
  let best: T | null = null
  let bestDistance = Number.POSITIVE_INFINITY
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - x, candidate.y - y)
    if (distance <= candidate.size * creatureTapHitRadius && distance < bestDistance) {
      best = candidate
      bestDistance = distance
    }
  }
  return best
}
