// Talking fish lab: hands-free mode. The fish notice an enrolled adult,
// greet them if they linger, and answer what they say while they face the
// tablet. Nobody else is ever greeted or listened to on their own.
//
// This file is the reasoning only: who is in view, who the fish are paying
// attention to, whether something said was meant for them, and which fish
// was spoken to. Pure: no camera, no microphone, no clock of its own.
// (docs/handoff/open/talking_fish_test_plan.md)

import { fishIds, nextFish, type FishId } from './fishVoices.ts'
import type { FaceObservation, MatchThresholds } from './recognition'

/** A face with the head angles the face library measured, in degrees. Null when it could not. */
export type WatchedFace = FaceObservation & { yaw: number | null; pitch: number | null }

export type FaceVerdict = {
  /** The enrolled adult this face is, or null. */
  name: string | null
  state: 'match' | 'uncertain' | 'unknown'
  best: number
  size: number
  /** Looking at the tablet, within the tolerance. */
  facing: boolean
  yaw: number | null
  pitch: number | null
}

/** How far off straight-on a head may be turned and still count as facing the tablet, in degrees. */
export const defaultFacingDegrees = 28

/**
 * A head counts as facing the tablet when both angles are inside the
 * tolerance. If the library gave no angles the face is taken to be facing:
 * better to answer someone than to go deaf because a measurement is missing.
 */
export function isFacing(face: Pick<WatchedFace, 'yaw' | 'pitch'>, toleranceDegrees = defaultFacingDegrees): boolean {
  if (face.yaw === null || face.pitch === null) return true
  return Math.abs(face.yaw) <= toleranceDegrees && Math.abs(face.pitch) <= toleranceDegrees
}

/**
 * Who each face in view is. Unlike the recognition test, which refuses to
 * name anyone when several people are in view, this judges every face on its
 * own, because hands-free needs to know that an enrolled adult is there even
 * in company. One name is never given to two faces.
 */
export function judgeFaces(
  faces: readonly WatchedFace[],
  profiles: readonly string[],
  thresholds: MatchThresholds,
  facingDegrees = defaultFacingDegrees,
): FaceVerdict[] {
  const verdicts: FaceVerdict[] = faces
    .filter((face) => face.score >= thresholds.minFaceScore && face.size >= thresholds.minFaceSize)
    .map((face) => {
      const ranked = profiles
        .map((name) => ({ name, similarity: face.similarities[name] ?? 0 }))
        .sort((a, b) => b.similarity - a.similarity)
      const best = ranked[0]?.similarity ?? 0
      const runnerUp = ranked[1]?.similarity ?? null
      const clear = runnerUp === null || best - runnerUp >= thresholds.margin
      const matched = ranked.length > 0 && best >= thresholds.match && clear
      return {
        name: matched ? ranked[0].name : null,
        state: matched ? 'match' : best >= thresholds.uncertain ? 'uncertain' : 'unknown',
        best,
        size: face.size,
        facing: isFacing(face, facingDegrees),
        yaw: face.yaw,
        pitch: face.pitch,
      }
    })

  // Two faces cannot both be the same person: the likelier one keeps the name.
  for (const verdict of verdicts) {
    if (!verdict.name) continue
    const rival = verdicts.find((other) => other !== verdict && other.name === verdict.name && other.best > verdict.best)
    if (rival) {
      verdict.name = null
      verdict.state = 'uncertain'
    }
  }
  return verdicts
}

// ---------------------------------------------------------------- attention

