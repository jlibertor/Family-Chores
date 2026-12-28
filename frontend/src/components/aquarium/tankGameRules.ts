// Four tank events added 2026-11-24 (Jeremy: "new events, like the conga and
// the cat paw"): Hide and Seek, Message in a Bottle, Detective Lobster's
// Stakeout and The Rubber Duck. All four are tappable and none of them text.
//
// This file is the pure half: schedules, state machines and where each fish
// should be. TankGames.tsx owns the actors on screen (duck, bottle, bushes,
// hat, stamp); AquariumView's tick loop asks `fishTarget` where to send each
// fish. Times are performance.now() milliseconds throughout, the same clock
// the tick loop runs on. Mood shapes every game but never hides one.

export type GameMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'
export type GameKind = 'hideSeek' | 'bottle' | 'stakeout' | 'duck'

export const gameKinds: readonly GameKind[] = ['hideSeek', 'bottle', 'stakeout', 'duck']

const secondMs = 1_000
const minuteMs = 60_000

// ---------------------------------------------------------------- schedule
// Headline events on the shared clock (eventClock.ts), so each is at least
// fifteen minutes from any other event. Jeremy, 2026-09-23: events were
// "happening way too quickly" - these four are rarer than the chest on
// purpose; with them the tank has eight headline events to rotate through.
export type GameSchedule = { firstMinMs: number; firstMaxMs: number; repeatMinMs: number; repeatMaxMs: number }

export const gameSchedules: Readonly<Record<GameKind, GameSchedule>> = {
  hideSeek: { firstMinMs: 20 * minuteMs, firstMaxMs: 50 * minuteMs, repeatMinMs: 150 * minuteMs, repeatMaxMs: 240 * minuteMs },
  duck: { firstMinMs: 30 * minuteMs, firstMaxMs: 70 * minuteMs, repeatMinMs: 180 * minuteMs, repeatMaxMs: 270 * minuteMs },
  bottle: { firstMinMs: 40 * minuteMs, firstMaxMs: 90 * minuteMs, repeatMinMs: 210 * minuteMs, repeatMaxMs: 300 * minuteMs },
  stakeout: { firstMinMs: 50 * minuteMs, firstMaxMs: 110 * minuteMs, repeatMinMs: 240 * minuteMs, repeatMaxMs: 330 * minuteMs },
}

/** Another event has the floor (or the tab is hidden): look again shortly. */
export const gameRetryMinMs = 20 * secondMs
export const gameRetryMaxMs = 45 * secondMs

export function pickBetween(min: number, max: number, random: () => number = Math.random) {
  return min + (max - min) * random()
}

// ---------------------------------------------------------------- shared
export type GameFish = { id: number; speciesId: string }

/** Where the tick loop should send one fish this frame. */
export type FishTarget = {
  x: number
  y: number
  /** Multiplier on the fish's own cruise speed. */
  speed: number
  /** Which way to face once it has arrived. */
  facing?: 1 | -1
  /** Wiggle while it goes (the tick loop's mood boost). */
  excited?: boolean
}

/** Fish that swim the open water and can take part in a game. */
export function isGameSwimmer(speciesId: string) {
  return speciesId !== 'crab' && speciesId !== 'lobster' && speciesId !== 'clam' && speciesId !== 'pleco'
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max))

/** Where the water's surface sits (matches the feeding frenzy's surface line). */
export function surfaceY(height: number) {
  return Math.max(30, height * 0.1)
}

/** Where things rest on the sand in the middle of the tank. */
export function floorY(height: number) {
  return height * 0.84
}

// ================================================================ The Rubber Duck
// A bath duck drifts across the surface. Fish come up and boop it from below;
// a danio races it. Tap it: it squeaks and spins. Every fifth tap flips it
// upside down, and it stays that way until a fish noses it upright.

