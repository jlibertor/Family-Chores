// The Cat Paw (tank event V4, 2026-10-06; warning added 2026-10-24, stretched
// to five minutes 2026-10-27; made a proper hunt 2026-10-27: black paw, thirty
// seconds in the water, swiping after the fish).
//
// The fish sense it first: for five minutes before anything shows, the school
// goes wary (sinks low, fidgets) and one of the texting fish sends a warning
// ("HELP HELP THE CAT IS COMING"). Then a black paw dips in from the top of the
// tank — deep, down into the water the fish actually swim in — and hunts: it
// stalks the nearest fish, lunges, misses, stalks the next one, for thirty
// seconds. The school swims for its life the whole time: anything within reach
// bolts straight away from the paw, everything else darts about on the far
// side. Tap the paw inside its window and it yanks back out with a flinch
// ("mrrp") and the fish drift back to press up to the glass at whoever saved
// them. Leave it, and it gives up with one last big swipe — a plant wobbles,
// gravel puffs, and the paw retreats with a strand of algae stuck to it.
//
// Mood shapes it, never gates it: a fed school is quick and keeps clear; a
// hungry one is sluggish, so the near misses get very near.
// Pure functions + timings here; AquariumView draws it and moves the fish.

import type { AquariumMood } from './CreatureArt'

export type CatPawPhase = 'approach' | 'dip' | 'hunt' | 'shooed' | 'swipe' | 'retreat' | 'done'
export type CatPawOutcome = 'shooed' | 'swiped'

export type CatPawVisit = {
  id: number
  /** When the fish first sense the cat (the warning goes out). */
  startedAt: number
  /** When the paw actually breaks the surface; nothing is drawn before this. */
  dipAt: number
  /** Where the paw comes down, as a fraction of the visible width. */
  xFraction: number
  /** How long it hunts before giving up and swiping. */
  huntMs: number
  /** Set when a tap landed during the window. */
  shooedAt: number
  /** Set when the hunt window ran out. */
  swipedAt: number
  mood: AquariumMood
}

export type CatPawPose = {
  visible: boolean
  phase: CatPawPhase
  /** Paw tip, tank-local px. */
  x: number
  y: number
  /** 0..1 inside the current phase. */
  phaseProgress: number
  /** 0..1+ how far the paw is lowered (0 = off the top edge, 1 = the dip depth). */
  reach: number
  /** True while a tap would shoo it. */
  tappable: boolean
  /** Sideways lean, -1..1: the final swipe's sweep, or which way the hunt is moving. */
  swipe: number
}

const minuteMs = 60_000

// Same clock as the mermaid: rare, but on the shared event clock so remounts
// and feeds do not re-arm a short first delay (eventClock.ts).
export const catPawFirstDelayMinMs = 20 * minuteMs
export const catPawFirstDelayMaxMs = 35 * minuteMs
export const catPawRepeatDelayMinMs = 150 * minuteMs
export const catPawRepeatDelayMaxMs = 200 * minuteMs
export const catPawRetryMinMs = 15_000
export const catPawRetryMaxMs = 30_000

/**
 * The fish warn the family this long before the paw shows up. Five minutes,
 * not one: texts can take a few minutes to land, and a warning that arrives
 * after the paw is just a taunt (Jeremy, 2026-10-27).
 */
export const catPawWarningMs = 5 * minuteMs
export const catPawDipMs = 900
/** The paw stays in the water this long, hunting, before it gives up (Jeremy: "stay for 30 seconds"). */
export const catPawHuntMs = 30_000
export const catPawShooMs = 520
export const catPawSwipeMs = 760
export const catPawRetreatMs = 820
/** The fish stay rattled this long after a swipe before cruising again. */
export const catPawAftermathMs = 3_200
/** After a shoo, the school presses up to the glass at the tap for this long. */
export const catPawThanksMs = 4_200

/** How deep the paw is after the dip, as a fraction of the tank height. */
export const catPawDipDepth = 0.42
/** The hunt keeps the paw tip between these depths (fractions of the tank height). */
export const catPawHuntMinDepth = 0.18
export const catPawHuntMaxDepth = 0.84