export type HandsFreeConfig = {
  /** How long an enrolled adult must stay before they are greeted. */
  lingerMs: number
  /** How long they must be out of view before the visit is over, until they have its attention (`engageMs`). */
  leaveGapMs: number
  /**
   * Facing the tablet this long in one look, or being answered, gives them the
   * fish's attention for the rest of the visit: from then on a look away is
   * forgiven for longer (Jeremy, 2026-12-29: a glance away of half a second
   * was ending the conversation).
   */
  engageMs: number
  /** With the fish's attention, how long they may be out of view before the visit is over. */
  engagedLeaveGapMs: number
  /** Facing frames further apart than this are two looks, not one. */
  lookGapMs: number
  /** No second greeting for the same person within this long. */
  regreetMs: number
  /** Speech counts as meant for the fish if the speaker faced the tablet this recently before it began. */
  facingGraceMs: number
  /** The same, once they have the fish's attention: they may look away and go on talking for this long. */
  engagedFacingGraceMs: number
  /** Other people count as present for this long after they were last seen. */
  companyHoldMs: number
  /**
   * Someone else the tank can name must be recognised over this long before
   * they count as being at the glass too: one odd frame is not a person.
   */
  companionSettleMs: number
  /** Once they do, they count as still there for this long after they were last seen. */
  companionHoldMs: number
  /** Whether to greet at all. */
  greet: boolean
}

export const defaultHandsFreeConfig: HandsFreeConfig = {
  lingerMs: 3000,
  leaveGapMs: 2500,
  engageMs: 1500,
  engagedLeaveGapMs: 8000,
  lookGapMs: 1000,
  regreetMs: 10 * 60 * 1000,
  facingGraceMs: 1500,
  engagedFacingGraceMs: 6000,
  companyHoldMs: 2000,
  companionSettleMs: 600,
  companionHoldMs: 8000,
  greet: true,
}

/** Someone else the tank can name, at the glass with the person it is attending to. */
export type Companion = {
  /** When this sighting of them began. */
  since: number
  lastSeen: number
  /** When they were last seen facing the tablet. 0 when never this sighting. */
  lastFacing: number
}

/** What the fish are paying attention to. */
export type Attention = {
  /** The enrolled person being attended to, or null when nobody is. With several at the glass, the one who leads: whoever came first. */
  person: string | null
  /** When this visit began. */
  since: number
  lastSeen: number
  /** When they were last seen facing the tablet. 0 when never this visit. */
  lastFacing: number
  /** When the look at the tablet now under way began. 0 when they have not looked this visit. */
  lookingSince: number
  /** They have the fish's attention: they looked long enough, or were answered. A look away is then forgiven for longer. */
  engaged: boolean
  /** When this was last stepped. 0 before the first step of a visit. */
  steppedAt: number
  /** When anyone else was last in view. 0 when never this visit. */
  companyAt: number
  /** When a face the tank cannot name was last in view beside them. 0 when never this visit. */
  strangerAt: number
  /** The other enrolled people at the glass with them, by name (Jeremy, 2026-12-29). */
  companions: Record<string, Companion>
  greetedThisVisit: boolean
  /** When each person was last greeted, across visits. */
  lastGreeted: Record<string, number>
}

export const initialAttention = (): Attention => ({
  person: null,
  since: 0,
  lastSeen: 0,
  lastFacing: 0,
  lookingSince: 0,
  engaged: false,
  steppedAt: 0,
  companyAt: 0,
  strangerAt: 0,
  companions: {},
  greetedThisVisit: false,
  lastGreeted: {},
})

/** Someone who has just been answered has the fish's attention, however briefly they looked. */
export const engage = (attention: Attention): Attention => (attention.person ? { ...attention, engaged: true } : attention)

export type AttentionEvent =
  | { type: 'arrived'; name: string }
  | { type: 'greet'; name: string; company: boolean }
  /** The one who led has stepped away and someone who was with them carries the visit on. */
  | { type: 'handover'; from: string; to: string }
  | { type: 'left'; name: string }

const settled = (companion: Companion, config: HandsFreeConfig) => companion.lastSeen - companion.since >= config.companionSettleMs

/**
 * The other people the tank can name who are at the glass with its person,
 * in the order they came. Someone counts once they have been recognised for
 * a moment, and for a while after they were last seen, so that a turned head
 * does not make them come and go.
 */
export function companionsOf(attention: Attention, now: number, config: HandsFreeConfig = defaultHandsFreeConfig): string[] {
  if (!attention.person) return []
  return Object.entries(attention.companions)
    .filter(([, companion]) => settled(companion, config) && now - companion.lastSeen <= config.companionHoldMs)
    .sort((a, b) => a[1].since - b[1].since)
    .map(([name]) => name)
}

