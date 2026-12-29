// A hungry tank asks for food in words (2026-12-28, Jeremy).
//
// The tank used to cry when it was hungry: a complaint every couple of
// minutes, a moan every twenty to forty-five seconds when starving. That was
// switched off (tankMood.ts, `hungryTankCries`). Now and then one of the
// tank's six talking characters says a short line in its own voice instead.
//
//   - The lines are recorded clips, not live speech. The tank has no parent
//     PIN, so it cannot ask a cloud voice for anything; the clips are made
//     once with the talking fish lab's voices by
//     scripts/generate-hungry-lines.mjs and played like any other tank sound
//     (tankSounds.ts builds a cue for every character and tier from this file).
//   - At most six times a day, half an hour apart, between 6 pm and 9 pm:
//     Jeremy's rule, and the window is his to change in Parent setup (the
//     Worker keeps it, worker/src/hungryLineSettings.ts, and sends it with
//     the tank poll). The window is the only quiet-hours rule there is: in
//     winter the tank is already drowsy by 7 pm and the lines still play.
//   - They take turns, and only a character that is in the tank speaks.
//
// The words below are also the caption shown while a clip plays, and what the
// generator reads aloud: change a line here, then run the generator again.
// Pure module, no DOM, so it is tested with node --test.

import type { TankMood } from './tankMood'

/** The tank's talking characters, in the order they take turns. The same ids as the talking fish lab. */
export const talkerIds = ['benny', 'pufferfish', 'gus', 'sheldon', 'crab', 'jellyfish'] as const
export type TalkerId = (typeof talkerIds)[number]

export const talkerNames: Record<TalkerId, string> = {
  benny: 'Benny',
  pufferfish: 'Pufferfish',
  gus: 'Gus',
  sheldon: 'Sheldon',
  crab: 'Crab',
  jellyfish: 'Jellyfish',
}

/** `hungry` is a nudge; `urgent` is for a very hungry or starving tank. */
export const hungryTiers = ['hungry', 'urgent'] as const
export type HungryTier = (typeof hungryTiers)[number]

/**
 * What each character says. Short, in character, kind, and about chores:
 * the tank is fed when the family does them. Nothing here should make a
 * child feel bad; it is a nudge from a cartoon, not a complaint.
 */
export const hungryLines: Record<TalkerId, Record<HungryTier, readonly string[]>> = {
  benny: {
    hungry: [
      'Is it feeding time? It feels like feeding time!',
      'Hello? Anybody? I could really go for a snack!',
      'Chores make the food happen! Just saying!',
      'My tummy is doing little flips. Hungry flips!',
    ],
    urgent: [
      "I'm so hungry I forgot what I was saying!",
      'Please, please, please, somebody do a chore!',
      'I counted the food. There is no food!',
      'Hungry! Very hungry! Still love you, though!',
    ],
  },
  pufferfish: {
    hungry: [
      'I am a little hungry. Not that anyone asked.',
      'The food has not arrived. I have noticed.',
      'A chore would be nice. No pressure. Some pressure.',
      'Feeding time appears to be running late.',
    ],
    urgent: [
      'I am now very hungry. This is me, excited.',
      'I am puffing up. It is the hunger.',
      'The dishes are right there. So is my appetite.',
      'Still no food. I remain calm. Barely.',
    ],
  },
  gus: {
    hungry: [
      'No rush. But I could eat.',
      'In my experience, food follows chores.',
      "I've been hungry since about Tuesday.",
      'A little something would be welcome. Eventually.',
    ],
    urgent: [
      "Even a turtle gets hungry. I'm there now.",
      'I have waited patiently. I am still hungry.',
      'Somebody do a chore. Take your time. Not too much.',
      "My shell is rumbling. That's new.",
    ],
  },
  sheldon: {
    hungry: [
      'Mm. I woke up hungry.',
      'Is it feeding time? Wake me if it is.',
      'I dreamed about a leaf. A tasty one.',
      "I'd wash more glass with a little snack.",
    ],
    urgent: [
      'Too hungry to nap. That never happens.',
      "I can't sleep. My tummy keeps talking.",
      "Could somebody do a chore? Please? I'll wait here.",
      'So hungry. So sleepy. Mostly hungry.',
    ],
  },
  crab: {
    hungry: [
      'Attention! The tank is hungry. Somebody do a chore!',
      'Feeding time is overdue. I keep the schedule.',
      'You there! One chore. Chop chop!',
      "I've inspected the food supply. There isn't one.",
    ],
    urgent: [
      'This is your foreman speaking. We are very hungry!',
      'Unacceptable! Somebody take out the trash!',
      'Emergency meeting! Subject: no food!',
      "I'm filing a complaint. With these claws.",
    ],
  },
  jellyfish: {
    hungry: [
      "Ohh, I'm floating on an empty tummy.",
      "Wouldn't a little snack be lovely?",
      'I dreamed of food. It was wonderful.',
      'A chore would make the whole tank smile.',
    ],
    urgent: [
      "Ohh, I'm so hungry I'm drifting sideways.",
      "I love you all. I'd love a snack more.",
      'Please feed us. It would be so, so lovely.',
      'Even the bubbles look tasty now.',
    ],
  },
}

