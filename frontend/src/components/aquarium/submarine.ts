// The Submarine (tank event V7, second edition — 2026-09-08). The old brass
// periscope is gone; now the whole sub surfaces a little way out of the sand,
// the fore hatch swings open, two divers in deep-dive suits climb out with
// cameras, walk the deck and photograph the fish (flash, flash), then file
// back in through the aft hatch and the sub sinks away. Tap the sub while
// they are shooting and one of them turns to the glass and snaps YOU — that
// is the photo the texting fish sends out (Nemo-Cam), same hand-off as before.
//
// This module is the pure half: the event clock, the visit state machine
// (surface → hatch-open → emerge → shoot → return → hatch-close → sink →
// done), where every diver is at any instant, and the geometry the tick loop
// uses to pose the fish in front of the cameras. Framework-free; the React
// layer in AquariumView.tsx owns timers, DOM, audio and the photo capture.

export type SubmarineMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

const minuteMs = 60_000

// ---------------------------------------------------------------------------
// Schedule: every mood on the same clock (house rule).
// 2026-09-08: a fifth as often as the periscope was (Jeremy: "comes too often
// and is now boring"). The periscope timer was also re-armed on every mood
// change, which quietly restarted its short first-visit delay several times
// a day; the scheduler now runs on one clock per mount.
// ---------------------------------------------------------------------------

export type SubmarineScheduleProfile = {
  firstDelayMinMs: number
  firstDelayMaxMs: number
  repeatDelayMinMs: number
  repeatDelayMaxMs: number
}

export const submarineScheduleProfile: SubmarineScheduleProfile = {
  firstDelayMinMs: 50 * minuteMs,
  firstDelayMaxMs: 100 * minuteMs,
  repeatDelayMinMs: 250 * minuteMs,
  repeatDelayMaxMs: 400 * minuteMs,
}

// When another headline event has the floor at the moment the sub is due,
// try again shortly instead of waiting a whole repeat window.
export const submarineRetryMinMs = 15_000
export const submarineRetryMaxMs = 30_000

export function pickSubmarineDelay(firstVisit: boolean, random: () => number = Math.random) {
  const min = firstVisit ? submarineScheduleProfile.firstDelayMinMs : submarineScheduleProfile.repeatDelayMinMs
  const max = firstVisit ? submarineScheduleProfile.firstDelayMaxMs : submarineScheduleProfile.repeatDelayMaxMs
  return min + random() * (max - min)
}

export function pickSubmarineRetryDelay(random: () => number = Math.random) {
  return submarineRetryMinMs + random() * (submarineRetryMaxMs - submarineRetryMinMs)
}

// ---------------------------------------------------------------------------
// Timings
// ---------------------------------------------------------------------------

export type SubmarinePhase = 'surface' | 'hatch-open' | 'emerge' | 'shoot' | 'return' | 'hatch-close' | 'sink' | 'done'

export const submarineSurfaceMs = 2_600
export const submarineHatchMs = 700
export const diverClimbMs = 1_100
export const diverWalkMs = 1_500
// Gap between the two divers leaving the fore hatch.
export const diverEmergeStaggerMs = 900
// Gap between them heading for the aft hatch — long enough that the first is
// down the ladder before the second arrives.
export const diverReturnStaggerMs = 1_400
// The photo session. Tap the sub any time during it.
export const submarineShootMs = 12_000
// After the capture flash (tap or auto) the crew holds a beat before packing up.
export const submarineSnapHoldMs = 1_300
export const submarineSinkMs = 2_600
// The white flash after a shutter.
export const submarineFlashMs = 180
// Ambient flashes while they shoot (offsets into the session), alternating
// divers. None fire after the capture.
export const submarineAmbientFlashOffsetsMs: readonly number[] = [1_800, 4_000, 5_900, 7_800, 9_600]
export const submarineAmbientFlashStrength = 0.42

export const submarineDiverCount = 2

// ---------------------------------------------------------------------------
// Geometry (fractions of the sub's sprite box unless stated)
// ---------------------------------------------------------------------------

// Where the sub stands, as a fraction of tank width (centre of the hull).
export const submarineX = 0.62
// The deck the divers walk on: y from the top of the sprite box.
export const submarineDeckY = 0.39
export const submarineForeHatchX = 0.34
export const submarineAftHatchX = 0.70
// Where each diver stands to shoot, and which way they face there.
export const diverShootSpots: readonly { x: number; facing: 1 | -1 }[] = [
  { x: 0.15, facing: -1 },
  { x: 0.87, facing: 1 },
]
// The diver who turns to the glass for the capture (tap or auto).
export const submarineCaptureDiver = 1
// Diver height relative to the sprite box height; width relative to height.
export const diverHeightRatio = 0.56
export const diverAspect = 0.62