/** Everyone at the glass the tank can name: its person first, then whoever is with them. */
export const presentAt = (attention: Attention, now: number, config: HandsFreeConfig = defaultHandsFreeConfig): string[] =>
  attention.person ? [attention.person, ...companionsOf(attention, now, config)] : []

/** A face the tank cannot name is at the glass with them. */
export const hasStranger = (attention: Attention, now: number, config: HandsFreeConfig = defaultHandsFreeConfig) =>
  attention.strangerAt > 0 && now - attention.strangerAt <= config.companyHoldMs

export const hasCompany = (attention: Attention, now: number, config: HandsFreeConfig = defaultHandsFreeConfig) =>
  (attention.companyAt > 0 && now - attention.companyAt <= config.companyHoldMs) || companionsOf(attention, now, config).length > 0

/**
 * Feeds one frame's verdicts to the attention tracker.
 *
 * One enrolled person leads a visit: whoever arrived first, and the nearest
 * if two arrive together. The fish stay with that person until they have
 * been out of view for a moment: a short moment for someone only passing, a
 * longer one for someone who has looked at the tablet long enough to have the
 * fish's attention, so that a glance away does not end the visit. Someone
 * else arriving never takes the visit from them.
 *
 * Other enrolled people who come up are at the glass with them (Jeremy,
 * 2026-12-29: "hold on to the one person, and if somebody else shows up, it
 * doesn't lose the primary"; and tell him who they are). If the one who
 * leads steps away while one of the others is still in view, that one
 * carries the visit on: nothing stops and starts. Faces that are not
 * enrolled never start a visit; they only count as company.
 *
 * `busy` is true while a character is answering. Time spent listening to an
 * answer is not time spent away: the clocks that count a look away stand
 * still for it.
 */
