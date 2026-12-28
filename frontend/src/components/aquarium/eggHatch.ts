// Egg watch: every egg is scheduled to hatch at a fixed minute inside the
// family's 6:00pm-8:00pm evening window. This module turns that scheduled
// moment into something a kid can read at a glance — a long countdown while
// the egg is incubating, and a tense ticking clock once hatching hour starts.

export const householdTimeZone = 'America/Los_Angeles'
export const hatchWindowStartHour = 18
export const hatchWindowEndHour = 20

export type LocalDateParts = { year: number; month: number; day: number }

export type EggHatchPhase = 'incubating' | 'window' | 'hatching'

export type EggHatchStatus = {
  phase: EggHatchPhase
  msRemaining: number
  /** "2d 4h" while incubating, "07:31" once hatching hour is running. */
  countdown: string
  /** Human sentence under the countdown. */
  detail: string
  /** Why the wait, when incubation and hatching hour disagree; null otherwise. */
  note: string | null
  /** "6:47pm" — the exact minute this egg is due. */
  hatchClock: string
  hatchAt: Date
  windowStart: Date
}

export type EggHatchOptions = {
  /** When incubation ends (laid_at + incubation minutes). Unlocks the "why" note. */
  readyAt?: string | Date | null
}

// SQLite hands back "YYYY-MM-DD HH:MM:SS" with no zone marker, and it is
// always UTC. Left to itself the browser would read that as local time.
export function parseSqlTimestamp(value: string | Date): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  const trimmed = String(value).trim()
  if (!trimmed) return null
  const isoish = trimmed.replace(' ', 'T')
  const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(isoish)
  const parsed = new Date(hasZone ? isoish : `${isoish}Z`)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function offsetMsForTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const asUtc = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour'), value('minute'), value('second'))
  return asUtc - date.getTime()
}

export function localDatePartsFor(date: Date, timeZone = householdTimeZone): LocalDateParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  return { year: value('year'), month: value('month'), day: value('day') }
}

// Wall-clock time on a household date, resolved to a real instant. The second
// pass re-reads the offset at the answer rather than the guess so the result
// survives a daylight-saving change.
export function localWallClockUtc(parts: LocalDateParts, hour: number, minute: number, timeZone = householdTimeZone) {
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute, 0)
  const firstPass = new Date(wall - offsetMsForTimeZone(new Date(wall), timeZone))
  return new Date(wall - offsetMsForTimeZone(firstPass, timeZone))
}

/** The 6:00pm that opens the evening this egg is due to hatch on. */
export function hatchWindowStartFor(hatchAt: Date, timeZone = householdTimeZone) {
  return localWallClockUtc(localDatePartsFor(hatchAt, timeZone), hatchWindowStartHour, 0, timeZone)
}

function dayDifference(from: LocalDateParts, to: LocalDateParts) {
  const a = Date.UTC(from.year, from.month - 1, from.day)
  const b = Date.UTC(to.year, to.month - 1, to.day)
  return Math.round((b - a) / 86_400_000)
}

export function formatClockTime(date: Date, timeZone = householdTimeZone) {
  return new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit' })
    .format(date)
    .replace(/\s*([AP])M$/i, (_match, meridiem: string) => meridiem.toLowerCase() + 'm')
}