export const duckCrossMinMs = 34 * secondMs
export const duckCrossMaxMs = 44 * secondMs
export const duckSqueakMs = 650
export const duckTapsToCapsize = 5
/** A fish has to be at the duck this long before it rights it... */
export const duckRescueMinMs = 1_400
/** ...and if nobody makes it, it bobs back up on its own. */
export const duckCapsizeMaxMs = 7 * secondMs
export const duckRescueRadius = 0.6 // of the rescuer's sprite size
export const duckBoopEveryMs = 2_400

export const duckBoopersByMood: Readonly<Record<GameMood, number>> = {
  happy: 4,
  content: 3,
  peckish: 2,
  hungry: 2,
  very_hungry: 1,
  sad: 1,
}

export type DuckState = {
  kind: 'duck'
  startedAt: number
  direction: 1 | -1
  crossMs: number
  bobPhase: number
  /** Time spent upside down so far (finished capsizes only); the crossing waits for it. */
  pausedMs: number
  taps: number
  squeakUntil: number
  capsizedAt: number | null
  rightedAt: number | null
  boopers: number[]
  racerId: number | null
}

export type DuckPose = {
  visible: boolean
  x: number
  y: number
  /** Degrees of rock on the waves. */
  tilt: number
  capsized: boolean
  squeaking: boolean
  progress: number
}

export function createDuck(now: number, fish: readonly GameFish[], mood: GameMood, random: () => number = Math.random): DuckState {
  const swimmers = fish.filter((entry) => isGameSwimmer(entry.speciesId))
  const racer = swimmers.find((entry) => entry.speciesId === 'danio') ?? null
  const others = swimmers.filter((entry) => entry.id !== racer?.id && entry.speciesId !== 'happy-jellyfish')
  return {
    kind: 'duck',
    startedAt: now,
    direction: random() < 0.5 ? 1 : -1,
    crossMs: pickBetween(duckCrossMinMs, duckCrossMaxMs, random),
    bobPhase: random() * Math.PI * 2,
    pausedMs: 0,
    taps: 0,
    squeakUntil: 0,
    capsizedAt: null,
    rightedAt: null,
    boopers: others.slice(0, duckBoopersByMood[mood]).map((entry) => entry.id),
    racerId: racer?.id ?? null,
  }
}

export function getDuckSize(width: number) {
  return clamp(width * 0.11, 72, 124)
}

export function getDuckPose(state: DuckState, width: number, height: number, now: number): DuckPose {
  const size = getDuckSize(width)
  const capsized = state.capsizedAt !== null
  const travelled = (capsized ? (state.capsizedAt as number) : now) - state.startedAt - state.pausedMs
  const progress = clamp(travelled / state.crossMs, 0, 1)
  const from = state.direction === 1 ? -size : width + size
  const to = state.direction === 1 ? width + size : -size
  const wave = Math.sin(now / 520 + state.bobPhase)
  return {
    visible: now >= state.startedAt && progress < 1,
    x: from + (to - from) * progress,
    y: surfaceY(height) - size * 0.18 + wave * 3.5,
    tilt: capsized ? 0 : Math.sin(now / 760 + state.bobPhase) * 7,
    capsized,
    squeaking: now < state.squeakUntil,
    progress,
  }
}

export type DuckTapEffect = 'squeak' | 'capsize' | 'glug'

export function tapDuck(state: DuckState, now: number): { state: DuckState; effect: DuckTapEffect } {
  // Upside down it only blows a bubble: tapping cannot right it, a fish has to.
  if (state.capsizedAt !== null) return { state, effect: 'glug' }
  const taps = state.taps + 1
  if (taps % duckTapsToCapsize === 0) {
    return { state: { ...state, taps, squeakUntil: now + duckSqueakMs, capsizedAt: now, rightedAt: null }, effect: 'capsize' }
  }
  return { state: { ...state, taps, squeakUntil: now + duckSqueakMs }, effect: 'squeak' }
}

/** Which fish goes to the rescue: the first booper, else the racer. */
export function duckRescuerId(state: DuckState): number | null {
  return state.boopers[0] ?? state.racerId
}