export function stepAttention(
  state: Attention,
  verdicts: readonly FaceVerdict[],
  now: number,
  config: HandsFreeConfig = defaultHandsFreeConfig,
  busy = false,
): { state: Attention; events: AttentionEvent[] } {
  const events: AttentionEvent[] = []
  const enrolled = verdicts.filter((verdict) => verdict.name !== null)
  let next: Attention = { ...state }

  if (busy && next.person && next.steppedAt > 0) {
    const answering = Math.max(0, now - next.steppedAt)
    const later = (at: number) => (at > 0 ? Math.min(now, at + answering) : at)
    next.lastSeen = Math.min(now, next.lastSeen + answering)
    next.lastFacing = later(next.lastFacing)
    next.companions = Object.fromEntries(
      Object.entries(next.companions).map(([name, companion]) => [
        name,
        { since: later(companion.since), lastSeen: later(companion.lastSeen), lastFacing: later(companion.lastFacing) },
      ]),
    )
  }

  const current = next.person ? enrolled.find((verdict) => verdict.name === next.person) : undefined

  if (next.person && !current && now - next.lastSeen >= config.leaveGapMs) {
    // Out of view for more than a glance. If someone who was with them is
    // looking at the tank now, that one carries the visit on, and the one who
    // stepped away is still counted as there for a while.
    const heir = enrolled
      .filter((verdict) => {
        const companion = next.companions[verdict.name as string]
        return companion !== undefined && settled({ ...companion, lastSeen: now }, config)
      })
      .sort((a, b) => b.size - a.size)[0]
    if (heir) {
      const name = heir.name as string
      const { [name]: was, ...rest } = next.companions
      events.push({ type: 'handover', from: next.person, to: name })
      next = {
        ...next,
        person: name,
        lastSeen: now,
        lastFacing: was.lastFacing,
        lookingSince: 0,
        // The visit keeps the fish's attention only if this one has looked at the tank too.
        engaged: next.engaged && (was.lastFacing > 0 || heir.facing),
        companions: { ...rest, [next.person]: { since: next.since, lastSeen: next.lastSeen, lastFacing: next.lastFacing } },
      }
    } else if (now - next.lastSeen >= (next.engaged ? config.engagedLeaveGapMs : config.leaveGapMs)) {
      events.push({ type: 'left', name: next.person })
      next = { ...initialAttention(), lastGreeted: next.lastGreeted }
    }
  }

  if (!next.person && enrolled.length > 0) {
    const nearest = [...enrolled].sort((a, b) => b.size - a.size)[0]
    next = {
      ...next,
      person: nearest.name,
      since: now,
      lastSeen: now,
      lastFacing: nearest.facing ? now : 0,
      lookingSince: nearest.facing ? now : 0,
      engaged: false,
      companyAt: 0,
      strangerAt: 0,
      companions: {},
      greetedThisVisit: false,
    }
    events.push({ type: 'arrived', name: nearest.name as string })
  }

  if (next.person) {
    // Everyone else the tank can name in this frame is with them. A sighting
    // that comes too long after the last one starts again from nothing.
    const companions: Record<string, Companion> = {}
    for (const [name, companion] of Object.entries(next.companions)) {
      if (now - companion.lastSeen <= (settled(companion, config) ? config.companionHoldMs : config.lookGapMs)) companions[name] = companion
    }
    for (const verdict of enrolled) {
      const name = verdict.name as string
      if (name === next.person) continue
      const known = companions[name]
      companions[name] = known
        ? { since: known.since, lastSeen: now, lastFacing: verdict.facing ? now : known.lastFacing }
        : { since: now, lastSeen: now, lastFacing: verdict.facing ? now : 0 }
    }
    next.companions = companions
  }

  const seen = next.person ? enrolled.find((verdict) => verdict.name === next.person) : undefined
  if (seen) {
    next.lastSeen = now
    if (seen.facing) {
      // One look, unless the last facing frame is too long ago to be part of it.
      if (next.lookingSince === 0 || now - next.lastFacing > config.lookGapMs) next.lookingSince = now
      next.lastFacing = now
      if (now - next.lookingSince >= config.engageMs) next.engaged = true
    }
    if (verdicts.length > 1) next.companyAt = now
    // A face with no name counts as someone else only in a frame that also
    // has their own face in it: by itself it may be them, with a turned head.
    if (verdicts.some((verdict) => verdict.name === null)) next.strangerAt = now

    const lastGreeted = next.lastGreeted[seen.name as string] ?? Number.NEGATIVE_INFINITY
    if (
      config.greet &&
      !next.greetedThisVisit &&
      seen.facing &&
      now - next.since >= config.lingerMs &&
      now - lastGreeted >= config.regreetMs
    ) {
      next.greetedThisVisit = true
      next.lastGreeted = { ...next.lastGreeted, [seen.name as string]: now }
      events.push({ type: 'greet', name: seen.name as string, company: hasCompany(next, now, config) })
    }
  }

  next.steppedAt = now
  return { state: next, events }
}

// -------------------------------------------------------------------- guests

/** The talking tank's watch for someone it does not recognise. */
export type GuestWatch = {
  /** When an unrecognised face was first seen facing the tablet this time. Null when none is. */
  since: number | null
  lastSeen: number
  /** When a guest was last said hello to. */
  lastHello: number
}

export const initialGuestWatch = (): GuestWatch => ({ since: null, lastSeen: 0, lastHello: Number.NEGATIVE_INFINITY })

export type GuestConfig = {
  /** How long an unrecognised face must face the tablet. Longer than for an enrolled person, so recognition has time to settle on a name first. */
  lingerMs: number
  /** How long the face may drop out of view before the wait starts again. */
  dropMs: number
  /** No second hello to anyone within this long. */
  againMs: number
}

export const defaultGuestConfig: GuestConfig = { lingerMs: 5000, dropMs: 1500, againMs: 10 * 60 * 1000 }

/**
 * Feeds one frame to the guest watch. A hello is due when nobody enrolled is
 * in view, a face the tank cannot name has faced the tablet for a while, and
 * no guest has been greeted lately. The hello is a recording; the microphone
 * stays closed for guests, so this never leads to listening.
 */
