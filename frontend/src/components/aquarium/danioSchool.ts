// The danios swim as a school.
//
// Each danio used to wander by itself like every other fish. Now the school
// has one roaming point that all of them share, and each fish keeps a slot
// near it: a loose, shifting cluster that sweeps across the glass, out into
// the wings (wideTank.ts) and back. A single danio is a school of one.
//
// The view moves the roaming point once a frame with `stepSchool` and sends
// each danio after its `schoolSlot`. Events still take the fish over when they
// want them; when the event ends they race back to their slots.
//
// Free of React and the DOM. `stepSchool` changes the school it is given.

export type School = {
  x: number
  y: number
  targetX: number
  targetY: number
  /** px per ms */
  speed: number
  facing: 1 | -1
  pauseUntil: number
}

export type SchoolWater = {
  width: number
  height: number
  spriteSize: number
  /** How far the water runs past each edge of the glass, as a share of the width. */
  overhang: number
}

/** Of the places the school heads for, this share are in view; the rest are in the wings. */
export const schoolInViewShare = 0.65

function between(min: number, max: number, random: () => number) {
  return min + (max - min) * random()
}

function schoolHeights(water: SchoolWater) {
  // Room above and below for the fish at the edge of the cluster.
  const top = water.spriteSize * 1.5
  return { top, bottom: Math.max(top, water.height - water.spriteSize * 2.1) }
}

export function pickSchoolTarget(water: SchoolWater, random: () => number = Math.random, inViewOnly = false) {
  const { top, bottom } = schoolHeights(water)
  const y = between(top, bottom, random)
  const margin = water.spriteSize * 1.4
  if (inViewOnly || random() < schoolInViewShare) {
    return { x: between(margin, Math.max(margin, water.width - margin), random), y }
  }
  // Far enough out that the whole cluster is hidden.
  const near = water.spriteSize * 2.4
  const far = Math.max(near, water.width * water.overhang - water.spriteSize * 1.6)
  const out = between(near, far, random)
  return { x: random() < 0.5 ? -out : water.width + out, y }
}

/** A school that starts in view, already on its way somewhere. */
export function createSchool(water: SchoolWater, random: () => number = Math.random): School {
  const start = pickSchoolTarget(water, random, true)
  const target = pickSchoolTarget(water, random)
  return {
    x: start.x,
    y: start.y,
    targetX: target.x,
    targetY: target.y,
    speed: between(0.034, 0.054, random),
    facing: target.x >= start.x ? 1 : -1,
    pauseUntil: 0,
  }
}

export type SchoolPace = {
  /** Multiplies the cruising speed (the tank's mood, or drowsiness). */
  speed?: number
  /** Multiplies how long the school idles between trips. */
  pause?: number
}

/** Move the roaming point on by `delta` ms. */
export function stepSchool(school: School, delta: number, now: number, water: SchoolWater, random: () => number = Math.random, pace: SchoolPace = {}) {
  if (now < school.pauseUntil) return
  const dx = school.targetX - school.x
  const dy = school.targetY - school.y
  const distance = Math.hypot(dx, dy)
  if (distance < 5) {
    const next = pickSchoolTarget(water, random)
    school.targetX = next.x
    school.targetY = next.y
    school.speed = between(0.034, 0.054, random)
    if (Math.abs(next.x - school.x) > 4) school.facing = next.x >= school.x ? 1 : -1
    school.pauseUntil = now + between(500, 2_600, random) * (pace.pause ?? 1)
    return
  }
  const step = Math.min(distance, school.speed * (pace.speed ?? 1) * delta)
  school.x += (dx / distance) * step
  school.y += (dy / distance) * step
  if (Math.abs(dx) > 4) school.facing = dx >= 0 ? 1 : -1
}

const goldenAngle = 2.399963

/**
 * Where danio number `index` of `count` belongs: a sunflower cluster around
 * the roaming point, wider than it is tall, breathing a little so the fish
 * are never quite still. The first danio is the point itself.
 */
export function schoolSlot(school: Pick<School, 'x' | 'y'>, index: number, count: number, now: number, spriteSize: number) {
  if (count <= 1 || index <= 0) return { x: school.x, y: school.y }
  const spread = spriteSize * 0.62
  const radius = spread * Math.sqrt(index)
  const angle = index * goldenAngle
  const sway = spriteSize * 0.12
  return {
    x: school.x + Math.cos(angle) * radius + Math.sin(now / 900 + index * 1.7) * sway,
    y: school.y + Math.sin(angle) * radius * 0.72 + Math.cos(now / 1_100 + index * 1.3) * sway * 0.8,
  }
}

/** The furthest a slot can be from the roaming point, for a school of `count`. */
export function schoolReach(count: number, spriteSize: number) {
  if (count <= 1) return 0
  return spriteSize * 0.62 * Math.sqrt(count - 1) + spriteSize * 0.12
}

/**
 * How fast a danio chases its slot, in px per ms: in step with the school
 * when it is close, flat out when it has been left behind (after an event, or
 * a tap sent it off).
 */
export function slotChaseSpeed(distance: number, schoolSpeed: number) {
  return Math.min(0.26, Math.max(schoolSpeed * 1.35, distance * 0.0045))
}