/** Call every frame. `rescuerAtDuck` = the rescuer fish is nose-to-duck right now. */
export function stepDuck(state: DuckState, now: number, rescuerAtDuck: boolean): { state: DuckState; righted: boolean } {
  if (state.capsizedAt === null) return { state, righted: false }
  const upsideDownMs = now - state.capsizedAt
  const rescued = rescuerAtDuck && upsideDownMs >= duckRescueMinMs
  if (!rescued && upsideDownMs < duckCapsizeMaxMs) return { state, righted: false }
  return { state: { ...state, pausedMs: state.pausedMs + upsideDownMs, capsizedAt: null, rightedAt: now }, righted: true }
}

export function isDuckOver(state: DuckState, now: number) {
  return state.capsizedAt === null && now - state.startedAt - state.pausedMs >= state.crossMs
}

export function getDuckFishTarget(
  state: DuckState,
  pose: DuckPose,
  fishId: number,
  spriteSize: number,
  width: number,
  now: number,
): FishTarget | null {
  if (!pose.visible) return null
  const minX = spriteSize * 0.6
  const maxX = width - spriteSize * 0.6
  // Nobody chases it off the glass: fish wait at the edge until it is in view.
  const duckX = clamp(pose.x, minX, maxX)
  const underY = pose.y + spriteSize * 0.62

  if (pose.capsized && fishId === duckRescuerId(state)) {
    return { x: duckX, y: pose.y + spriteSize * 0.42, speed: 5.2, excited: true }
  }
  if (fishId === state.racerId) {
    // The danio insists it is a race and stays a nose ahead.
    const lead = pose.capsized ? 0.4 : 1.5
    return {
      x: clamp(pose.x + state.direction * spriteSize * lead, minX, maxX),
      y: underY + spriteSize * 0.25 + Math.sin(now / 300) * 4,
      speed: 4.6,
      facing: state.direction,
      excited: !pose.capsized,
    }
  }
  const slot = state.boopers.indexOf(fishId)
  if (slot < 0) return null
  const spread = (slot - (state.boopers.length - 1) / 2) * spriteSize * 0.85
  // Each booper takes its turn lunging up at the duck's belly.
  const turn = ((now - state.startedAt + slot * (duckBoopEveryMs / Math.max(1, state.boopers.length))) % duckBoopEveryMs) / duckBoopEveryMs
  const lunge = pose.capsized ? 0 : turn < 0.18 ? Math.sin((turn / 0.18) * Math.PI) : 0
  return {
    x: clamp(duckX + spread, minX, maxX),
    y: underY + spriteSize * 0.35 - lunge * spriteSize * 0.5,
    speed: lunge > 0 ? 5.4 : 3.2,
    excited: lunge > 0,
  }
}

// ================================================================ Message in a Bottle
// A corked bottle sinks to the sand and the fish gather round. Tap it and the
// cork pops and a note unrolls on the glass - this week's Evening Edition
// theme, so the texts and the tank are one world.

export const bottleSinkMs = 6.5 * secondMs
/** How long it waits on the sand to be opened before it floats away. */
export const bottleRestMaxMs = 70 * secondMs
export const bottleNoteMs = 13 * secondMs
export const bottleLeaveMs = 2.2 * secondMs
export const bottleFloatAwayMs = 6 * secondMs

export type BottleState = {
  kind: 'bottle'
  startedAt: number
  /** Tank-local x of where it lands. */
  x: number
  swayPhase: number
  openedAt: number | null
  /** When the note was put away (tap, or the timer). */
  closedAt: number | null
}

export type BottlePhase = 'sinking' | 'resting' | 'open' | 'leaving' | 'floating-away' | 'done'

export type BottlePose = { phase: BottlePhase; x: number; y: number; tilt: number; opacity: number }

export function getBottleSize(width: number) {
  return clamp(width * 0.075, 48, 84)
}

