// Household-wide quiet blocks: no fish/chore texts
//   - Monday-Friday 9:00am-3:00pm household time (work + school day), and
//   - every night from 8:30pm until midnight (Jeremy, 2026-10-27: "I don't
//     want really any texts going out after 8:30 p.m. at all" - a 10pm cat
//     paw warning was the last straw),
// regardless of each member's own text window. Kept dependency-free so
// node --test can import it directly.

export const workdayQuietHours = {
  weekdays: [1, 2, 3, 4, 5] as readonly number[], // Mon-Fri (0 = Sunday)
  startMinutes: 9 * 60,
  stopMinutes: 15 * 60,
} as const;

/** Lights out for texting: 8:30pm to midnight, seven days a week. */
export const nightQuietHours = {
  startMinutes: 20 * 60 + 30,
  stopMinutes: 24 * 60,
} as const;

type LocalClock = { weekday: number; minutes: number };

function householdClock(now: Date, timeZone: string): LocalClock {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(value("weekday"));
  const minutes = Number(value("hour")) * 60 + Number(value("minute"));
  return { weekday, minutes };
}

export function isInsideWorkdayQuietHours(now = new Date(), timeZone = "America/Los_Angeles") {
  const { weekday, minutes } = householdClock(now, timeZone);
  if (!workdayQuietHours.weekdays.includes(weekday)) return false;
  return minutes >= workdayQuietHours.startMinutes && minutes < workdayQuietHours.stopMinutes;
}

export function isInsideNightQuietHours(now = new Date(), timeZone = "America/Los_Angeles") {
  const { minutes } = householdClock(now, timeZone);
  return minutes >= nightQuietHours.startMinutes && minutes < nightQuietHours.stopMinutes;
}

/** Either block: the one check every outgoing fish/chore text goes through. */
export function isInsideHouseholdQuietHours(now = new Date(), timeZone = "America/Los_Angeles") {
  return isInsideWorkdayQuietHours(now, timeZone) || isInsideNightQuietHours(now, timeZone);
}
