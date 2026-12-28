export type FishHookMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

export type FishHookProfile = {
  cycleMs: number
  wormChance: number
  captureChance: number
}

const minuteMs = 60_000

// captureChance here is the *base* per-baited-cycle chance for a comfortably
// populated tank; the Worker owns the real roll and adds a crowding bonus
// (+6% per fish over 8, capped at 60%). The client only needs to know whether
// a cycle CAN take a fish (captureChance > 0) so it asks the server, and the
// cycleMs values must match the Worker's so both derive the same cycleKey.
// Since 2026-08-16 a merely hungry tank (one chore done) can lose a fish too.
export const fishHookProfiles: Readonly<Record<FishHookMood, FishHookProfile | null>> = {
  happy: null,
  content: null,
  peckish: { cycleMs: 15 * minuteMs, wormChance: 0, captureChance: 0 },
  hungry: { cycleMs: 10 * minuteMs, wormChance: 0.75, captureChance: 0.05 },
  very_hungry: { cycleMs: 7 * minuteMs, wormChance: 1, captureChance: 0.1 },
  sad: { cycleMs: 5 * minuteMs, wormChance: 1, captureChance: 0.2 },
}

// Captures only happen in the evening (local time, from this hour until
// midnight): morning/overnight hunger never costs a fish. The Worker enforces
// the same rule; the client mirrors it so the hook only LOOKS dangerous when
// it actually is.
export const fishHookCaptureOpensAtHour = 17

export function isFishHookCaptureWindowOpen(wallClockTime: number, localHour = new Date(wallClockTime).getHours()) {
  return localHour >= fishHookCaptureOpensAtHour
}

// Kept as the default/longest active interval for callers that need a reference value.
export const fishHookCycleMs = 15 * minuteMs
export const fishHookLowerMs = 3_600
export const fishHookHoldMs = 20_000
export const fishHookRetractMs = 3_400
export const fishHookActiveMs = fishHookLowerMs + fishHookHoldMs + fishHookRetractMs

export type ManualFishHookDrop = {
  startedAt: number
  hasWorm: boolean
  canTakeFish?: boolean
}

export type AutomaticFishHookCycle = {
  cycleKey: string
  cycleId: number
  mood: FishHookMood
  cycleMs: number
  hasWorm: boolean
  canTakeFish: boolean
}

export type FishHookPosition = {
  visible: boolean
  x: number
  y: number
  attraction: number
  hasWorm: boolean
  canTakeFish: boolean
  takeReady: boolean
}

export function getFishHookProfile(mood: FishHookMood): FishHookProfile | null {
  return fishHookProfiles[mood]
}

export function getAutomaticFishHookCycle(
  wallClockTime: number,
  mood: FishHookMood,
  currentCycle: AutomaticFishHookCycle | null,
  random: () => number = Math.random,
  localHour: number = new Date(wallClockTime).getHours(),
): AutomaticFishHookCycle | null {
  const profile = getFishHookProfile(mood)
  if (!profile) return null

  const cycleId = Math.floor(wallClockTime / profile.cycleMs)
  const cycleKey = `${mood}:${cycleId}`
  if (currentCycle?.cycleKey === cycleKey) return currentCycle

  const hasWorm = profile.wormChance >= 1
    || (profile.wormChance > 0 && random() < profile.wormChance)
  // The Worker owns the authoritative capture roll. The client only marks
  // evening baited hooks as capable of asking for that idempotent server result.
  const canTakeFish = hasWorm && profile.captureChance > 0 && isFishHookCaptureWindowOpen(wallClockTime, localHour)

  return {
    cycleKey,
    cycleId,
    mood,
    cycleMs: profile.cycleMs,
    hasWorm,
    canTakeFish,
  }
}

function smoothStep(value: number) {
  return value * value * (3 - 2 * value)
}

function hiddenFishHook(): FishHookPosition {
  return {
    visible: false,
    x: 0,
    y: 0,
    attraction: 0,
    hasWorm: false,
    canTakeFish: false,
    takeReady: false,
  }
}

export function getFishHookPosition(
  width: number,
  height: number,
  animationTime: number,
  wallClockTime: number,
  automaticCycle: AutomaticFishHookCycle | null,
  manualDrop: ManualFishHookDrop | null = null,
): FishHookPosition {
  if (!manualDrop && !automaticCycle) return hiddenFishHook()

  const phase = manualDrop
    ? animationTime - manualDrop.startedAt
    : wallClockTime % (automaticCycle?.cycleMs ?? fishHookCycleMs)
  if (phase < 0 || phase >= fishHookActiveMs) return hiddenFishHook()

  const targetY = height * 0.6
  const x = width * 0.58 + Math.sin(animationTime / 2600) * Math.min(34, width * 0.04)
  let progress = 1

  if (phase < fishHookLowerMs) {
    progress = smoothStep(phase / fishHookLowerMs)
  } else if (phase > fishHookLowerMs + fishHookHoldMs) {
    progress = 1 - smoothStep((phase - fishHookLowerMs - fishHookHoldMs) / fishHookRetractMs)
  }

  const hasWorm = manualDrop?.hasWorm ?? automaticCycle?.hasWorm ?? false
  const canTakeFish = manualDrop?.canTakeFish ?? automaticCycle?.canTakeFish ?? false

  return {
    visible: true,
    x,
    y: targetY * progress,
    attraction: hasWorm ? Math.min(1, progress * 1.35) : 0,
    hasWorm,
    canTakeFish,
    takeReady: canTakeFish
      && phase >= fishHookLowerMs
      && phase < fishHookLowerMs + fishHookHoldMs,
  }
}