export function createBottle(now: number, width: number, random: () => number = Math.random): BottleState {
  return { kind: 'bottle', startedAt: now, x: width * pickBetween(0.24, 0.76, random), swayPhase: random() * Math.PI * 2, openedAt: null, closedAt: null }
}

export function getBottlePhase(state: BottleState, now: number): BottlePhase {
  const landedAt = state.startedAt + bottleSinkMs
  if (state.openedAt !== null) {
    const closedAt = state.closedAt ?? state.openedAt + bottleNoteMs
    if (now < closedAt) return 'open'
    return now < closedAt + bottleLeaveMs ? 'leaving' : 'done'
  }
  if (now < landedAt) return 'sinking'
  if (now < landedAt + bottleRestMaxMs) return 'resting'
  return now < landedAt + bottleRestMaxMs + bottleFloatAwayMs ? 'floating-away' : 'done'
}

export function getBottlePose(state: BottleState, width: number, height: number, now: number): BottlePose {
  const phase = getBottlePhase(state, now)
  const size = getBottleSize(width)
  const restY = floorY(height) - size * 0.1
  const topY = surfaceY(height)
  if (phase === 'sinking') {
    const t = clamp((now - state.startedAt) / bottleSinkMs, 0, 1)
    const eased = 1 - (1 - t) * (1 - t)
    const sway = Math.sin(t * Math.PI * 3 + state.swayPhase) * (1 - t)
    return { phase, x: state.x + sway * size * 0.9, y: topY + (restY - topY) * eased, tilt: sway * 38 + 12 * (1 - t), opacity: Math.min(1, t * 6) }
  }
  if (phase === 'floating-away') {
    const t = clamp((now - state.startedAt - bottleSinkMs - bottleRestMaxMs) / bottleFloatAwayMs, 0, 1)
    return { phase, x: state.x + Math.sin(t * Math.PI * 2 + state.swayPhase) * size * 0.5, y: restY + (topY - restY) * t, tilt: 70 - t * 50, opacity: 1 - t * t }
  }
  if (phase === 'leaving' || phase === 'done') {
    const closedAt = state.closedAt ?? (state.openedAt ?? now) + bottleNoteMs
    const t = phase === 'done' ? 1 : clamp((now - closedAt) / bottleLeaveMs, 0, 1)
    return { phase, x: state.x, y: restY, tilt: 78, opacity: 1 - t }
  }
  // Resting (and open): lying on its side in the sand, rocking a touch.
  return { phase, x: state.x, y: restY, tilt: 78 + Math.sin(now / 900 + state.swayPhase) * 2.5, opacity: 1 }
}

/** Tap the bottle. Only a bottle that has landed, and is still corked, opens. */
export function openBottle(state: BottleState, now: number): BottleState {
  return getBottlePhase(state, now) === 'resting' ? { ...state, openedAt: now } : state
}

/** Tap the note to put it away early. */
export function closeBottleNote(state: BottleState, now: number): BottleState {
  return getBottlePhase(state, now) === 'open' ? { ...state, closedAt: now } : state
}

/** The school gathers in an arc over the bottle, noses in. */
export function getBottleFishTarget(
  pose: BottlePose,
  slot: number,
  slotCount: number,
  spriteSize: number,
  width: number,
  height: number,
  now: number,
): FishTarget | null {
  if (pose.phase === 'done' || pose.phase === 'leaving' || pose.phase === 'floating-away') return null
  const share = slotCount <= 1 ? 0.5 : slot / (slotCount - 1)
  // Upper half-circle from left (180 deg) over the top to right (360 deg).
  const angle = Math.PI * (1.08 + share * 0.84)
  const ring = spriteSize * (1.25 + (slot % 2) * 0.55)
  const drift = Math.sin(now / 700 + slot) * 4
  const x = clamp(pose.x + Math.cos(angle) * ring * 1.35, spriteSize * 0.6, width - spriteSize * 0.6)
  const y = clamp(pose.y + Math.sin(angle) * ring + drift, spriteSize * 0.7, height * 0.8)
  return { x, y, speed: pose.phase === 'sinking' ? 3 : 3.8, facing: x <= pose.x ? 1 : -1, excited: pose.phase === 'open' }
}

