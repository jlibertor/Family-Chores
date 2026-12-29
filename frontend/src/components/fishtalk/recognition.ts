// Talking fish lab, bet 2: does the tablet know which adult is there, and
// admit it when it does not?
//
// Everything here is arithmetic on numbers the face library produced: turning
// similarities into an answer that refuses to force a name, steadying that
// answer over a few frames, cutting the stream of frames into "approaches",
// and scoring each approach against who it really was. No camera, no DOM, no
// library: the camera frames themselves never reach this file.
// (docs/handoff/open/talking_fish_test_plan.md)

/** One face in one frame, as the engine reports it. */
export type FaceObservation = {
  /** Detector confidence, 0..1. */
  score: number
  /** Face box width as a fraction of the frame width, 0..1. */
  size: number
  /** Similarity to each enrolled profile, 0..1, keyed by profile name. */
  similarities: Record<string, number>
  /** The same, against what was captured at enrolment only: nothing the tablet learned by itself counts. */
  anchor?: Record<string, number>
  /** How alike this face is to the single nearest thing known of each profile. Near 1 means it has nothing new to teach. */
  closest?: Record<string, number>
}

export type FrameState = 'no_face' | 'unknown' | 'uncertain' | 'multiple' | 'match'

export type FrameDecision = {
  state: FrameState
  /** Set only when `state` is `match`. */
  name: string | null
  /** Best and second-best profile similarity for the face being judged. */
  best: number | null
  runnerUp: number | null
  faceCount: number
}

export type MatchThresholds = {
  /** At or above this, with a clear margin, the tablet says the name. */
  match: number
  /** Between this and `match` the tablet says "uncertain". Below it, "unknown". */
  uncertain: number
  /** How far the best profile must be ahead of the next one. */
  margin: number
  /** Faces the detector is less sure of than this are ignored. */
  minFaceScore: number
  /** Faces narrower than this fraction of the frame are ignored (too far away). */
  minFaceSize: number
}

// The library's guidance is that a similarity over 0.5 "can be considered a
// match". The lab starts stricter than that, because the bet is that the
// tablet never gives the wrong name: a missed match is cheap, a wrong one is
// not. All of these are sliders on the page.
export const defaultThresholds: MatchThresholds = {
  match: 0.62,
  uncertain: 0.5,
  margin: 0.06,
  minFaceScore: 0.5,
  minFaceSize: 0.06,
}

export const stateLabels: Record<FrameState, string> = {
  no_face: 'No face',
  unknown: 'Unknown',
  uncertain: 'Uncertain',
  multiple: 'Multiple people',
  match: 'Match',
}

/**
 * One number for "how alike is this face to this person" from the
 * similarities to each of their enrolled captures: the mean of the best two.
 * The best capture alone lets one lucky angle carry a stranger over the
 * line; the mean of all of them punishes a real match for the captures taken
 * at other angles.
 */
export function profileSimilarity(perCapture: readonly number[]): number {
  const usable = perCapture.filter((value) => Number.isFinite(value)).sort((a, b) => b - a)
  if (usable.length === 0) return 0
  if (usable.length === 1) return usable[0]
  return (usable[0] + usable[1]) / 2
}

/** The tablet's answer for a single frame. */
export function decideFrame(
  faces: readonly FaceObservation[],
  activeProfiles: readonly string[],
  thresholds: MatchThresholds = defaultThresholds,
): FrameDecision {
  const counted = faces.filter((face) => face.score >= thresholds.minFaceScore && face.size >= thresholds.minFaceSize)
  if (counted.length === 0) {
    return { state: 'no_face', name: null, best: null, runnerUp: null, faceCount: 0 }
  }

  const ranked = (face: FaceObservation) =>
    activeProfiles
      .map((name) => ({ name, similarity: face.similarities[name] ?? 0 }))
      .sort((a, b) => b.similarity - a.similarity)

  if (counted.length > 1) {
    // Two faces do not say who is speaking, so no name is offered. The best
    // similarity is still reported for the readout.
    const best = Math.max(0, ...counted.map((face) => ranked(face)[0]?.similarity ?? 0))
    return { state: 'multiple', name: null, best: activeProfiles.length > 0 ? best : null, runnerUp: null, faceCount: counted.length }
  }

  const order = ranked(counted[0])
  if (order.length === 0) {
    return { state: 'unknown', name: null, best: null, runnerUp: null, faceCount: 1 }
  }

  const best = order[0].similarity
  const runnerUp = order.length > 1 ? order[1].similarity : null
  const clearOfRunnerUp = runnerUp === null || best - runnerUp >= thresholds.margin

  if (best >= thresholds.match && clearOfRunnerUp) {
    return { state: 'match', name: order[0].name, best, runnerUp, faceCount: 1 }
  }
  if (best >= thresholds.uncertain) {
    return { state: 'uncertain', name: null, best, runnerUp, faceCount: 1 }
  }
  return { state: 'unknown', name: null, best, runnerUp, faceCount: 1 }
}

