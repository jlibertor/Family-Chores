// Night mode (2026-09-23, Jeremy).
//
//   - Night starts 2 hours after sunset and ends 30 minutes after sunrise.
//     The lights go down (moonlight instead of sun) and the swimmers get
//     sleepy: slow, low in the water, heavy-lidded.
//   - 4 hours after sunset the swimmers actually go to sleep — they drift to a
//     bed spot, close their eyes and snore little "Zzz"s. They sleep until
//     sunrise, then spend the last half hour of night waking up (drowsy).
//   - A tap near a fish wakes it for a short while; then it gets sleepy again
//     and nods back off.
//   - Bottom crawlers don't care: clam, crab, lobster, the pleco (and Sheldon/shrimp,
//     which run their own systems) carry on as normal.
//
// Sunrise/sunset come from the standard NOAA sunrise equation for the house
// (Torrance, CA). Pure module — no DOM — so it can be tested with node --test.

export type NightPhase = 'day' | 'drowsy' | 'asleep'
export type SleepLevel = 'awake' | 'drowsy' | 'asleep'

export type GeoLocation = { lat: number; lon: number }

/** The house. Longitude is east-positive, so the US west coast is negative. */
export const homeLocation: GeoLocation = { lat: 33.8358, lon: -118.3406 }

const hourMs = 3_600_000
const minuteMs = 60_000
const dayMs = 86_400_000

export const nightStartsAfterSunsetMs = 2 * hourMs
export const sleepStartsAfterSunsetMs = 4 * hourMs
export const nightEndsAfterSunriseMs = 30 * minuteMs

/** How long one tap keeps a fish up. */
export const wakeMinMs = 35_000
export const wakeMaxMs = 60_000
/** After a wake-up, a fish spends this long getting drowsy before it sleeps again. */
export const windDownMs = 25_000

const rad = Math.PI / 180
const unixEpochJulian = 2440587.5
const j2000 = 2451545

function toJulian(ms: number) {
  return ms / dayMs + unixEpochJulian
}

function fromJulian(j: number) {
  return (j - unixEpochJulian) * dayMs
}

export type SunEvents = { sunrise: number; sunset: number; solarNoon: number }

/**
 * Sunrise and sunset (epoch ms) for the solar day numbered `cycle`
 * (days since J2000 at the location). Returns null during polar day/night.
 */
export function sunEventsForCycle(cycle: number, loc: GeoLocation = homeLocation): SunEvents | null {
  const meanSolarNoon = cycle - loc.lon / 360
  const M = (357.5291 + 0.98560028 * meanSolarNoon) % 360
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad)
  const lambda = (M + C + 180 + 102.9372) % 360
  const transit = j2000 + meanSolarNoon + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * lambda * rad)
  const sinDec = Math.sin(lambda * rad) * Math.sin(23.4397 * rad)
  const cosDec = Math.cos(Math.asin(sinDec))
  const cosHour = (Math.sin(-0.833 * rad) - Math.sin(loc.lat * rad) * sinDec) / (Math.cos(loc.lat * rad) * cosDec)
  if (cosHour < -1 || cosHour > 1) return null
  const hourAngle = Math.acos(cosHour) / rad
  return {
    sunrise: fromJulian(transit - hourAngle / 360),
    sunset: fromJulian(transit + hourAngle / 360),
    solarNoon: fromJulian(transit),
  }
}

/** The solar-day number whose noon is closest to `ms` at this location. */
export function solarCycleAt(ms: number, loc: GeoLocation = homeLocation) {
  return Math.round(toJulian(ms) - j2000 + loc.lon / 360)
}

export type NightWindow = {
  /** sunset + 2h */
  nightStart: number
  /** sunset + 4h */
  sleepStart: number
  /** sunrise (next morning) */
  sleepEnd: number
  /** sunrise + 30m */
  nightEnd: number
}

/** The night windows that could contain `ms` (the one before and the one after the nearest noon). */
export function nightWindowsAround(ms: number, loc: GeoLocation = homeLocation): NightWindow[] {
  const cycle = solarCycleAt(ms, loc)
  const windows: NightWindow[] = []
  for (const k of [cycle - 1, cycle]) {
    const evening = sunEventsForCycle(k, loc)
    const morning = sunEventsForCycle(k + 1, loc)
    if (!evening || !morning) continue
    windows.push({
      nightStart: evening.sunset + nightStartsAfterSunsetMs,
      sleepStart: evening.sunset + sleepStartsAfterSunsetMs,
      sleepEnd: morning.sunrise,
      nightEnd: morning.sunrise + nightEndsAfterSunriseMs,
    })
  }
  return windows
}

export function getNightPhase(ms: number, loc: GeoLocation = homeLocation): NightPhase {
  for (const w of nightWindowsAround(ms, loc)) {
    if (ms < w.nightStart || ms >= w.nightEnd) continue
    return ms >= w.sleepStart && ms < w.sleepEnd ? 'asleep' : 'drowsy'
  }
  return 'day'
}

export function isNightPhase(value: string | null | undefined): value is NightPhase {
  return value === 'day' || value === 'drowsy' || value === 'asleep'
}

/** Species that ignore night mode entirely (they live on the floor). */
export function isNightImmune(speciesId: string) {
  // The pleco (2026-10-16) ignores night mode along with everything else.
  return speciesId === 'clam' || speciesId === 'crab' || speciesId === 'lobster' || speciesId === 'pleco'
}

/**
 * How sleepy one fish is right now. A tap wakes it (`wakeUntil`); once that
 * runs out it is drowsy for `windDownMs`, then back to whatever the night says.
 */
export function sleepLevel(phase: NightPhase, now: number, wakeUntil = 0): SleepLevel {
  if (phase === 'day') return 'awake'
  if (now < wakeUntil) return 'awake'
  if (now < wakeUntil + windDownMs) return 'drowsy'
  return phase
}

function hash(n: number) {
  let x = (n ^ 0x9e3779b9) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

/**
 * Where a fish sleeps: its own spot in the lower-middle water, stable across
 * nights and reloads, always inside the glass and above the sand.
 */
export function bedSpot(creatureId: number, width: number, height: number, spriteSize: number) {
  const fx = hash(creatureId)
  const fy = hash(creatureId * 7 + 3)
  const margin = spriteSize * 0.7
  const x = Math.min(width - margin, Math.max(margin, width * (0.1 + 0.8 * fx)))
  const top = height * 0.46
  const bottom = height * 0.8 - spriteSize * 0.45
  const y = top + (Math.max(top, bottom) - top) * fy
  return { x, y }
}

/** Drowsy fish hang low: never aim above this line. */
export function drowsyMinY(height: number) {
  return height * 0.42
}