export function stepGuestWatch(
  state: GuestWatch,
  verdicts: readonly FaceVerdict[],
  attending: boolean,
  now: number,
  config: GuestConfig = defaultGuestConfig,
): { state: GuestWatch; hello: boolean } {
  const enrolledInView = attending || verdicts.some((verdict) => verdict.name !== null)
  const guestFacing = verdicts.some((verdict) => verdict.name === null && verdict.facing)
  if (enrolledInView) return { state: { ...state, since: null }, hello: false }
  if (!guestFacing) {
    // A blink or a turned head does not start the wait again; walking off does.
    return { state: state.since !== null && now - state.lastSeen > config.dropMs ? { ...state, since: null } : state, hello: false }
  }
  const since = state.since ?? now
  const next: GuestWatch = { ...state, since, lastSeen: now }
  if (now - since >= config.lingerMs && now - state.lastHello >= config.againMs) {
    return { state: { ...next, lastHello: now }, hello: true }
  }
  return { state: next, hello: false }
}

export type UtteranceVerdict = {
  accept: boolean
  reason: 'ok' | 'nobody' | 'not_facing'
  /** Who the fish take the speaker to be. Null in company, when they cannot tell. */
  speaker: string | null
  company: boolean
  /** Everyone at the glass the tank can name: the one who leads first. Empty when nobody is. */
  present: string[]
  /** A face the tank cannot name is there too. */
  strangers: boolean
}

/**
 * Was something that was just said meant for the fish?
 *
 * Only while an enrolled person is being attended to, and only if they, or
 * someone the tank can name who is at the glass with them, faced the tablet
 * at some point from just before the speech began: a moment before for
 * someone only passing, several seconds once the visit has the fish's
 * attention, when people may look away and go on talking. With other people
 * in view the fish still answer, but treat the speaker as unknown, because a
 * second face does not say who spoke; `present` says who it could have been.
 */
export function judgeUtterance(
  attention: Attention,
  speech: { startedAt: number; endedAt: number },
  config: HandsFreeConfig = defaultHandsFreeConfig,
): UtteranceVerdict {
  if (!attention.person) return { accept: false, reason: 'nobody', speaker: null, company: false, present: [], strangers: false }
  const company = hasCompany(attention, speech.endedAt, config)
  const others = companionsOf(attention, speech.endedAt, config)
  const who = { company, present: [attention.person, ...others], strangers: hasStranger(attention, speech.endedAt, config) }
  const grace = attention.engaged ? config.engagedFacingGraceMs : config.facingGraceMs
  const lastFacing = Math.max(attention.lastFacing, ...others.map((name) => attention.companions[name].lastFacing))
  if (lastFacing < speech.startedAt - grace) return { accept: false, reason: 'not_facing', speaker: null, ...who }
  return { accept: true, reason: 'ok', speaker: company ? null : attention.person, ...who }
}

// ------------------------------------------------------------ the microphone

/**
 * Why the open microphone is not on. `audio`: the browser has not let this
 * page start sound yet, which a touch on the page cures. `refused`: the
 * microphone itself could not be had (blocked, missing, in use).
 */
export type MicProblem = '' | 'audio' | 'refused'

/** How long before the microphone is tried again while its person is still there. */
export const micRetryMs = 4_000
/** A refusal is not likely to change by itself, so it is asked about less often. */
export const micRefusedRetryMs = 20_000

/**
 * Whether to try opening the microphone now. One try at a time, with a gap
 * between tries: a try that fails must not leave the fish deaf for the rest of
 * the visit, and must not hammer the browser either. `triedAt` is when the
 * last try began (negative infinity when there has been none this visit).
 */
export function micRetryDue(
  mic: { wanted: boolean; open: boolean; opening: boolean; triedAt: number; problem: MicProblem },
  now: number,
): boolean {
  if (!mic.wanted || mic.open || mic.opening) return false
  return now - mic.triedAt >= (mic.problem === 'refused' ? micRefusedRetryMs : micRetryMs)
}

// ------------------------------------------------------------------- the fish