export type SubmarineVisit = {
  // Unique per visit across reloads and devices — the Worker de-duplicates
  // photo uploads by it (see getSubmarineClientKey).
  id: string
  startedAt: number
  // Set once the capture shutter has fired (tap or auto). Null while still
  // surfacing / emerging / shooting.
  snappedAt: number | null
  // Whether a kid tapped the sub (true) or the crew fired on their own.
  tapped: boolean
}

export type DiverPose = 'hidden' | 'climbing-out' | 'walking' | 'shooting' | 'front' | 'climbing-in'

export type DiverState = {
  index: number
  visible: boolean
  pose: DiverPose
  // Centre of the diver as a fraction of the sprite width.
  x: number
  // 1 = facing right, -1 = facing left. Ignored while `pose` is 'front'.
  facing: 1 | -1
  // 0..1: how much of the diver is above the hatch rim (1 = fully out).
  reveal: number
  // 0..1 burst at this diver's camera (1 right at the shutter).
  flash: number
}

export type SubmarineState = {
  phase: SubmarinePhase
  visible: boolean
  // 0..1: how far the hull is out of the sand.
  extension: number
  foreHatchOpen: boolean
  aftHatchOpen: boolean
  // True while a tap would fire the capture shutter.
  canSnap: boolean
  // 0..1 full-tank flash strength.
  flash: number
  divers: DiverState[]
  // 0..1 progress through the current phase.
  phaseProgress: number
}

// Wall-clock stamp plus a little randomness so two kiosks (or a reload) never
// share a key. Only [A-Za-z0-9._:-] so it passes the Worker's clientKey rule.
export function makeSubmarineVisitId(wallClock: number = Date.now(), random: () => number = Math.random) {
  return `${Math.floor(wallClock).toString(36)}-${Math.floor(random() * 0xffffff).toString(36)}`
}

export function createSubmarineVisit(now: number, id: string = makeSubmarineVisitId()): SubmarineVisit {
  return { id, startedAt: now, snappedAt: null, tapped: false }
}

// ---- The timeline -----------------------------------------------------------

export function getSubmarineEmergeStart(visit: SubmarineVisit) {
  return visit.startedAt + submarineSurfaceMs + submarineHatchMs
}

export function getSubmarineShootStart(visit: SubmarineVisit) {
  return getSubmarineEmergeStart(visit) + (submarineDiverCount - 1) * diverEmergeStaggerMs + diverClimbMs + diverWalkMs
}

// When the capture shutter fires (or fired): the tap time, or near the end of
// the session if nobody tapped.
export function getSubmarineSnapAt(visit: SubmarineVisit) {
  return visit.snappedAt ?? getSubmarineShootStart(visit) + submarineShootMs - submarineSnapHoldMs
}

export function getSubmarineReturnStart(visit: SubmarineVisit) {
  return getSubmarineSnapAt(visit) + submarineSnapHoldMs
}

export function getSubmarineReturnEnd(visit: SubmarineVisit) {
  return getSubmarineReturnStart(visit) + (submarineDiverCount - 1) * diverReturnStaggerMs + diverWalkMs + diverClimbMs
}

export function getSubmarineSinkStart(visit: SubmarineVisit) {
  return getSubmarineReturnEnd(visit) + submarineHatchMs
}

export function getSubmarineEndAt(visit: SubmarineVisit) {
  return getSubmarineSinkStart(visit) + submarineSinkMs
}

export function getSubmarinePhase(visit: SubmarineVisit, now: number): SubmarinePhase {
  if (now < visit.startedAt + submarineSurfaceMs) return 'surface'
  if (now < getSubmarineEmergeStart(visit)) return 'hatch-open'
  if (now < getSubmarineShootStart(visit)) return 'emerge'
  if (now < getSubmarineReturnStart(visit)) return 'shoot'
  if (now < getSubmarineReturnEnd(visit)) return 'return'
  if (now < getSubmarineSinkStart(visit)) return 'hatch-close'
  if (now < getSubmarineEndAt(visit)) return 'sink'
  return 'done'
}

// Fire the capture shutter. Only during the session, and only once; taps at
// any other time return the same visit object.
export function snapSubmarine(visit: SubmarineVisit, now: number, tapped: boolean): SubmarineVisit {
  if (visit.snappedAt !== null) return visit
  if (getSubmarinePhase(visit, now) !== 'shoot') return visit
  return { ...visit, snappedAt: now, tapped }
}

function smoothStep(value: number) {
  const clamped = Math.min(Math.max(value, 0), 1)
  return clamped * clamped * (3 - 2 * clamped)
}

function clamp01(value: number) {
  return Math.min(Math.max(value, 0), 1)
}

