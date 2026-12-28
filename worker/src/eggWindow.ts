// Eggs only ever hatch during the family's evening window: 6:00pm to 8:00pm
// household time. Incubation decides the DAY an egg hatches; this module picks
// the minute inside that day's evening window, so a hatch is always something
// the kids can gather around and watch, instead of something that quietly
// happened at 3am.

export const householdTimeZone = "America/Los_Angeles";
export const hatchWindowStartHour = 18;
export const hatchWindowEndHour = 20;

// A cron sweep is the backstop that pops an egg when nobody has the tank open,
// and during the window that sweep runs every five minutes. Never schedule a
// hatch inside the last stretch of the window or the sweep could miss it and
// the egg would pop at 8:00pm sharp — outside the promised window.
export const hatchWindowLatestOffsetMinutes = 114; // 7:54pm

export type LocalDateParts = { year: number; month: number; day: number };

function offsetMsForTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second"));
  return asUtc - date.getTime();
}

export function localDatePartsFor(date: Date, timeZone = householdTimeZone): LocalDateParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

export function addLocalDays(parts: LocalDateParts, days: number): LocalDateParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

// Wall-clock time on a household date, resolved to a real instant. The second
// pass re-reads the offset at the answer rather than the guess, so the result
// stays correct across a daylight-saving change.
export function localWallClockUtc(parts: LocalDateParts, hour: number, minute: number, timeZone = householdTimeZone) {
  const wall = Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute, 0);
  const firstPass = new Date(wall - offsetMsForTimeZone(new Date(wall), timeZone));
  return new Date(wall - offsetMsForTimeZone(firstPass, timeZone));
}

export function hatchWindowFor(parts: LocalDateParts, timeZone = householdTimeZone) {
  return {
    start: localWallClockUtc(parts, hatchWindowStartHour, 0, timeZone),
    end: localWallClockUtc(parts, hatchWindowEndHour, 0, timeZone),
  };
}

// The same egg always aims at the same minute, so a countdown never jitters
// and the kids can trust the clock they are watching.
export function seededWindowOffsetMinutes(seed: number) {
  let hash = (Math.floor(Math.abs(seed)) + 0x9e3779b9) >>> 0;
  hash = Math.imul(hash ^ (hash >>> 16), 0x21f0aaad);
  hash = Math.imul(hash ^ (hash >>> 15), 0x735a2d97);
  hash = (hash ^ (hash >>> 15)) >>> 0;
  return hash % (hatchWindowLatestOffsetMinutes + 1);
}

// Given the moment incubation ends, return the instant the egg actually hatches:
// a fixed minute inside the 6-8pm window ON THE DAY INCUBATION ENDS.
//
// If incubation ends before or during that evening's window, the egg waits for
// its minute. If it ends AFTER the window (8pm to midnight), the egg hatches
// that same evening anyway, a little early — the family's lobster egg once
// finished its three days at 8:55pm and was made to wait 22 hours for the next
// window, which nobody wanted ("there shouldn't be some 24-hour hold").
//
// The only time an egg rolls to the next day is when its due-day window has
// already gone by at the moment it is laid (a very short incubation set late in
// the evening), because you cannot schedule a hatch in the past.
export function nextHatchWindowTime(
  earliest: Date,
  seed: number,
  timeZone = householdTimeZone,
  now: Date = new Date(),
): Date {
  const offsetMinutes = seededWindowOffsetMinutes(seed);
  let parts = localDatePartsFor(earliest, timeZone);

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { start } = hatchWindowFor(parts, timeZone);
    const latest = start.getTime() + hatchWindowLatestOffsetMinutes * 60_000;
    const target = start.getTime() + offsetMinutes * 60_000;

    if (latest >= earliest.getTime()) {
      // Ready before or inside the window: hatch at the egg's minute, never
      // before incubation is actually done.
      return new Date(Math.max(target, earliest.getTime()));
    }

    // Ready after the window closed: hatch that evening anyway, unless that
    // evening is already behind us.
    if (target > now.getTime()) {
      return new Date(target);
    }

    parts = addLocalDays(parts, 1);
  }

  return earliest;
}
