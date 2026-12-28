// Gus the Turtle (tank event V5, 2026-10-06). A turtle takes two to three REAL
// days to cross the tank. The crossing lives in aquarium_state (no extra read
// on the polled /api/aquarium path) and is advanced here, server-side, so every
// phone and every remount sees the same Gus in the same place.
//
// Phases:
//   away     — off screen; next crossing starts at turtle_next_start_at.
//   crossing — progress 0..1 across the visible glass, paced by tank mood.
//   arrived  — napping by the far plant; he dropped a pearl on arrival. After
//              a long nap he leaves and the next crossing is scheduled.
//
// Pace: a fed tank gets him across in ~2 days, a starving one drags it to ~3.
// Progress only advances while the state is advanced (every poll, but the row
// is only written when at least `advanceEveryMs` has passed — ~144 writes a
// day at most, not one per 20-second poll).

export type TurtleMood = "happy" | "content" | "peckish" | "hungry" | "very_hungry" | "sad";
export type TurtlePhase = "away" | "crossing" | "arrived";

export type TurtleState = {
  phase: TurtlePhase;
  /** 0..1 along the crossing (crossing); 1 once arrived. */
  progress: number;
  /** Epoch ms of the last progress advance (null = never). */
  progressAt: number | null;
  /** Epoch ms the current phase began. */
  phaseSince: number | null;
  /** Epoch ms the next crossing starts (away only). */
  nextStartAt: number | null;
  /** A pearl is lying on the sand waiting to be caught. */
  pearlWaiting: boolean;
  /** Completed crossings so far. */
  crossings: number;
};

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

/** Hours a full crossing takes at each mood. */
export const crossingHoursByMood: Readonly<Record<TurtleMood, number>> = {
  happy: 48,
  content: 48,
  peckish: 56,
  hungry: 64,
  very_hungry: 72,
  sad: 72,
};

/** How long Gus naps by the far plant before leaving. */
export const napMs = 10 * hourMs;
/** Gap between leaving and the next crossing (randomised inside this range). */
export const awayMinMs = 2 * dayMs;
export const awayMaxMs = 4 * dayMs;
/** Progress is persisted at most this often. */
export const advanceEveryMs = 10 * 60_000;
/** A gap longer than this (tank closed for a week) does not count as walking time. */
export const maxCreditedGapMs = 6 * hourMs;

export function progressRatePerMs(mood: TurtleMood) {
  return 1 / (crossingHoursByMood[mood] * hourMs);
}

export function pickAwayMs(random: () => number = Math.random) {
  return awayMinMs + random() * (awayMaxMs - awayMinMs);
}

export type TurtleAdvance = {
  state: TurtleState;
  /** The row needs writing. */
  changed: boolean;
  /** Something the household might want an event row for. */
  event: "started" | "arrived" | "left" | null;
};

/** Move the crossing forward to `now`. Pure; the caller persists `state` when `changed`. */
export function advanceTurtle(input: TurtleState, mood: TurtleMood, now: number, random: () => number = Math.random): TurtleAdvance {
  const state = { ...input };

  if (state.phase === "away") {
    if (state.nextStartAt === null) {
      state.nextStartAt = now;
      return { state, changed: true, event: null };
    }
    if (now < state.nextStartAt) return { state, changed: false, event: null };
    state.phase = "crossing";
    state.progress = 0;
    state.progressAt = now;
    state.phaseSince = now;
    state.nextStartAt = null;
    return { state, changed: true, event: "started" };
  }

  if (state.phase === "crossing") {
    const last = state.progressAt ?? now;
    const gap = now - last;
    if (gap < advanceEveryMs) return { state, changed: false, event: null };
    const credited = Math.min(gap, maxCreditedGapMs);
    state.progress = Math.min(1, state.progress + credited * progressRatePerMs(mood));
    state.progressAt = now;
    if (state.progress >= 1 - 1e-9) {
      state.progress = 1;
      state.phase = "arrived";
      state.phaseSince = now;
      state.pearlWaiting = true;
      state.crossings += 1;
      return { state, changed: true, event: "arrived" };
    }
    return { state, changed: true, event: null };
  }

  // arrived
  const since = state.phaseSince ?? now;
  if (now - since < napMs) return { state, changed: false, event: null };
  state.phase = "away";
  state.progress = 0;
  state.progressAt = null;
  state.phaseSince = now;
  state.nextStartAt = now + pickAwayMs(random);
  return { state, changed: true, event: "left" };
}

/** Hours left in the crossing at the current mood (null unless crossing). */
export function turtleEtaHours(state: TurtleState, mood: TurtleMood) {
  if (state.phase !== "crossing") return null;
  return Math.max(0, (1 - state.progress) / progressRatePerMs(mood) / hourMs);
}

/** First tap on the pearl takes it. */
export function catchPearl(state: TurtleState): { state: TurtleState; caught: boolean } {
  if (!state.pearlWaiting) return { state, caught: false };
  return { state: { ...state, pearlWaiting: false }, caught: true };
}

/** Test-panel / admin overrides. */
export type TurtleOverride = "start" | "arrive" | "leave" | "reset";

export function overrideTurtle(input: TurtleState, action: TurtleOverride, now: number, random: () => number = Math.random): TurtleState {
  const state = { ...input };
  switch (action) {
    case "start":
      return { ...state, phase: "crossing", progress: 0, progressAt: now, phaseSince: now, nextStartAt: null };
    case "arrive":
      return { ...state, phase: "arrived", progress: 1, progressAt: now, phaseSince: now, nextStartAt: null, pearlWaiting: true, crossings: state.crossings + 1 };
    case "leave":
      return { ...state, phase: "away", progress: 0, progressAt: null, phaseSince: now, nextStartAt: now + pickAwayMs(random) };
    case "reset":
      return { phase: "away", progress: 0, progressAt: null, phaseSince: now, nextStartAt: now, pearlWaiting: false, crossings: 0 };
  }
}
