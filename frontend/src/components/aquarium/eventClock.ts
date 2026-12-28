// One shared clock for the tank's headline events (chest, mermaid, conga,
// submarine, cat paw, and the four tank games of 2026-11-24).
//
// 2026-09-23, Jeremy: "Events are happening way too quickly ... at least one
// third as often." Two things were making them feel constant:
//
// 1. Every schedule was a per-mount / per-mood timer. The chest, mermaid and
//    conga effects re-armed with their SHORT first-visit delay on every mood
//    change (every feed) and every remount (every trip to Record chore and
//    back). So in practice the tank ran on first-visit delays (3-15 min), not
//    the 30-60 min repeat gaps written in the modules.
// 2. Nothing kept them apart, so a chest could open and a mermaid arrive a
//    minute later.
//
// Fix: each event's next due time is an absolute timestamp kept here (and in
// localStorage, so a reload or remount picks up the same clock), and any two
// headline events are at least `headlineGapMs` apart. The repeat gaps
// themselves were tripled in each module.
//
// 2026-10-27: an event can also be *pinned* to a moment a parent booked (the
// cat paw at 8pm sharp, from the Settings panel via the tank poll). A pin
// replaces the random due time, is honoured once per booking per browser,
// and holds the other headline events off for the gap before it.

const minuteMs = 60_000

export type HeadlineEvent = 'chest' | 'mermaid' | 'conga' | 'submarine' | 'cat' | 'hideSeek' | 'bottle' | 'stakeout' | 'duck'

/** Minimum quiet time between any two headline events. */
export const headlineGapMs = 15 * minuteMs

/**
 * A stored due time this far in the past means the tank was closed for a
 * while; start a fresh first-visit delay instead of firing the moment it opens.
 */
export const staleDueMs = 30 * minuteMs

/** Anything due further out than this is garbage (clock change, old build). */
const maxAheadMs = 12 * 60 * minuteMs

/**
 * A booked moment this far gone is still worth honouring on the spot (the tab
 * was hidden for a minute); older than this, the booking is simply missed.
 */
export const pinGraceMs = 10 * minuteMs

const storageKey = 'family-chores:event-clock:v1'

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>

type ClockState = {
  due: Partial<Record<HeadlineEvent, number>>
  lastHeadlineAt: number
  /** Booked moments still waiting to fire, by event. */
  pinned: Partial<Record<HeadlineEvent, number>>
  /** The last booking each event already honoured, so a re-run never re-arms it. */
  honored: Partial<Record<HeadlineEvent, number>>
}

export type EventClock = {
  /** When this event should next happen. Arms a first-visit delay if there is no live due time. */
  dueAt: (event: HeadlineEvent, now: number, pickFirstDelay: () => number) => number
  /** The event just started: the next one is `repeatDelayMs` away, and every other event waits out the gap. */
  fired: (event: HeadlineEvent, now: number, repeatDelayMs: number) => void
  /**
   * How long until the headline gap since the last event has passed (0 = clear
   * to go). With `event`, also waits out any *other* event pinned within the
   * gap ahead, so nothing crowds a booked moment.
   */
  gapRemaining: (now: number, event?: HeadlineEvent) => number
  /**
   * Book `event` for the absolute time `at`. Replaces its due time and returns
   * true the first time a given `at` is accepted in this browser; false when the
   * booking is too old, too far out, or already honoured.
   */
  pin: (event: HeadlineEvent, at: number, now: number) => boolean
  /** The booked moment still waiting for this event, if any. */
  pinnedAt: (event: HeadlineEvent) => number | undefined
  /** Drop a booking that cannot be honoured any more and arm a fresh delay instead. */
  reschedule: (event: HeadlineEvent, now: number, delayMs: number) => number
}

function emptyState(): ClockState {
  return { due: {}, lastHeadlineAt: 0, pinned: {}, honored: {} }
}

function finiteTimes(value: unknown): Partial<Record<HeadlineEvent, number>> {
  const out: Partial<Record<HeadlineEvent, number>> = {}
  if (!value || typeof value !== 'object') return out
  for (const [key, at] of Object.entries(value as Record<string, unknown>)) {
    if (typeof at === 'number' && Number.isFinite(at)) out[key as HeadlineEvent] = at
  }
  return out
}

function parse(raw: string | null): ClockState {
  if (!raw) return emptyState()
  try {
    const value = JSON.parse(raw) as Partial<ClockState>
    const last = typeof value.lastHeadlineAt === 'number' && Number.isFinite(value.lastHeadlineAt) ? value.lastHeadlineAt : 0
    return { due: finiteTimes(value.due), lastHeadlineAt: last, pinned: finiteTimes(value.pinned), honored: finiteTimes(value.honored) }
  } catch {
    return emptyState()
  }
}

export function createEventClock(storage: KeyValueStorage | null): EventClock {
  let state: ClockState | null = null

  const load = () => {
    if (state) return state
    let raw: string | null
    try {
      raw = storage?.getItem(storageKey) ?? null
    } catch {
      raw = null
    }
    state = parse(raw)
    return state
  }

  const save = () => {
    if (!state) return
    try {
      storage?.setItem(storageKey, JSON.stringify(state))
    } catch {
      // private mode / full storage: the in-memory clock still survives remounts
    }
  }

  return {
    dueAt(event, now, pickFirstDelay) {
      const s = load()
      const due = s.due[event]
      const usable = due !== undefined && due >= now - staleDueMs && due <= now + maxAheadMs
      if (usable) return due
      const next = now + Math.max(0, pickFirstDelay())
      s.due[event] = next
      save()
      return next
    },
    fired(event, now, repeatDelayMs) {
      const s = load()
      s.due[event] = now + Math.max(0, repeatDelayMs)
      s.lastHeadlineAt = now
      delete s.pinned[event]
      save()
    },
    gapRemaining(now, event) {
      const s = load()
      const sinceLast = s.lastHeadlineAt > now ? 0 : Math.max(0, s.lastHeadlineAt + headlineGapMs - now)
      let beforePinned = 0
      for (const [other, at] of Object.entries(s.pinned) as [HeadlineEvent, number][]) {
        if (other === event || at <= now || at - now > headlineGapMs) continue
        beforePinned = Math.max(beforePinned, at - now)
      }
      return Math.max(sinceLast, beforePinned)
    },
    pin(event, at, now) {
      if (!Number.isFinite(at) || at < now - pinGraceMs || at > now + maxAheadMs) return false
      const s = load()
      if (s.honored[event] === at) return false
      s.due[event] = at
      s.pinned[event] = at
      s.honored[event] = at
      save()
      return true
    },
    pinnedAt(event) {
      return load().pinned[event]
    },
    reschedule(event, now, delayMs) {
      const s = load()
      const next = now + Math.max(0, delayMs)
      s.due[event] = next
      delete s.pinned[event]
      save()
      return next
    },
  }
}

function browserStorage(): KeyValueStorage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

/** The tank's clock. Module-level, so it outlives any one mount of the aquarium. */
export const eventClock = createEventClock(browserStorage())
