// The talking tank (stage 1, 2026-12-28): the tank itself recognises people
// who are enrolled on its tablet and talks with them, with no parent PIN and
// no button.
//
// The talking fish lab does the same thing behind the PIN. What the tank
// needs that the lab does not have is a way to be trusted on its own:
//
//   - A parent switches the talking tank on for one tablet, behind the PIN.
//     The Worker makes a key for that tablet, keeps only its hash, and hands
//     the key over once. The tablet sends it as X-Tank-Key. A parent can
//     revoke it; nothing else the key can do touches household records.
//   - The tank may only talk during set hours (7 am to 9 pm unless changed),
//     and only until the day's OpenAI spend reaches a cap ($3 unless
//     changed). After that it is recorded lines only until tomorrow.
//
// The paid calls themselves are the lab's (./fishTalk.ts): this file checks
// the key, the hours and the cap, forwards the call, and counts what it cost.
// Nothing here imports another module's code, so the tests load it directly;
// index.ts supplies the store and the way to run a lab call.
//
// Decisions, all Jeremy's, 2026-12-28: enrolled adults and children; children
// by name; a recorded hello for guests with the microphone closed; $3 a day;
// 7 am to 9 pm; the day's talk with children kept on the tablet behind the PIN.

export const TANK_TALK_PREFIX = "/api/tank-talk/";
export const TANK_TALK_ADMIN_PATH = "/api/admin/tank-talk";
export const TANK_KEY_HEADER = "X-Tank-Key";

export type TankTalkSettings = {
  /** The hours the tank may watch for faces and talk, household wall-clock time, "HH:MM". */
  from: string;
  until: string;
  /** The most OpenAI spend in one household day, in cents. 0 means recorded lines only. */
  cap_cents: number;
};

export const defaultTankTalkSettings: TankTalkSettings = { from: "07:00", until: "21:00", cap_cents: 300 };

export const tankTalkLimits = { maxDevices: 5, deviceNameChars: 40, maxCapCents: 2000, maxOpenHouseHours: 72 } as const;

/** The `app_settings` rows this feature keeps. No migration. */
export const tankTalkKeys = {
  settings: "tank_talk_settings",
  devices: "tank_talk_devices",
  /** "YYYY-MM-DD:microdollars" for the household day. */
  spend: "tank_talk_spend",
  /** "YYYY-MM-DD:count" of spoken replies. */
  turns: "tank_talk_turns",
  /** When the open house ends, in ms since 1970. "0" is one a parent ended. */
  openHouse: "tank_talk_open_house",
  /** "YYYY-MM-DD:count" of entries added to the record of what was said. */
  logged: "tank_talk_logged",
} as const;

// ------------------------------------------------- the record of what was said
//
// Jeremy, 2026-12-29: "I would like to save the questions that are asked.
// That way we can review them later and see if we should enhance the
// intelligence." He chose: on the server, for 30 days, with who was at the
// tank. That replaces the rule of the day before, that nothing said to the
// fish is kept on the server. It includes what children say, which is why it
// can be read only behind the parent PIN and removes itself after 30 days.
//
// A tablet adds to the record with its tank key (/api/tank-talk/log) and can
// do nothing else with it: reading and clearing are Parent setup's
// (/api/admin/tank-talk/log). The table is in ./tankTalkLog.ts.

export const tankTalkLogLimits = {
  heardChars: 600,
  replyChars: 600,
  nameChars: 40,
  names: 6,
  /** Days an entry is kept. */
  keepDays: 30,
  /** Entries a day, all tablets together: a stuck tablet cannot fill the database. */
  perDay: 1000,
  pageSize: 100,
  maxPageSize: 500,
} as const;

/**
 * How a sentence ended:
 *
 *   answered  a character answered it live
 *   recorded  small talk, answered with one of the character's recorded lines
 *   no_words  too short to be a sentence (one word that is not a hello or a name), so nobody answered
 *   failed    it was heard, and the answer did not come
 */
