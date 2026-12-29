// Talking fish: holding on to a face once it is known.
//
// The face library is asked afresh, on every frame, who a face is. For some
// people the answer is steady. For others (children most of all) it comes and
// goes with a turned head, a grin or a change of light. Judged one frame at a
// time, such a person is "there" in one frame and gone in the next, so the
// tank never settles on them (Jeremy, 2026-12-29: recognition "works great
// for me" but "for other people it just doesn't really lock in").
//
// So a face is followed from frame to frame by where it is in the picture,
// and what the frames say about it is added up:
//
//   - one frame that names it clearly is enough to name it, as before;
//   - so are several frames that each fall a little short, when together
//     they point steadily at one person;
//   - once it has a name it keeps it for as long as the same face stays in
//     view, however the later frames come out, unless they point clearly and
//     repeatedly at somebody else.
//
// Pure: boxes and numbers in, names out. No camera, no clock of its own.
// (docs/handoff/open/talking_fish_test_plan.md, "Holding on to a face")

import { defaultFacingDegrees, judgeFaces, type FaceVerdict, type WatchedFace } from './handsFree.ts'
import type { MatchThresholds } from './recognition'

/** Left, top, width, height as fractions of the frame. */
export type FaceBox = readonly [number, number, number, number]

/** A face in a frame, with where it is. */
export type PlacedFace = WatchedFace & { box: FaceBox }

/** One face being followed. */
export type FaceTrack = {
  id: number
  box: FaceBox
  since: number
  lastSeen: number
  /** Frames this face has been seen in. */
  frames: number
  /** What the frames so far say, smoothed: how alike it is to each enrolled person. */
  evidence: Record<string, number>
  /** The name it has been given. Null until it has earned one. */
  name: string | null
  namedAt: number
  /** Frames that named this person by themselves. */
  strong: number
  /** Frames in a row that pointed clearly at somebody else. */
  doubt: number
}

export type FaceTracks = { nextId: number; tracks: FaceTrack[] }

export const initialFaceTracks = (): FaceTracks => ({ nextId: 1, tracks: [] })

export type TrackConfig = {
  /** A face not seen for this long is no longer followed: whoever shows up there next starts from nothing. */
  gapMs: number
  /** How far a face may move between two frames and still be the same one, in face widths. */
  reach: number
  /** How much each new frame counts in the running evidence, 0..1. */
  smoothing: number
  /** Frames a face must have been followed for before frames that each fall short can name it together. */
  steadyFrames: number
  /** How far under the single-frame line the running evidence may be and still name it. */
  steadyRelief: number
  /** Frames in a row pointing clearly at somebody else before a name is taken back. */
  doubtFrames: number
}

export const defaultTrackConfig: TrackConfig = {
  gapMs: 1500,
  reach: 0.75,
  smoothing: 0.35,
  steadyFrames: 4,
  steadyRelief: 0.06,
  doubtFrames: 5,
}

/** A verdict on a face, with the track it belongs to. */
export type TrackedVerdict = FaceVerdict & {
  /** Which of the frame's faces this is. */
  index: number
  track: number
  /** True when this frame would not have named them by itself: the name is being held on to. */
  held: boolean
}

const ranked = (scores: Readonly<Record<string, number>>, profiles: readonly string[]) =>
  profiles.map((name) => ({ name, value: scores[name] ?? 0 })).sort((a, b) => b.value - a.value)

/** How far apart two boxes are, in face sizes: the larger of the sideways and the up-and-down distance. */
function apart(a: FaceBox, b: FaceBox): number {
  const width = Math.max(a[2], b[2], 1e-6)
  const height = Math.max(a[3], b[3], 1e-6)
  const dx = Math.abs(a[0] + a[2] / 2 - (b[0] + b[2] / 2)) / width
  const dy = Math.abs(a[1] + a[3] / 2 - (b[1] + b[3] / 2)) / height
  return Math.max(dx, dy)
}

/**
 * Feeds one frame's faces to the tracks, and says who each face is.
 *
 * Faces too small or too doubtful to count are left out, exactly as
 * `judgeFaces` leaves them out. One name is never held by two faces.
 */