// Every ambient flash that has happened by `now`, as {at, diver}. Stops at
// the capture: after the real shutter nobody keeps clicking.
export function getSubmarineAmbientFlashes(visit: SubmarineVisit, now: number) {
  const shootStart = getSubmarineShootStart(visit)
  const snapAt = getSubmarineSnapAt(visit)
  const flashes: { at: number; diver: number }[] = []
  submarineAmbientFlashOffsetsMs.forEach((offset, index) => {
    const at = shootStart + offset
    if (at <= now && at < snapAt) flashes.push({ at, diver: index % submarineDiverCount })
  })
  return flashes
}

function diverAt(visit: SubmarineVisit, index: number, now: number, phase: SubmarinePhase): DiverState {
  const spot = diverShootSpots[index]
  const base: DiverState = { index, visible: false, pose: 'hidden', x: submarineForeHatchX, facing: spot.facing, reveal: 0, flash: 0 }
  if (phase === 'surface' || phase === 'hatch-open' || phase === 'done') return base

  const climbOutStart = getSubmarineEmergeStart(visit) + index * diverEmergeStaggerMs
  const walkOutStart = climbOutStart + diverClimbMs
  const walkOutEnd = walkOutStart + diverWalkMs
  const returnStart = getSubmarineReturnStart(visit) + index * diverReturnStaggerMs
  const walkBackEnd = returnStart + diverWalkMs
  const climbInEnd = walkBackEnd + diverClimbMs

  if (now < climbOutStart) return base
  if (now < walkOutStart) {
    return { ...base, visible: true, pose: 'climbing-out', reveal: smoothStep((now - climbOutStart) / diverClimbMs) }
  }
  if (now < walkOutEnd) {
    const progress = smoothStep((now - walkOutStart) / diverWalkMs)
    const x = submarineForeHatchX + (spot.x - submarineForeHatchX) * progress
    return { ...base, visible: true, pose: 'walking', x, facing: spot.x < submarineForeHatchX ? -1 : 1, reveal: 1 }
  }
  if (now < returnStart) {
    // On the spot, camera up. The capture diver turns to the glass for the
    // hold after the shutter.
    const snapAt = getSubmarineSnapAt(visit)
    const front = index === submarineCaptureDiver && now >= snapAt
    return { ...base, visible: true, pose: front ? 'front' : 'shooting', x: spot.x, facing: spot.facing, reveal: 1 }
  }
  if (now < walkBackEnd) {
    const progress = smoothStep((now - returnStart) / diverWalkMs)
    const x = spot.x + (submarineAftHatchX - spot.x) * progress
    return { ...base, visible: true, pose: 'walking', x, facing: submarineAftHatchX > spot.x ? 1 : -1, reveal: 1 }
  }
  if (now < climbInEnd) {
    return { ...base, visible: true, pose: 'climbing-in', x: submarineAftHatchX, facing: 1, reveal: 1 - smoothStep((now - walkBackEnd) / diverClimbMs) }
  }
  return { ...base, x: submarineAftHatchX }
}

export function getSubmarineState(visit: SubmarineVisit, now: number): SubmarineState {
  const phase = getSubmarinePhase(visit, now)
  const elapsed = now - visit.startedAt
  let extension = 1
  let phaseProgress: number

  if (phase === 'surface') {
    phaseProgress = elapsed / submarineSurfaceMs
    extension = smoothStep(phaseProgress)
  } else if (phase === 'hatch-open') {
    phaseProgress = (elapsed - submarineSurfaceMs) / submarineHatchMs
  } else if (phase === 'emerge') {
    phaseProgress = (now - getSubmarineEmergeStart(visit)) / (getSubmarineShootStart(visit) - getSubmarineEmergeStart(visit))
  } else if (phase === 'shoot') {
    phaseProgress = (now - getSubmarineShootStart(visit)) / (getSubmarineReturnStart(visit) - getSubmarineShootStart(visit))
  } else if (phase === 'return') {
    phaseProgress = (now - getSubmarineReturnStart(visit)) / (getSubmarineReturnEnd(visit) - getSubmarineReturnStart(visit))
  } else if (phase === 'hatch-close') {
    phaseProgress = (now - getSubmarineReturnEnd(visit)) / submarineHatchMs
  } else if (phase === 'sink') {
    phaseProgress = (now - getSubmarineSinkStart(visit)) / submarineSinkMs
    extension = 1 - smoothStep(phaseProgress)
  } else {
    extension = 0
    phaseProgress = 1
  }

  const divers = Array.from({ length: submarineDiverCount }, (_, index) => diverAt(visit, index, now, phase))

  // Flashes: the capture (full strength, capture diver) and the ambient
  // clicks before it (softer, alternating divers).
  let flash = 0
  const snapAt = getSubmarineSnapAt(visit)
  if (visit.snappedAt !== null || phase === 'shoot' || phase === 'return') {
    if (now >= snapAt && now < snapAt + submarineFlashMs) {
      flash = 1 - (now - snapAt) / submarineFlashMs
      divers[submarineCaptureDiver].flash = flash
    }
  }
  for (const ambient of getSubmarineAmbientFlashes(visit, now)) {
    if (now < ambient.at + submarineFlashMs) {
      const strength = 1 - (now - ambient.at) / submarineFlashMs
      flash = Math.max(flash, strength * submarineAmbientFlashStrength)
      divers[ambient.diver].flash = Math.max(divers[ambient.diver].flash, strength)
    }
  }

  const foreHatchOpen = phase === 'hatch-open' || phase === 'emerge' || phase === 'shoot'
  const aftHatchOpen = phase === 'return'

  return {
    phase,
    visible: phase !== 'done',
    extension,
    foreHatchOpen,
    aftHatchOpen,
    canSnap: phase === 'shoot' && visit.snappedAt === null,
    flash: clamp01(flash),
    divers,
    phaseProgress: clamp01(phaseProgress),
  }
}

