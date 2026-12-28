// Sheldon the Window Washer (tank event V6). Two halves live here, both pure:
//
// 1. The algae layer. Translucent smudges grow on the inside of the front glass
//    through the day — a few in the morning, more by evening, more when the
//    tank is hungry. Everything is deterministic from the date, the local
//    minute-of-day and the mood, so every poll / re-render / kiosk reload shows
//    the same algae. Scrubbed smudges are remembered by id for the day.
//
// 2. Sheldon himself. A snail with a squeegee who LIVES in the tank (resident
//    since 2026-09-04 — see below): he naps by a plant corner, wakes every few
//    minutes to check the glass, climbs to the nearest smudge, scrubs it
//    (slower when the tank is hungrier), moves on nearest-next, admires the
//    work and heads home for another nap. Kids can tap a smudge to scrub it
//    themselves — Sheldon pops an "oh!" and re-targets — or tap Sheldon to
//    wake him up early.
//
// Framework-free: positions are fractions of the tank (0..1) so the React
// layer only multiplies by width/height.

export type WindowWasherMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

const minuteMs = 60_000

// ---------------------------------------------------------------------------
// Residency (2026-09-04). Sheldon used to be a visitor on a 30–45 minute
// clock (halved once already on 2026-08-18) and the family STILL never saw
// him: a visit is a minute or two, and the aquarium screen is re-mounted —
// clock reset to a fresh 4–10 minute countdown — every time someone records a
// chore, which is exactly when a kid is looking at the tank. So he moved in.
// He is on screen 100% of the time: napping by a plant corner between jobs,
// waking on a short clock to check the glass, working only when there is
// algae. Naps are long enough that fresh algae hangs around for the kids to
// scrub themselves; tapping Sheldon wakes him early.
// ---------------------------------------------------------------------------

// First nap after the tank opens is short so anyone who just recorded a chore
// sees him get to work; later naps are 5–9 minutes.
export const windowWasherFirstNapMinMs = 20_000
export const windowWasherFirstNapSpanMs = 20_000
export const windowWasherNapMinMs = 5 * minuteMs
export const windowWasherNapSpanMs = 4 * minuteMs

// When another headline event has the floor as he wakes, doze a little
// longer and check again.
export const windowWasherRetryMinMs = 15_000
export const windowWasherRetryMaxMs = 30_000

export function getWindowWasherNapMs(residentId: number, napIndex: number) {
  if (napIndex <= 0) {
    return windowWasherFirstNapMinMs + (hashString(`nap:${residentId}:first`) % (windowWasherFirstNapSpanMs + 1))
  }
  return windowWasherNapMinMs + (hashString(`nap:${residentId}:${napIndex}`) % (windowWasherNapSpanMs + 1))
}

export function getWindowWasherRetryMs(residentId: number, at: number) {
  const span = windowWasherRetryMaxMs - windowWasherRetryMinMs
  return windowWasherRetryMinMs + (hashString(`retry:${residentId}:${Math.floor(at)}`) % (span + 1))
}

// ---------------------------------------------------------------------------
// Algae smudges
// ---------------------------------------------------------------------------

export type AlgaeSmudge = {
  id: string
  // Fractions of tank width / height (0..1), centre of the smudge.
  x: number
  y: number
  // Fraction of tank width for the smudge's long axis.
  size: number
  rotation: number
  // Local minute-of-day at which this smudge first shows up.
  appearsAtMinute: number
  // 0..1 shape seed the renderer can use to vary the blob outline.
  variant: number
}

// Target smudge count at the end of the day, by mood.
export const algaeTargetCounts: Readonly<Record<WindowWasherMood, number>> = {
  happy: 3,
  content: 4,
  peckish: 6,
  hungry: 8,
  very_hungry: 10,
  sad: 12,
}