// ================================================================ Hide and Seek
// Benny counts to five with his back turned while everyone ducks behind a
// bush. Tap a bush to flush out whoever is in it. A happy tank hides well; a
// hungry tank hides badly, with tails sticking out.

export const hideSeekCountMs = 5.5 * secondMs
export const hideSeekSeekMs = 42 * secondMs
export const hideSeekFinaleMs = 5 * secondMs
export const hideSeekCountTo = 5
export const hideSeekMaxSpots = 5
/** After the last fish is found the finale starts this soon. */
export const hideSeekAllFoundPauseMs = 900

/** 0 = tucked right in, 1 = barely trying. */
export const hideSloppinessByMood: Readonly<Record<GameMood, number>> = {
  happy: 0,
  content: 0.14,
  peckish: 0.3,
  hungry: 0.5,
  very_hungry: 0.68,
  sad: 0.8,
}

export type HideSpot = { id: number; x: number; y: number }

export type Hider = { fishId: number; spotId: number; foundAt: number | null }

export type HideSeekState = {
  kind: 'hideSeek'
  startedAt: number
  seekerId: number
  spots: HideSpot[]
  hiders: Hider[]
  /** When the last hider was found, if they all were. */
  allFoundAt: number | null
}

export type HideSeekPhase = 'counting' | 'seeking' | 'finale' | 'done'

/**
 * `max` hiding spots along the sand, one per equal lane across the tank. A lane
 * uses a real plant (`plantXs`) when one grows near its middle, so the bushes
 * sit among the plants, and its own centre otherwise. Keeping to the middle
 * 40% of each lane guarantees the bushes never crowd each other.
 */
export function pickHideSpots(plantXs: readonly number[], width: number, height: number, max = hideSeekMaxSpots): HideSpot[] {
  if (width <= 0 || height <= 0 || max <= 0) return []
  const left = width * 0.1
  const lane = (width * 0.8) / max
  const spots: HideSpot[] = []
  for (let id = 0; id < max; id += 1) {
    const centre = left + (id + 0.5) * lane
    const reach = lane * 0.2
    let x = centre
    let best = Infinity
    for (const plantX of plantXs) {
      const off = Math.abs(plantX - centre)
      if (off <= reach && off < best) {
        best = off
        x = plantX
      }
    }
    spots.push({ id, x, y: floorY(height) })
  }
  return spots
}

export function createHideSeek(now: number, fish: readonly GameFish[], spots: readonly HideSpot[], random: () => number = Math.random): HideSeekState | null {
  const swimmers = fish.filter((entry) => isGameSwimmer(entry.speciesId))
  if (swimmers.length < 2 || spots.length === 0) return null
  const seeker = swimmers.find((entry) => entry.speciesId === 'benny-fish') ?? swimmers[0]
  const pool = swimmers.filter((entry) => entry.id !== seeker.id)
  // Shuffle the spots so the same fish is not behind the same bush every game.
  const order = spots.map((spot) => spot.id)
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const hiders = pool.slice(0, spots.length).map((entry, index) => ({ fishId: entry.id, spotId: order[index], foundAt: null }))
  return { kind: 'hideSeek', startedAt: now, seekerId: seeker.id, spots: [...spots], hiders, allFoundAt: null }
}

function hideSeekFinaleAt(state: HideSeekState) {
  const timeUp = state.startedAt + hideSeekCountMs + hideSeekSeekMs
  return state.allFoundAt === null ? timeUp : Math.min(timeUp, state.allFoundAt + hideSeekAllFoundPauseMs)
}

export function getHideSeekPhase(state: HideSeekState, now: number): HideSeekPhase {
  if (now < state.startedAt + hideSeekCountMs) return 'counting'
  const finaleAt = hideSeekFinaleAt(state)
  if (now < finaleAt) return 'seeking'
  return now < finaleAt + hideSeekFinaleMs ? 'finale' : 'done'
}

