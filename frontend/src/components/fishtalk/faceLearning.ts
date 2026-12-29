// Talking fish: learning a face on the tablet.
//
// An enrolment is six pictures taken in one light on one day. In another
// light, or from another height, the same face is less like them, and for
// some people that is the difference between being recognised and not. So
// when the tank is sure who it is looking at, it now and then keeps one more
// descriptor of that face as it looks right now (Jeremy, 2026-12-29: yes,
// learn on the tablet). Numbers only, on the tablet only, kept with the
// profile and gone when the profile goes.
//
// The danger in learning is that a mistake teaches itself: a wrong match is
// kept, which makes the next wrong match easier. So a face is learned from
// only when
//
//   - it is the only face in view, and has held its name for a while;
//   - it is a good, roughly straight-on view of it;
//   - it still looks like what was enrolled, counting nothing learned since
//     (so what is learned can never wander far from what a parent enrolled);
//   - it does not look nearly as much like anybody else;
//   - it is different enough from what is already known to be worth keeping;
//   - and not too often.
//
// This file only decides. Pure: no camera, no storage.
// (docs/handoff/open/talking_fish_test_plan.md, "Holding on to a face")

import type { FaceTrack, PlacedFace, TrackedVerdict } from './faceTracks.ts'
import type { MatchThresholds } from './recognition'

export type LearningConfig = {
  /** How long a face must have held its name. */
  namedForMs: number
  /** And over how many frames it must have been followed. */
  frames: number
  /** The detector must be this sure it is a face, and it must be this wide: the bar an enrolment picture has to clear. */
  minScore: number
  minSize: number
  /** How far the head may be turned or tipped, in degrees. */
  maxAngle: number
  /** A face more like something already known than this has nothing new to teach. */
  novelty: number
  /** No more than one descriptor per person in this long. */
  everyMs: number
}

export const defaultLearningConfig: LearningConfig = {
  namedForMs: 2_000,
  frames: 8,
  minScore: 0.7,
  minSize: 0.1,
  maxAngle: 30,
  novelty: 0.8,
  everyMs: 30_000,
}

/** A descriptor worth keeping, and whose it is. */
export type Lesson = { name: string; descriptor: number[] }

/**
 * Whether this frame has something to teach, and about whom. `lastLearned`
 * is when each person was last learned from (same clock as `now`).
 */
export function pickLesson(input: {
  faces: readonly (PlacedFace & { descriptor?: number[] | null })[]
  verdicts: readonly TrackedVerdict[]
  tracks: readonly FaceTrack[]
  thresholds: MatchThresholds
  now: number
  lastLearned: Readonly<Record<string, number>>
  config?: LearningConfig
}): Lesson | null {
  const config = input.config ?? defaultLearningConfig
  // Somebody else in view, counted or not, and it is no longer certain whose face is whose.
  if (input.faces.length !== 1 || input.verdicts.length !== 1) return null
  const verdict = input.verdicts[0]
  const face = input.faces[verdict.index]
  const track = input.tracks.find((entry) => entry.id === verdict.track)
  const name = verdict.name
  if (!name || !face || !track || !face.descriptor || face.descriptor.length === 0) return null

  if (input.now - track.namedAt < config.namedForMs || track.frames < config.frames) return null
  if (input.now - (input.lastLearned[name] ?? Number.NEGATIVE_INFINITY) < config.everyMs) return null
  if (face.score < config.minScore || face.size < config.minSize) return null
  if (face.yaw !== null && Math.abs(face.yaw) > config.maxAngle) return null
  if (face.pitch !== null && Math.abs(face.pitch) > config.maxAngle) return null

  // It must still look like the enrolment itself; without that measure there is nothing to hold learning to.
  const anchor = face.anchor?.[name]
  const closest = face.closest?.[name]
  if (anchor === undefined || closest === undefined) return null
  if (anchor < input.thresholds.uncertain) return null
  if (closest > config.novelty) return null

  // And not nearly as much like anybody else, by either measure.
  const own = face.similarities[name] ?? 0
  for (const other of Object.keys(face.similarities)) {
    if (other === name) continue
    if (own - (face.similarities[other] ?? 0) < input.thresholds.margin) return null
    if (anchor - (face.anchor?.[other] ?? 0) < input.thresholds.margin) return null
  }
  return { name, descriptor: [...face.descriptor] }
}
