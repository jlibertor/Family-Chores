// The glass is a window onto a wider tank.
//
// With a dozen-plus fish the visible tank got crowded, so the water now extends
// half a tank-width past each edge of the glass. Free swimmers roam the whole
// stretch: they drift off the left, come back in from the right, cross the
// middle on their way somewhere else. On average about half of them are out of
// view at any moment, which is the whole point.
//
// Since 2026-12-28 they no longer wander it at random: tankCast.ts keeps a few
// in view and the rest in the wings, and danioSchool.ts moves the danios as a
// school. This module is still the geometry of the wide water.
//
// Only roaming is wider. Everything anchored to the scene stays where the
// family can see it: plants and eggs, the clams parked on the sand, the crab
// and lobster on the visible floor, and every event — mermaid, conga, chest,
// Sheldon, periscope, shrimp, the hook — is computed in visible coordinates and
// pulls fish back into view when it wants them.

/** How far past each glass edge the water continues, as a fraction of the visible width. */
export const tankOverhang = 0.5

export type HorizontalRange = { left: number; right: number }

/** Where a free swimmer may aim for: the visible tank plus the overhang on each side. */
export function roamingRange(width: number, spriteSize: number): HorizontalRange {
  const margin = spriteSize * 0.7
  const left = -width * tankOverhang + margin
  const right = width * (1 + tankOverhang) - margin
  return { left, right: Math.max(left, right) }
}

/** Where a swimmer must be to be seen: the visible tank only, sprite kept inside the glass. */
export function visibleRange(width: number, spriteSize: number): HorizontalRange {
  const left = spriteSize * 0.7
  return { left, right: Math.max(left, width - spriteSize * 0.7) }
}

export function pickRoamX(width: number, spriteSize: number, random: () => number = Math.random) {
  const { left, right } = roamingRange(width, spriteSize)
  return left + (right - left) * random()
}

/** True when any part of the sprite is inside the glass. */
export function isInView(x: number, width: number, spriteSize: number) {
  const half = spriteSize / 2
  return x + half > 0 && x - half < width
}

/** Share of the roaming stretch that is hidden — what fraction of fish you expect to be out of view. */
export function expectedHiddenShare(width: number, spriteSize: number) {
  const roam = roamingRange(width, spriteSize)
  const seen = visibleRange(width, spriteSize)
  const total = roam.right - roam.left
  return total <= 0 ? 0 : Math.max(0, 1 - (seen.right - seen.left) / total)
}