/**
 * How each character's name is heard. Transcription spells a name several
 * ways ("Bennie", "jelly fish", "Shelton"), so each takes the likely ones.
 */
const calledBy: Record<FishId, RegExp> = {
  benny: /\bbenn(?:y|ie|ey)\b|\bbeny\b/,
  pufferfish: /\bpuffer[\s-]?fish\b|\bpuffers?\b|\bpuffy\b/,
  gus: /\bguss?\b/,
  sheldon: /\bshel(?:don|ton|den|din)\b/,
  crab: /\bcrab(?:by|bie|s)?\b/,
  jellyfish: /\bjelly[\s-]?fish\b|\bjell(?:y|ie)\b/,
}

/** The character named in what was said, or null. With several named, the first one. */
export function addressedFish(text: string): FishId | null {
  const lower = text.toLowerCase()
  let first: { fish: FishId; at: number } | null = null
  for (const fish of fishIds) {
    const at = lower.search(calledBy[fish])
    if (at >= 0 && (first === null || at < first.at)) first = { fish, at }
  }
  return first?.fish ?? null
}

/**
 * Who answers a hands-free sentence. A character that is named answers.
 * Otherwise they take turns: the one after whoever spoke last, going round
 * the tank (Jeremy, 2026-12-28).
 */
export function whoAnswers(heard: string, lastSpoke: FishId | null): FishId {
  return addressedFish(heard) ?? nextFish(lastSpoke)
}

/**
 * Who answers at the tank, where the fish never speak first (Jeremy,
 * 2026-12-28). A character comes up to the glass when someone is recognised,
 * and that one answers. Saying another character's name switches to that one,
 * which is then the one being talked to. With nobody at the glass (no
 * character of the six lives in this tank), they take turns as in the lab.
 *
 * `present` is who is in the tank just now. Somebody called who is not
 * there cannot come: whoever is at the glass answers for them (see
 * `askedForAbsent`).
 */
export function whoAnswersAtTank(heard: string, attending: FishId | null, lastSpoke: FishId | null, present?: readonly FishId[]): FishId {
  const named = addressedFish(heard)
  if (named !== null && (present === undefined || present.includes(named))) return named
  return attending ?? nextFish(lastSpoke)
}

/** The character that was called and is not in the tank just now, or null. */
export function askedForAbsent(heard: string, present: readonly FishId[]): FishId | null {
  const named = addressedFish(heard)
  return named !== null && !present.includes(named) ? named : null
}

/**
 * Which character comes up to the glass: one of those that can get there,
 * picked by `roll` (a random number from 0 up to 1), and not the one that came
 * last time when there is a choice.
 */
export function pickAttendant(movers: readonly FishId[], last: FishId | null, roll: number): FishId | null {
  const choices = movers.length > 1 ? movers.filter((fish) => fish !== last) : movers
  if (choices.length === 0) return null
  return choices[Math.min(choices.length - 1, Math.floor(Math.min(Math.max(roll, 0), 1) * choices.length))]
}

/** The label the conversation keeps group talk under, apart from anyone's own memory. */
export const everyone = '(everyone)'

const partOfDay = (hour: number) => (hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 22 ? 'evening' : 'night')

/**
 * Benny's hello. A small fixed set per person, so the cloud voice is fetched
 * once for each and replayed for nothing after that.
 */
export function greetingFor(name: string | null, hour: number, pick: number): string {
  const who = name ? ` ${name}` : ''
  const part = partOfDay(hour)
  const lines = [
    `Oh! Hi${who}! You're here!`,
    part === 'morning' ? `Good morning${who}! Is it breakfast?` : part === 'night' ? `${name ?? 'Hey'}! You're up late! So am I!` : `Hi${who}! I was hoping it was you!`,
    `${name ?? 'Hey'}! Hi! Did you bring food?`,
    `Ooh, it's${who || ' you'}! Hello! Hello!`,
  ]
  return lines[Math.abs(Math.floor(pick)) % lines.length]
}

/** How long hands-free may hold the Parent session open before it stops by itself. */
export const handsFreeMaxMs = 2 * 60 * 60 * 1000
