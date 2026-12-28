// The Shrimp Crew (tank event V8). Freshwater shrimp who move in ONLY while
// the tank is happy or content — a living reward for a well-fed tank, and the
// deliberate exception to the "mood never hides an event" house rule: being
// mood-gated is their entire job.
//
// They are residents, not a drive-by event. While the mood holds they hover
// around the plant clumps, drift slow patrols, tip nose-down to graze the
// sand, and occasionally hop-dart (shrimp gonna shrimp). Tapping one draws a
// reaction from a shuffle-bag of seven — no repeats until all seven have
// played, and never the same one twice in a row.
//
// Framework-free: positions are fractions of the tank (0..1); the React layer
// multiplies by width/height, owns the DOM nodes and the WebAudio squeaks.

export type ShrimpMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

// ---------------------------------------------------------------------------
// Who shows up, and when
// ---------------------------------------------------------------------------

export type ShrimpMorph = 'cherry' | 'lemon' | 'blueberry'

export const shrimpMorphOrder: readonly ShrimpMorph[] = ['cherry', 'lemon', 'blueberry']

export const shrimpMorphLabels: Readonly<Record<ShrimpMorph, string>> = {
  cherry: 'Cherry',
  lemon: 'Lemon',
  blueberry: 'Blueberry',
}

// 3 shrimp when the tank is happy, 2 when content, none otherwise.
export function getShrimpCountForMood(mood: ShrimpMood) {
  if (mood === 'happy') return 3
  if (mood === 'content') return 2
  return 0
}

export function getShrimpMorphsForCount(count: number): ShrimpMorph[] {
  return shrimpMorphOrder.slice(0, Math.max(0, Math.min(count, shrimpMorphOrder.length)))
}

// The mood has to hold for a couple of minutes before the crew drifts in, so
// a tank bouncing on a mood boundary doesn't strobe shrimp in and out.
export const shrimpArrivalDebounceMs = 120_000
// How long the leave animation gets before the node is removed.
export const shrimpLeaveMs = 1_800
// The `Test shrimp` button forces the crew in for this long, any mood.
export const shrimpTestVisitMs = 180_000

export const shrimpCopy = {
  arrive: 'The shrimp crew is here! Things must be going well. 🦐',
  leave: "The shrimp have wandered off. They'll be back when the tank cheers up.",
} as const

// ---------------------------------------------------------------------------
// Tap reactions — the shuffle-bag of seven
// ---------------------------------------------------------------------------

export type ShrimpReactionKind =
  | 'backflip'
  | 'pirouette'
  | 'look'
  | 'dance'
  | 'squeak'
  | 'zoomies'
  | 'peek'

export const shrimpReactionKinds: readonly ShrimpReactionKind[] = [
  'backflip',
  'pirouette',
  'look',
  'dance',
  'squeak',
  'zoomies',
  'peek',
]

// Must match the CSS animation durations in App.css.
export const shrimpReactionDurationsMs: Readonly<Record<ShrimpReactionKind, number>> = {
  backflip: 950,
  pirouette: 1_500,
  look: 1_700,
  dance: 1_600,
  squeak: 1_100,
  zoomies: 1_700,
  peek: 2_000,
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = items.slice()
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[copy[index], copy[swap]] = [copy[swap], copy[index]]
  }
  return copy
}

// A fresh bag holds all seven reactions in shuffled order; draws pop from the
// end. When the bag runs dry it refills, and if the refill would hand out the
// same reaction that just played, that one is pushed to the bottom.
export function refillShrimpReactionBag(random: () => number = Math.random, lastDrawn: ShrimpReactionKind | null = null): ShrimpReactionKind[] {
  const bag = shuffled(shrimpReactionKinds, random)
  if (lastDrawn !== null && bag[bag.length - 1] === lastDrawn && bag.length > 1) {
    const last = bag.pop() as ShrimpReactionKind
    bag.unshift(last)
  }
  return bag
}