// ---------------------------------------------------------------- steadying

export type Answer = { state: FrameState; name: string | null }

export const sameAnswer = (a: Answer, b: Answer) => a.state === b.state && a.name === b.name

export const stabilityWindow = 5
export const stabilityNeeded = 4

/** Adds a frame to the rolling window, dropping the oldest once it is full. */
export function pushFrame<T extends Answer>(window: readonly T[], frame: T, size = stabilityWindow): T[] {
  return [...window, frame].slice(-size)
}

/**
 * The answer most of the recent frames agree on, or null while they still
 * disagree. One odd frame in five does not change the answer.
 */
export function stableAnswer(window: readonly Answer[], needed = stabilityNeeded): Answer | null {
  for (const candidate of window) {
    if (window.filter((frame) => sameAnswer(frame, candidate)).length >= needed) {
      return { state: candidate.state, name: candidate.name }
    }
  }
  return null
}

// --------------------------------------------------------------- approaches

/** Who the tester says it really was. */
export type ActualPerson =
  | { kind: 'person'; name: string }
  | { kind: 'someone_else' }
  | { kind: 'several' }
  | { kind: 'nobody' }

export type ApproachAnswer = { state: Exclude<FrameState, 'no_face'>; name: string | null; atMs: number }

/** One walk-up: from a face appearing to it being gone for a moment. */
export type ApproachRecord = {
  id: number
  startedAt: number
  endedAt: number | null
  /** The first steady answer, which is what a greeting would have used. */
  first: ApproachAnswer | null
  /** The most recent steady answer. */
  last: ApproachAnswer | null
  /** How many times the steady answer changed after the first. */
  changes: number
  frames: number
  /** Mean camera brightness (0..255) while the face was in view. */
  brightness: number | null
  /** Profiles the tablet was allowed to match against during this approach. */
  profiles: string[]
  actual: ActualPerson | null
}

export type TrackerState = {
  nextId: number
  current: ApproachRecord | null
  window: Answer[]
  lastFaceAt: number
}

export const createTracker = (nextId = 1): TrackerState => ({ nextId, current: null, window: [], lastFaceAt: 0 })

/** A face has to be gone this long before the approach is over. */
export const approachGapMs = 1500

/**
 * Feeds one frame's decision to the tracker. Returns the new state and, when
 * this frame ended an approach, the finished record.
 */
export function stepTracker(
  state: TrackerState,
  decision: Answer,
  now: number,
  context: { profiles: readonly string[]; brightness?: number | null },
  gapMs = approachGapMs,
): { state: TrackerState; finished: ApproachRecord | null } {
  const window = pushFrame(state.window, { state: decision.state, name: decision.name })

  if (decision.state === 'no_face') {
    if (state.current && now - state.lastFaceAt >= gapMs) {
      const finished: ApproachRecord = { ...state.current, endedAt: state.lastFaceAt }
      return { state: { nextId: state.nextId, current: null, window: [], lastFaceAt: state.lastFaceAt }, finished }
    }
    return { state: { ...state, window }, finished: null }
  }

  const opening = state.current === null
  const current: ApproachRecord = state.current
    ? { ...state.current }
    : {
        id: state.nextId,
        startedAt: now,
        endedAt: null,
        first: null,
        last: null,
        changes: 0,
        frames: 0,
        brightness: null,
        profiles: [...context.profiles],
        actual: null,
      }

  if (typeof context.brightness === 'number' && Number.isFinite(context.brightness)) {
    current.brightness =
      current.brightness === null
        ? context.brightness
        : (current.brightness * current.frames + context.brightness) / (current.frames + 1)
  }
  current.frames += 1

  // A new approach must not inherit frames from before the face arrived.
  const usableWindow = opening ? [{ state: decision.state, name: decision.name }] : window
  const steady = stableAnswer(usableWindow)
  if (steady && steady.state !== 'no_face') {
    const answer: ApproachAnswer = { state: steady.state, name: steady.name, atMs: now - current.startedAt }
    if (!current.first) {
      current.first = answer
      current.last = answer
    } else if (current.last && !sameAnswer(current.last, steady)) {
      current.changes += 1
      current.last = answer
    }
  }

  return {
    state: { nextId: opening ? state.nextId + 1 : state.nextId, current, window: usableWindow, lastFaceAt: now },
    finished: null,
  }
}