/** The number in Benny's counting bubble (1..5), or null once he has finished. */
export function getHideSeekCount(state: HideSeekState, now: number): number | null {
  const elapsed = now - state.startedAt
  if (elapsed < 0 || elapsed >= hideSeekCountMs) return null
  return Math.min(hideSeekCountTo, Math.floor((elapsed / hideSeekCountMs) * hideSeekCountTo) + 1)
}

export function hidersLeft(state: HideSeekState) {
  return state.hiders.filter((hider) => hider.foundAt === null).length
}

/** Tap a bush while the fish are hiding. Returns who was flushed out, if anyone. */
export function tapHideSpot(state: HideSeekState, spotId: number, now: number): { state: HideSeekState; foundFishId: number | null } {
  if (getHideSeekPhase(state, now) !== 'seeking') return { state, foundFishId: null }
  const hider = state.hiders.find((entry) => entry.spotId === spotId && entry.foundAt === null)
  if (!hider) return { state, foundFishId: null }
  const hiders = state.hiders.map((entry) => (entry === hider ? { ...entry, foundAt: now } : entry))
  const allFound = hiders.every((entry) => entry.foundAt !== null)
  return { state: { ...state, hiders, allFoundAt: allFound ? now : null }, foundFishId: hider.fishId }
}

export function getHideSeekFishTarget(
  state: HideSeekState,
  fishId: number,
  spriteSize: number,
  width: number,
  height: number,
  now: number,
  mood: GameMood,
): FishTarget | null {
  const phase = getHideSeekPhase(state, now)
  if (phase === 'done') return null

  if (fishId === state.seekerId) {
    if (phase === 'counting') {
      // Nose to the back wall, no peeking.
      return { x: width * 0.5, y: height * 0.36, speed: 4, facing: -1 }
    }
    if (phase === 'seeking') {
      // A slow, suspicious patrol along the bushes. He never finds anyone: that is the kids' job.
      const sweep = Math.sin((now - state.startedAt) / 4_200)
      return { x: width * (0.5 + sweep * 0.34), y: height * 0.56 + Math.sin(now / 1_300) * 10, speed: 1.6 }
    }
    return { x: width * 0.5, y: height * 0.4, speed: 3, excited: true }
  }

  const hider = state.hiders.find((entry) => entry.fishId === fishId)
  if (!hider) return null
  const spot = state.spots.find((entry) => entry.id === hider.spotId)
  if (!spot) return null

  if (hider.foundAt !== null) {
    // Caught: pop straight up out of the bush with an embarrassed wiggle, then swim free.
    if (now - hider.foundAt < 1_600) return { x: spot.x, y: spot.y - spriteSize * 1.5, speed: 6, excited: true }
    return null
  }
  if (phase === 'finale') {
    // Never found: rise up over the bush and take a bow.
    return { x: spot.x, y: spot.y - spriteSize * 1.25 + Math.sin(now / 240 + hider.spotId) * 5, speed: 4, excited: true }
  }
  const sloppy = hideSloppinessByMood[mood]
  const side = hider.spotId % 2 === 0 ? 1 : -1
  return {
    x: clamp(spot.x + side * sloppy * spriteSize * 0.85, spriteSize * 0.6, width - spriteSize * 0.6),
    y: spot.y - spriteSize * (0.3 + sloppy * 0.28),
    speed: phase === 'counting' ? 7 : 3,
    // Head in the bush, so a bad hider's tail is what sticks out.
    facing: side === 1 ? -1 : 1,
  }
}

// ================================================================ Detective Lobster's Stakeout
// The lobster puts on his fedora and works the floor: three clues, each one
// squinted at through the magnifying glass. Tap a clue and he hurries to that
// one next. Then the verdict, stamped on the glass.