export function drawShrimpReaction(
  bag: readonly ShrimpReactionKind[],
  random: () => number = Math.random,
  lastDrawn: ShrimpReactionKind | null = null,
): { kind: ShrimpReactionKind; bag: ShrimpReactionKind[] } {
  const working = bag.length > 0 ? bag.slice() : refillShrimpReactionBag(random, lastDrawn)
  const kind = working.pop() as ShrimpReactionKind
  return { kind, bag: working }
}

// ---------------------------------------------------------------------------
// Ambient life — where a shrimp wanders when nobody is tapping it
// ---------------------------------------------------------------------------

export type ShrimpBehavior = 'hover' | 'drift' | 'graze' | 'dart'

export type ShrimpSide = 'left' | 'right'

// hover near the home plants most of the time, graze the sand a fair bit,
// drift across occasionally, hop-dart rarely.
export function pickShrimpBehavior(random: () => number = Math.random): ShrimpBehavior {
  const roll = random()
  if (roll < 0.4) return 'hover'
  if (roll < 0.68) return 'graze'
  if (roll < 0.88) return 'drift'
  return 'dart'
}

function between(random: () => number, min: number, max: number) {
  return min + random() * (max - min)
}

// Target point (fractions of the tank) for the next ambient leg. `from` is
// where the shrimp is now — darts hop a short distance from there.
export function getShrimpBehaviorTarget(
  behavior: ShrimpBehavior,
  side: ShrimpSide,
  from: { x: number; y: number },
  random: () => number = Math.random,
): { x: number; y: number } {
  if (behavior === 'hover') {
    return side === 'left'
      ? { x: between(random, 0.06, 0.22), y: between(random, 0.34, 0.62) }
      : { x: between(random, 0.78, 0.94), y: between(random, 0.34, 0.62) }
  }
  if (behavior === 'graze') {
    const x = side === 'left' ? between(random, 0.08, 0.55) : between(random, 0.45, 0.92)
    return { x, y: between(random, 0.74, 0.8) }
  }
  if (behavior === 'drift') {
    return { x: between(random, 0.25, 0.75), y: between(random, 0.3, 0.6) }
  }
  // dart: a quick hop near the current spot, clamped to open water.
  return {
    x: Math.min(0.94, Math.max(0.06, from.x + between(random, -0.12, 0.12))),
    y: Math.min(0.78, Math.max(0.2, from.y + between(random, -0.1, 0.1))),
  }
}

// Fractions of tank width per millisecond. Darts are the shrimp flick;
// everything else is unhurried.
export const shrimpBehaviorSpeed: Readonly<Record<ShrimpBehavior, number>> = {
  hover: 0.00008,
  drift: 0.00007,
  graze: 0.00009,
  dart: 0.00055,
}

export const shrimpMinTravelMs = 200

// How long a shrimp lingers at the target before picking the next leg.
export const shrimpHoldMsRange: Readonly<Record<ShrimpBehavior, readonly [number, number]>> = {
  hover: [2_500, 6_000],
  drift: [1_200, 3_000],
  graze: [3_000, 7_000],
  dart: [150, 400],
}

export function getShrimpTravelMs(
  from: { x: number; y: number },
  to: { x: number; y: number },
  behavior: ShrimpBehavior,
) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  return Math.max(shrimpMinTravelMs, distance / shrimpBehaviorSpeed[behavior])
}

export function getShrimpHoldMs(behavior: ShrimpBehavior, random: () => number = Math.random) {
  const [min, max] = shrimpHoldMsRange[behavior]
  return between(random, min, max)
}

// Home side per morph so the crew spreads out: cherry haunts the left plants,
// lemon the right, blueberry roams from the left.
export const shrimpHomeSides: Readonly<Record<ShrimpMorph, ShrimpSide>> = {
  cherry: 'left',
  lemon: 'right',
  blueberry: 'left',
}

// Entry / exit slip in behind the home plants at sand level.
export function getShrimpEntryPoint(side: ShrimpSide): { x: number; y: number } {
  return side === 'left' ? { x: -0.08, y: 0.7 } : { x: 1.08, y: 0.7 }
}

// Shrimp sprite size in px for a tank width.
export function getShrimpSize(tankWidth: number) {
  return Math.round(Math.min(Math.max(tankWidth * 0.075, 46), 84))
}