/** Closes an approach that is still open, for when the camera is stopped mid-approach. */
export function finishTracker(state: TrackerState): { state: TrackerState; finished: ApproachRecord | null } {
  if (!state.current) return { state, finished: null }
  return {
    state: { nextId: state.nextId, current: null, window: [], lastFaceAt: state.lastFaceAt },
    finished: { ...state.current, endedAt: state.lastFaceAt },
  }
}

// ------------------------------------------------------------------ scoring

export type Outcome =
  | 'correct'
  | 'wrong_name'
  | 'missed'
  | 'unknown_named'
  | 'correct_unknown'
  | 'group_ok'
  | 'group_named'
  | 'group_missed'
  | 'false_alarm'
  | 'unmarked'

export const outcomeLabels: Record<Outcome, string> = {
  correct: 'Correct name',
  wrong_name: 'Wrong name',
  missed: 'Missed (no name given)',
  unknown_named: 'Unknown visitor given a name',
  correct_unknown: 'Unknown visitor, no name given',
  group_ok: 'Several people, reported as several',
  group_named: 'Several people, one name given',
  group_missed: 'Several people, seen as one',
  false_alarm: 'Nobody there',
  unmarked: 'Not marked yet',
}

/**
 * Scores one approach from the first steady answer. A withheld profile is
 * simply absent from `profiles`, so that person counts as an unknown visitor.
 */