// ---------------------------------------------------------------- the clips

export type HungryLineCueId = `voice-${TalkerId}-${HungryTier}`

/** The sound cue, and the clips' base name under /sounds/fish/: "voice-gus-hungry" has takes -1 to -4. */
export const hungryLineCue = (talker: TalkerId, tier: HungryTier): HungryLineCueId => `voice-${talker}-${tier}`

/** The caption for one take of a cue: who is speaking, and the words. Null for a take that does not exist. */
export function hungryLineCaption(talker: TalkerId, tier: HungryTier, take: number): string | null {
  const line = hungryLines[talker][tier][take]
  return line ? `${talkerNames[talker]}: “${line}”` : null
}

// ----------------------------------------------------------------- the rule

/** Which lines a mood calls for, or null for a tank that is not hungry enough to say so. */
export function hungryTier(mood: TankMood): HungryTier | null {
  if (mood === 'hungry') return 'hungry'
  if (mood === 'very_hungry' || mood === 'sad') return 'urgent'
  return null
}

/** When the tank may speak up, as the Worker sends it with the tank poll. */
export type HungryLineSchedule = {
  /** The most lines in one household day. 0 is off. */
  max: number
  /** Window start, household wall-clock time, "HH:MM". */
  from: string
  /** Window end, "HH:MM". */
  until: string
  /** The least time between two lines. */
  gapMinutes: number
}

/** Used until the first poll answers, and against a Worker older than this page. Must match the Worker's. */
export const defaultHungryLineSchedule: HungryLineSchedule = { max: 6, from: '18:00', until: '21:00', gapMinutes: 30 }

const clockMinutes = (clock: unknown): number | null => {
  const match = typeof clock === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(clock) : null
  if (!match) return null
  const minutes = Number(match[1]) * 60 + Number(match[2])
  return Number(match[1]) <= 23 && Number(match[2]) <= 59 ? minutes : null
}

/** The schedule from the poll's `hungry_lines`, falling back to the default for anything missing or odd. */
export function readHungryLineSchedule(raw: unknown): HungryLineSchedule {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const from = clockMinutes(source.from)
  const until = clockMinutes(source.until)
  const windowOk = from !== null && until !== null && until > from
  const whole = (value: unknown, fallback: number, least: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= least ? value : fallback
  return {
    max: whole(source.max, defaultHungryLineSchedule.max, 0),
    from: windowOk ? (source.from as string) : defaultHungryLineSchedule.from,
    until: windowOk ? (source.until as string) : defaultHungryLineSchedule.until,
    gapMinutes: whole(source.gap_minutes, defaultHungryLineSchedule.gapMinutes, 1),
  }
}

/** The household's wall clock: the date, and minutes after midnight. */
export type HouseholdClock = { day: string; minutes: number }

/** Household time is US Pacific wherever the screen showing the tank thinks it is. */
export function householdClock(nowMs: number, timeZone = 'America/Los_Angeles'): HouseholdClock {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs))
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? '00'
  return { day: `${value('year')}-${value('month')}-${value('day')}`, minutes: Number(value('hour')) * 60 + Number(value('minute')) }
}

/** What this screen has said today: kept in the browser so a reload does not start the count again. */
export type HungryLineLog = { day: string; count: number; lastAt: number | null }

export const hungryLineLogKey = 'tank.hungry-lines.v1'