export const tankTalkOutcomes = ["answered", "recorded", "no_words", "failed"] as const;
export type TankTalkOutcome = (typeof tankTalkOutcomes)[number];

/** One sentence said to the tank. */
export type TankTalkLogEntry = {
  /** Who the tablet recognised at the tank: "Quinn", "Dad and Quinn", "Dad and someone else". Empty when it named nobody. */
  who: string;
  child: boolean;
  /** The character that answered, or "" when none did. */
  fish: string;
  heard: string;
  reply: string;
  outcome: TankTalkOutcome;
};

export type TankTalkLogRow = TankTalkLogEntry & { id: number; at: number };

export interface TankTalkLogStore {
  add(entry: TankTalkLogEntry, at: number, deviceId: string): Promise<void>;
  /** Up to `limit` entries, newest first, older than entry `before` when that is given. */
  list(limit: number, before: number | null): Promise<TankTalkLogRow[]>;
  /** Removes entries from before `cutoff` (ms since 1970). */
  prune(cutoff: number): Promise<void>;
  clear(): Promise<void>;
}

/** The six characters, as ./fishTalk.ts knows them (this file imports nothing). */
const logFish = ["benny", "pufferfish", "gus", "sheldon", "crab", "jellyfish"];

const tidyText = (value: unknown, limit: number): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, limit) : "");