/** Long-haul countdown: "2d 4h", "4h 12m", "12m". */
export function formatLongCountdown(msRemaining: number) {
  const totalMinutes = Math.max(0, Math.ceil(msRemaining / 60_000))
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const minutes = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

/** Hatching-hour countdown: "07:31", or "1:12:04" if the wait is over an hour. */
export function formatWindowCountdown(msRemaining: number) {
  const totalSeconds = Math.max(0, Math.ceil(msRemaining / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}

/**
 * "tonight", or the weekday, or the date. Never "tomorrow": a kid who reads
 * "Saturday" on Thursday and "tomorrow" on Friday sees two different promises
 * for the same evening. A weekday name stays put.
 */
export function hatchDayLabel(target: Date, now: number | Date, timeZone = householdTimeZone) {
  const nowMs = now instanceof Date ? now.getTime() : now
  const days = dayDifference(localDatePartsFor(new Date(nowMs), timeZone), localDatePartsFor(target, timeZone))
  if (days <= 0) return 'tonight'
  if (days < 7) return new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'long' }).format(target)
  return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric' }).format(target)
}

function waitingNote(hatchAt: Date, readyAt: Date | null, nowMs: number, timeZone: string): string | null {
  if (!readyAt) return null
  const readyClock = formatClockTime(readyAt, timeZone)
  const dayGap = dayDifference(localDatePartsFor(readyAt, timeZone), localDatePartsFor(hatchAt, timeZone))

  // Incubation runs past hatching hour on the same day: the egg hatches that
  // evening anyway, a touch early. Say so, or the maths looks wrong.
  if (dayGap === 0 && readyAt.getTime() > hatchAt.getTime()) {
    return `A touch early on purpose: incubation runs to ${readyClock}, but hatching hour is 6–8pm.`
  }
  if (dayGap <= 0) return null

  // Incubation ends on an earlier day than the hatch. Since the "hatch the day
  // you're due" rule this only happens to eggs laid after their own due-day
  // window, or to eggs scheduled under the old rule.
  if (readyAt.getTime() <= nowMs) return 'Incubation is done — it is just waiting for hatching hour.'
  const readyLabel = hatchDayLabel(readyAt, nowMs, timeZone)
  return `Incubation ends ${readyLabel} at ${readyClock}, after hatching hour, so it holds until the next evening.`
}

export function describeEggHatch(
  hatchAfter: string | Date,
  now: number | Date = Date.now(),
  timeZone = householdTimeZone,
  options: EggHatchOptions = {},
): EggHatchStatus | null {
  const hatchAt = parseSqlTimestamp(hatchAfter)
  if (!hatchAt) return null

  const nowMs = now instanceof Date ? now.getTime() : now
  const windowStart = hatchWindowStartFor(hatchAt, timeZone)
  const msRemaining = hatchAt.getTime() - nowMs
  const hatchClock = formatClockTime(hatchAt, timeZone)
  const readyAt = options.readyAt ? parseSqlTimestamp(options.readyAt) : null

  if (msRemaining <= 0) {
    return {
      phase: 'hatching',
      msRemaining: 0,
      countdown: '00:00',
      detail: 'Cracking open right now!',
      note: null,
      hatchClock,
      hatchAt,
      windowStart,
    }
  }

  // Hatching hour normally opens the ticking clock, but the last minute
  // always ticks in seconds no matter when it falls (a rehearsal at noon
  // should read 00:07, not "1m").
  if (nowMs >= windowStart.getTime() || msRemaining <= 60_000) {
    return {
      phase: 'window',
      msRemaining,
      countdown: formatWindowCountdown(msRemaining),
      detail: `Hatching hour! Due at ${hatchClock}.`,
      note: null,
      hatchClock,
      hatchAt,
      windowStart,
    }
  }

  return {
    phase: 'incubating',
    msRemaining,
    countdown: formatLongCountdown(msRemaining),
    detail: `Hatching ${hatchDayLabel(hatchAt, nowMs, timeZone)} at ${hatchClock}.`,
    note: waitingNote(hatchAt, readyAt, nowMs, timeZone),
    hatchClock,
    hatchAt,
    windowStart,
  }
}

// ---------------------------------------------------------------------------
// The hatch as an event.
//
// A hatch used to be a row flipping in the database. Now the last five minutes
// escalate on purpose: a soft chime at five minutes, another at one, a
// Times-Square-style ball drop with giant numerals for the final ten seconds,
// and then the newborn rises out of the shell in a blaze of light and holds
// centre stage before settling into the tank.
// ---------------------------------------------------------------------------

export type HatchDrama = 'calm' | 'soon' | 'imminent' | 'final' | 'hatching'

export const hatchSoonMs = 5 * 60_000
export const hatchImminentMs = 60_000
export const hatchFinalMs = 10_000

export function hatchDramaFor(msRemaining: number): HatchDrama {
  if (msRemaining <= 0) return 'hatching'
  if (msRemaining <= hatchFinalMs) return 'final'
  if (msRemaining <= hatchImminentMs) return 'imminent'
  if (msRemaining <= hatchSoonMs) return 'soon'
  return 'calm'
}

export type HatchCue =
  | { kind: 'soon' }
  | { kind: 'imminent' }
  | { kind: 'tick'; second: number }
  | { kind: 'hatch' }

/**
 * Which cues fire when the clock moves from `previousMs` remaining down to
 * `currentMs` remaining. Deliberately forgiving about clock jumps (a tab coming
 * back from the background can skip a minute at once): at most one chime, at
 * most one tick — the lowest second crossed — and a hatch swallows everything
 * else, so the family never hears a machine-gun of catch-up ticks.
 */
export function hatchCuesBetween(previousMs: number, currentMs: number): HatchCue[] {
  if (!(previousMs > currentMs)) return []

  if (previousMs > 0 && currentMs <= 0) return [{ kind: 'hatch' }]

  const cues: HatchCue[] = []
  const crossed = (threshold: number) => previousMs > threshold && currentMs <= threshold

  if (crossed(hatchImminentMs)) cues.push({ kind: 'imminent' })
  else if (crossed(hatchSoonMs)) cues.push({ kind: 'soon' })

  for (let second = 1; second <= hatchFinalMs / 1000; second += 1) {
    if (crossed(second * 1000)) {
      cues.push({ kind: 'tick', second })
      break
    }
  }

  return cues
}

/** The instants (absolute ms) at which each remaining final-countdown second lands. */
export function finalCountdownSchedule(hatchAtMs: number, nowMs: number): Array<{ second: number; atMs: number }> {
  const schedule: Array<{ second: number; atMs: number }> = []
  for (let second = hatchFinalMs / 1000; second >= 1; second -= 1) {
    const atMs = hatchAtMs - second * 1000
    if (atMs > nowMs) schedule.push({ second, atMs })
  }
  return schedule
}

/** 0 at the top of the drop, 1 when the ball touches the egg. */
export function timeBallProgress(msRemaining: number) {
  return Math.min(1, Math.max(0, 1 - msRemaining / hatchFinalMs))
}

export type CeremonyPhase = 'crack' | 'rise' | 'hero' | 'settle' | 'done'

// Milliseconds each phase lasts, in order. The shell splits, the newborn rises
// and grows, holds the room, then settles to normal size and joins the tank.
export const ceremonyPhaseMs: Record<Exclude<CeremonyPhase, 'done'>, number> = {
  crack: 900,
  rise: 2400,
  hero: 3800,
  settle: 1900,
}

export const ceremonyTotalMs = Object.values(ceremonyPhaseMs).reduce((sum, ms) => sum + ms, 0)

export function ceremonyPhaseAt(elapsedMs: number): CeremonyPhase {
  let cursor = 0
  for (const phase of ['crack', 'rise', 'hero', 'settle'] as const) {
    cursor += ceremonyPhaseMs[phase]
    if (elapsedMs < cursor) return phase
  }
  return 'done'
}

/** Ms until the next phase boundary — lets the director sleep instead of polling. */
export function msUntilNextCeremonyPhase(elapsedMs: number) {
  let cursor = 0
  for (const phase of ['crack', 'rise', 'hero', 'settle'] as const) {
    cursor += ceremonyPhaseMs[phase]
    if (elapsedMs < cursor) return cursor - elapsedMs
  }
  return 0
}

/**
 * Where the newborn should fly to, relative to the egg, and how big it should
 * get. The egg sits at right 26% / bottom 15% of the tank (see .aquarium-egg);
 * the hero holds centre stage at roughly three fish tall, capped so it never
 * outgrows a short kiosk tank.
 */
export function heroFlight(tank: { width: number; height: number }, egg: { width: number; height: number }) {
  const eggCentreX = tank.width - tank.width * 0.26 - egg.width / 2
  const eggCentreY = tank.height - tank.height * 0.15 - egg.height / 2
  const creaturePx = 86
  const scale = Math.max(1.6, Math.min(3.2, (tank.height * 0.42) / creaturePx))
  // The ball starts just inside the top edge — visible from the first tick,
  // like the real one on its pole — and lands on the shell.
  const eggTopY = eggCentreY - egg.height / 2
  return {
    dx: tank.width / 2 - eggCentreX,
    dy: tank.height / 2 - eggCentreY,
    scale,
    dropPx: Math.max(egg.height, eggTopY - 28),
  }
}

export const hatchBannerCopy = (speciesLabel: string) => `A ${speciesLabel} is born!`