/** Reads the saved log back; anything missing or damaged is an empty one. */
export function parseHungryLineLog(raw: string | null): HungryLineLog {
  const empty: HungryLineLog = { day: '', count: 0, lastAt: null }
  if (!raw) return empty
  try {
    const saved = JSON.parse(raw) as Partial<HungryLineLog> | null
    if (!saved || typeof saved.day !== 'string') return empty
    return {
      day: saved.day,
      count: typeof saved.count === 'number' && Number.isInteger(saved.count) && saved.count > 0 ? saved.count : 0,
      lastAt: typeof saved.lastAt === 'number' && Number.isFinite(saved.lastAt) ? saved.lastAt : null,
    }
  } catch {
    return empty
  }
}

/**
 * True when a line may be said now: inside the window, with fewer than the
 * day's allowance said, and the gap since the last one over. A log from an
 * earlier day counts as nothing said. Whether the tank is hungry is the
 * caller's question (`hungryTier`).
 */
export function hungryLineDue(schedule: HungryLineSchedule, log: HungryLineLog, clock: HouseholdClock, nowMs: number): boolean {
  const from = clockMinutes(schedule.from)
  const until = clockMinutes(schedule.until)
  if (from === null || until === null || schedule.max <= 0) return false
  if (clock.minutes < from || clock.minutes >= until) return false
  const today = log.day === clock.day
  if (today && log.count >= schedule.max) return false
  // The gap holds across midnight too, though a window that ends by evening never tests it.
  if (log.lastAt !== null && nowMs >= log.lastAt && nowMs - log.lastAt < schedule.gapMinutes * 60_000) return false
  return true
}

/** The log after a line has been said. */
export function noteHungryLine(log: HungryLineLog, clock: HouseholdClock, nowMs: number): HungryLineLog {
  return { day: clock.day, count: (log.day === clock.day ? log.count : 0) + 1, lastAt: nowMs }
}

/** How often the tank looks at the clock while it is hungry. A line lands within this long of coming due. */
export const hungryLineCheckMs = 15_000

// --------------------------------------------------------------- who speaks

/** The tank's species ids for the four characters that are ordinary residents. */
const talkerSpecies: Partial<Record<TalkerId, string>> = {
  benny: 'benny-fish',
  pufferfish: 'pufferfish',
  crab: 'crab',
  jellyfish: 'happy-jellyfish',
}

/** The species a character is in the tank, for the four that are residents. Gus and Sheldon are not creatures. */
export function talkerSpeciesId(talker: TalkerId): string | null {
  return talkerSpecies[talker] ?? null
}

/** The characters that can swim or walk to the middle of the tank: the residents that are there. */
export function movingTalkers(speciesIds: Iterable<string>): TalkerId[] {
  const species = new Set(speciesIds)
  return talkerIds.filter((talker) => {
    const id = talkerSpecies[talker]
    return id !== undefined && species.has(id)
  })
}

/**
 * The characters that are in the tank right now. Four of them are residents
 * that may or may not have hatched yet; Gus is there while he is crossing or
 * has arrived; Sheldon lives by the plants and is always there.
 */
export function presentTalkers(tank: { speciesIds: Iterable<string>; turtlePhase: string | null | undefined }): TalkerId[] {
  const species = new Set(tank.speciesIds)
  return talkerIds.filter((talker) => {
    if (talker === 'sheldon') return true
    if (talker === 'gus') return tank.turtlePhase === 'crossing' || tank.turtlePhase === 'arrived'
    return species.has(talkerSpecies[talker] as string)
  })
}

/**
 * Whose turn it is: the next character after `last`, going round the tank
 * and skipping anyone who is not there. With nobody having spoken yet, `roll`
 * (a random number from 0 up to 1) picks who starts, so a tank that is
 * reloaded often does not always open with the same voice.
 */
export function nextHungryTalker(present: readonly TalkerId[], last: TalkerId | null, roll: number): TalkerId | null {
  if (present.length === 0) return null
  if (last === null) return present[Math.min(present.length - 1, Math.floor(Math.min(Math.max(roll, 0), 1) * present.length))]
  const from = talkerIds.indexOf(last)
  for (let step = 1; step <= talkerIds.length; step += 1) {
    const candidate = talkerIds[(from + step) % talkerIds.length]
    if (present.includes(candidate)) return candidate
  }
  return null
}