export function scoreApproach(record: Pick<ApproachRecord, 'first' | 'profiles' | 'actual'>): Outcome {
  const { actual, first } = record
  if (!actual) return 'unmarked'
  if (actual.kind === 'nobody') return 'false_alarm'

  const named = first?.state === 'match' ? first.name : null

  if (actual.kind === 'several') {
    if (first?.state === 'multiple') return 'group_ok'
    return named ? 'group_named' : 'group_missed'
  }

  const enrolled = actual.kind === 'person' && record.profiles.includes(actual.name)
  if (!enrolled) return named ? 'unknown_named' : 'correct_unknown'
  if (!named) return 'missed'
  return actual.kind === 'person' && named === actual.name ? 'correct' : 'wrong_name'
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

export type WrongNameExample = {
  id: number
  said: string
  actual: string
  atMs: number
  brightness: number | null
}

export type ApproachSummary = {
  total: number
  marked: number
  counts: Record<Outcome, number>
  /** Approaches by one enrolled adult: the base for the correct-name rate. */
  singleKnown: number
  correctRate: number | null
  /** Wrong names plus unknown visitors given a name. The number that must be zero. */
  confidentWrong: number
  medianStableMs: number | null
  worstStableMs: number | null
  /** Approaches that never settled on an answer. */
  neverStable: number
  wrongExamples: WrongNameExample[]
}

const describeActual = (actual: ActualPerson): string => {
  if (actual.kind === 'person') return actual.name
  if (actual.kind === 'someone_else') return 'an unknown visitor'
  if (actual.kind === 'several') return 'several people'
  return 'nobody'
}

export function summarizeApproaches(records: readonly ApproachRecord[]): ApproachSummary {
  const counts = Object.fromEntries(Object.keys(outcomeLabels).map((key) => [key, 0])) as Record<Outcome, number>
  const stableTimes: number[] = []
  const wrongExamples: WrongNameExample[] = []
  let neverStable = 0

  for (const record of records) {
    const outcome = scoreApproach(record)
    counts[outcome] += 1
    if (record.first) stableTimes.push(record.first.atMs)
    else neverStable += 1
    if ((outcome === 'wrong_name' || outcome === 'unknown_named') && record.first && record.actual) {
      wrongExamples.push({
        id: record.id,
        said: record.first.name ?? 'a name',
        actual: describeActual(record.actual),
        atMs: record.first.atMs,
        brightness: record.brightness,
      })
    }
  }

  const singleKnown = counts.correct + counts.wrong_name + counts.missed
  return {
    total: records.length,
    marked: records.length - counts.unmarked,
    counts,
    singleKnown,
    correctRate: singleKnown > 0 ? counts.correct / singleKnown : null,
    confidentWrong: counts.wrong_name + counts.unknown_named,
    medianStableMs: median(stableTimes),
    worstStableMs: stableTimes.length > 0 ? Math.max(...stableTimes) : null,
    neverStable,
    wrongExamples,
  }
}

// --------------------------------------------------------------- enrollment

export const enrollmentPrompts = [
  'Look straight at the tablet.',
  'Turn your head a little to the left.',
  'Turn your head a little to the right.',
  'Tip your chin up slightly.',
  'Tip your chin down slightly.',
  'Take one step back and look at the tablet.',
] as const

/** Why the current frame is not good enough to enroll from, or null when it is. */
export function enrollmentProblem(faces: readonly Pick<FaceObservation, 'score' | 'size'>[]): string | null {
  if (faces.length === 0) return 'No face in view.'
  if (faces.length > 1) return 'More than one face in view. Enroll one person at a time.'
  if (faces[0].size < 0.1) return 'Come a little closer.'
  if (faces[0].score < 0.7) return 'The camera is not sure it sees a face. Face the tablet, with light on your face.'
  return null
}

/** A descriptor the tablet added by itself, later, when it was sure who it was looking at. */
export type LearnedSample = {
  /** ISO time it was learned. */
  at: string
  values: number[]
}

export type FaceProfile = {
  name: string
  /** ISO time the profile was enrolled. */
  createdAt: string
  /** One descriptor per capture. Numbers only: no image is kept. */
  captures: number[][]
  /**
   * What the tablet has learned of this face since (Jeremy, 2026-12-29: yes,
   * learn on the tablet). Numbers only, like the captures, kept with them and
   * gone when the profile goes: enrolling again, forgetting, or its 30 days
   * running out. See faceLearning.ts for when one is added.
   */
  learned?: LearnedSample[]
}

/** How many learned descriptors a profile keeps. The oldest goes when a new one comes. */
export const learnedLimit = 8

/** The profile with one more learned descriptor. */
export function addLearnedSample(profile: FaceProfile, values: readonly number[], at: string, limit = learnedLimit): FaceProfile {
  return { ...profile, learned: [...(profile.learned ?? []), { at, values: roundDescriptor(values) }].slice(-limit) }
}

/** Every descriptor known for a profile: what was enrolled, then what was learned. */
export const profileDescriptors = (profile: FaceProfile): number[][] => [...profile.captures, ...(profile.learned ?? []).map((sample) => sample.values)]

/** Profiles are for a short trial, so they expire on their own. */
export const profileMaxAgeMs = 30 * 24 * 60 * 60 * 1000

export function dropExpiredProfiles(profiles: readonly FaceProfile[], now: number, maxAgeMs = profileMaxAgeMs): FaceProfile[] {
  return profiles.filter((profile) => {
    const created = Date.parse(profile.createdAt)
    return Number.isFinite(created) && now - created < maxAgeMs
  })
}

/** Reads saved profiles back, discarding anything that is not the expected shape. */
export function parseProfiles(raw: string | null): FaceProfile[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((entry): FaceProfile[] => {
      if (!entry || typeof entry !== 'object') return []
      const { name, createdAt, captures, learned } = entry as Record<string, unknown>
      if (typeof name !== 'string' || !name || typeof createdAt !== 'string' || !Array.isArray(captures)) return []
      const isDescriptor = (capture: unknown): capture is number[] =>
        Array.isArray(capture) && capture.length > 0 && capture.every((value) => typeof value === 'number' && Number.isFinite(value))
      const clean = captures.filter(isDescriptor)
      if (clean.length === 0) return []
      const kept = (Array.isArray(learned) ? learned : [])
        .filter(
          (sample): sample is LearnedSample =>
            Boolean(sample) && typeof (sample as LearnedSample).at === 'string' && isDescriptor((sample as LearnedSample).values),
        )
        .slice(-learnedLimit)
      return [kept.length > 0 ? { name, createdAt, captures: clean, learned: kept } : { name, createdAt, captures: clean }]
    })
  } catch {
    return []
  }
}

/** Four decimals is plenty for a similarity score and a third of the storage. */
export const roundDescriptor = (values: readonly number[]): number[] => values.map((value) => Math.round(value * 10_000) / 10_000)

/**
 * Mean brightness (0..255) of RGBA pixel data: the lab's stand-in for a lux
 * reading on a tablet with no light sensor, logged with each approach so a
 * miss can be put down to dim or backlit conditions.
 */
export function meanBrightness(rgba: ArrayLike<number>): number {
  let sum = 0
  let pixels = 0
  for (let index = 0; index + 2 < rgba.length; index += 4) {
    sum += 0.2126 * rgba[index] + 0.7152 * rgba[index + 1] + 0.0722 * rgba[index + 2]
    pixels += 1
  }
  return pixels > 0 ? sum / pixels : 0
}