/** Who was at the tank, from the names a tablet sent: kept to names, nobody twice, "Dad, Quinn and Mom". */
function logWho(present: unknown, strangers: unknown): string {
  const names: string[] = [];
  for (const entry of Array.isArray(present) ? present : []) {
    const name = tidyText(typeof entry === "string" ? entry.replace(/[^\p{L}\p{M} '’-]/gu, "") : "", tankTalkLogLimits.nameChars);
    if (!name || names.some((other) => other.toLowerCase() === name.toLowerCase())) continue;
    names.push(name);
    if (names.length >= tankTalkLogLimits.names) break;
  }
  if (strangers === true && names.length > 0) names.push("someone else");
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What a tablet sent, as an entry. The names are kept to names and the
 * character to one of the six, so the record holds what was said and nothing
 * a page could dress up as something else.
 */
export function cleanLogEntry(body: Record<string, unknown> | null): { ok: true; entry: TankTalkLogEntry } | { ok: false; error: string } {
  if (!body) return { ok: false, error: "Send a JSON body." };
  const outcome = tankTalkOutcomes.find((entry) => entry === body.outcome);
  if (!outcome) return { ok: false, error: "Unknown outcome." };
  const heard = tidyText(body.heard, tankTalkLogLimits.heardChars);
  if (!heard) return { ok: false, error: "Nothing was said." };
  return {
    ok: true,
    entry: {
      who: logWho(body.present, body.strangers),
      child: body.child === true,
      fish: typeof body.fish === "string" && logFish.includes(body.fish) ? body.fish : "",
      heard,
      reply: outcome === "no_words" ? "" : tidyText(body.reply, tankTalkLogLimits.replyChars),
      outcome,
    },
  };
}

/** How many entries to hand back, from what a request asked for. */
export function logPageSize(asked: string | null): number {
  const size = Number(asked);
  return Number.isInteger(size) && size > 0 ? Math.min(size, tankTalkLogLimits.maxPageSize) : tankTalkLogLimits.pageSize;
}

/** The entry id to read back from, or null for the newest. */
export function logBefore(asked: string | null): number | null {
  const id = Number(asked);
  return asked !== null && Number.isInteger(id) && id > 0 ? id : null;
}

// ---------------------------------------------------------------- open house
//
// An open house is a stretch when the family is meant to play with the tank
// as much as they like: until it ends the talking hours do not apply (the
// tank talks at any hour) and the daily cap is doubled. It ends by itself.
// A parent starts or ends one in Parent setup.

/**
 * The first open house (Jeremy, 2026-12-28, in the evening: "for the next 48
 * hours" no time restrictions and double the cost limit, so everyone can play
 * with it a lot). It is built in so that it began with the deploy and needed
 * no tap. It ends at 8 pm Pacific on Wednesday 30 December 2026; a parent
 * ending it, or starting another, replaces it. After that date this constant
 * does nothing and can be deleted.
 */
export const firstOpenHouseUntil = Date.UTC(2026, 11, 31, 4, 0);

/** What an open house does to the daily cap, and to the lab's daily call limit. */
export const openHouseFactor = 2;

/** The stored end of the open house: a time, 0 for "ended by a parent", or null when none was ever set. */
export function parseOpenHouse(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** When the open house in force ends, or null when there is none. With nothing stored, the first one applies. */
export function openHouseUntil(stored: number | null, now: number): number | null {
  const until = stored ?? firstOpenHouseUntil;
  return now < until ? until : null;
}

/** A request from Parent setup to start an open house of so many hours, or (0) to end the one running. */
export function openHouseChange(body: unknown, now: number): { ok: true; until: number } | { ok: false; error: string } {
  const hours = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>).hours : undefined;
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0 || hours > tankTalkLimits.maxOpenHouseHours) {
    return { ok: false, error: `An open house lasts from 1 to ${tankTalkLimits.maxOpenHouseHours} hours. Send 0 hours to end one.` };
  }
  return { ok: true, until: hours === 0 ? 0 : Math.round(now + hours * 3_600_000) };
}

/** The daily cap in force, in cents: doubled during an open house. */
export const capInForce = (settings: TankTalkSettings, openHouse: boolean): number =>
  settings.cap_cents * (openHouse ? openHouseFactor : 1);

/** A tablet the talking tank is switched on for. Only the key's hash is kept. */
export type TankDevice = { id: string; name: string; hash: string; created_at: string };

// ------------------------------------------------------------------ settings

/** "6:05" or "18:05" as "HH:MM"; null for anything that is not a time of day. Same rule as hungryLineSettings.ts. */
export function parseClock(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export const clockMinutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

const wholeNumber = (value: unknown): number | null => {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(number) ? number : null;
};

/** The stored settings, falling back value by value; a window that does not run forwards falls back as a pair. */
export function parseTankTalkSettings(raw: string | null | undefined): TankTalkSettings {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Record<string, unknown>;
  } catch {
    // Damaged: the defaults.
  }
  const from = parseClock(saved.from);
  const until = parseClock(saved.until);
  const windowOk = from !== null && until !== null && clockMinutes(until) > clockMinutes(from);
  const cap = wholeNumber(saved.cap_cents);
  return {
    from: windowOk ? from : defaultTankTalkSettings.from,
    until: windowOk ? until : defaultTankTalkSettings.until,
    cap_cents: cap !== null && cap >= 0 && cap <= tankTalkLimits.maxCapCents ? cap : defaultTankTalkSettings.cap_cents,
  };
}

/** A change from Parent setup laid over the current settings. Only the values present change. */
export function applyTankTalkChange(
  current: TankTalkSettings,
  change: unknown,
): { ok: true; settings: TankTalkSettings } | { ok: false; error: string } {
  if (!change || typeof change !== "object" || Array.isArray(change)) return { ok: false, error: "Send the settings as an object." };
  const body = change as Record<string, unknown>;
  const next = { ...current };
  if (body.from !== undefined) {
    const from = parseClock(body.from);
    if (!from) return { ok: false, error: "The start of the talking hours must be a time, like 07:00." };
    next.from = from;
  }
  if (body.until !== undefined) {
    const until = parseClock(body.until);
    if (!until) return { ok: false, error: "The end of the talking hours must be a time, like 21:00." };
    next.until = until;
  }
  if (clockMinutes(next.until) <= clockMinutes(next.from)) {
    return { ok: false, error: "The talking hours must end later in the day than they start." };
  }
  if (body.cap_cents !== undefined) {
    const cap = wholeNumber(body.cap_cents);
    if (cap === null || cap < 0 || cap > tankTalkLimits.maxCapCents) {
      return { ok: false, error: `The daily cap must be from $0 to $${tankTalkLimits.maxCapCents / 100}, in whole cents.` };
    }
    next.cap_cents = cap;
  }
  return { ok: true, settings: next };
}

// ------------------------------------------------------------------- devices

const hex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** A new key for a tablet: 32 random bytes, in letters, digits, "-" and "_". */
export function newTankKey(random: (count: number) => Uint8Array = (count) => crypto.getRandomValues(new Uint8Array(count))): string {
  let binary = "";
  for (const byte of random(32)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** What is stored in place of the key. */
export async function hashTankKey(key: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key))));
}

export function parseTankDevices(raw: string | null | undefined): TankDevice[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is TankDevice =>
          Boolean(entry) &&
          typeof entry.id === "string" &&
          typeof entry.name === "string" &&
          typeof entry.hash === "string" &&
          /^[0-9a-f]{64}$/.test(entry.hash) &&
          typeof entry.created_at === "string",
      )
      .slice(0, tankTalkLimits.maxDevices);
  } catch {
    return [];
  }
}