/** One lunge at a fish: this long from the wind-up to the snap. */
export const catPawLungeMs = 460
/** Between lunges the paw stalks for this long (random in the range). */
export const catPawLungeGapMinMs = 650
export const catPawLungeGapMaxMs = 1_400
/** The paw overshoots its lunge target by this much before settling. */
export const catPawLungeOvershoot = 1.1
/** While stalking the paw tracks the fish at this speed, px per ms per px of tank width. */
export const catPawStalkSpeedPerWidth = 0.00014
/** A fish this many sprite-widths from the paw tip is in danger and bolts. */
export const catPawDangerSprites = 3

/** How fast the fish flee / return, relative to cruise. */
export const catPawScatterSpeedByMood: Readonly<Record<AquariumMood, number>> = {
  happy: 1.3,
  content: 1.2,
  peckish: 1.0,
  hungry: 0.7,
  very_hungry: 0.6,
  sad: 0.55,
}

export function createCatPawVisit(
  startedAt: number,
  mood: AquariumMood,
  random: () => number = Math.random,
  warningMs: number = catPawWarningMs,
): CatPawVisit {
  return {
    id: Math.floor(startedAt),
    startedAt,
    dipAt: startedAt + Math.max(0, warningMs),
    xFraction: 0.28 + random() * 0.44,
    huntMs: catPawHuntMs,
    shooedAt: 0,
    swipedAt: 0,
    mood,
  }
}

/** Skip the rest of the warning: the paw dips now (test panel). Unchanged unless approaching. */
export function hurryCatPaw(visit: CatPawVisit, now: number): CatPawVisit {
  if (getCatPawPhase(visit, now) !== 'approach') return visit
  return { ...visit, dipAt: now }
}

/** Whole seconds until the paw dips; 0 once it is in the water. */
export function getCatPawWarningSecondsLeft(visit: CatPawVisit, now: number) {
  return Math.max(0, Math.ceil((visit.dipAt - now) / 1000))
}

/** "5 min" / "about 2 min" / "45 s": how the kiosk notice says how long is left. */
export function describeCatPawWarning(secondsLeft: number) {
  if (secondsLeft >= 90) {
    const minutes = Math.round(secondsLeft / 60)
    return secondsLeft % 60 === 0 ? `${minutes} min` : `about ${minutes} min`
  }
  return `${Math.max(0, secondsLeft)} s`
}

/** A tap on the paw while it is hunting. Returns the visit unchanged otherwise. */
export function shooCatPaw(visit: CatPawVisit, now: number): CatPawVisit {
  if (getCatPawPhase(visit, now) !== 'hunt') return visit
  return { ...visit, shooedAt: now }
}

function easeOutBack(value: number) {
  const c1 = 1.70158
  const c3 = c1 + 1
  const t = Math.min(Math.max(value, 0), 1) - 1
  return 1 + c3 * t * t * t + c1 * t * t
}

function easeOutCubic(value: number) {
  const t = 1 - Math.min(Math.max(value, 0), 1)
  return 1 - t * t * t
}

function smoothStep(value: number) {
  const t = Math.min(Math.max(value, 0), 1)
  return t * t * (3 - 2 * t)
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max)
}

/** A cheap integer hash → [0, 1): the fish pick "random" dart spots nobody has to store. */
function hash01(seed: number) {
  let h = (Math.floor(seed) ^ 0x9e3779b9) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296
}

export function getCatPawPhase(visit: CatPawVisit, now: number): CatPawPhase {
  if (now < visit.dipAt) return 'approach'
  const elapsed = now - visit.dipAt
  if (elapsed < catPawDipMs) return 'dip'
  if (visit.shooedAt > 0) {
    const since = now - visit.shooedAt
    if (since < catPawShooMs) return 'shooed'
    return since < catPawShooMs + catPawRetreatMs ? 'retreat' : 'done'
  }
  const huntEnd = visit.dipAt + catPawDipMs + visit.huntMs
  if (now < huntEnd) return 'hunt'
  if (now < huntEnd + catPawSwipeMs) return 'swipe'
  return now < huntEnd + catPawSwipeMs + catPawRetreatMs ? 'retreat' : 'done'
}

export function getCatPawOutcome(visit: CatPawVisit, now: number): CatPawOutcome | null {
  const phase = getCatPawPhase(visit, now)
  if (visit.shooedAt > 0) return 'shooed'
  if (phase === 'swipe' || phase === 'retreat' || phase === 'done') return 'swiped'
  return null
}

