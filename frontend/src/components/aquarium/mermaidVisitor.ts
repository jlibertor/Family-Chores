export type MermaidMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

// The mermaid visits every tank on the same schedule — roughly every 45 to 60
// minutes — regardless of mood. (She used to skip hungry tanks entirely; after
// weeks in production nobody had ever spotted her.) Halved from 90–120 on
// 2026-08-18: she was still too rare to catch by chance.
export type MermaidScheduleProfile = {
  firstDelayMinMs: number
  firstDelayMaxMs: number
  repeatDelayMinMs: number
  repeatDelayMaxMs: number
}

const minuteMs = 60_000

const mermaidSchedule: MermaidScheduleProfile = {
  // 2026-09-23: tripled (Jeremy: events "way too quickly"); the clock is now
  // shared and survives remounts / mood changes — see eventClock.ts.
  firstDelayMinMs: 15 * minuteMs,
  firstDelayMaxMs: 30 * minuteMs,
  repeatDelayMinMs: 135 * minuteMs,
  repeatDelayMaxMs: 180 * minuteMs,
}

export const mermaidScheduleProfiles: Readonly<Record<MermaidMood, MermaidScheduleProfile>> = {
  happy: mermaidSchedule,
  content: mermaidSchedule,
  peckish: mermaidSchedule,
  hungry: mermaidSchedule,
  very_hungry: mermaidSchedule,
  sad: mermaidSchedule,
}

// When another headline event is on screen at the moment she is due, retry
// shortly instead of waiting a whole repeat window.
export const mermaidRetryMinMs = 15_000
export const mermaidRetryMaxMs = 30_000

export const mermaidVisitDurationMinMs = 14_000
export const mermaidVisitDurationMaxMs = 18_000
export const mermaidWavePauseMs = 1_800
export const mermaidMaxWaves = 3
export const mermaidLaneMin = 0.3
export const mermaidLaneMax = 0.55

export type MermaidVisit = {
  id: number
  startedAt: number
  durationMs: number
  direction: 1 | -1
  laneY: number
  bobPhase: number
  // Wave pauses stretch the visit: pausedMsTotal accumulates committed pause
  // time and wavingUntil marks the pause currently in progress (0 = none).
  pausedMsTotal: number
  wavingUntil: number
  waveCount: number
}

export type MermaidPosition = {
  visible: boolean
  x: number
  y: number
  facing: 1 | -1
  waving: boolean
  progress: number
}

export function getMermaidScheduleProfile(mood: MermaidMood): MermaidScheduleProfile {
  return mermaidScheduleProfiles[mood]
}

export function createMermaidVisit(startedAt: number, random: () => number = Math.random): MermaidVisit {
  return {
    id: Math.floor(startedAt),
    startedAt,
    durationMs: mermaidVisitDurationMinMs + random() * (mermaidVisitDurationMaxMs - mermaidVisitDurationMinMs),
    direction: random() < 0.5 ? 1 : -1,
    laneY: mermaidLaneMin + random() * (mermaidLaneMax - mermaidLaneMin),
    bobPhase: random() * Math.PI * 2,
    pausedMsTotal: 0,
    wavingUntil: 0,
    waveCount: 0,
  }
}

// A tap mid-visit earns a wave: she pauses in place for the wave, then resumes
// her crossing. Taps during a wave (or past the wave budget) leave the visit
// unchanged so mashing the glass can't freeze her on screen forever.
export function registerMermaidWave(visit: MermaidVisit, now: number): MermaidVisit {
  if (now < visit.wavingUntil) return visit
  if (visit.waveCount >= mermaidMaxWaves) return visit
  return {
    ...visit,
    pausedMsTotal: visit.pausedMsTotal + mermaidWavePauseMs,
    wavingUntil: now + mermaidWavePauseMs,
    waveCount: visit.waveCount + 1,
  }
}

function smoothStep(value: number) {
  const clamped = Math.min(Math.max(value, 0), 1)
  return clamped * clamped * (3 - 2 * clamped)
}

function hiddenMermaid(): MermaidPosition {
  return { visible: false, x: 0, y: 0, facing: 1, waving: false, progress: 0 }
}

export function getMermaidPosition(
  visit: MermaidVisit | null,
  width: number,
  height: number,
  animationTime: number,
): MermaidPosition {
  if (!visit || width <= 0 || height <= 0) return hiddenMermaid()

  const elapsed = animationTime - visit.startedAt
  if (elapsed < 0) return hiddenMermaid()

  // Travel time excludes committed pauses; the in-progress remainder is added
  // back so x freezes exactly for the duration of an active wave.
  const wavePauseRemaining = Math.max(0, visit.wavingUntil - animationTime)
  const travelElapsed = elapsed - visit.pausedMsTotal + wavePauseRemaining
  if (travelElapsed >= visit.durationMs) return hiddenMermaid()

  const progress = Math.min(Math.max(travelElapsed / visit.durationMs, 0), 1)
  const eased = smoothStep(progress)
  const margin = Math.max(90, width * 0.12)
  const span = width + margin * 2
  const x = visit.direction === 1 ? -margin + eased * span : width + margin - eased * span
  const y = visit.laneY * height + Math.sin(animationTime / 920 + visit.bobPhase) * height * 0.028

  return {
    visible: true,
    x,
    y,
    facing: visit.direction,
    waving: wavePauseRemaining > 0,
    progress,
  }
}

// Fish fall in behind her in a loose trailing escort: staggered slots behind
// her direction of travel, fanned across three rows, with a gentle per-fish
// wander so the escort reads as excited fish rather than a rigid formation.
export function getMermaidEscortTarget(
  position: { x: number; y: number; facing: 1 | -1 },
  index: number,
  spriteSize: number,
  time: number,
) {
  const slot = index % 4
  const row = (index % 3) - 1

  return {
    x: position.x - position.facing * spriteSize * (1.15 + slot * 0.55) + Math.sin(time / 760 + index) * 6,
    y: position.y + row * spriteSize * 0.45 + Math.cos(time / 840 + index * 1.3) * 7,
  }
}

export function getMermaidSize(tankWidth: number) {
  return Math.round(Math.min(Math.max(tankWidth * 0.155, 128), 196))
}