/** A device as Parent setup sees it: never the hash. */
export const publicTankDevice = (device: TankDevice) => ({ id: device.id, name: device.name, created_at: device.created_at });

export function cleanDeviceName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, tankTalkLimits.deviceNameChars);
}

/** The device a presented key belongs to, or null. The comparison takes the same time whatever differs. */
export async function findTankDevice(devices: readonly TankDevice[], presented: string | null): Promise<TankDevice | null> {
  if (!presented || presented.length < 20 || presented.length > 100) return null;
  const hash = await hashTankKey(presented);
  let found: TankDevice | null = null;
  for (const device of devices) {
    let mismatch = device.hash.length ^ hash.length;
    for (let index = 0; index < hash.length; index += 1) mismatch |= (device.hash.charCodeAt(index) || 0) ^ hash.charCodeAt(index);
    if (mismatch === 0) found = device;
  }
  return found;
}

// ------------------------------------------------------------ hours and spend

/** The household's wall clock: the date, and minutes after midnight. Household time is US Pacific. */
export function householdNow(nowMs: number, timeZone = "America/Los_Angeles"): { day: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return { day: `${value("year")}-${value("month")}-${value("day")}`, minutes: Number(value("hour")) * 60 + Number(value("minute")) };
}

export const withinTankHours = (settings: TankTalkSettings, minutes: number): boolean =>
  minutes >= clockMinutes(settings.from) && minutes < clockMinutes(settings.until);

/** A day counter is stored as "YYYY-MM-DD:number". Another day, or anything else, counts as nothing. */
export function parseDayCounter(value: string | null | undefined, day: string): number {
  if (typeof value !== "string" || !value.startsWith(`${day}:`)) return 0;
  const number = Number(value.slice(day.length + 1));
  return Number.isInteger(number) && number > 0 ? number : 0;
}

// One atomic statement: add to today's number, or start today at this amount.
// The amount is cast because a bound JavaScript number arrives as a REAL,
// which would be written as "375.0" and then read back as nothing.
export const addToDayCounterSql = `
  INSERT INTO app_settings (key, value, updated_at)
  VALUES (?1, ?2 || ':' || CAST(?3 AS INTEGER), datetime('now'))
  ON CONFLICT(key) DO UPDATE SET
    value = CASE
      WHEN substr(app_settings.value, 1, 10) = ?2
        THEN ?2 || ':' || (CAST(substr(app_settings.value, 12) AS INTEGER) + CAST(?3 AS INTEGER))
      ELSE ?2 || ':' || CAST(?3 AS INTEGER)
    END,
    updated_at = datetime('now')`;

/** Money is counted in millionths of a dollar, so a cent is 10,000. */
export const microdollarsPerCent = 10_000;