export function isCatPawFinished(visit: CatPawVisit, now: number) {
  return getCatPawPhase(visit, now) === 'done'
}

/** The paw is a bit bigger than a grown fish: it has to look like it could take one. */
export function getCatPawSize(tankWidth: number) {
  return Math.round(Math.min(Math.max(tankWidth * 0.14, 120), 190))
}

// ---- The hunt --------------------------------------------------------------

/**
 * Where the paw is and what it is doing while it hunts. AquariumView owns one
 * of these for the visit and steps it every frame with the nearest fish as
 * prey; everything here is a pure function of (hunt, prey, time).
 */
export type CatPawHunt = {
  /** Paw tip, tank-local px. */
  x: number
  y: number
  /** Smoothed horizontal speed, px/ms — the paw leans into its movement. */
  vx: number
  /** The lunge in flight: where it started, where the fish was. 0 start = stalking. */
  lungeStartedAt: number
  lungeFromX: number
  lungeFromY: number
  lungeToX: number
  lungeToY: number
  /** When the next lunge may begin. */
  nextLungeAt: number
  /** How many swipes it has taken at the school so far. */
  lunges: number
}

export type CatPawHuntBounds = {
  width: number
  height: number
  /** A typical fish sprite, px: sets reach, hover height and the danger radius. */
  spriteSize: number
}

export function createCatPawHunt(x: number, y: number, now: number, random: () => number = Math.random): CatPawHunt {
  return {
    x,
    y,
    vx: 0,
    lungeStartedAt: 0,
    lungeFromX: x,
    lungeFromY: y,
    lungeToX: x,
    lungeToY: y,
    // The first lunge comes quickly: the paw has already seen them.
    nextLungeAt: now + 350 + random() * 400,
    lunges: 0,
  }
}

export function isCatPawLunging(hunt: CatPawHunt, now: number) {
  return hunt.lungeStartedAt > 0 && now - hunt.lungeStartedAt < catPawLungeMs
}

/** The wind-up-and-snap curve of a lunge: fast out, past the fish, then settle. */
function lungeCurve(progress: number) {
  const t = clamp(progress, 0, 1)
  if (t < 0.7) return easeOutCubic(t / 0.7) * catPawLungeOvershoot
  return catPawLungeOvershoot - (catPawLungeOvershoot - 1) * smoothStep((t - 0.7) / 0.3)
}

/**
 * Advance the hunt by one frame. `prey` is the nearest free swimmer (null when
 * the glass is empty); `delta` is the frame length in ms. Returns a new hunt.
 */
export function stepCatPawHunt(
  hunt: CatPawHunt,
  prey: { x: number; y: number } | null,
  bounds: CatPawHuntBounds,
  now: number,
  delta: number,
  random: () => number = Math.random,
): CatPawHunt {
  const { width, height, spriteSize } = bounds
  const minX = spriteSize * 0.6
  const maxX = Math.max(minX, width - spriteSize * 0.6)
  const minY = height * catPawHuntMinDepth
  const maxY = height * catPawHuntMaxDepth
  const previousX = hunt.x
  let next: CatPawHunt = hunt

  if (isCatPawLunging(hunt, now)) {
    const progress = (now - hunt.lungeStartedAt) / catPawLungeMs
    const along = lungeCurve(progress)
    next = {
      ...hunt,
      x: clamp(hunt.lungeFromX + (hunt.lungeToX - hunt.lungeFromX) * along, minX, maxX),
      y: clamp(hunt.lungeFromY + (hunt.lungeToY - hunt.lungeFromY) * along, minY, maxY),
    }
  } else if (prey && now >= hunt.nextLungeAt) {
    // Snap at where the fish is right now. By the time the paw gets there the
    // fish has (usually) moved — that gap is the whole show.
    next = {
      ...hunt,
      lungeStartedAt: now,
      lungeFromX: hunt.x,
      lungeFromY: hunt.y,
      lungeToX: clamp(prey.x, minX, maxX),
      lungeToY: clamp(prey.y, minY, maxY),
      nextLungeAt: now + catPawLungeMs + catPawLungeGapMinMs + random() * (catPawLungeGapMaxMs - catPawLungeGapMinMs),
      lunges: hunt.lunges + 1,
    }
  } else {
    // Stalking: hover a little above the nearest fish, prowling side to side,
    // and drift over at a speed a healthy fish can stay ahead of.
    const prowl = Math.sin(now / 900) * spriteSize * 0.6
    const hoverX = prey ? prey.x + prowl : width / 2 + prowl * 2
    const hoverY = prey ? prey.y - spriteSize * 0.9 : height * 0.45
    const targetX = clamp(hoverX, minX, maxX)
    const targetY = clamp(hoverY + Math.sin(now / 520) * spriteSize * 0.12, minY, maxY)
    const dx = targetX - hunt.x
    const dy = targetY - hunt.y
    const distance = Math.hypot(dx, dy)
    const step = Math.min(distance, Math.max(0.1, width * catPawStalkSpeedPerWidth) * delta)
    next = distance > 0.5
      ? { ...hunt, x: hunt.x + (dx / distance) * step, y: hunt.y + (dy / distance) * step }
      : { ...hunt }
  }

  // Lean: smooth the horizontal velocity so the tilt does not jitter.
  const instantVx = delta > 0 ? (next.x - previousX) / delta : 0
  next.vx = hunt.vx + (instantVx - hunt.vx) * Math.min(1, delta / 120)
  return next
}

