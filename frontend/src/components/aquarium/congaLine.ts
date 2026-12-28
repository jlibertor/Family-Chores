export type CongaMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'

// The conga line is a party, and the party's SIZE and PACE are the mood
// indicator: a happy tank gets the whole school at full tilt, a content tank
// a shorter line with some fish unbothered, and a hungry tank a listless
// half-hearted shuffle (movement speed already comes from tankMood, so a sad
// conga is a slow one). Every mood congas — after weeks in production nobody
// had ever seen one, so the event now shows up daily at every hunger level.
export type CongaProfile = {
  participation: number
}

const minuteMs = 60_000

// How soon after the tank mounts / mood changes the first line forms, and how
// long between lines after that. Same schedule at every mood — mood shows in
// who joins and how fast they move, not in whether the party happens.
// 2026-08-18: every window here was halved. The family had gone weeks without
// catching a single event, and the arithmetic explains why — a 25-second party
// once an hour is on screen ~0.7% of the time, so a passer-by basically never
// coincides with one. Doubling the rate doubles those odds.
export type CongaScheduleProfile = {
  firstDelayMinMs: number
  firstDelayMaxMs: number
  repeatDelayMinMs: number
  repeatDelayMaxMs: number
}

export const congaProfiles: Readonly<Record<CongaMood, CongaProfile>> = {
  happy: { participation: 1 },
  content: { participation: 0.8 },
  peckish: { participation: 0.7 },
  hungry: { participation: 0.6 },
  very_hungry: { participation: 0.5 },
  sad: { participation: 0.5 },
}

const congaSchedule: CongaScheduleProfile = {
  // 2026-09-23: tripled (Jeremy: events "way too quickly"); the clock is now
  // shared and survives remounts / mood changes — see eventClock.ts.
  firstDelayMinMs: 10 * minuteMs,
  firstDelayMaxMs: 25 * minuteMs,
  repeatDelayMinMs: 90 * minuteMs,
  repeatDelayMaxMs: 135 * minuteMs,
}

export const congaScheduleProfiles: Readonly<Record<CongaMood, CongaScheduleProfile>> = {
  happy: congaSchedule,
  content: congaSchedule,
  peckish: congaSchedule,
  hungry: congaSchedule,
  very_hungry: congaSchedule,
  sad: congaSchedule,
}

// When another headline event is on screen at the moment a party is due, try
// again shortly instead of waiting a whole repeat window.
export const congaRetryMinMs = 15_000
export const congaRetryMaxMs = 30_000

export const congaDurationMinMs = 22_000
export const congaDurationMaxMs = 30_000
export const congaFollowLagMs = 420
export const congaTrailMaxSamples = 240
export const congaMinMembers = 2

// Bottom dwellers stay in character: they never join the line.
const congaExcludedSpecies = new Set(['crab', 'clam', 'lobster', 'pleco'])

export type CongaCreatureRef = {
  id: number
  species_id: string
}

export type CongaLine = {
  id: number
  order: number[]
  startedAt: number
  durationMs: number
}

export type CongaTrailSample = {
  x: number
  y: number
  t: number
}

export function getCongaProfile(mood: CongaMood): CongaProfile {
  return congaProfiles[mood]
}

export function getCongaScheduleProfile(mood: CongaMood): CongaScheduleProfile {
  return congaScheduleProfiles[mood]
}

export function startCongaLine(
  creatures: CongaCreatureRef[],
  mood: CongaMood,
  startedAt: number,
  random: () => number = Math.random,
): CongaLine | null {
  const profile = getCongaProfile(mood)

  const eligible = creatures.filter((creature) => !congaExcludedSpecies.has(creature.species_id))
  if (eligible.length < congaMinMembers) return null

  const leader = eligible.find((creature) => creature.species_id === 'benny-fish')
    ?? eligible[Math.min(eligible.length - 1, Math.floor(random() * eligible.length))]
  const followers = eligible
    .filter((creature) => creature.id !== leader.id)
    .filter(() => profile.participation >= 1 || random() < profile.participation)
  if (followers.length === 0) return null

  return {
    id: Math.floor(startedAt),
    order: [leader.id, ...followers.map((creature) => creature.id)],
    startedAt,
    durationMs: congaDurationMinMs + random() * (congaDurationMaxMs - congaDurationMinMs),
  }
}

export function isCongaActive(line: CongaLine | null, time: number): line is CongaLine {
  return line !== null && time >= line.startedAt && time < line.startedAt + line.durationMs
}

// The leader snakes through a slow Lissajous loop inset from the walls, so
// the line loops around the open water instead of pacing the glass.
export function getCongaLeaderTarget(
  width: number,
  height: number,
  spriteSize: number,
  elapsed: number,
) {
  const insetX = Math.max(spriteSize * 0.9, width * 0.08)
  const topLimit = spriteSize
  const bottomLimit = Math.max(topLimit, height - spriteSize * 1.5)
  const centerY = (topLimit + bottomLimit) / 2
  const amplitudeY = ((bottomLimit - topLimit) / 2) * 0.8

  return {
    x: width / 2 + Math.sin(elapsed / 2_100) * Math.max(0, width / 2 - insetX),
    y: centerY + Math.sin(elapsed / 1_400 + 1.1) * amplitudeY,
  }
}

export function pushCongaTrailSample(
  trail: CongaTrailSample[],
  x: number,
  y: number,
  t: number,
): CongaTrailSample[] {
  trail.push({ x, y, t })
  if (trail.length > congaTrailMaxSamples) {
    trail.splice(0, trail.length - congaTrailMaxSamples)
  }
  return trail
}

// Breadcrumb following: follower N targets where the leader was N+1 lag steps
// ago, which produces the classic wobbly conga snake with zero collision math.
export function getCongaFollowerTarget(
  trail: CongaTrailSample[],
  followerIndex: number,
  time: number,
  lagMs: number = congaFollowLagMs,
): CongaTrailSample | null {
  if (trail.length === 0) return null

  const targetT = time - (followerIndex + 1) * lagMs
  for (let i = trail.length - 1; i >= 0; i -= 1) {
    if (trail[i].t <= targetT) return trail[i]
  }
  // The line just formed and the trail is still short: gather at its start.
  return trail[0]
}