/** OpenAI's list prices on 2026-12-28, dollars per million tokens and per audio minute. */
export const tankTalkPrices = {
  textInPerMillion: 2.5,
  textOutPerMillion: 10,
  audioInPerMillion: 32,
  audioOutPerMillion: 64,
  transcriptionPerMinute: 0.0045,
} as const;

/** What a streamed answer is charged as when it ended without saying what it used (cut off, or an odd stream). */
export const unknownTurnMicrodollars = 10_000;

type RawUsage = {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  prompt_tokens_details?: { audio_tokens?: unknown; text_tokens?: unknown } | null;
  completion_tokens_details?: { audio_tokens?: unknown; text_tokens?: unknown } | null;
};

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

/** The cost of one audio answer from OpenAI's usage block, in millionths of a dollar. */
export function usageMicrodollars(usage: RawUsage): number {
  const audioIn = count(usage.prompt_tokens_details?.audio_tokens);
  const audioOut = count(usage.completion_tokens_details?.audio_tokens);
  const textIn = usage.prompt_tokens_details?.text_tokens === undefined ? Math.max(0, count(usage.prompt_tokens) - audioIn) : count(usage.prompt_tokens_details.text_tokens);
  const textOut =
    usage.completion_tokens_details?.text_tokens === undefined
      ? Math.max(0, count(usage.completion_tokens) - audioOut)
      : count(usage.completion_tokens_details.text_tokens);
  return Math.round(
    textIn * tankTalkPrices.textInPerMillion +
      textOut * tankTalkPrices.textOutPerMillion +
      audioIn * tankTalkPrices.audioInPerMillion +
      audioOut * tankTalkPrices.audioOutPerMillion,
  );
}

/** The cost of hearing a recording of this many seconds, in millionths of a dollar. */
export const hearingMicrodollars = (seconds: number): number =>
  Math.round((Math.max(0, seconds) / 60) * tankTalkPrices.transcriptionPerMinute * 1_000_000);

/**
 * The usage block from the end of an OpenAI event stream. The stream's last
 * event carries it, after all the sound, so only the tail has to be looked at.
 * Null when it is not there.
 */
export function usageFromStreamTail(tail: string): RawUsage | null {
  const start = tail.lastIndexOf('"usage":{');
  if (start < 0) return null;
  const open = start + '"usage":'.length;
  let depth = 0;
  for (let index = open; index < tail.length; index += 1) {
    const char = tail[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(tail.slice(open, index + 1)) as RawUsage;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** How much of a stream's end is kept to find the usage block in. The block is a few hundred bytes. */
const tailBytes = 4096;

/**
 * Passes a stream through untouched while remembering its last few
 * kilobytes, and calls `done` with them as text once the stream has ended or
 * been cut off. The sound is never decoded or copied in between.
 */
export function watchStreamTail(body: ReadableStream<Uint8Array>, done: (tail: string) => void): ReadableStream<Uint8Array> {
  let kept: Uint8Array[] = [];
  let keptBytes = 0;
  let reported = false;
  const report = () => {
    if (reported) return;
    reported = true;
    const joined = new Uint8Array(keptBytes);
    let offset = 0;
    for (const chunk of kept) {
      joined.set(chunk, offset);
      offset += chunk.length;
    }
    done(new TextDecoder().decode(joined.subarray(Math.max(0, joined.length - tailBytes))));
  };
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done: ended } = await reader.read();
        if (ended) {
          report();
          controller.close();
          return;
        }
        kept.push(value);
        keptBytes += value.length;
        // Let go of everything but the last few kilobytes.
        while (kept.length > 1 && keptBytes - kept[0].length >= tailBytes) {
          keptBytes -= kept[0].length;
          kept = kept.slice(1);
        }
        controller.enqueue(value);
      } catch (error) {
        report();
        controller.error(error);
      }
    },
    cancel(reason) {
      report();
      return reader.cancel(reason);
    },
  });
}

// -------------------------------------------------------------------- routes

