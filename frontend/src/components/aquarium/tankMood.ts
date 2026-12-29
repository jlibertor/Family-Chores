export type TankMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

export type TankVocalStyle = 'delight' | 'quiet' | 'complaint' | 'moan'

export type TankMoodBehavior = {
  cruiseSpeedMultiplier: number
  reactionSpeedMultiplier: number
  pauseMinMs: number
  pauseMaxMs: number
  bubbleIntervalMs: number
  vocalIntervalMinMs: number
  vocalIntervalMaxMs: number
  vocalVolume: number
  vocalStyle: TankVocalStyle
  sparkleIntensity: number
  gloomIntensity: number
}

export const tankMoodBehaviors: Readonly<Record<TankMood, TankMoodBehavior>> = {
  happy: {
    cruiseSpeedMultiplier: 1.75,
    reactionSpeedMultiplier: 1.5,
    pauseMinMs: 80,
    pauseMaxMs: 320,
    bubbleIntervalMs: 700,
    vocalIntervalMinMs: 45_000,
    vocalIntervalMaxMs: 90_000,
    vocalVolume: 0.34,
    vocalStyle: 'delight',
    sparkleIntensity: 1,
    gloomIntensity: 0,
  },
  content: {
    cruiseSpeedMultiplier: 1.1,
    reactionSpeedMultiplier: 1,
    pauseMinMs: 280,
    pauseMaxMs: 850,
    bubbleIntervalMs: 1_100,
    vocalIntervalMinMs: 210_000,
    vocalIntervalMaxMs: 330_000,
    vocalVolume: 0.16,
    vocalStyle: 'quiet',
    sparkleIntensity: 0.18,
    gloomIntensity: 0,
  },
  peckish: {
    cruiseSpeedMultiplier: 0.82,
    reactionSpeedMultiplier: 0.82,
    pauseMinMs: 750,
    pauseMaxMs: 1_500,
    bubbleIntervalMs: 1_450,
    vocalIntervalMinMs: 180_000,
    vocalIntervalMaxMs: 300_000,
    vocalVolume: 0.18,
    // Peckish is "could eat", not "suffering" — no complaint vocals until the
    // tank is actually hungry. Ambient bubbles still play.
    vocalStyle: 'quiet',
    sparkleIntensity: 0,
    gloomIntensity: 0.12,
  },
  hungry: {
    cruiseSpeedMultiplier: 0.58,
    reactionSpeedMultiplier: 0.62,
    pauseMinMs: 1_400,
    pauseMaxMs: 2_800,
    bubbleIntervalMs: 1_950,
    vocalIntervalMinMs: 105_000,
    vocalIntervalMaxMs: 190_000,
    vocalVolume: 0.23,
    vocalStyle: 'complaint',
    sparkleIntensity: 0,
    gloomIntensity: 0.35,
  },
  very_hungry: {
    cruiseSpeedMultiplier: 0.34,
    reactionSpeedMultiplier: 0.42,
    pauseMinMs: 2_600,
    pauseMaxMs: 4_800,
    bubbleIntervalMs: 2_650,
    vocalIntervalMinMs: 45_000,
    vocalIntervalMaxMs: 90_000,
    vocalVolume: 0.31,
    vocalStyle: 'moan',
    sparkleIntensity: 0,
    gloomIntensity: 0.7,
  },
  sad: {
    cruiseSpeedMultiplier: 0.18,
    reactionSpeedMultiplier: 0.27,
    pauseMinMs: 4_200,
    pauseMaxMs: 7_200,
    bubbleIntervalMs: 3_600,
    vocalIntervalMinMs: 20_000,
    vocalIntervalMaxMs: 45_000,
    vocalVolume: 0.42,
    vocalStyle: 'moan',
    sparkleIntensity: 0,
    gloomIntensity: 1,
  },
}

export function getTankMoodBehavior(mood: TankMood): TankMoodBehavior {
  return tankMoodBehaviors[mood]
}

/**
 * Whether a hungry tank cries. Off since 2026-12-28: a hungry tank complained
 * every two or three minutes, a very hungry one every minute or so and a
 * starving one every twenty to forty-five seconds, which was too much
 * (Jeremy). The tank's characters now say a short line in their own voices
 * instead, far less often: see hungryLines.ts. The old clips and the vocal
 * timing in the table above are kept, so setting this back to true brings the
 * cries back alongside the lines.
 */
export const hungryTankCries = false

/** The recorded clips a mood can call for. */
export type MoodVocalCue = 'fish-delight' | 'small-creature-happy' | 'tank-grumble' | 'hungry-complaint'

/** True when a mood makes a sound of its own from time to time. */
export function moodHasVocal(style: TankVocalStyle, cries: boolean = hungryTankCries): boolean {
  return style === 'delight' || (cries && style !== 'quiet')
}

/**
 * The clip for a mood vocal that has come due, or null when the tank stays
 * quiet. `roll` is a random number from 0 up to 1. A happy tank cheers; a
 * hungry one cries only when `cries` is on.
 */
export function moodVocalCue(style: TankVocalStyle, roll: number, cries: boolean = hungryTankCries): MoodVocalCue | null {
  if (!moodHasVocal(style, cries)) return null
  if (style === 'delight') return roll < 0.7 ? 'fish-delight' : 'small-creature-happy'
  if (style === 'moan') return roll < 0.65 ? 'tank-grumble' : 'hungry-complaint'
  return roll < 0.7 ? 'hungry-complaint' : 'tank-grumble'
}