export function getCatPawPose(
  visit: CatPawVisit | null,
  width: number,
  height: number,
  now: number,
  hunt: CatPawHunt | null = null,
): CatPawPose {
  if (!visit || width <= 0 || height <= 0) {
    return { visible: false, phase: 'done', x: 0, y: 0, phaseProgress: 0, reach: 0, tappable: false, swipe: 0 }
  }
  const phase = getCatPawPhase(visit, now)
  const dipX = visit.xFraction * width
  if (phase === 'approach') {
    // Nothing to see yet: the fish know, the family has been texted, the
    // paw is still padding across the kitchen.
    return { visible: false, phase, x: dipX, y: 0, phaseProgress: 0, reach: 0, tappable: false, swipe: 0 }
  }
  // Where the paw is at the end of the dip; the hunt wanders from there, and
  // the shoo / swipe / retreat play out from wherever the hunt left it.
  const dipDepth = height * catPawDipDepth
  const baseX = hunt ? hunt.x : dipX
  const baseY = hunt ? hunt.y : dipDepth
  const elapsed = now - visit.dipAt
  let x = baseX
  let y = baseY
  let phaseProgress = 0
  let swipe = 0

  if (phase === 'dip') {
    phaseProgress = elapsed / catPawDipMs
    x = dipX
    y = easeOutBack(phaseProgress) * dipDepth
  } else if (phase === 'hunt') {
    phaseProgress = (elapsed - catPawDipMs) / visit.huntMs
    if (hunt) {
      swipe = clamp(hunt.vx / 0.55, -1, 1) * 0.7
    } else {
      // No hunt state (tests, a frame before the view creates one): bob in place.
      const since = elapsed - catPawDipMs
      y = dipDepth * (1 + Math.sin(since / 420) * 0.08)
    }
  } else if (phase === 'shooed') {
    phaseProgress = (now - visit.shooedAt) / catPawShooMs
    // A flinch: snaps up fast, with a little overshoot.
    y = baseY * (1.1 - easeOutBack(phaseProgress) * 0.85)
  } else if (phase === 'swipe') {
    const huntEnd = visit.dipAt + catPawDipMs + visit.huntMs
    phaseProgress = (now - huntEnd) / catPawSwipeMs
    const sweep = smoothStep(phaseProgress)
    swipe = -1 + sweep * 2
    x = baseX + swipe * width * 0.16
    y = baseY * (1.1 - Math.abs(swipe) * 0.1)
  } else if (phase === 'retreat') {
    const start = visit.shooedAt > 0
      ? visit.shooedAt + catPawShooMs
      : visit.dipAt + catPawDipMs + visit.huntMs + catPawSwipeMs
    phaseProgress = (now - start) / catPawRetreatMs
    const from = visit.shooedAt > 0 ? 0.25 : 1.0
    x = visit.shooedAt > 0 ? baseX : baseX + width * 0.16
    y = baseY * from * (1 - smoothStep(phaseProgress))
  } else {
    return { visible: false, phase, x: baseX, y: 0, phaseProgress: 1, reach: 0, tappable: false, swipe: 0 }
  }

  return {
    visible: true,
    phase,
    x,
    y,
    phaseProgress: clamp(phaseProgress, 0, 1),
    reach: dipDepth > 0 ? y / dipDepth : 0,
    tappable: phase === 'hunt',
    swipe,
  }
}