export const stakeoutClueCount = 3
export const stakeoutInspectMs = 3.4 * secondMs
export const stakeoutVerdictMs = 7 * secondMs
/** If he has not got round all three by now, he calls it anyway. */
export const stakeoutMaxWorkMs = 75 * secondMs
export const stakeoutArriveRadius = 14

export type StakeoutVerdict = 'closed' | 'open' | 'wanted'

export const stakeoutVerdictByMood: Readonly<Record<GameMood, StakeoutVerdict>> = {
  happy: 'closed',
  content: 'closed',
  peckish: 'open',
  hungry: 'open',
  very_hungry: 'wanted',
  sad: 'wanted',
}

export type StakeoutClue = { id: number; x: number; inspectedAt: number | null }

export type StakeoutState = {
  kind: 'stakeout'
  startedAt: number
  lobsterId: number
  clues: StakeoutClue[]
  /** Clue ids still to visit, next first. */
  queue: number[]
  /** When he started squinting at queue[0], or null while he is still walking to it. */
  inspectingSince: number | null
  verdictAt: number | null
}

export type StakeoutPhase = 'walking' | 'inspecting' | 'verdict' | 'done'

export function createStakeout(now: number, lobsterId: number, lobsterX: number, width: number, random: () => number = Math.random): StakeoutState {
  const clues: StakeoutClue[] = []
  for (let id = 0; id < stakeoutClueCount; id += 1) {
    const lane = (id + 0.5) / stakeoutClueCount
    clues.push({ id, x: width * (0.16 + lane * 0.68 + pickBetween(-0.05, 0.05, random)), inspectedAt: null })
  }
  // Start with whichever is nearest, then work along from there.
  const queue = [...clues].sort((a, b) => Math.abs(a.x - lobsterX) - Math.abs(b.x - lobsterX)).map((clue) => clue.id)
  return { kind: 'stakeout', startedAt: now, lobsterId, clues, queue, inspectingSince: null, verdictAt: null }
}

export function getStakeoutPhase(state: StakeoutState, now: number): StakeoutPhase {
  if (state.verdictAt !== null) return now < state.verdictAt + stakeoutVerdictMs ? 'verdict' : 'done'
  return state.inspectingSince !== null ? 'inspecting' : 'walking'
}

export function currentStakeoutClue(state: StakeoutState): StakeoutClue | null {
  return state.clues.find((clue) => clue.id === state.queue[0]) ?? null
}

/** Call every frame with where the lobster actually is. */
export function stepStakeout(state: StakeoutState, lobsterX: number, now: number): StakeoutState {
  if (state.verdictAt !== null) return state
  if (now - state.startedAt >= stakeoutMaxWorkMs) return { ...state, inspectingSince: null, verdictAt: now }
  const clue = currentStakeoutClue(state)
  if (!clue) return { ...state, inspectingSince: null, verdictAt: now }

  if (state.inspectingSince === null) {
    return Math.abs(lobsterX - stakeoutStandX(clue)) <= stakeoutArriveRadius ? { ...state, inspectingSince: now } : state
  }
  if (now - state.inspectingSince < stakeoutInspectMs) return state
  const clues = state.clues.map((entry) => (entry.id === clue.id ? { ...entry, inspectedAt: now } : entry))
  const queue = state.queue.slice(1)
  return { ...state, clues, queue, inspectingSince: null, verdictAt: queue.length === 0 ? now : null }
}

/** Tap a clue: he drops what he is walking to and hurries to that one next. */
export function tapStakeoutClue(state: StakeoutState, clueId: number): StakeoutState {
  if (state.verdictAt !== null || state.inspectingSince !== null) return state
  if (!state.queue.includes(clueId) || state.queue[0] === clueId) return state
  return { ...state, queue: [clueId, ...state.queue.filter((id) => id !== clueId)] }
}

/** He stands just to the left of a clue, facing it. */
function stakeoutStandX(clue: StakeoutClue) {
  return clue.x - 34
}

