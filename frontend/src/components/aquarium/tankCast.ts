// The cast: who is in view, and who is waiting in the wings.
//
// The water runs half a tank-width past each edge of the glass (wideTank.ts),
// and fish used to wander that whole stretch at random. That left about half
// of them in view at any moment, which with eighteen residents is still a
// crowd. So the tank now casts its fish: a few are "in" and swim inside the
// glass, the rest are "out" and mill about in the wings, and every so often
// one swims off while another swims in. Everyone gets a turn; the tank is
// never full.
//
// This module only decides who is where. The view turns "in" and "out" into
// places to swim to. Events still pull everyone into view when they want them
// (a feed, a knock on the glass, the conga): the cast is what the fish do when
// nothing else is going on.
//
// Free of React and the DOM. `stepCast` changes the state it is given, since
// it runs every frame.

export type CastPlace = 'in' | 'out'

export type CastMember = {
  place: CastPlace
  /** Which wing it waits in while out, and so which side it comes back from. */
  side: -1 | 1
  /** In: when its stay is over. Out: when it has rested enough to come back. */
  changeAt: number
  /** When it last changed place. The one out longest is next in. */
  since: number
}

export type CastState = {
  members: Map<number, CastMember>
  /** No coming or going before this, so arrivals and exits are spread out. */
  nextSwapAt: number
  /** False until the first fish have been placed. */
  filled: boolean
}

export type CastConfig = {
  /** How many are in view at once. */
  inView: number
  stayMinMs: number
  stayMaxMs: number
  /** The least time spent in the wings before coming back. */
  awayMinMs: number
  /** The least time between one swap and the next. */
  swapGapMs: number
}

/** The open-water swimmers: three in view, a change about every half minute. */
export const swimmerCast: CastConfig = {
  inView: 3,
  stayMinMs: 50_000,
  stayMaxMs: 120_000,
  awayMinMs: 25_000,
  swapGapMs: 9_000,
}

/** The floor walkers (crab, lobster): one on the sand at a time, in no hurry. */
export const floorCast: CastConfig = {
  inView: 1,
  stayMinMs: 90_000,
  stayMaxMs: 200_000,
  awayMinMs: 40_000,
  swapGapMs: 20_000,
}

export function createCast(): CastState {
  return { members: new Map(), nextSwapAt: 0, filled: false }
}

export type CastOptions = {
  /** Nobody comes or goes (the tank is asleep). New arrivals are still placed. */
  paused?: boolean
  /** Which wing a fish leaving now should head for; the nearer one, usually. */
  sideOf?: (id: number) => -1 | 1
}

function stay(config: CastConfig, random: () => number) {
  return config.stayMinMs + (config.stayMaxMs - config.stayMinMs) * random()
}

function randomSide(random: () => number): -1 | 1 {
  return random() < 0.5 ? -1 : 1
}

/**
 * Bring the cast up to date for the fish in `ids`. Returns the ids whose place
 * changed on this step, for the view to send on their way.
 */
export function stepCast(
  state: CastState,
  ids: readonly number[],
  now: number,
  config: CastConfig,
  random: () => number = Math.random,
  options: CastOptions = {},
): number[] {
  const changed: number[] = []
  const wanted = Math.max(0, Math.floor(config.inView))

  if (state.members.size > 0) {
    const present = new Set(ids)
    for (const id of state.members.keys()) {
      if (!present.has(id)) state.members.delete(id)
    }
  }

  const fresh = ids.filter((id) => !state.members.has(id))
  if (fresh.length > 0) {
    if (!state.filled) {
      // The first fill: pick who starts in view at random, so a reload does
      // not always open on the same faces. Stays are spread out so they do not
      // all leave together, and those in the wings queue in random order.
      const order = [...fresh]
      for (let index = order.length - 1; index > 0; index -= 1) {
        const pick = Math.floor(random() * (index + 1))
        ;[order[index], order[pick]] = [order[pick], order[index]]
      }
      order.forEach((id, index) => {
        if (index < wanted) {
          state.members.set(id, { place: 'in', side: randomSide(random), changeAt: now + stay(config, random) * (0.35 + 0.65 * random()), since: now })
        } else {
          state.members.set(id, { place: 'out', side: randomSide(random), changeAt: now, since: now - (order.length - index) })
        }
        changed.push(id)
      })
      state.filled = true
      state.nextSwapAt = now + config.swapGapMs
    } else {
      // A newcomer (something hatched) arrives in view. If that makes one too
      // many, the longest-staying fish is sent off below.
      for (const id of fresh) {
        state.members.set(id, { place: 'in', side: randomSide(random), changeAt: now + stay(config, random), since: now })
        changed.push(id)
      }
    }
  }

  if (options.paused || now < state.nextSwapAt) return changed

  let inCount = 0
  let leaver: number | null = null
  let leaverAt = Infinity
  let comer: number | null = null
  let comerSince = Infinity
  let rested = false
  for (const [id, member] of state.members) {
    if (member.place === 'in') {
      inCount += 1
      if (member.changeAt < leaverAt) {
        leaverAt = member.changeAt
        leaver = id
      }
    } else if (member.since < comerSince) {
      comerSince = member.since
      comer = id
      rested = now >= member.changeAt
    }
  }

  const sendOut = (id: number) => {
    const member = state.members.get(id)
    if (!member) return
    state.members.set(id, { place: 'out', side: options.sideOf ? options.sideOf(id) : randomSide(random), changeAt: now + config.awayMinMs, since: now })
    changed.push(id)
  }
  const bringIn = (id: number) => {
    const member = state.members.get(id)
    if (!member) return
    state.members.set(id, { place: 'in', side: member.side, changeAt: now + stay(config, random), since: now })
    changed.push(id)
  }

  if (inCount > wanted && leaver !== null) {
    sendOut(leaver)
    state.nextSwapAt = now + config.swapGapMs / 2
  } else if (inCount < wanted && comer !== null) {
    bringIn(comer)
    state.nextSwapAt = now + config.swapGapMs / 2
  } else if (leaver !== null && comer !== null && now >= leaverAt && rested) {
    // One out, one in: the tank stays as full as it was.
    sendOut(leaver)
    bringIn(comer)
    state.nextSwapAt = now + config.swapGapMs
  }
  return changed
}

export function castPlace(state: CastState, id: number): CastMember | null {
  return state.members.get(id) ?? null
}

/**
 * Where a fish in the wings waits: clear of the glass by more than its own
 * size, so no fin shows, and no further out than the water goes.
 */
export function wingRange(width: number, spriteSize: number, side: -1 | 1, overhang: number): { left: number; right: number } {
  const near = spriteSize * 1.1
  const far = Math.max(near, width * overhang - spriteSize * 0.7)
  return side < 0 ? { left: -far, right: -near } : { left: width + near, right: width + far }
}