/** What index.ts supplies: the store, and how to run one of the lab's calls. */
export interface TankTalkDeps {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  /** Adds to a "day:number" row in one atomic statement. */
  addToDay(key: string, day: string, amount: number): Promise<void>;
  /**
   * Runs one of the talking fish lab's calls (./fishTalk.ts) with all its own
   * checks, but not its daily call limit: the tank has its own cap.
   */
  lab(route: "speak" | "transcribe" | "reply", request: Request): Promise<Response>;
  /** Keeps a piece of bookkeeping going after the response has started. */
  defer(work: Promise<unknown>): void;
  /** True when the Worker has an OpenAI key. The tank talks with OpenAI voices only. */
  openAiReady: boolean;
  /** The record of what was said to the tank (./tankTalkLog.ts). */
  log: TankTalkLogStore;
  now?: () => number;
  random?: (count: number) => Uint8Array;
}

const noStore = { "Cache-Control": "no-store" };
const ok = (body: Record<string, unknown>) => Response.json({ ok: true, ...body }, { headers: noStore });
const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  Response.json({ ok: false, error, ...extra }, { status, headers: noStore });

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function today(deps: TankTalkDeps, now: number) {
  const clock = householdNow(now);
  const [spend, turns] = await Promise.all([deps.read(tankTalkKeys.spend), deps.read(tankTalkKeys.turns)]);
  return { clock, microdollars: parseDayCounter(spend, clock.day), turns: parseDayCounter(turns, clock.day) };
}

/**
 * Whether the tank may make a paid call right now, and if not, why. During an
 * open house the hours do not apply and the cap is doubled; there is still a cap.
 */
export function tankTalkOpen(
  settings: TankTalkSettings,
  minutes: number,
  microdollars: number,
  openAiReady: boolean,
  openHouse = false,
): { open: boolean; reason: "ok" | "not_set_up" | "hours" | "cap" } {
  if (!openAiReady) return { open: false, reason: "not_set_up" };
  if (!openHouse && !withinTankHours(settings, minutes)) return { open: false, reason: "hours" };
  if (microdollars >= capInForce(settings, openHouse) * microdollarsPerCent) return { open: false, reason: "cap" };
  return { open: true, reason: "ok" };
}

const closedMessage = {
  not_set_up: "The talking tank needs an OPENAI_API_KEY secret on the chores server.",
  hours: "The talking tank is outside its hours.",
  cap: "The talking tank has reached today's spending cap. It listens again tomorrow.",
} as const;

/**
 * The tank's own routes, under /api/tank-talk/. No parent PIN: the tablet's
 * key is the pass. The caller adds the CORS headers.
 */
