// When the tank may say it is hungry (Jeremy, 2026-12-28).
//
// A hungry tank's characters say a short recorded line now and then
// (frontend/src/components/aquarium/hungryLines.ts). Jeremy's rule: at most
// six times a day, half an hour apart, between 6 pm and 9 pm, with the window
// his to change from Parent setup. These four values live in `app_settings`
// and ride down to every open tank with the /api/aquarium poll.
//
// Pure: parsing and checking only, so it is tested with node --test.

export type HungryLineSettings = {
  /** The most lines in one household day. 0 switches them off. */
  max: number;
  /** Window start, household wall-clock time, "HH:MM". */
  from: string;
  /** Window end, "HH:MM", later the same day than `from`. */
  until: string;
  /** The least time between two lines, in minutes. */
  gap_minutes: number;
};

export const defaultHungryLineSettings: HungryLineSettings = {
  max: 6,
  from: "18:00",
  until: "21:00",
  gap_minutes: 30,
};

export const hungryLineLimits = { maxPerDay: 24, minGapMinutes: 5, maxGapMinutes: 240 } as const;

/** The `app_settings` keys, one per value. */
export const hungryLineKeys = {
  max: "hungry_lines_max",
  from: "hungry_lines_from",
  until: "hungry_lines_until",
  gap_minutes: "hungry_lines_gap_minutes",
} as const;

export const hungryLineKeyList: readonly string[] = Object.values(hungryLineKeys);

/** "6:05" or "18:05" as "HH:MM"; null for anything that is not a time of day. */
export function parseClock(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** Minutes after midnight for an "HH:MM" this module produced. */
export const clockMinutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

const wholeNumber = (value: unknown): number | null => {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(number) ? number : null;
};

/**
 * The settings as stored, falling back value by value to the defaults. A
 * window that does not run forwards (a damaged or half-saved pair) falls back
 * as a pair, so the tank never gets a window it cannot use.
 */
export function readHungryLineSettings(stored: ReadonlyMap<string, string>): HungryLineSettings {
  const max = wholeNumber(stored.get(hungryLineKeys.max));
  const gap = wholeNumber(stored.get(hungryLineKeys.gap_minutes));
  const from = parseClock(stored.get(hungryLineKeys.from));
  const until = parseClock(stored.get(hungryLineKeys.until));
  const windowOk = from !== null && until !== null && clockMinutes(until) > clockMinutes(from);
  return {
    max: max !== null && max >= 0 && max <= hungryLineLimits.maxPerDay ? max : defaultHungryLineSettings.max,
    from: windowOk ? from : defaultHungryLineSettings.from,
    until: windowOk ? until : defaultHungryLineSettings.until,
    gap_minutes:
      gap !== null && gap >= hungryLineLimits.minGapMinutes && gap <= hungryLineLimits.maxGapMinutes
        ? gap
        : defaultHungryLineSettings.gap_minutes,
  };
}

/**
 * A change sent from Parent setup, laid over the current settings. Only the
 * values present change. Anything out of range is refused with a sentence
 * for the page, and nothing is saved.
 */
export function applyHungryLineChange(
  current: HungryLineSettings,
  change: unknown,
): { ok: true; settings: HungryLineSettings } | { ok: false; error: string } {
  if (!change || typeof change !== "object" || Array.isArray(change)) {
    return { ok: false, error: "hungry_lines must be an object." };
  }
  const body = change as Record<string, unknown>;
  const next = { ...current };

  if (body.max !== undefined) {
    const max = wholeNumber(body.max);
    if (max === null || max < 0 || max > hungryLineLimits.maxPerDay) {
      return { ok: false, error: `Hungry lines a day must be a whole number from 0 to ${hungryLineLimits.maxPerDay}.` };
    }
    next.max = max;
  }
  if (body.gap_minutes !== undefined) {
    const gap = wholeNumber(body.gap_minutes);
    if (gap === null || gap < hungryLineLimits.minGapMinutes || gap > hungryLineLimits.maxGapMinutes) {
      return {
        ok: false,
        error: `The time between hungry lines must be ${hungryLineLimits.minGapMinutes} to ${hungryLineLimits.maxGapMinutes} minutes.`,
      };
    }
    next.gap_minutes = gap;
  }
  if (body.from !== undefined) {
    const from = parseClock(body.from);
    if (!from) return { ok: false, error: "The start of the hungry window must be a time, like 18:00." };
    next.from = from;
  }
  if (body.until !== undefined) {
    const until = parseClock(body.until);
    if (!until) return { ok: false, error: "The end of the hungry window must be a time, like 21:00." };
    next.until = until;
  }
  if (clockMinutes(next.until) <= clockMinutes(next.from)) {
    return { ok: false, error: "The hungry window must end later in the day than it starts." };
  }
  return { ok: true, settings: next };
}

/** The four rows to store for these settings. */
export function hungryLineRows(settings: HungryLineSettings): [key: string, value: string][] {
  return [
    [hungryLineKeys.max, String(settings.max)],
    [hungryLineKeys.from, settings.from],
    [hungryLineKeys.until, settings.until],
    [hungryLineKeys.gap_minutes, String(settings.gap_minutes)],
  ];
}