export function stepFaceTracks(
  state: FaceTracks,
  faces: readonly PlacedFace[],
  profiles: readonly string[],
  thresholds: MatchThresholds,
  now: number,
  facingDegrees = defaultFacingDegrees,
  config: TrackConfig = defaultTrackConfig,
): { state: FaceTracks; verdicts: TrackedVerdict[] } {
  const counted = faces
    .map((face, index) => ({ face, index }))
    .filter(({ face }) => face.score >= thresholds.minFaceScore && face.size >= thresholds.minFaceSize)
  const frame = judgeFaces(
    counted.map(({ face }) => face),
    profiles,
    thresholds,
    facingDegrees,
  )

  let nextId = state.nextId
  const alive = state.tracks.filter((track) => now - track.lastSeen <= config.gapMs)

  // Each face goes to the nearest track that is near enough, nearest pairs first.
  const pairs = counted
    .flatMap(({ face }, at) => alive.map((track) => ({ at, track, distance: apart(face.box, track.box) })))
    .filter((pair) => pair.distance <= config.reach)
    .sort((a, b) => a.distance - b.distance)
  const trackOf = new Map<number, FaceTrack>()
  const taken = new Set<number>()
  for (const pair of pairs) {
    if (trackOf.has(pair.at) || taken.has(pair.track.id)) continue
    trackOf.set(pair.at, pair.track)
    taken.add(pair.track.id)
  }

  const seen: FaceTrack[] = counted.map(({ face }, at) => {
    const before = trackOf.get(at)
    const verdict = frame[at]
    const evidence: Record<string, number> = {}
    for (const name of profiles) {
      const value = face.similarities[name] ?? 0
      const had = before?.evidence[name]
      evidence[name] = had === undefined ? value : had + (value - had) * config.smoothing
    }
    const track: FaceTrack = before
      ? { ...before, box: face.box, lastSeen: now, frames: before.frames + 1, evidence }
      : { id: nextId++, box: face.box, since: now, lastSeen: now, frames: 1, evidence, name: null, namedAt: 0, strong: 0, doubt: 0 }
    // A name that is no longer enrolled is not a name.
    if (track.name !== null && !profiles.includes(track.name)) Object.assign(track, { name: null, strong: 0, doubt: 0 })

    const order = ranked(evidence, profiles)
    const best = order[0]
    const clear = order.length < 2 || best.value - order[1].value >= thresholds.margin

    if (verdict.name !== null) {
      // This frame names them by itself.
      if (track.name === verdict.name) {
        track.strong += 1
        track.doubt = 0
      } else if (track.name === null) {
        Object.assign(track, { name: verdict.name, namedAt: now, strong: 1, doubt: 0 })
      } else {
        // It names somebody else. Once is a fluke; again and again, or with the evidence behind it, is a different person.
        track.doubt += 1
        const overtaken = best.name === verdict.name && best.value >= thresholds.match && clear
        if (overtaken || track.doubt >= config.doubtFrames) Object.assign(track, { name: verdict.name, namedAt: now, strong: 1, doubt: 0 })
      }
    } else if (track.name === null) {
      // No frame has named them. Several that fall a little short, all pointing the same way, do.
      if (track.frames >= config.steadyFrames && best && best.value >= thresholds.match - config.steadyRelief && clear) {
        Object.assign(track, { name: best.name, namedAt: now, strong: 0, doubt: 0 })
      }
    } else {
      // Named, and this frame does not say so: the name is held. It is taken
      // back only if frame after frame looks clearly more like somebody else.
      const other = ranked(face.similarities, profiles)[0]
      const own = face.similarities[track.name] ?? 0
      if (other && other.name !== track.name && other.value >= thresholds.uncertain && other.value - own >= thresholds.margin) {
        track.doubt += 1
        if (track.doubt >= config.doubtFrames) Object.assign(track, { name: null, strong: 0, doubt: 0 })
      } else {
        track.doubt = 0
      }
    }
    return track
  })

  // Two faces cannot both be the same person: the likelier one keeps the name.
  for (const track of seen) {
    if (track.name === null) continue
    const name = track.name
    const rival = seen.find((other) => other !== track && other.name === name && (other.evidence[name] ?? 0) > (track.evidence[name] ?? 0))
    if (rival) Object.assign(track, { name: null, strong: 0, doubt: 0 })
  }

  const verdicts: TrackedVerdict[] = counted.map(({ index }, at) => {
    const track = seen[at]
    const verdict = frame[at]
    return {
      ...verdict,
      name: track.name,
      state: track.name !== null ? 'match' : verdict.state === 'match' ? 'uncertain' : verdict.state,
      index,
      track: track.id,
      held: track.name !== null && verdict.name !== track.name,
    }
  })

  // Tracks not seen this frame live on until the gap runs out.
  const unseen = alive.filter((track) => !taken.has(track.id))
  return { state: { nextId, tracks: [...seen, ...unseen] }, verdicts }
}