export async function handleTankTalkRequest(request: Request, pathname: string, deps: TankTalkDeps): Promise<Response> {
  const route = pathname.slice(TANK_TALK_PREFIX.length);
  const now = deps.now?.() ?? Date.now();

  const devices = parseTankDevices(await deps.read(tankTalkKeys.devices));
  const device = await findTankDevice(devices, request.headers.get(TANK_KEY_HEADER));
  if (!device) return fail(401, "This tablet is not set up for the talking tank, or it has been switched off in Parent setup.");

  const settings = parseTankTalkSettings(await deps.read(tankTalkKeys.settings));
  const day = await today(deps, now);
  const openHouse = openHouseUntil(parseOpenHouse(await deps.read(tankTalkKeys.openHouse)), now);
  const state = tankTalkOpen(settings, day.clock.minutes, day.microdollars, deps.openAiReady, openHouse !== null);

  if (request.method === "GET" && route === "status") {
    return ok({
      device: publicTankDevice(device),
      settings,
      open_house_until: openHouse,
      cap_cents_today: capInForce(settings, openHouse !== null),
      open: state.open,
      reason: state.reason,
      day: day.clock.day,
      spent_cents: Math.round(day.microdollars / microdollarsPerCent),
      turns: day.turns,
    });
  }

  // One sentence and how it ended, for the record a parent reads back. Taken
  // whenever the key is good, open or closed: the last thing said before the
  // tank shuts for the night was still said. This is all the key can do with
  // the record; it cannot read it.
  if (request.method === "POST" && route === "log") {
    const cleaned = cleanLogEntry(await readJson(request));
    if (!cleaned.ok) return fail(400, cleaned.error);
    if (parseDayCounter(await deps.read(tankTalkKeys.logged), day.clock.day) >= tankTalkLogLimits.perDay) {
      return fail(429, "Today's record of what was said is full.");
    }
    await deps.log.add(cleaned.entry, now, device.id);
    deps.defer(
      Promise.all([
        deps.addToDay(tankTalkKeys.logged, day.clock.day, 1),
        deps.log.prune(now - tankTalkLogLimits.keepDays * 24 * 60 * 60 * 1000),
      ]),
    );
    return ok({});
  }

  if (request.method !== "POST" || (route !== "hear" && route !== "reply" && route !== "speak")) {
    return fail(404, "Unknown talking tank route.");
  }
  if (!state.open) {
    return fail(state.reason === "cap" ? 429 : state.reason === "hours" ? 403 : 503, closedMessage[state.reason as keyof typeof closedMessage], {
      reason: state.reason,
    });
  }

  const labUrl = (labRoute: string) => new URL(`/api/admin/fish-talk/${labRoute}`, request.url).toString();

  // A recording, as WAV bytes. Read whole so its length says what it cost.
  if (route === "hear") {
    if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("audio/")) return fail(400, "Send the recording as audio.");
    const bytes = await request.arrayBuffer();
    const response = await deps.lab(
      "transcribe",
      new Request(labUrl("transcribe?provider=openai"), { method: "POST", headers: { "Content-Type": "audio/wav" }, body: bytes }),
    );
    // 16 kHz, 16-bit, mono after a 44-byte header.
    if (response.ok) deps.defer(deps.addToDay(tankTalkKeys.spend, day.clock.day, hearingMicrodollars(Math.max(0, bytes.byteLength - 44) / 32_000)));
    return response;
  }

  const body = await readJson(request);
  if (!body) return fail(400, "Send a JSON body.");

  // The tank only ever asks the OpenAI voice to answer for itself, streamed.
  let labRoute: "reply" | "speak";
  let labBody: Record<string, unknown>;
  if (route === "reply") {
    if (!body.spoken || typeof body.spoken !== "object") return fail(400, "The talking tank asks for a spoken reply.");
    labRoute = "reply";
    labBody = {
      fish: body.fish,
      speaker: body.speaker,
      text: body.text,
      history: body.history,
      bystanders: body.bystanders,
      present: body.present,
      strangers: body.strangers,
      askedFor: body.askedFor,
      child: body.child,
      spoken: body.spoken,
    };
  } else {
    if (typeof body.voice !== "string" || !body.voice.startsWith("openai:")) return fail(400, "The talking tank speaks with OpenAI voices only.");
    labRoute = "speak";
    labBody = { text: body.text, voice: body.voice, style: body.style, stream: true };
  }

  const response = await deps.lab(
    labRoute,
    new Request(labUrl(labRoute), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(labBody) }),
  );
  if (!response.ok || !response.body || !(response.headers.get("content-type") ?? "").includes("text/event-stream")) return response;

  // The answer streams straight through. Its last event says what it used, and that is charged once it has gone.
  const watched = watchStreamTail(response.body, (tail) => {
    const usage = usageFromStreamTail(tail);
    deps.defer(
      Promise.all([
        deps.addToDay(tankTalkKeys.spend, day.clock.day, usage ? usageMicrodollars(usage) : unknownTurnMicrodollars),
        route === "reply" ? deps.addToDay(tankTalkKeys.turns, day.clock.day, 1) : Promise.resolve(),
      ]),
    );
  });
  return new Response(watched, { status: response.status, headers: response.headers });
}