// ---- The warning: speech bubbles instead of texts ---------------------------
//
// 2026-10-28, Jeremy: "fish will no longer text about the cat paw. they still
// huddle. they have periodic speech bubbles with a cat head or paw. they still
// do this for 5 minutes." So the warning is in the tank, not on the phones:
// every few seconds one fish in the huddle pops a bubble with a cat face or a
// paw print in it. The schedule is a pure function of time so every open tank
// shows the same fish worrying at the same moment.

export type CatPawSpeechIcon = 'cat' | 'paw'
export type CatPawSpeech = { index: number; icon: CatPawSpeechIcon }

/** One speech slot every 2.6 s; the bubble shows for the first 1.7 s of it. */
export const catPawSpeechSlotMs = 2_600
export const catPawSpeechShowMs = 1_700

/**
 * Who is worrying out loud right now during the warning, and what is in the
 * bubble; null between bubbles, on the quiet slots (about one in four), and
 * once the paw is in. `index` is into the creature list; the view skips the
 * slot if it lands on something that is not in the huddle.
 */
export function getCatPawWarySpeech(visit: CatPawVisit | null, now: number, creatureCount: number): CatPawSpeech | null {
  if (!visit || creatureCount <= 0 || now < visit.startedAt || now >= visit.dipAt) return null
  const since = now - visit.startedAt
  const slot = Math.floor(since / catPawSpeechSlotMs)
  if (since - slot * catPawSpeechSlotMs >= catPawSpeechShowMs) return null
  const roll = hash01(slot * 97 + visit.id)
  if (roll < 0.25 && slot > 0) return null
  return {
    index: Math.floor(hash01(slot * 31 + visit.id * 7) * creatureCount) % creatureCount,
    icon: hash01(slot * 53 + visit.id * 3) < 0.5 ? 'cat' : 'paw',
  }
}

export type CatPawFishMode = 'wary' | 'scatter' | 'thanks' | 'rattled' | null

/** What the school should be doing right now because of the paw. */
export function getCatPawFishMode(visit: CatPawVisit | null, now: number): CatPawFishMode {
  if (!visit) return null
  const phase = getCatPawPhase(visit, now)
  if (phase === 'approach') return 'wary'
  if (phase === 'dip' || phase === 'hunt' || phase === 'swipe') return 'scatter'
  if (visit.shooedAt > 0) {
    return now - visit.shooedAt < catPawThanksMs ? 'thanks' : null
  }
  const huntEnd = visit.dipAt + catPawDipMs + visit.huntMs + catPawSwipeMs
  return now - huntEnd < catPawAftermathMs ? 'rattled' : null
}

/** The visit may be dropped from the tank once the fish are done reacting. */
export function isCatPawOver(visit: CatPawVisit, now: number) {
  return isCatPawFinished(visit, now) && getCatPawFishMode(visit, now) === null
}

/**
 * The minutes before the paw: the school sinks into the lower third and
 * fidgets there, spread out in a loose line, each fish twitching about its
 * own spot and glancing the other way every few seconds. Nothing hides yet;
 * they just know.
 */
export function getCatPawWaryTarget(
  swimmer: { bobOffset: number },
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
  const slots = Math.max(1, creatureCount)
  const laneX = minX + ((index + 0.5) / slots) * (maxX - minX)
  // A nervous twitch: small, quick, and different for every fish.
  const twitchX = Math.sin(time / 230 + swimmer.bobOffset * 3) * spriteSize * 0.18
  const twitchY = Math.cos(time / 310 + index * 2.1) * spriteSize * 0.1
  // Every ~4 s the whole line shuffles half a lane over, as if listening.
  const shuffle = Math.sin(time / 4_000 + index * 0.6) * spriteSize * 0.5
  const lowY = maxY - spriteSize * (0.35 + (index % 3) * 0.3)
  return {
    x: clamp(laneX + shuffle + twitchX, minX, maxX),
    y: clamp(lowY + twitchY, minY, maxY),
  }
}