export function getStakeoutLobsterTarget(state: StakeoutState, width: number, height: number, now: number): FishTarget | null {
  const phase = getStakeoutPhase(state, now)
  if (phase === 'done') return null
  const y = height * 0.83
  if (phase === 'verdict') {
    // Centre stage, facing the family, for the verdict.
    return { x: width * 0.5, y, speed: 3.4, facing: 1 }
  }
  const clue = currentStakeoutClue(state)
  if (!clue) return null
  return { x: stakeoutStandX(clue), y, speed: phase === 'inspecting' ? 1 : 2.6, facing: 1 }
}

/** The school hangs back and watches him work from a respectful height. */
export function getStakeoutWatcherTarget(
  state: StakeoutState,
  lobsterX: number,
  slot: number,
  slotCount: number,
  spriteSize: number,
  width: number,
  height: number,
  now: number,
): FishTarget | null {
  if (getStakeoutPhase(state, now) === 'done') return null
  const share = slotCount <= 1 ? 0.5 : slot / (slotCount - 1)
  const x = clamp(lobsterX + (share - 0.5) * spriteSize * 1.1 * slotCount, spriteSize * 0.6, width - spriteSize * 0.6)
  const y = height * (0.5 + (slot % 2) * 0.08) + Math.sin(now / 800 + slot) * 5
  return { x, y, speed: 2.2, facing: x <= lobsterX ? 1 : -1 }
}

// ---------------------------------------------------------------- one entry point
export type GameState = DuckState | BottleState | HideSeekState | StakeoutState

export type GameContext = {
  width: number
  height: number
  mood: GameMood
  /** Every creature in the tank, in the tick loop's order. */
  fish: readonly GameFish[]
  /** Where the lobster is right now (stakeout only). */
  lobsterX: number | null
}

/** Where should this fish be, given whichever game is on? null = leave it alone. */
export function getGameFishTarget(state: GameState | null, fish: GameFish, spriteSize: number, context: GameContext, now: number): FishTarget | null {
  if (!state) return null
  const { width, height, mood } = context
  if (state.kind === 'stakeout') {
    if (fish.id === state.lobsterId) return getStakeoutLobsterTarget(state, width, height, now)
    if (!isGameSwimmer(fish.speciesId) || context.lobsterX === null) return null
    const watchers = context.fish.filter((entry) => isGameSwimmer(entry.speciesId))
    return getStakeoutWatcherTarget(state, context.lobsterX, watchers.findIndex((entry) => entry.id === fish.id), watchers.length, spriteSize, width, height, now)
  }
  if (!isGameSwimmer(fish.speciesId)) return null
  if (state.kind === 'duck') return getDuckFishTarget(state, getDuckPose(state, width, height, now), fish.id, spriteSize, width, now)
  if (state.kind === 'hideSeek') return getHideSeekFishTarget(state, fish.id, spriteSize, width, height, now, mood)
  const gatherers = context.fish.filter((entry) => isGameSwimmer(entry.speciesId))
  return getBottleFishTarget(getBottlePose(state, width, height, now), gatherers.findIndex((entry) => entry.id === fish.id), gatherers.length, spriteSize, width, height, now)
}

// ---------------------------------------------------------------- the bottle's note
export type BottleNote = { heading: string; text: string }

/** Used when the tank cannot reach the server for this week's note. */
export const bottleFallbackNotes: readonly BottleNote[] = [
  { heading: 'Found in a bottle', text: 'To whoever finds this: please send flakes. Urgent-ish. - B' },
  { heading: 'Found in a bottle', text: 'Dear diary: today I swam left. Then right. Big day. - the danio' },
  { heading: 'Found in a bottle', text: 'If found, return to the sea. Or just put it back in the tank. Same thing. - Lobster' },
  { heading: 'Found in a bottle', text: 'Roses are red, the gravel is blue, somebody loves you. It is the fish. All of them.' },
]

export function pickFallbackNote(random: () => number = Math.random): BottleNote {
  return bottleFallbackNotes[Math.floor(random() * bottleFallbackNotes.length) % bottleFallbackNotes.length]
}