/**
 * Parent setup's side, under /api/admin/tank-talk. The caller has already
 * checked the parent PIN.
 */
export async function handleTankTalkAdminRequest(request: Request, pathname: string, deps: TankTalkDeps): Promise<Response> {
  const rest = pathname.slice(TANK_TALK_ADMIN_PATH.length).replace(/^\//, "");
  const now = deps.now?.() ?? Date.now();
  const devices = parseTankDevices(await deps.read(tankTalkKeys.devices));
  const settings = parseTankTalkSettings(await deps.read(tankTalkKeys.settings));

  const overview = async (current: readonly TankDevice[], currentSettings: TankTalkSettings, extra: Record<string, unknown> = {}) => {
    const day = await today(deps, now);
    const openHouse = openHouseUntil(parseOpenHouse(await deps.read(tankTalkKeys.openHouse)), now);
    return ok({
      settings: currentSettings,
      open_house: { until: openHouse, cap_cents: capInForce(currentSettings, openHouse !== null), max_hours: tankTalkLimits.maxOpenHouseHours },
      devices: current.map(publicTankDevice),
      today: { day: day.clock.day, spent_cents: Math.round(day.microdollars / microdollarsPerCent), turns: day.turns },
      openai: deps.openAiReady,
      limits: tankTalkLimits,
      ...extra,
    });
  };

  if (request.method === "GET" && rest === "") return overview(devices, settings);

  if (request.method === "PUT" && rest === "settings") {
    const change = applyTankTalkChange(settings, await readJson(request));
    if (!change.ok) return fail(400, change.error);
    await deps.write(tankTalkKeys.settings, JSON.stringify(change.settings));
    return overview(devices, change.settings);
  }

  // Start an open house of so many hours, or end the one running (0 hours).
  if (request.method === "PUT" && rest === "open-house") {
    const change = openHouseChange(await readJson(request), now);
    if (!change.ok) return fail(400, change.error);
    await deps.write(tankTalkKeys.openHouse, String(change.until));
    return overview(devices, settings);
  }

  // Switch the talking tank on for a tablet. The key is in this answer and nowhere else, ever.
  if (request.method === "POST" && rest === "devices") {
    const body = await readJson(request);
    const name = cleanDeviceName(body?.name) || "Kitchen tablet";
    if (devices.length >= tankTalkLimits.maxDevices) {
      return fail(400, `The talking tank is already on for ${tankTalkLimits.maxDevices} devices. Switch one off first.`);
    }
    const key = newTankKey(deps.random);
    const device: TankDevice = {
      id: hex((deps.random ?? ((size) => crypto.getRandomValues(new Uint8Array(size))))(6)),
      name,
      hash: await hashTankKey(key),
      created_at: new Date(now).toISOString(),
    };
    const next = [...devices, device];
    await deps.write(tankTalkKeys.devices, JSON.stringify(next));
    return overview(next, settings, { device: publicTankDevice(device), key });
  }

  // The record of what was said, newest first, a page at a time.
  if (request.method === "GET" && rest === "log") {
    const params = new URL(request.url).searchParams;
    const size = logPageSize(params.get("limit"));
    const rows = await deps.log.list(size + 1, logBefore(params.get("before")));
    return ok({ entries: rows.slice(0, size), more: rows.length > size, keep_days: tankTalkLogLimits.keepDays });
  }

  if (request.method === "DELETE" && rest === "log") {
    await deps.log.clear();
    return ok({ entries: [], more: false, keep_days: tankTalkLogLimits.keepDays });
  }

  if (request.method === "DELETE" && rest.startsWith("devices/")) {
    const id = rest.slice("devices/".length);
    if (!devices.some((device) => device.id === id)) return fail(404, "That device is not on the list.");
    const next = devices.filter((device) => device.id !== id);
    await deps.write(tankTalkKeys.devices, JSON.stringify(next));
    return overview(next, settings);
  }

  return fail(404, "Unknown talking tank route.");
}