export type CatPawFleeTarget = {
  x: number
  y: number
  /** True when the paw is close enough that this fish is bolting flat out. */
  panic: boolean
}

/**
 * Where a fish swims to while the paw is in the water. Within reach of the
 * tip it bolts straight away from the paw, zig-zagging; cornered against the
 * glass it slides along it. Out of reach it darts about on its own side of
 * the paw, picking a fresh spot every ~0.7 s so the school never settles —
 * and a fish with no room left on its side makes a dash under the paw to
 * the other side.
 */
export function getCatPawFleeTarget(
  paw: { x: number; y: number },
  swimmer: { x: number; y: number; bobOffset: number },
  index: number,
  creatureCount: number,
  spriteSize: number,
  width: number,
  height: number,
  time: number,
): CatPawFleeTarget {
  const minX = spriteSize * 0.58
  const maxX = Math.max(minX, width - spriteSize * 0.58)
  const minY = spriteSize * 0.64
  const maxY = Math.max(minY, height - spriteSize * 0.92)
  const dx = swimmer.x - paw.x
  const dy = swimmer.y - paw.y
  const distance = Math.hypot(dx, dy)
  const danger = spriteSize * catPawDangerSprites

  if (distance < danger) {
    // Try a dozen headings and take the one that ends furthest from the paw
    // once the glass is accounted for — straight away when there is room,
    // along the glass when pinned against it, and back under the paw when
    // that is the only way out of a corner. (A fish that only ever swam
    // directly away got herded into a corner and sat there; 2026-10-27.)
    const awayX = distance > 1 ? dx / distance : index % 2 === 0 ? -1 : 1
    const awayY = distance > 1 ? dy / distance : 0.4
    const dash = spriteSize * 3
    let bestX = swimmer.x
    let bestY = swimmer.y
    let bestScore = Number.NEGATIVE_INFINITY
    let bestUx = awayX
    let bestUy = awayY
    for (let heading = 0; heading < 12; heading += 1) {
      const angle = (heading / 12) * Math.PI * 2
      const ux = Math.cos(angle)
      const uy = Math.sin(angle)
      const targetX = clamp(swimmer.x + ux * dash, minX, maxX)
      const targetY = clamp(swimmer.y + uy * dash, minY, maxY)
      // Distance from the paw at the end of the dash, with a nudge toward
      // "straight away" so an open-water fish does not pick a slant for no reason.
      const score = Math.hypot(targetX - paw.x, targetY - paw.y) + (ux * awayX + uy * awayY) * spriteSize * 0.35
      if (score > bestScore) {
        bestScore = score
        bestX = targetX
        bestY = targetY
        bestUx = ux
        bestUy = uy
      }
    }
    // Zig-zag across the line of flight so the bolt looks frantic, not straight.
    const zig = Math.sin(time / 130 + index * 1.3 + swimmer.bobOffset) * spriteSize * 0.8
    return {
      x: clamp(bestX - bestUy * zig, minX, maxX),
      y: clamp(bestY + bestUx * zig, minY, maxY),
      panic: true,
    }
  }

  let side = dx >= 0 ? 1 : -1
  const room = side === 1 ? maxX - paw.x : paw.x - minX
  if (room < spriteSize * 2.5) side = -side
  const bucket = Math.floor((time + index * 173) / 700)
  const spread = hash01(bucket * 31 + index * 7 + creatureCount)
  const depth = hash01(bucket * 17 + index * 13 + 5)
  const farX = paw.x + side * (0.22 + spread * 0.3) * width
  return {
    x: clamp(farX, minX, maxX),
    y: clamp(minY + depth * (maxY - minY), minY, maxY),
    panic: false,
  }
}

/** After a shoo: the school gathers at the front, around the tap, and wiggles. */
export function getCatPawThanksTarget(
  tap: { x: number; y: number },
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
  const angle = (index / Math.max(1, creatureCount)) * Math.PI * 2 + time / 2_400
  const radius = spriteSize * (0.9 + (index % 3) * 0.35)
  const wiggle = Math.sin(time / 180 + index) * spriteSize * 0.06
  return {
    x: clamp(tap.x + Math.cos(angle) * radius + wiggle, minX, maxX),
    y: clamp(tap.y + Math.sin(angle) * radius * 0.7, minY, maxY),
  }
}