// ---------------------------------------------------------------------------
// Fish posing
// ---------------------------------------------------------------------------

// Mood only shapes the reaction (never gates the event): a well-fed tank all
// piles in for the photos, a peckish tank sends half, a hungry tank can't be
// bothered.
export function submarinePoseParticipation(mood: SubmarineMood) {
  if (mood === 'happy' || mood === 'content') return 1
  if (mood === 'peckish') return 0.5
  return 0
}

// Which swimmers (by index in the school) join the pose for a participation
// fraction: every one at 1, none at 0, evenly spread in between.
export function submarinePoseIncludes(index: number, participation: number) {
  if (participation >= 1) return true
  if (participation <= 0) return false
  return Math.floor((index + 1) * participation) > Math.floor(index * participation)
}

// Each diver gets a loose cluster in front of the lens (in the direction the
// diver faces): three loose rows fanning out from the camera, each fish
// holding a slot with a small bob so they still look alive. Pixel
// coordinates, clamped so the sprite stays inside the tank.
export function getSubmarinePoseTarget(
  slot: number,
  slotCount: number,
  spriteSize: number,
  width: number,
  height: number,
  time: number,
  cameraX: number,
  cameraY: number,
  facing: 1 | -1,
) {
  const slots = Math.max(1, slotCount)
  const column = slot % 3
  const row = Math.floor(slot / 3)
  const rows = Math.max(1, Math.ceil(slots / 3))
  const spread = Math.min(width * 0.12, spriteSize * 1.3)
  const clusterX = cameraX + facing * Math.min(width * 0.15, spriteSize * 1.5)
  const x = clusterX + facing * column * spread + Math.sin(time / 640 + slot) * 4
  const y = cameraY + (row - (rows - 1) / 2) * Math.min(height * 0.15, spriteSize * 1.1) + Math.cos(time / 720 + slot * 1.3) * 5
  return {
    x: Math.min(Math.max(x, spriteSize * 0.55), Math.max(spriteSize * 0.55, width - spriteSize * 0.55)),
    y: Math.min(Math.max(y, spriteSize * 0.62), Math.max(spriteSize * 0.62, height - spriteSize * 0.9)),
  }
}

// The hull box in px for a tank size: a 2:1 box whose bottom sits on the
// sand line; only the top of the hull ever shows. The node that holds it is
// `submarineHeadroom` taller so the periscope stub is not clipped.
export function getSubmarineSize(tankWidth: number, tankHeight: number) {
  const width = Math.round(Math.min(Math.max(tankWidth * 0.36, 220), 440, tankHeight * 1.1))
  return { width, height: Math.round(width * 0.5) }
}

export const submarineHeadroom = 0.14

// Where a diver's camera lens sits (tank px) for the sprite box and the
// current extension; the box rises out of the sand line at `sandY`.
export function getDiverCameraPoint(
  tankWidth: number,
  sandY: number,
  sprite: { width: number; height: number },
  extension: number,
  diver: DiverState,
) {
  const left = tankWidth * submarineX - sprite.width / 2
  const top = sandY - sprite.height * extension
  const diverHeight = sprite.height * diverHeightRatio
  const diverWidth = diverHeight * diverAspect
  const facing = diver.pose === 'front' ? 0 : diver.facing
  return {
    x: left + diver.x * sprite.width + facing * diverWidth * 0.45,
    y: top + submarineDeckY * sprite.height - diverHeight * 0.58,
  }
}

export const submarineCopy = {
  snapped: '📸 Snap! A diver just took our picture through the glass.',
  savedCooldown: '(photo saved, the fish already texted one recently)',
  savedQuietHours: '(photo saved, the fish are keeping quiet hours)',
  savedNoText: '(photo saved, no text went out)',
} as const

// The client key the Worker de-duplicates photo uploads on.
export function getSubmarineClientKey(visit: SubmarineVisit) {
  return `sub:${visit.id}`
}
