// The stage: whoever in the tank is talking comes to the middle, and the
// others give them room.
//
// A character "takes the stage" when its voice is about to be heard: a reply
// or a greeting from the talking tank (fishtalk/TalkingTank.tsx), a recorded
// hello, or a hungry line (hungryLines.ts). A swimmer floats to the middle of
// the water and grows a little, as if coming up to the glass; the crab walks
// to the middle of the sand. Gus and Sheldon do not swim, so they stay where
// they are and wobble. Fish inside the clearance back away slowly, still
// facing whoever is talking.
//
// Two halves, both free of React and the DOM:
//
// 1. The stage itself: one small shared record of who has it and until when.
//    The talking tank is loaded lazily and sits beside the tank, not inside
//    it, so this module is how the one tells the other.
// 2. The geometry: where the speaker stands, how fast it gets there, and where
//    a bystander retreats to.

import type { TalkerId } from './hungryLines.ts'

export type StageCall = {
  talker: TalkerId
  /** Wall-clock ms. The character is speaking (and wobbles) until then. */
  speakingUntil: number
  /** Wall-clock ms. The character holds the middle until then. */
  until: number
}

/** A voice whose length is not known when it starts is given this long; `rest` cuts it short. */
export const stageOpenEndedMs = 30_000
/** How long a character stays in the middle after its last word, listening. */
export const stageRestMs = 6_000

export type Stage = {
  /**
   * `talker` comes to the middle. With `speakMs` it is speaking for that long
   * (leave it out for a voice of unknown length and call `rest` when it ends;
   * pass 0 for a character that has come forward but not started yet), then
   * stays for `holdMs` more.
   */
  take(talker: TalkerId, options?: { speakMs?: number; holdMs?: number }, now?: number): void
  /** The voice has stopped: whoever is there stops wobbling and stays `holdMs` more. */
  rest(holdMs?: number, now?: number): void
  /** Whoever is there stays at least `ms` more (someone is still talking to them). */
  hold(ms: number, now?: number): void
  /** Everyone back to what they were doing. With a talker, only if that one has the stage. */
  leave(talker?: TalkerId): void
  current(now?: number): StageCall | null
}

export function createStage(): Stage {
  let call: StageCall | null = null
  const live = (now: number) => (call && now < call.until ? call : null)
  return {
    take(talker, options = {}, now = Date.now()) {
      const speakMs = Math.max(0, options.speakMs ?? stageOpenEndedMs)
      const holdMs = Math.max(0, options.holdMs ?? stageRestMs)
      call = { talker, speakingUntil: now + speakMs, until: now + speakMs + holdMs }
    },
    rest(holdMs = stageRestMs, now = Date.now()) {
      const there = live(now)
      if (!there) return
      call = { talker: there.talker, speakingUntil: Math.min(there.speakingUntil, now), until: now + Math.max(0, holdMs) }
    },
    hold(ms, now = Date.now()) {
      const there = live(now)
      if (!there) return
      call = { ...there, until: Math.max(there.until, now + ms) }
    },
    leave(talker) {
      if (talker === undefined || call?.talker === talker) call = null
    },
    current(now = Date.now()) {
      return live(now)
    },
  }
}

/** The one stage the tank and the talking tank share. */
export const tankStage = createStage()

export type Point = { x: number; y: number }

/** Where a character stands to talk: the middle of the water, or the middle of the sand for a floor walker. */
export function stageSpot(width: number, height: number, spriteSize: number, onFloor: boolean): Point {
  if (onFloor) return { x: width * 0.5, y: height * 0.83 }
  return { x: width * 0.5, y: Math.max(spriteSize, Math.min(height * 0.46, height - spriteSize * 1.6)) }
}

/** How far the others keep from whoever is talking. */
export function stageClearance(width: number, spriteSize: number) {
  return Math.max(width * 0.2, spriteSize * 2.2)
}

/**
 * How fast the speaker travels, in px per ms: quick while far off (it may be
 * out of view in the wings), easing down to a drift as it arrives.
 */
export function stageApproachSpeed(distance: number, width: number) {
  const slowest = Math.max(0.04, width * 0.00006)
  const fastest = Math.max(0.3, width * 0.00048)
  return Math.min(fastest, Math.max(slowest, distance * 0.0024))
}

/**
 * How much "at the front" the speaker is, 0 to 1: nothing until it is within
 * the clearance, all the way once it is on its spot. Drives the size.
 */
export function stagePresence(distance: number, clearance: number) {
  if (clearance <= 0) return distance <= 0 ? 1 : 0
  const t = Math.min(1, Math.max(0, 1 - distance / clearance))
  return t * t * (3 - 2 * t)
}

/** How much bigger the speaker is drawn on its spot. */
export const stageGrow = 0.24

export type StageBounds = { left: number; right: number; top: number; bottom: number }

/**
 * Where a bystander should drift to so the speaker has room, or null when it
 * is already clear. The point is on the clearance ring, straight away from the
 * spot; where the tank's top or bottom is in the way it slides sideways along
 * the ring instead, and where a side is in the way it stops at the side.
 */
export function backAwayTarget(from: Point, spot: Point, clearance: number, bounds: StageBounds, facing: 1 | -1 = 1): Point | null {
  const dx = from.x - spot.x
  const dy = from.y - spot.y
  const distance = Math.hypot(dx, dy)
  if (distance >= clearance) return null

  // Dead centre has no "away": leave the way it is facing.
  const ux = distance > 0.5 ? dx / distance : facing
  const uy = distance > 0.5 ? dy / distance : 0
  let y = spot.y + uy * clearance
  let x = spot.x + ux * clearance
  if (y < bounds.top || y > bounds.bottom) {
    y = Math.min(bounds.bottom, Math.max(bounds.top, y))
    const across = Math.sqrt(Math.max(0, clearance * clearance - (y - spot.y) * (y - spot.y)))
    const side = dx === 0 ? facing : Math.sign(dx)
    x = spot.x + side * across
  }
  return { x: Math.min(bounds.right, Math.max(bounds.left, x)), y }
}

/**
 * How fast a bystander backs away, in px per ms. Slowly, as a rule; but one
 * that is right on top of the speaker (it had the middle a moment ago, or was
 * just passing) gets out of the way first and slows as it nears the edge.
 */
export function stageRetreatSpeed(cruise: number, distanceFromSpot: number, clearance: number) {
  const slow = Math.max(0.03, cruise * 1.3)
  const depth = clearance > 0 ? Math.min(1, Math.max(0, 1 - distanceFromSpot / clearance)) : 0
  return slow * (1 + 2.4 * depth)
}

/** True when a point a fish might roam to would put it in the speaker's space. */
export function crowdsStage(point: Point, spot: Point, clearance: number) {
  return Math.hypot(point.x - spot.x, point.y - spot.y) < clearance
}