// Algae grows between 6am and 10pm local time; a couple of smudges are there
// as soon as the day is underway.
export const algaeDayStartMinute = 6 * 60
export const algaeDayEndMinute = 22 * 60
export const algaeMinCountOnceUnderway = 2
export const algaeMaxCount = 12

// Smudges are only placed on the open glass — not on the sand band or the
// very top edge, and not hugging the tank sides.
const algaeXMin = 0.07
const algaeXMax = 0.93
const algaeYMin = 0.1
const algaeYMax = 0.72
const algaeSizeMin = 0.055
const algaeSizeMax = 0.11
const algaeMinSpacing = 0.11

function hashString(input: string) {
  // FNV-1a 32-bit
  let hash = 0x811c9dc5
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

// mulberry32 — small, fast, good enough for algae placement.
export function createSeededRandom(seed: number | string) {
  let state = (typeof seed === 'string' ? hashString(seed) : seed >>> 0) || 0x9e3779b9
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function getAlgaeDayProgress(minuteOfDay: number) {
  const span = algaeDayEndMinute - algaeDayStartMinute
  return Math.min(Math.max((minuteOfDay - algaeDayStartMinute) / span, 0), 1)
}

// How many smudges the glass should carry (before subtracting scrubbed ones)
// at this mood and moment: the mood's end-of-day target scaled by day
// progress, at least two once the day is underway, none before 6am.
export function getAlgaeTargetCount(mood: WindowWasherMood, minuteOfDay: number) {
  const target = algaeTargetCounts[mood]
  const progress = getAlgaeDayProgress(minuteOfDay)
  if (progress <= 0) return 0
  const scaled = Math.floor(target * progress + 1e-9)
  return Math.min(target, Math.max(algaeMinCountOnceUnderway, scaled))
}

// The minute at which smudge `index` (0-based, in appearance order) shows up
// for a given mood target — the inverse of getAlgaeTargetCount, so filtering
// by appearsAtMinute always agrees with the count.
function getAlgaeAppearanceMinute(index: number, target: number) {
  const span = algaeDayEndMinute - algaeDayStartMinute
  if (index < algaeMinCountOnceUnderway) return algaeDayStartMinute + 1
  return algaeDayStartMinute + Math.ceil(((index + 1) / target) * span)
}

// The full day's pool of smudge positions for a date: twelve blobs, placed
// with a seeded RNG and pushed apart so they read as separate smudges.
// Positions depend on the date only, so a mood change mid-day keeps the
// existing smudges where they are and just adds/removes from the end.
export function getAlgaePool(dateKey: string) {
  const random = createSeededRandom(`sheldon:${dateKey}`)
  const pool: Array<Omit<AlgaeSmudge, 'appearsAtMinute'>> = []
  for (let index = 0; index < algaeMaxCount; index += 1) {
    let x = 0.5
    let y = 0.4
    for (let attempt = 0; attempt < 24; attempt += 1) {
      x = algaeXMin + random() * (algaeXMax - algaeXMin)
      y = algaeYMin + random() * (algaeYMax - algaeYMin)
      const crowded = pool.some((other) => Math.hypot(other.x - x, (other.y - y) * 0.6) < algaeMinSpacing)
      if (!crowded) break
    }
    pool.push({
      id: `${dateKey}-${index}`,
      x,
      y,
      size: algaeSizeMin + random() * (algaeSizeMax - algaeSizeMin),
      rotation: Math.round(random() * 360),
      variant: random(),
    })
  }
  return pool
}

// Scrubbed algae regrows in place after a while — faster the hungrier the
// tank. Cleaned records that carry the minute they were scrubbed regrow;
// legacy records (plain id sets from the pre-2026-08-23 localStorage format)
// stay gone for the day, exactly as before.
export const algaeRegrowMinutes: Readonly<Record<WindowWasherMood, number>> = {
  happy: 90,
  content: 75,
  peckish: 60,
  hungry: 45,
  very_hungry: 35,
  sad: 25,
}

export type AlgaeCleanedRecord =
  | Iterable<string>
  | ReadonlyMap<string, number>
  | Readonly<Record<string, number>>

function normalizeAlgaeCleaned(cleaned: AlgaeCleanedRecord): Map<string, number | null> {
  const map = new Map<string, number | null>()
  if (cleaned instanceof Map) {
    for (const [id, minute] of cleaned as ReadonlyMap<string, number>) {
      map.set(id, typeof minute === 'number' && Number.isFinite(minute) ? minute : null)
    }
  } else if (typeof (cleaned as Iterable<string>)[Symbol.iterator] === 'function') {
    for (const id of cleaned as Iterable<string>) map.set(id, null)
  } else {
    for (const [id, minute] of Object.entries(cleaned as Record<string, number>)) {
      map.set(id, typeof minute === 'number' && Number.isFinite(minute) ? minute : null)
    }
  }
  return map
}

export function getAlgaeSmudges(
  dateKey: string,
  mood: WindowWasherMood,
  minuteOfDay: number,
  cleanedIds: AlgaeCleanedRecord = [],
): AlgaeSmudge[] {
  const cleaned = normalizeAlgaeCleaned(cleanedIds)
  const target = algaeTargetCounts[mood]
  const pool = getAlgaePool(dateKey)
  const smudges: AlgaeSmudge[] = []
  for (let index = 0; index < target && index < pool.length; index += 1) {
    const appearsAtMinute = getAlgaeAppearanceMinute(index, target)
    if (appearsAtMinute > minuteOfDay) continue
    const cleanedAt = cleaned.get(pool[index].id)
    if (cleanedAt !== undefined) {
      if (cleanedAt === null) continue // legacy record: gone for the day
      if (minuteOfDay < cleanedAt + algaeRegrowMinutes[mood]) continue
    }
    smudges.push({ ...pool[index], appearsAtMinute })
  }
  return smudges
}

// `YYYY-MM-DD` in local time — the key for the day's algae and the
// localStorage record of scrubbed smudges.
export function getAlgaeDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function getAlgaeCleanedStorageKey(dateKey: string) {
  return `sheldon-cleaned:${dateKey}`
}

export function getMinuteOfDay(date: Date) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60
}

// ---------------------------------------------------------------------------
// Sheldon's visit
// ---------------------------------------------------------------------------

// Lengthened 2026-08-23 so the visit is watchable, not a drive-by.
export const windowWasherScrubMs: Readonly<Record<WindowWasherMood, number>> = {
  happy: 2_200,
  content: 2_700,
  peckish: 3_300,
  hungry: 4_100,
  very_hungry: 4_700,
  sad: 5_200,
}

export function getWindowWasherScrubMs(mood: WindowWasherMood) {
  return windowWasherScrubMs[mood]
}

// The smudge fades out over the last part of a scrub (and a tapped smudge
// fades over the same span).
export const algaeFadeMs = 400
export const windowWasherOhMs = 900
export const windowWasherFinishWiggleMs = 1_600
// Fractions of tank width per millisecond while travelling between smudges.
// Slowed ~35% on 2026-08-23 — he's a snail, let him snail.
export const windowWasherCrawlSpeed = 0.00022
export const windowWasherMinTravelMs = 320

// 2026-08-23: Sheldon hangs out. He squints at each smudge before scrubbing
// it, and when the work is done he ambles to a plant and loiters a while
// before crawling off. A spotless tank earns a slow patrol and a suspicious
// look-around instead of a five-second cameo. Durations hash off stable ids
// so the machine stays pure and deterministic.
export const windowWasherInspectMinMs = 1_500
export const windowWasherInspectSpanMs = 1_500
export const windowWasherLookAroundMs = 5_000
export const windowWasherLoiterWorkedMinMs = 25_000
export const windowWasherLoiterWorkedSpanMs = 20_000
export const windowWasherLoiterSpotlessMinMs = 15_000
export const windowWasherLoiterSpotlessSpanMs = 8_000
export const windowWasherPatrolPoint = { x: 0.5, y: 0.74 } as const
export const windowWasherLoiterPoints = [
  { x: 0.12, y: 0.74 },
  { x: 0.88, y: 0.74 },
] as const

export function getWindowWasherInspectMs(targetId: string) {
  return windowWasherInspectMinMs + (hashString(`inspect:${targetId}`) % (windowWasherInspectSpanMs + 1))
}

export function getWindowWasherLoiterMs(visitId: number, sawAlgae: boolean) {
  const min = sawAlgae ? windowWasherLoiterWorkedMinMs : windowWasherLoiterSpotlessMinMs
  const span = sawAlgae ? windowWasherLoiterWorkedSpanMs : windowWasherLoiterSpotlessSpanMs
  return min + (hashString(`loiter:${visitId}`) % (span + 1))
}

// Sheldon's anchor point is his squeegee blade (the sprite hangs below it),
// so the "bottom edge" lane sits at ~74% of the tank height: his foot rides
// the sand line while the blade is still on the glass. Home is the left plant
// corner.
export const windowWasherHome = windowWasherLoiterPoints[0]

export type WindowWasherPhase =
  | 'nap'
  | 'travel'
  | 'inspect'
  | 'scrub'
  | 'finish-wiggle'
  | 'amble'
  | 'look-around'
  | 'loiter'
  | 'head-home'

// Phases where Sheldon has the floor — other headline events (chest, mermaid,
// conga, periscope…) wait for these to finish. Napping, loitering and
// heading home are ambient: he is furniture, not an event.
const windowWasherBusyPhases: ReadonlySet<WindowWasherPhase> = new Set([
  'travel', 'inspect', 'scrub', 'finish-wiggle', 'amble', 'look-around',
])

export function isWindowWasherBusy(visit: WindowWasherVisit | null | undefined) {
  return visit != null && windowWasherBusyPhases.has(visit.phase)
}

export type WindowWasherPoint = { x: number; y: number }

// "Visit" is historical: this is Sheldon's whole life in the tank now, one
// object that the caller stores back after every step.
export type WindowWasherVisit = {
  id: number
  startedAt: number
  mood: WindowWasherMood
  scrubMs: number
  phase: WindowWasherPhase
  phaseStartedAt: number
  phaseDurationMs: number
  from: WindowWasherPoint
  to: WindowWasherPoint
  facing: 1 | -1
  targetId: string | null
  // Smudges Sheldon has scrubbed himself this bout (excluded from planning
  // even if the caller has not persisted them yet). Reset each time he wakes.
  scrubbedIds: string[]
  // Whether he found any algae this bout — decides "squeaky clean" vs "suspicious".
  sawAlgae: boolean
  ohUntil: number
  // Naps taken so far (seeds the nap length); 0 = still on the first nap.
  naps: number
  // A kid poked him awake: if the glass turns out to be spotless he does the
  // suspicious patrol instead of quietly going back to sleep.
  wokenByTap: boolean
}

export type WindowWasherState = {
  visit: WindowWasherVisit
  phase: WindowWasherPhase
  visible: boolean
  // Asleep by a plant (the ambient state between jobs).
  napping: boolean
  // He got up to work during this step (one-shot: announce it).
  woke: boolean
  // Smudges scrubbed so far this bout.
  boutScrubbedCount: number
  x: number
  y: number
  facing: 1 | -1
  targetId: string | null
  // 0..1 through the current scrub (0 outside a scrub).
  scrubProgress: number
  // The smudge currently fading under the squeegee, if any.
  fadingSmudgeId: string | null
  // The last smudge Sheldon finished scrubbing during this step (persist it!).
  justCleanedId: string | null
  // Every smudge he finished during this step, in order — more than one when
  // a hidden tab / long frame lets several scrubs complete at once.
  justCleanedIds: string[]
  // Phases entered during this step, in order (for one-shot side effects).
  entered: WindowWasherPhase[]
  speech: string | null
  notice: string
}

export const windowWasherCopy = {
  workingLight: "Sheldon's whistling. Barely any algae today. 🐌",
  workingMedium: "Sheldon's on the glass. Bit of algae today.",
  workingHeavy: 'Sheldon sighs. So. Much. Algae. 🐌',
  finished: 'Squeaky clean! The fish approve. ✨',
  finishedOne: 'Sheldon got that one. Back to bed. 🐌',
  spotless: 'Spotless. Sheldon is suspicious.',
  napping: 'Sheldon is napping by the plants. 💤',
  oh: 'oh!',
  zzz: 'z z',
} as const

export function getWindowWasherWorkingNotice(mood: WindowWasherMood) {
  if (mood === 'happy' || mood === 'content') return windowWasherCopy.workingLight
  if (mood === 'peckish') return windowWasherCopy.workingMedium
  return windowWasherCopy.workingHeavy
}

// A real job (two or more smudges) earns the squeaky-clean fanfare; a
// one-smudge touch-up gets a nod, so a resident who works every few minutes
// does not chime the household to death.
export const windowWasherCelebrateMinScrubs = 2

export function getWindowWasherFinishNotice(sawAlgae: boolean, scrubbedCount = windowWasherCelebrateMinScrubs) {
  if (!sawAlgae) return windowWasherCopy.spotless
  return scrubbedCount >= windowWasherCelebrateMinScrubs ? windowWasherCopy.finished : windowWasherCopy.finishedOne
}

export function shouldCelebrateWindowWasherFinish(visit: WindowWasherVisit) {
  return visit.sawAlgae && visit.scrubbedIds.length >= windowWasherCelebrateMinScrubs
}

function distance(a: WindowWasherPoint, b: WindowWasherPoint) {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

// Nearest-next greedy ordering from `start` through every smudge.
export function planWindowWasherPath(start: WindowWasherPoint, smudges: readonly AlgaeSmudge[]): AlgaeSmudge[] {
  const remaining = smudges.slice()
  const path: AlgaeSmudge[] = []
  let current = start
  while (remaining.length > 0) {
    let bestIndex = 0
    let bestDistance = Infinity
    for (let index = 0; index < remaining.length; index += 1) {
      const candidate = distance(current, remaining[index])
      if (candidate < bestDistance) {
        bestDistance = candidate
        bestIndex = index
      }
    }
    const [next] = remaining.splice(bestIndex, 1)
    path.push(next)
    current = next
  }
  return path
}

export function findNearestSmudge(from: WindowWasherPoint, smudges: readonly AlgaeSmudge[]): AlgaeSmudge | null {
  return planWindowWasherPath(from, smudges)[0] ?? null
}

export function getWindowWasherTravelMs(from: WindowWasherPoint, to: WindowWasherPoint) {
  return Math.max(windowWasherMinTravelMs, distance(from, to) / windowWasherCrawlSpeed)
}

// Sheldon moves in: asleep at home, first nap short.
export function createWindowWasherResident(startedAt: number, mood: WindowWasherMood, seed = Math.floor(startedAt)): WindowWasherVisit {
  return {
    id: seed,
    startedAt,
    mood,
    scrubMs: getWindowWasherScrubMs(mood),
    phase: 'nap',
    phaseStartedAt: startedAt,
    phaseDurationMs: getWindowWasherNapMs(seed, 0),
    from: { ...windowWasherHome },
    to: { ...windowWasherHome },
    facing: 1,
    targetId: null,
    scrubbedIds: [],
    sawAlgae: false,
    ohUntil: 0,
    naps: 0,
    wokenByTap: false,
  }
}

// A kid scrubbed a smudge for him: "oh!" for a moment. If it was the one he
// was heading for / working on, the next step re-targets automatically.
export function registerWindowWasherHelp(visit: WindowWasherVisit, now: number): WindowWasherVisit {
  return { ...visit, ohUntil: now + windowWasherOhMs }
}

// A kid tapped Sheldon himself. Asleep or lounging: he gets up right now
// (the next step decides whether there is work or just a suspicious look
// around). Already working: just an "oh!".
export function wakeWindowWasher(visit: WindowWasherVisit, now: number): WindowWasherVisit {
  const poked = { ...visit, ohUntil: now + windowWasherOhMs }
  if (visit.phase === 'nap' || visit.phase === 'loiter') {
    return { ...poked, phaseDurationMs: Math.max(0, now - visit.phaseStartedAt), wokenByTap: true }
  }
  if (visit.phase === 'head-home') {
    return { ...poked, wokenByTap: true }
  }
  return poked
}

function smoothStep(value: number) {
  const clamped = Math.min(Math.max(value, 0), 1)
  return clamped * clamped * (3 - 2 * clamped)
}

function positionAt(visit: WindowWasherVisit, now: number): WindowWasherPoint {
  if (visit.phaseDurationMs <= 0) return { ...visit.to }
  const progress = (now - visit.phaseStartedAt) / visit.phaseDurationMs
  const eased = smoothStep(progress)
  return {
    x: visit.from.x + (visit.to.x - visit.from.x) * eased,
    y: visit.from.y + (visit.to.y - visit.from.y) * eased,
  }
}

function moveTo(visit: WindowWasherVisit, phase: WindowWasherPhase, at: number, from: WindowWasherPoint, to: WindowWasherPoint, durationMs: number, targetId: string | null): WindowWasherVisit {
  return {
    ...visit,
    phase,
    phaseStartedAt: at,
    phaseDurationMs: durationMs,
    from: { ...from },
    to: { ...to },
    facing: to.x >= from.x - 1e-6 ? 1 : -1,
    targetId,
  }
}

function holdAt(visit: WindowWasherVisit, phase: WindowWasherPhase, at: number, point: WindowWasherPoint, durationMs: number, targetId: string | null): WindowWasherVisit {
  return {
    ...visit,
    phase,
    phaseStartedAt: at,
    phaseDurationMs: durationMs,
    from: { ...point },
    to: { ...point },
    targetId,
  }
}

function nearestLoiterPoint(here: WindowWasherPoint): WindowWasherPoint {
  return Math.abs(here.x - windowWasherLoiterPoints[0].x) <= Math.abs(here.x - windowWasherLoiterPoints[1].x)
    ? windowWasherLoiterPoints[0]
    : windowWasherLoiterPoints[1]
}

function napAt(visit: WindowWasherVisit, at: number, point: WindowWasherPoint, durationMs: number): WindowWasherVisit {
  return holdAt({ ...visit, wokenByTap: false, sawAlgae: false, scrubbedIds: [] }, 'nap', at, point, durationMs, null)
}

// After a scrub / lost target: head for the nearest remaining smudge, or wrap
// up if the glass is clean.
function pickNextLeg(visit: WindowWasherVisit, at: number, here: WindowWasherPoint, smudges: readonly AlgaeSmudge[]): WindowWasherVisit {
  const scrubbed = new Set(visit.scrubbedIds)
  const remaining = smudges.filter((smudge) => !scrubbed.has(smudge.id))
  const next = findNearestSmudge(here, remaining)
  if (next) {
    return moveTo({ ...visit, sawAlgae: true }, 'travel', at, here, next, getWindowWasherTravelMs(here, next), next.id)
  }
  if (visit.sawAlgae) {
    return holdAt(visit, 'finish-wiggle', at, here, windowWasherFinishWiggleMs, null)
  }
  // Nothing to scrub: patrol to the middle of the glass for a proper
  // suspicious look-around instead of going straight back to bed.
  return moveTo(visit, 'amble', at, here, windowWasherPatrolPoint, getWindowWasherTravelMs(here, windowWasherPatrolPoint), null)
}

export type WindowWasherStepOptions = {
  // The tank's mood right now; a new bout picks up its scrub speed from this.
  mood?: WindowWasherMood
  // False while another headline event has the floor: Sheldon dozes on and
  // checks again shortly instead of crawling through a conga line.
  canWork?: boolean
}

// Advance Sheldon to `now` given the smudges currently on the glass, and
// describe where he is. Pure: returns a (possibly new) object; the caller
// stores it back. Handles missed frames by looping through as many
// transitions as `now` allows.
export function getWindowWasherState(
  visit: WindowWasherVisit,
  now: number,
  smudges: readonly AlgaeSmudge[],
  options: WindowWasherStepOptions = {},
): WindowWasherState {
  let current = visit
  const entered: WindowWasherPhase[] = []
  let justCleanedId: string | null = null
  const justCleanedIds: string[] = []
  let woke = false
  const canWork = options.canWork ?? true

  for (let guard = 0; guard < 96; guard += 1) {
    const phaseEnd = current.phaseStartedAt + current.phaseDurationMs

    // A target that vanished under a kid's finger: re-plan from wherever he
    // is right now (mid-crawl is fine — snails turn on a dime, slowly).
    if ((current.phase === 'travel' || current.phase === 'inspect' || current.phase === 'scrub') && current.targetId !== null) {
      const stillThere = smudges.some((smudge) => smudge.id === current.targetId)
      if (!stillThere) {
        const here = positionAt(current, now)
        current = pickNextLeg(current, now, here, smudges)
        entered.push(current.phase)
        continue
      }
    }

    if (now < phaseEnd) break

    if (current.phase === 'nap') {
      if (!canWork) {
        // Someone else has the floor: roll over, check again in a bit.
        current = holdAt(current, 'nap', phaseEnd, current.to, getWindowWasherRetryMs(current.id, phaseEnd), null)
        break
      }
      const hasAlgae = smudges.length > 0
      if (!hasAlgae && !current.wokenByTap) {
        // Glass is fine. Nap on — quietly, no announcement.
        current = napAt({ ...current, naps: current.naps + 1 }, phaseEnd, current.to, getWindowWasherNapMs(current.id, current.naps + 1))
        continue
      }
      const mood = options.mood ?? current.mood
      const awake: WindowWasherVisit = {
        ...current,
        mood,
        scrubMs: getWindowWasherScrubMs(mood),
        scrubbedIds: [],
        sawAlgae: false,
        naps: current.naps + 1,
        wokenByTap: false,
      }
      current = pickNextLeg(awake, phaseEnd, current.to, smudges)
      woke = hasAlgae
      entered.push(current.phase)
    } else if (current.phase === 'travel') {
      current = holdAt(current, 'inspect', phaseEnd, current.to, getWindowWasherInspectMs(current.targetId ?? ''), current.targetId)
      entered.push('inspect')
    } else if (current.phase === 'inspect') {
      current = holdAt(current, 'scrub', phaseEnd, current.to, current.scrubMs, current.targetId)
      entered.push('scrub')
    } else if (current.phase === 'scrub') {
      const cleanedId = current.targetId
      const afterScrub: WindowWasherVisit = cleanedId
        ? { ...current, scrubbedIds: [...current.scrubbedIds, cleanedId] }
        : current
      if (cleanedId) {
        justCleanedId = cleanedId
        justCleanedIds.push(cleanedId)
      }
      current = pickNextLeg(afterScrub, phaseEnd, current.to, smudges)
      entered.push(current.phase)
    } else if (current.phase === 'finish-wiggle') {
      // Work's done — amble over to the nearest plant corner and hang out.
      const here = current.to
      const corner = nearestLoiterPoint(here)
      current = moveTo(current, 'amble', phaseEnd, here, corner, getWindowWasherTravelMs(here, corner), null)
      entered.push('amble')
    } else if (current.phase === 'amble') {
      current = current.sawAlgae
        ? holdAt(current, 'loiter', phaseEnd, current.to, getWindowWasherLoiterMs(current.id + current.naps, true), null)
        : holdAt(current, 'look-around', phaseEnd, current.to, windowWasherLookAroundMs, null)
      entered.push(current.phase)
    } else if (current.phase === 'look-around') {
      current = holdAt(current, 'loiter', phaseEnd, current.to, getWindowWasherLoiterMs(current.id + current.naps, false), null)
      entered.push('loiter')
    } else if (current.phase === 'loiter') {
      // Lounging done: crawl to the nearest plant corner (he may already be
      // there — the leg is then just the minimum crawl) and sleep.
      const corner = nearestLoiterPoint(current.to)
      current = moveTo(current, 'head-home', phaseEnd, current.to, corner, getWindowWasherTravelMs(current.to, corner), null)
      entered.push('head-home')
    } else if (current.phase === 'head-home') {
      if (current.wokenByTap) {
        // Poked on the way to bed: turn straight round and check the glass.
        current = pickNextLeg({ ...current, scrubbedIds: [], sawAlgae: false, wokenByTap: false, naps: current.naps + 1 }, phaseEnd, current.to, smudges)
        woke = current.phase === 'travel'
        entered.push(current.phase)
        continue
      }
      current = napAt(current, phaseEnd, current.to, getWindowWasherNapMs(current.id, current.naps))
      entered.push('nap')
    }
  }

  const point = positionAt(current, now)
  const scrubElapsed = current.phase === 'scrub' ? now - current.phaseStartedAt : 0
  const scrubProgress = current.phase === 'scrub' ? Math.min(Math.max(scrubElapsed / current.scrubMs, 0), 1) : 0
  const fading = current.phase === 'scrub' && current.scrubMs - scrubElapsed <= algaeFadeMs

  const napping = current.phase === 'nap'
  const wrappingUp = current.phase === 'finish-wiggle' || current.phase === 'amble'
    || current.phase === 'look-around' || current.phase === 'loiter'
    || current.phase === 'head-home'
  const notice = napping
    ? windowWasherCopy.napping
    : wrappingUp
      ? getWindowWasherFinishNotice(current.sawAlgae, current.scrubbedIds.length)
      : getWindowWasherWorkingNotice(current.mood)

  return {
    visit: current,
    phase: current.phase,
    visible: true,
    napping,
    woke,
    boutScrubbedCount: current.scrubbedIds.length,
    x: point.x,
    y: point.y,
    facing: current.facing,
    targetId: current.targetId,
    scrubProgress,
    fadingSmudgeId: fading ? current.targetId : null,
    justCleanedId,
    justCleanedIds,
    entered,
    speech: now < current.ohUntil ? windowWasherCopy.oh : null,
    notice,
  }
}

// Finish wiggle: every non-bottom-dweller presses up to the front glass in a
// loose row across the middle third of the tank (pixel coordinates).
export function getWindowWasherLineupTarget(
  index: number,
  count: number,
  width: number,
  height: number,
  spriteSize: number,
  time: number,
) {
  const slots = Math.max(1, count)
  const x = width * (0.1 + 0.8 * ((index + 0.5) / slots)) + Math.sin(time / 640 + index) * 5
  const y = height * (0.38 + 0.22 * ((index % 3) / 2)) + Math.cos(time / 700 + index * 1.3) * 6
  return {
    x: Math.min(Math.max(x, spriteSize * 0.55), width - spriteSize * 0.55),
    y: Math.min(Math.max(y, spriteSize * 0.62), height - spriteSize * 0.9),
  }
}

// Sheldon's sprite size in px for a tank width.
export function getWindowWasherSize(tankWidth: number) {
  return Math.round(Math.min(Math.max(tankWidth * 0.11, 72), 128))
}
