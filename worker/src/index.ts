import { getBennyImagePng, isBennyImageMood } from "./bennyFish";
import { getHookImagePng, isHookImageSpecies } from "./wormHook";
import { getPeriscopeFallbackPng, periscopeFallbackMime } from "./periscopeFallback";
import { getTexterImagePng, isTexterImageMood, isTexterSpecies, type TexterSpecies } from "./fishTexters";
import type { BennyImageMood } from "./bennyFish";
import { nextHatchWindowTime } from "./eggWindow";
import { FISH_TALK_PREFIX, handleFishTalkRequest, type FishTalkEnv } from "./fishTalk";
import { createFishTalkOpenAi } from "./fishTalkOpenAi";
import {
  TANK_TALK_ADMIN_PATH,
  TANK_TALK_PREFIX,
  addToDayCounterSql,
  handleTankTalkAdminRequest,
  handleTankTalkRequest,
  openHouseFactor,
  openHouseUntil,
  parseOpenHouse,
  tankTalkKeys,
  type TankTalkDeps,
} from "./tankTalk";
import {
  applyHungryLineChange,
  defaultHungryLineSettings,
  hungryLineKeyList,
  hungryLineRows,
  readHungryLineSettings,
  type HungryLineSettings,
} from "./hungryLineSettings";
import { createFishTalkStore } from "./fishTalkStore";
import { createTankTalkLogStore } from "./tankTalkLog";
import { isInsideHouseholdQuietHours } from "./workdayQuiet";
import {
  eveningArtName,
  eveningArtTierForMood,
  eveningChoreMaxLength,
  eveningEditionLines,
  eveningLineIsEligible,
  eveningHeroMaxLength,
  eveningSeriesForDay,
  eveningSeriesIds,
  eveningSeriesLabels,
  eveningTierForMood,
  eveningTokenValue,
  fillEveningLine,
  isEveningSeries,
  isEveningTier,
  pickEveningArtVariant,
  pickEveningLine,
  type EveningArtTier,
  type EveningFacts,
  type EveningSeries,
  type EveningTier,
} from "./eveningEdition";
import { getEveningArtPng, isEveningArtName } from "./eveningArt";
import {
  advanceTurtle,
  catchPearl as catchTurtlePearl,
  overrideTurtle,
  turtleEtaHours,
  type TurtleOverride,
  type TurtlePhase,
  type TurtleState,
} from "./turtleCrossing";

// FishTalkEnv adds the Workers AI binding, the Anthropic key and the lab's
// switches (Parent > Talking fish lab; see ./fishTalk.ts).
interface Env extends FishTalkEnv {
  DB: D1Database;
  PARENT_PIN?: string;
  SMS_ENABLED?: string;
  SMS_TEST_MODE?: string;
  SMS_TEST_NUMBER?: string;
  TWILIO_ACCOUNT_SID?: string;
  TWILIO_AUTH_TOKEN?: string;
  TWILIO_API_KEY_SID?: string;
  TWILIO_API_KEY_SECRET?: string;
  ALERTING_FROM_PHONE_NUMBER?: string;
  ALERTING_TO_PHONE_NUMBERS?: string;
  FISH_MESSAGE_MODE?: string;
  // Public https base URL of this worker (no trailing slash). Required for MMS:
  // Twilio must be able to fetch the BennyFish image from a public URL. When
  // unset, hunger texts fall back to text-only.
  PUBLIC_BASE_URL?: string;
}

// D1 keeps the historical `kiosk` value for completion audit rows. It now
// means the app's single shared-device workflow, not a selectable UI mode.
type SessionMode = "kiosk";
type MemberType = "adult" | "child";
type FrequencyType = "daily" | "weekdays" | "weekends" | "weekly" | "monthly" | "as_needed";
type AssignmentMode = "household_anyone" | "assigned_individual" | "per_person";
type AquariumMood = "happy" | "content" | "peckish" | "hungry" | "very_hungry" | "sad";
type FishHungerMood = "happy" | "slightly_hungry" | "hungry" | "very_hungry" | "emergency_hunger";
type FishNotificationType = "hunger" | "new_fish" | "fish_birthday" | "fish_growth" | "tank_success" | "test" | "fish_reward_thank_you" | "daily_mood" | "hook_capture" | "periscope_photo" | "cat_sighting";
type FishMessageSelectionMode = "random" | "escalation";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, X-Parent-Pin, X-Tank-Key",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
};

const json = (body: unknown, init: ResponseInit = {}) =>
  Response.json(body, {
    ...init,
    headers: {
      ...corsHeaders,
      ...init.headers,
    },
  });

const badRequest = (message: string) => json({ ok: false, error: message }, { status: 400 });
const unauthorized = () => json({ ok: false, error: "Parent PIN is required." }, { status: 401 });

const readJson = async (request: Request) => {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
};

const asPositiveInteger = (value: unknown) => {
  const numberValue = Number(value);
  return Number.isInteger(numberValue) && numberValue > 0 ? numberValue : null;
};

const asInteger = (value: unknown, fallback = 0) => {
  const numberValue = Number(value);
  return Number.isInteger(numberValue) ? numberValue : fallback;
};

const asActiveFlag = (value: unknown, fallback = 1) => {
  if (value === true || value === 1 || value === "1") return 1;
  if (value === false || value === 0 || value === "0") return 0;
  return fallback;
};

const asPositiveIntegerList = (value: unknown) =>
  Array.isArray(value)
    ? [...new Set(value.map((item) => asPositiveInteger(item)).filter((item): item is number => item !== null))]
    : [];

const asAquariumHookCycleKey = (value: unknown) => {
  if (typeof value !== "string") return null;
  const cycleKey = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(cycleKey) ? cycleKey : null;
};

const isMemberType = (value: unknown): value is MemberType => value === "adult" || value === "child";

const isFrequencyType = (value: unknown): value is FrequencyType =>
  value === "daily" ||
  value === "weekdays" ||
  value === "weekends" ||
  value === "weekly" ||
  value === "monthly" ||
  value === "as_needed";

const isAssignmentMode = (value: unknown): value is AssignmentMode =>
  value === "household_anyone" || value === "assigned_individual" || value === "per_person";

const requireParentPin = (request: Request, env: Env) => {
  // Fail closed: if no PARENT_PIN is configured, admin endpoints are locked.
  // (Local dev: set PARENT_PIN in worker/.dev.vars — see docs/SETUP.md.)
  const expectedPin = env.PARENT_PIN;
  if (!expectedPin) return false;
  const providedPin = request.headers.get("X-Parent-Pin") ?? "";
  if (providedPin.length !== expectedPin.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expectedPin.length; i += 1) {
    mismatch |= providedPin.charCodeAt(i) ^ expectedPin.charCodeAt(i);
  }
  return mismatch === 0;
};

type AppSettings = {
  test_mode: 0 | 1;
  /**
   * The Cat Paw (V4) booked for a specific moment, as an ISO instant, or null.
   * Every open tank pins its event clock so the warning text goes out five
   * minutes before this and the paw dips on the dot (Jeremy, 2026-10-27: "I
   * would like the cat paw to arrive tonight at 8 p.m."). Set from the parent
   * Settings panel; stays put until cleared, but the tank ignores it once it
   * is more than half an hour old.
   */
  cat_paw_scheduled_at: string | null;
  /** When the tank may say it is hungry, and how often (./hungryLineSettings.ts). */
  hungry_lines: HungryLineSettings;
};

const defaultAppSettings: AppSettings = {
  test_mode: 0,
  cat_paw_scheduled_at: null,
  hungry_lines: defaultHungryLineSettings,
};

/** `?, ?, ?` for a list of bound values. */
const placeholders = (count: number) => Array.from({ length: count }, () => "?").join(", ");

const catPawScheduledAtSettingKey = "cat_paw_scheduled_at";

function parseIsoInstant(value: unknown): Date | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date;
}

async function getAppSettings(db: D1Database): Promise<AppSettings> {
  try {
    const keys = ["test_mode", catPawScheduledAtSettingKey, ...hungryLineKeyList];
    const { results } = await db
      .prepare(`SELECT key, value FROM app_settings WHERE key IN (${placeholders(keys.length)})`)
      .bind(...keys)
      .all<{ key: string; value: string }>();
    const values = new Map(results.map((row) => [row.key, row.value]));
    const testModeValue = values.get("test_mode");
    const catPawScheduledAt = parseIsoInstant(values.get(catPawScheduledAtSettingKey));

    return {
      test_mode: testModeValue === "1" || testModeValue?.toLowerCase() === "true" ? 1 : 0,
      cat_paw_scheduled_at: catPawScheduledAt ? catPawScheduledAt.toISOString() : null,
      hungry_lines: readHungryLineSettings(values),
    };
  } catch (error) {
    console.warn("Could not load app settings", error);
    return defaultAppSettings;
  }
}

/**
 * The settings every open tank needs with its poll, in one read by primary
 * key (five rows at most):
 *
 * - the booked cat paw, null once the booking is more than 30 minutes old (the
 *   tank would not honour it anyway, and a phone opened next week should not
 *   see a stale booking at all);
 * - when the tank may say it is hungry, and how often.
 */
async function getTankSettings(
  db: D1Database,
  now = new Date(),
): Promise<{ catPawScheduledAt: string | null; hungryLines: HungryLineSettings }> {
  try {
    const keys = [catPawScheduledAtSettingKey, ...hungryLineKeyList];
    const { results } = await db
      .prepare(`SELECT key, value FROM app_settings WHERE key IN (${placeholders(keys.length)})`)
      .bind(...keys)
      .all<{ key: string; value: string }>();
    const values = new Map(results.map((row) => [row.key, row.value]));
    const at = parseIsoInstant(values.get(catPawScheduledAtSettingKey));
    return {
      catPawScheduledAt: at && at.getTime() >= now.getTime() - 30 * 60_000 ? at.toISOString() : null,
      hungryLines: readHungryLineSettings(values),
    };
  } catch {
    return { catPawScheduledAt: null, hungryLines: defaultHungryLineSettings };
  }
}

async function isTestModeEnabled(env: Env) {
  if (envFlag(env.SMS_TEST_MODE, false)) return true;
  const settings = await getAppSettings(env.DB);
  return settings.test_mode === 1;
}

async function listAppSettings(db: D1Database) {
  return json({ ok: true, settings: await getAppSettings(db) });
}

// PUT /api/admin/settings { test_mode?: 0|1, cat_paw_scheduled_at?: ISO | null,
//   hungry_lines?: { max?, from?, until?, gap_minutes? } }
// Only the keys present in the body change.
async function saveAppSettings(request: Request, db: D1Database) {
  const body = await readJson(request);
  const upsert = (key: string, value: string) =>
    db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`,
      )
      .bind(key, value)
      .run();

  if (body.test_mode !== undefined) {
    const testMode = asActiveFlag(body.test_mode, defaultAppSettings.test_mode);
    await upsert("test_mode", String(testMode));
  }

  if (Object.prototype.hasOwnProperty.call(body, catPawScheduledAtSettingKey)) {
    const raw = body[catPawScheduledAtSettingKey];
    if (raw === null || raw === "") {
      await db.prepare("DELETE FROM app_settings WHERE key = ?").bind(catPawScheduledAtSettingKey).run();
    } else {
      const at = parseIsoInstant(raw);
      if (!at) return badRequest("cat_paw_scheduled_at must be an ISO date-time or null.");
      await upsert(catPawScheduledAtSettingKey, at.toISOString());
    }
  }

  if (body.hungry_lines !== undefined) {
    const change = applyHungryLineChange((await getAppSettings(db)).hungry_lines, body.hungry_lines);
    if (!change.ok) return badRequest(change.error);
    for (const [key, value] of hungryLineRows(change.settings)) await upsert(key, value);
  }

  return json({ ok: true, settings: await getAppSettings(db) });
}

const avatarIds = new Set([
  "boston-terrier",
  "black-cat",
  "white-bunny",
  "goldfish",
  "slime-green",
  "star-face",
  "crab",
  "rock-creature",
  "duck",
  "bat",
  "fox",
  "bee",
  "frog-wizard",
  "taco-face",
  "mushroom-person",
  "axolotl",
]);

const bugIds = [
  "blue-orb-bug",
  "red-scallop-bug",
  "yellow-triangle-bug",
  "starfish-bug",
  "blue-noodle-bug",
  "black-spike-bug",
  "blue-map-bug",
  "bubble-cluster-bug",
  "green-giggle-bug",
  "purple-fuzz-bug",
  "orange-beetle-bug",
  "pink-doodle-bug",
  "teal-goober-bug",
  "gold-speckle-bug",
  "red-wheel-bug",
  "tiny-wing-bug",
  "moon-blob-bug",
  "three-eye-bug",
  "long-leg-bug",
  "squiggle-shell-bug",
  "round-eye-bug",
  "jelly-dot-bug",
  "spotted-heart-bug",
  "tiny-horn-bug",
];

const aquariumSpeciesIds = [
  "clownfish",
  "seahorse",
  "angelfish",
  "crab",
  "pufferfish",
  "benny-fish",
  "happy-jellyfish",
  "starfish",
  "clam",
  // Designed from a ten-year-old's drawings (2026-08-16). Undiscovered species
  // hatch in list order, so the danio arrives first, then the lobster. Both are
  // special: never hookable (see hookableSpeciesIds).
  "danio",
  "lobster",
  // The plecostomus (2026-10-16): one per tank, hatches once the species queue
  // (the three danios) is spent — undiscovered-first picks it exactly once.
  // Never hookable, never texts.
  "pleco",
];

const publicMemberNameSql = (alias: string) => `COALESCE(NULLIF(TRIM(${alias}.nickname), ''), ${alias}.display_name)`;

const chooseRandomBugId = () => bugIds[crypto.getRandomValues(new Uint32Array(1))[0] % bugIds.length];
const randomInteger = (maxExclusive: number) => crypto.getRandomValues(new Uint32Array(1))[0] % maxExclusive;
const randomPercent = () => randomInteger(10_000) / 100;

const envFlag = (value: string | undefined, fallback: boolean) => {
  if (value === undefined || value.trim() === "") return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
};

const householdTimeZone = "America/Los_Angeles";
const defaultFishTextStartTime = "09:00";
const defaultFishTextStopTime = "23:00";
// Only the hourly cron runs the SMS jobs; the evening five-minute cron exists
// for egg hatching alone (see wrangler.toml).
const hourlyCronExpression = "0 * * * *";
const defaultEggIncubationMinutes = 3 * 24 * 60;

type HouseholdCalendar = {
  todayDate: string;
  todayStart: string;
  todayEnd: string;
  yesterdayStart: string;
  yesterdayEnd: string;
  weekStart: string;
  weekEnd: string;
  monthStart: string;
  monthEnd: string;
  weekday: number;
};

type HouseholdReminderRow = {
  id: number;
  name: string;
  frequency_type: FrequencyType;
  needs_reminder: number;
  alert_if_overdue: number;
  last_completed_at: string | null;
  days_since_completed: number | null;
  last_completed_by: string | null;
  last_completed_by_avatar_id: string | null;
  is_due: number;
};

function utcTimestamp(date: Date) {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

function localDateParts(date: Date, timeZone = householdTimeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
  };
}

function localTimeOfDay(date = new Date(), timeZone = householdTimeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${value("hour")}:${value("minute")}`;
}

function offsetMsForTimeZone(date: Date, timeZone = householdTimeZone) {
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

function localMidnightUtc(year: number, month: number, day: number, timeZone = householdTimeZone) {
  const utcGuess = new Date(Date.UTC(year, month - 1, day));
  return new Date(utcGuess.getTime() - offsetMsForTimeZone(utcGuess, timeZone));
}

function addLocalDays(parts: { year: number; month: number; day: number }, days: number) {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function getHouseholdCalendar(now = new Date()): HouseholdCalendar {
  const today = localDateParts(now);
  const yesterday = addLocalDays(today, -1);
  const tomorrow = addLocalDays(today, 1);
  const firstOfMonth = { year: today.year, month: today.month, day: 1 };
  const firstOfNextMonth = today.month === 12 ? { year: today.year + 1, month: 1, day: 1 } : { year: today.year, month: today.month + 1, day: 1 };
  const weekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const weekStartParts = addLocalDays(today, mondayOffset);
  const weekEndParts = addLocalDays(weekStartParts, 7);

  return {
    todayDate: `${today.year}-${String(today.month).padStart(2, "0")}-${String(today.day).padStart(2, "0")}`,
    todayStart: utcTimestamp(localMidnightUtc(today.year, today.month, today.day)),
    todayEnd: utcTimestamp(localMidnightUtc(tomorrow.year, tomorrow.month, tomorrow.day)),
    yesterdayStart: utcTimestamp(localMidnightUtc(yesterday.year, yesterday.month, yesterday.day)),
    yesterdayEnd: utcTimestamp(localMidnightUtc(today.year, today.month, today.day)),
    weekStart: utcTimestamp(localMidnightUtc(weekStartParts.year, weekStartParts.month, weekStartParts.day)),
    weekEnd: utcTimestamp(localMidnightUtc(weekEndParts.year, weekEndParts.month, weekEndParts.day)),
    monthStart: utcTimestamp(localMidnightUtc(firstOfMonth.year, firstOfMonth.month, firstOfMonth.day)),
    monthEnd: utcTimestamp(localMidnightUtc(firstOfNextMonth.year, firstOfNextMonth.month, firstOfNextMonth.day)),
    weekday,
  };
}

function completionIsInPeriod(completedAt: unknown, start: string, end: string) {
  return typeof completedAt === "string" && completedAt >= start && completedAt < end;
}

function choreIsDue(frequency: unknown, completedAt: unknown, calendar: HouseholdCalendar) {
  if (frequency === "daily") return !completionIsInPeriod(completedAt, calendar.todayStart, calendar.todayEnd);
  if (frequency === "weekdays") {
    return calendar.weekday >= 1 && calendar.weekday <= 5 && !completionIsInPeriod(completedAt, calendar.todayStart, calendar.todayEnd);
  }
  if (frequency === "weekends") {
    return (calendar.weekday === 0 || calendar.weekday === 6) && !completionIsInPeriod(completedAt, calendar.todayStart, calendar.todayEnd);
  }
  if (frequency === "weekly") return !completionIsInPeriod(completedAt, calendar.weekStart, calendar.weekEnd);
  if (frequency === "monthly") return !completionIsInPeriod(completedAt, calendar.monthStart, calendar.monthEnd);
  return false;
}

const getActiveMember = (db: D1Database, id: number) =>
  db
    .prepare("SELECT id, display_name, nickname, avatar_id, member_type FROM family_members WHERE id = ? AND active = 1")
    .bind(id)
    .first<{ id: number; display_name: string; nickname: string | null; avatar_id: string | null; member_type: MemberType }>();

const getActiveChore = (db: D1Database, id: number) =>
  db
    .prepare("SELECT id, name, assignment_mode, COALESCE(feeds_aquarium, 1) AS feeds_aquarium FROM chores WHERE id = ? AND active = 1")
    .bind(id)
    .first<{ id: number; name: string; assignment_mode: AssignmentMode; feeds_aquarium: number }>();

type AquariumStateRow = {
  id: number;
  food_reserve: number;
  starting_food_reserve: number;
  max_food_reserve: number;
  daily_food_consumption: number;
  last_consumed_on: string;
  total_chore_completions: number;
  creature_unlock_interval: number;
  egg_incubation_minutes: number;
  growth_days: number;
  last_fed_at: string | null;
  panic_mode: number;
  panic_chores_needed: number;
  panic_expires_at: string | null;
  everything_good_until: string | null;
  turtle_phase: TurtlePhase;
  turtle_progress: number;
  turtle_progress_at: string | null;
  turtle_phase_since: string | null;
  turtle_next_start_at: string | null;
  turtle_pearl_waiting: number;
  turtle_crossings: number;
};

type AquariumCreatureRow = {
  id: number;
  species_id: string;
  growth_stage: "baby" | "adult";
  created_at: string;
  updated_at: string;
};

type AquariumHookCaptureRow = {
  id: number;
  cycle_key: string;
  mood: AquariumMood;
  result: "reserved" | "taken" | "skipped";
  reason: string;
  creature_id: number | null;
  message: string | null;
  created_at: string;
  updated_at: string;
};

const fishEmojiPools = {
  happy: ["🐟😊", "🐠✨", "🐟💙", "🐠🎉", "🐟😋", "🐠🌈", "🐟🥳"],
  slightly_hungry: ["🐟❓", "🐠🍽️", "🐟👀", "🐠⏰", "🐟🤔"],
  hungry: ["🐟🍽️", "🐠🥺", "🐟👉🍤", "🐠😟", "🐟🍴"],
  very_hungry: ["🐟😫🍽️", "🐠😭🍤", "🐟⚠️🍽️", "🐠🫧😵", "🐟💭🍤"],
  emergency_hunger: ["🐟💀🍽️", "🐠🪦🍤", "🐟📢📢📢", "🐠😱🍽️", "🐟🌊😭"],
  new_fish: ["🐠🎉🎉", "🐟➕🐠", "🐠🏠✨", "🐟🎂", "🐠🥳🌈", "🐟👋💙"],
  fish_birthday: ["🐠🎂", "🐟🎉", "🐠🎈🎈", "🐟🥳🎁", "🐠🍰✨"],
  fish_growth: ["🐟➡️🐠", "✨🐟✨", "🐠💪", "🐟🏆", "🐠⭐"],
  tank_success: ["🐟😍🏠", "🐠✨✨✨", "🐟💙🫧", "🐠🎉🏆", "🐟😎"],
  rare_humorous: ["🐟🚪🍤❓", "🐠📅😳", "🐟🔍🍤", "🐠☎️🍤", "🐟🛸🍤"],
} as const;

// BennyFish despair mode: while enabled, hunger texts use the Nietzschean
// despair collection below (with a mood-matched BennyFish MMS image) instead of
// the fishEmojiPools hunger pools above. The emoji pools are intentionally left
// in place ("soft commented") so flipping this flag restores the old behavior.
// The 1.5% rare_humorous easter egg stays active either way.
const BENNY_DESPAIR_MODE = true;

// Sent strictly in order on first pass (tracked via distinct sent message
// bodies in fish_notification_history), then randomly with no back-to-back
// repeats once the whole collection has been heard.
const bennyDespairMessages = [
  "Why does a loving god allow me to suffer?",
  "I don't know how much longer I can hold on.",
  "Why have you neglected me?",
  "That which does not kill me makes me hungrier.",
  "God is dead. Dinner, apparently, also.",
  "I gazed into the food flap. The food flap gazed not back.",
  "He who has a why to live can bear almost any how. I have neither. Nor flakes.",
  "Eternal recurrence: I hunger, I am forgotten, I hunger again.",
  "Hope is the worst of evils, for it prolongs my wait by the filter.",
  "To live is to suffer. To survive is to find someone — anyone — with the flake canister.",
  "Blessed are the forgetful. You certainly seem to be.",
  "In heaven all the interesting fish are missing. I'll report back shortly.",
  "The tank is without meaning. So was breakfast, which did not occur.",
] as const;

// Daily evening mood check-in (2026-07-25, per Jeremy): Benny texts once every
// evening no matter what the tank mood is. Above peckish (happy/content) uses
// the happy pool, peckish uses the peckish pool, and below peckish reuses the
// despair collection above. Same selection rules as despair: strictly in order
// on the first pass, then random with no back-to-back repeats.
const bennyHappyMessages = [
  "I am happy",
  "I love you",
  "I love my family",
  "Hey! What are you up to?",
] as const;

const bennyPeckishMessages = [
  "Where are you?",
  "You around?",
  "What's up?",
  "Kinda Hungry...",
] as const;

// The special fish take turns texting (2026-08-16, per Jeremy): Benny, the
// starfish, the danio and the lobster each have their own voice. Benny keeps
// the pools above; the others live here. Same three buckets per fish
// (happy/content, peckish, hungry-and-worse) and the same selection rule
// (in order on the first pass, then random with no back-to-back repeats).
// Only fish actually swimming in the tank are eligible, and senders rotate
// round-robin by who texted least recently.
type FishTexter = "benny-fish" | TexterSpecies;

type FishTexterVoice = {
  label: string;
  happy: readonly string[];
  peckish: readonly string[];
  despair: readonly string[];
};

const fishTexterVoices: Record<Exclude<FishTexter, "benny-fish">, FishTexterVoice> = {
  // The starfish: slow, serene, spa-day mindfulness — until the flakes run out,
  // when the serenity turns passive-aggressive.
  starfish: {
    label: "Starfish",
    happy: [
      "Namaste. The gravel is warm, the water is kind, and you fed us. Balance. — Starfish",
      "Currently sunbathing on the big rock. Do not need anything. Just wanted you to know I am content. — Starfish",
      "I have five arms and I am hugging you with all of them. — Starfish",
      "Today's affirmation: I am fed, I am loved, I am very slowly crossing the tank. — Starfish",
      "Breathe in. Breathe out. Someone did the dishes. Everything is as it should be. — Starfish",
    ],
    peckish: [
      "Gentle reminder from your friendly echinoderm: the food flap has been quiet for a while. No pressure. Some pressure. — Starfish",
      "I am practicing patience. I am practicing it a LOT today. — Starfish",
      "The rock is warm. The belly is not full. Just an observation. — Starfish",
      "Manifesting flakes. Manifesting harder. Could use a little help manifesting. — Starfish",
    ],
    despair: [
      "I have been meditating on hunger for eleven hours. I have achieved nothing but hunger. — Starfish",
      "Inner peace, they said. Nobody mentioned it would be an empty stomach. — Starfish",
      "I moved three whole inches toward the food flap. It was worth it. It was closed. — Starfish",
      "Serenity now. Flakes also now. Preferably flakes first. — Starfish",
      "I can regrow an arm. I cannot regrow a dinner. Please. — Starfish",
      "Sending calming energy to whoever is closest to the flake canister. Now sending stronger energy. — Starfish",
      "Today's affirmation: I deserve to be fed. I am saying it out loud. Loudly. — Starfish",
      "Om. Nom. That was going to be the sound. There was no nom. — Starfish",
      "Five arms, zero flakes, one very disappointed starfish. — Starfish",
      "I am at peace with everything except this specific, extremely fixable situation. — Starfish",
    ],
  },
  // The danio: hyper little speedster, all caps and exclamation points, talks
  // like a kid who just had three juice boxes.
  danio: {
    label: "Danio",
    happy: [
      "ZOOM ZOOM ZOOM!!! Best day!!! Who fed us?? YOU DID!!! LEGEND!!! — Danio",
      "Did 400 laps of the tank before breakfast. Then breakfast HAPPENED. Amazing. — Danio",
      "hi hi hi hi hi!!! just checking in!!! ok bye!!! zoom!!! — Danio",
      "Race you to the filter!!! I win!!! I always win!!! I love you!!! — Danio",
      "Full belly, fast fins, no notes. 10/10 day. — Danio",
    ],
    peckish: [
      "hey. hey. hey. HEY. small question. is it snack time?? asking for me. — Danio",
      "Slightly less zoom today. Would zoom more if fed. Just data. — Danio",
      "I have laps to do and NO FUEL. This is a safety issue. — Danio",
      "Not hungry hungry. Just... you know. Could eat. Could REALLY eat. — Danio",
    ],
    despair: [
      "TOO WEAK TO ZOOM. Repeat: TOO WEAK TO ZOOM. — Danio",
      "I tried to do a lap and I stopped halfway. HALFWAY. Do you know what that does to a danio?? — Danio",
      "This is the danio. It is a food emergency. Please advise. Please advise QUICKLY. — Danio",
      "SOS SOS SOS the flap is closed and my stripes are fading (emotionally). — Danio",
      "I am swimming at REGULAR fish speed. It is humiliating. Feed me so I can be fast again. — Danio",
      "Day 1 without snacks. Morale: bad. Speed: also bad. — Danio",
      "ok ok ok not to panic but I AM panicking. FLAKES. NOW. PLEASE. THANK YOU. — Danio",
      "The pufferfish said I'm being dramatic. THE PUFFERFISH. Feed me and I'll calm down. — Danio",
      "Zero chores today, huh? Cool cool cool. Zero laps from me then. WE'RE EVEN. (I'm sad.) — Danio",
      "If you feed us I will do a celebration lap SO FAST you won't even see it. Deal?? — Danio",
    ],
  },
  // The lobster: gruff old sea captain, dad jokes, very proud of the claws,
  // deeply suspicious of anyone holding a pot.
  lobster: {
    label: "Lobster",
    happy: [
      "Ahoy. Belly's full, claws are shiny, seas are calm. Carry on. — Lobster",
      "Nothing to report from the ocean floor. Which is how I like it. Well done, crew. — Lobster",
      "Rate this day two claws up. That's the maximum claws. — Lobster",
      "Told the crab a joke about a boat. He didn't get it. You'd have gotten it. — Lobster",
      "Good tide, good food, good family. A lobster asks for nothing more. — Lobster",
    ],
    peckish: [
      "Captain's log: rations running low. Crew (that's you) advised. — Lobster",
      "Not to be shellfish, but a bite to eat would be welcome. — Lobster",
      "I have very large claws and nothing to hold with them. Think about that. — Lobster",
      "Bit of a lull down here on the sand. Could be fixed with flakes. — Lobster",
    ],
    despair: [
      "Captain's log, day one of the famine. Morale on the ocean floor: grim. — Lobster",
      "I have weathered storms, nets and a very rude seagull. This empty flap is the worst of the lot. — Lobster",
      "A lobster does not beg. A lobster merely observes, loudly, that he has not been fed. — Lobster",
      "I'd shake my claw at you but I'm conserving energy. — Lobster",
      "The crab and I have formed a union. Our one demand: dinner. — Lobster",
      "Been on the bottom of the tank all day. Been at the bottom of my patience longer. — Lobster",
      "They call it a food FLAP. Nothing has flapped in hours. False advertising. — Lobster",
      "In my day, fish were fed twice a day and liked it. In my day was this morning. — Lobster",
      "Not to be shellfish AGAIN, but I am literally starving down here. — Lobster",
      "One chore. One little chore. And this old lobster will forgive everything. Probably. — Lobster",
    ],
  },
};

const fishTexterLabels: Record<FishTexter, string> = {
  "benny-fish": "Benny",
  starfish: "Starfish",
  danio: "Danio",
  lobster: "Lobster",
};

function fishTexterPoolForAquariumMood(texter: FishTexter, mood: AquariumMood): readonly string[] {
  if (texter === "benny-fish") return bennyPoolForAquariumMood(mood);
  const voice = fishTexterVoices[texter];
  if (mood === "happy" || mood === "content") return voice.happy;
  if (mood === "peckish") return voice.peckish;
  return voice.despair;
}

function fishTexterDespairPool(texter: FishTexter): readonly string[] {
  return texter === "benny-fish" ? bennyDespairMessages : fishTexterVoices[texter].despair;
}

// Which special fish are currently in the tank and allowed to text. Benny is
// always eligible (he is the founder); the others only once they have hatched
// and while they are still swimming.
async function getEligibleFishTexters(db: D1Database): Promise<FishTexter[]> {
  const { results } = await db
    .prepare(
      `SELECT DISTINCT species_id
       FROM aquarium_creatures
       WHERE taken_at IS NULL
        AND species_id IN ('starfish', 'danio', 'lobster')`,
    )
    .all<{ species_id: string }>();
  const present = new Set(results.map((row) => row.species_id));
  const roster: FishTexter[] = ["benny-fish"];
  for (const species of ["starfish", "danio", "lobster"] as const) {
    if (present.has(species)) roster.push(species);
  }
  return roster;
}

// Round-robin: whoever texted least recently goes next (never-texted first,
// in roster order). Looks at hunger, daily-mood and periscope-photo texts.
async function chooseFishTexter(db: D1Database): Promise<FishTexter> {
  const roster = await getEligibleFishTexters(db);
  if (roster.length === 1) return roster[0];
  const { results } = await db
    .prepare(
      `SELECT sender_species, MAX(created_at) AS last_sent
       FROM fish_notification_history
       WHERE status = 'sent'
        AND notification_type IN ('hunger', 'daily_mood', 'periscope_photo', 'cat_sighting')
       GROUP BY sender_species`,
    )
    .all<{ sender_species: string | null; last_sent: string }>();
  const lastSent = new Map<string, string>();
  for (const row of results) {
    // Rows from before senders existed were all Benny.
    lastSent.set(row.sender_species ?? "benny-fish", row.last_sent);
  }
  let pick: FishTexter = roster[0];
  let pickTime = lastSent.get(pick) ?? "";
  for (const texter of roster.slice(1)) {
    const time = lastSent.get(texter) ?? "";
    if (time < pickTime) {
      pick = texter;
      pickTime = time;
    }
  }
  return pick;
}

function fishTexterImageMoodForAquariumMood(mood: AquariumMood) {
  return bennyImageMoodForAquariumMood(mood);
}

function fishTexterMediaUrl(env: Env, texter: FishTexter, imageMood: BennyImageMood | null): string | null {
  if (!imageMood) return null;
  const base = env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) return null;
  return texter === "benny-fish" ? `${base}/api/fish-image/benny-${imageMood}.png` : `${base}/api/fish-image/${texter}-${imageMood}.png`;
}

// Local hours (householdTimeZone) during which the scheduled daily mood
// message may fire: the 8pm cron tick sends it. (The 9pm tick used to be a
// retry; since the 8:30pm household cutoff of 2026-10-27 it is quiet-blocked,
// so a failed 8pm send is simply a missed night.)
const dailyMoodSendHour = { from: 20, until: 22 } as const;

// Jeremy, 2026-10-26: the family was getting four-ish "how the fish feel"
// texts a day. Hard rule now: at most TWO chore-mood texts per household day,
// both in the evening. One hunger nudge may go out between 5pm and 8pm (the
// group text, or the per-kid accountability nudges, whichever fires first)
// while there is still time to do something about it; then the 8pm check-in.
// A day with chores done is just the one check-in.
const hungerSendHour = { from: 17, until: 20 } as const;

function isInsideHungerSendWindow(now = new Date()) {
  const minutes = timeOfDayMinutes(localTimeOfDay(now));
  return minutes >= hungerSendHour.from * 60 && minutes < hungerSendHour.until * 60;
}

/** Any hunger text (group or per-kid) already sent this household day claims the day's one hunger slot. */
async function hungerTextAlreadySentToday(db: D1Database, now = new Date()) {
  const [today] = getHouseholdDayWindows(1, now);
  const row = await db
    .prepare(
      `SELECT id FROM fish_notification_history
       WHERE notification_type = 'hunger' AND status = 'sent'
        AND created_at >= ? AND created_at < ?
       LIMIT 1`,
    )
    .bind(today.start, today.end)
    .first<{ id: number }>();
  return row !== null;
}

// "The Worm & Hook" (2026-08-16, per Jeremy): when the fish hook actually takes
// a fish, the worm sends a smug four-line poem — the cheerful opposite of
// Benny's despair. {species} is filled with the taken creature's name. Same
// selection rule as Benny's pools: in order on the first pass, then random
// with no back-to-back repeats.
const wormHookPoems = [
  "Nobody fed 'em, the tank got so still,\nso I dangled on down for a bite of my fill.\nOne {species} lighter — hey, don't look at me:\na chore or two, kids, and I'll let the rest be.\n— The Worm & Hook",
  "Roses are red, the gravel is blue,\nthe fish were all hungry, and I was too.\nTook a {species} — came without fuss.\nFeed the tank, kids, or the next one's on us.\n— The Worm & Hook",
  "Down came the hook, all shiny and slow,\nthe tank was starving (as you probably know).\nA {species} bit. Whoops. Now it's history.\nDishes tonight? That's the remedy.\n— The Worm & Hook",
  "Twelve little fishies, then eleven, then ten…\nnobody's feeding, so I'm fishing again.\nOne {species} today — I'll be back around one,\nunless the chores get done. Then I'm done.\n— The Worm & Hook",
  "I'm a worm on a hook, I don't ask for much:\nan empty food flap and a fish I can touch.\nGot a {species}! Thanks for nothing — the tank's still fine.\nFeed it by five, or I'm back on the line.\n— The Worm & Hook",
  "Psst. It's me. The worm. Guess who's gone?\nOne {species}, hooked at the crack of yawn.\nThe rest are still swimming, all peckish and pale —\ndo a chore, and I'll stay off the trail.\n— The Worm & Hook",
] as const;

// Species the hook may take. Bottom dwellers, the jellyfish, Benny and (for
// now) the seahorse are immune; the oldest of every species is always a
// protected keeper, so the hook only ever culls duplicates.
const hookableSpeciesIds = ["pufferfish", "clownfish", "angelfish"] as const;
const hookableSpeciesSql = hookableSpeciesIds.map((species) => `'${species}'`).join(", ");
// The hook is a crowd-control device: over this many active creatures every
// extra fish adds hookCrowdingBonusPerFish to the per-cycle capture chance.
const hookComfortablePopulation = 8;
const hookCrowdingBonusPerFish = 0.06;
const hookMaxCaptureChance = 0.6;
// One fish a day, at most: after a take the hook stays polite for this long.
const hookCaptureCooldownSql = "'-20 hours'";

const rewardMessageTemplates = {
  tier1: ["🐟🙏🫧", "🐠✨🙏", "🐡💋🫧", "🐟🙏💖", "🐠🫧✨"],
  tier2: ["🐟🐠🙏✨🫧", "🐡🐟💋✨", "🐠💖🙏🫧", "🐟✨🐠✨🙏", "🐡🫧💖💋"],
  tier3: ["🐟🐠🐡✨✨🙏💋", "🐠🐟💖🫧✨😘", "🐡🐟🐠🎉🙏✨", "🐟💋🐠💋🐡✨", "🐠🫧✨💖🙏🌊"],
  tier4: ["🐟🐠🐡🎉✨💖💋🙏🫧", "🐠🐟🐡✨✨✨😘🌈", "🐟🐟🐠🐡🎉🫧💖🙏", "🐡🐠🐟💋💋✨🌊🎉", "🐟🐠🐡🥰✨🫧🌈🙏"],
} as const;

const fishEscalationSequence = ["🐟👀", "🐟⏰", "🐟🍽️", "🐟🥺🍤", "🐟😭🍤", "🐟⚠️🍽️", "🐟💀🍽️"] as const;

const hungerCooldownHours: Record<Exclude<FishHungerMood, "happy">, number> = {
  slightly_hungry: 24,
  hungry: 12,
  very_hungry: 6,
  emergency_hunger: 3,
};

// With no chores today, the tank can stay stable briefly after yesterday's work,
// but it should never report "happy" until today's chores actually start.
const aquariumMoodHours = {
  peckish: 20,
  hungry: 32,
  very_hungry: 44,
} as const;

// Zero-chore hunger also escalates through the *current* household day, so a
// chore-less day gets visibly hungrier as it wears on instead of coasting on a
// 20h grace window anchored to last night's final (often late-evening) chore.
// Values are the local hour-of-day (householdTimeZone) at which the tank
// reaches each mood when NO chores have been done today; before hungryFrom the
// tank stays peckish so the fish are not miserable before anyone is up. Any
// chore resets the tank to the count-based moods and this no longer applies.
const aquariumDayHungerHour = {
  hungryFrom: 13,
  veryHungryFrom: 17,
  sadFrom: 20,
} as const;

function moodFromDayProgress(hourOfDay: number): AquariumMood {
  if (hourOfDay >= aquariumDayHungerHour.sadFrom) return "sad";
  if (hourOfDay >= aquariumDayHungerHour.veryHungryFrom) return "very_hungry";
  if (hourOfDay >= aquariumDayHungerHour.hungryFrom) return "hungry";
  return "peckish";
}

const aquariumMoodRank: Record<AquariumMood, number> = {
  sad: 0,
  very_hungry: 1,
  hungry: 2,
  peckish: 3,
  content: 4,
  happy: 5,
};

type AquariumParticipation = {
  todayChildCount: number;
  todayDistinctChildCount: number;
  activeChildCount: number;
};

type AquariumMoodDebugCompletion = {
  id: number;
  member_id: number;
  member_name: string;
  member_type: MemberType;
  chore_name: string;
  feeds_aquarium: number;
  completed_at: string;
};

function hoursSinceAquariumFed(state: AquariumStateRow): number {
  if (!state.last_fed_at) return 999;
  const fedMs = Date.parse(`${state.last_fed_at.replace(" ", "T")}Z`);
  if (Number.isNaN(fedMs)) return 999;
  return Math.max(0, (Date.now() - fedMs) / 3_600_000);
}

// Hours elapsed since local (household-timezone) midnight today, clamped 0-24.
function hoursIntoHouseholdDay(now = new Date()): number {
  const startMs = Date.parse(`${getHouseholdCalendar(now).todayStart.replace(" ", "T")}Z`);
  if (Number.isNaN(startMs)) return 0;
  return Math.min(24, Math.max(0, (now.getTime() - startMs) / 3_600_000));
}

function worseAquariumMood(a: AquariumMood, b: AquariumMood): AquariumMood {
  return aquariumMoodRank[a] <= aquariumMoodRank[b] ? a : b;
}

function getParticipationCeilingMood(distinctChildCount: number, activeChildCount: number): AquariumMood | null {
  if (distinctChildCount <= 0 || activeChildCount <= 0) return null;
  if (distinctChildCount >= activeChildCount) return "happy";
  if (distinctChildCount >= activeChildCount - 1) return "content";
  if (distinctChildCount >= Math.ceil(activeChildCount / 2)) return "peckish";
  // Any participation at all still earns acknowledgment: never cap below "peckish".
  // (One child cannot carry the tank to "happy", but their effort must be visible.)
  return "peckish";
}

function getBaseAquariumMood(state: AquariumStateRow, todayChildCount: number): AquariumMood {
  if (todayChildCount >= 3) return "happy";
  if (todayChildCount === 2) return "content";
  if (todayChildCount === 1) return "hungry";

  // No chores yet today. Hunger is the WORSE of two signals:
  //   1. how far into today we are with nothing done (escalates through the day), and
  //   2. how long since the tank was actually fed (carries multi-day neglect).
  // (1) fixes the old bug where one late-evening chore bought a ~20h peckish
  // grace window that covered the whole next day; (2) keeps a tank that has not
  // been fed for days honestly miserable even first thing in the morning.
  const hours = hoursSinceAquariumFed(state);
  const decayMood: AquariumMood =
    hours <= aquariumMoodHours.peckish
      ? "peckish"
      : hours <= aquariumMoodHours.hungry
        ? "hungry"
        : hours <= aquariumMoodHours.very_hungry
          ? "very_hungry"
          : "sad";
  const dayMood = moodFromDayProgress(hoursIntoHouseholdDay());
  return worseAquariumMood(decayMood, dayMood);
}

// Fish happiness is driven by how many child chores were completed today.
// One morning routine (brushing teeth) is not enough — we need real effort.
// 3+ chores = happy, 2 = content, 1 = hungry, 0 = time-based decay from yesterday.
// Distinct child participation caps that base mood so one child cannot carry the tank.
// Panic mode overrides everything and locks the tank to "sad" until enough chores are done.
function getAquariumMood(state: AquariumStateRow, participation: AquariumParticipation): AquariumMood {
  if (state.everything_good_until && Date.parse(`${state.everything_good_until.replace(" ", "T")}Z`) > Date.now()) {
    return "happy";
  }

  if (state.panic_mode === 1) return "sad";

  const baseMood = getBaseAquariumMood(state, participation.todayChildCount);
  const participationCeilingMood = getParticipationCeilingMood(
    participation.todayDistinctChildCount,
    participation.activeChildCount,
  );
  const cappedMood = participationCeilingMood
    ? worseAquariumMood(baseMood, participationCeilingMood)
    : baseMood;

  // Invariant: a completed chore must NEVER leave the tank worse than doing nothing
  // would. Without this floor, the first chore of the day could drop the mood from
  // time-decay "peckish" (0 chores, recently fed) to count-based "hungry" (1 chore),
  // which reads to a kid as punishment for helping.
  if (participation.todayChildCount > 0) {
    const zeroChoreMood = getBaseAquariumMood(state, 0);
    if (aquariumMoodRank[cappedMood] < aquariumMoodRank[zeroChoreMood]) {
      return zeroChoreMood;
    }
  }

  return cappedMood;
}

function getAquariumMoodDebug(
  state: AquariumStateRow,
  participation: AquariumParticipation,
  calendar: HouseholdCalendar,
  todayCompletions: AquariumMoodDebugCompletion[],
) {
  const nowMs = Date.now();
  const everythingGoodActive = Boolean(
    state.everything_good_until && Date.parse(`${state.everything_good_until.replace(" ", "T")}Z`) > nowMs,
  );
  const panicActive = state.panic_mode === 1;
  const baseMood = getBaseAquariumMood(state, participation.todayChildCount);
  const participationCeilingMood = getParticipationCeilingMood(
    participation.todayDistinctChildCount,
    participation.activeChildCount,
  );
  const uncappedMood = baseMood;
  const finalMood = getAquariumMood(state, participation);
  const countedCompletions = todayCompletions.filter(
    (completion) => completion.member_type === "child" && completion.feeds_aquarium === 1,
  );
  const ignoredCompletions = todayCompletions.filter(
    (completion) => completion.member_type !== "child" || completion.feeds_aquarium !== 1,
  );

  return {
    generated_at: utcTimestamp(new Date(nowMs)),
    time_zone: householdTimeZone,
    today: {
      date: calendar.todayDate,
      start: calendar.todayStart,
      end: calendar.todayEnd,
    },
    mood: {
      final: finalMood,
      base: baseMood,
      uncapped: uncappedMood,
      participation_ceiling: participationCeilingMood,
    },
    participation,
    counted_completions: countedCompletions,
    ignored_completions: ignoredCompletions,
    rules: {
      chore_count: [
        { min: 3, mood: "happy" },
        { count: 2, mood: "content" },
        { count: 1, mood: "hungry" },
        { count: 0, mood: "time_decay" },
      ],
      time_decay_hours: aquariumMoodHours,
      day_hunger_hour: aquariumDayHungerHour,
      mood_rank: aquariumMoodRank,
      participation_cap_enabled: true,
      participation_window_days: aquariumParticipationWindowDays,
    },
    overrides: {
      everything_good_active: everythingGoodActive,
      everything_good_until: state.everything_good_until,
      panic_active: panicActive,
      panic_chores_needed: state.panic_chores_needed,
      panic_expires_at: state.panic_expires_at,
    },
    last_fed_at: state.last_fed_at,
    hours_since_fed: Math.round(hoursSinceAquariumFed(state)),
    hours_into_day: Math.round(hoursIntoHouseholdDay()),
  };
}

function getAquariumMoodMessage(
  mood: AquariumMood,
  todayChildCount: number,
  panic?: { active: boolean; choresNeeded: number },
) {
  // During panic, show progress toward rescue so every chore visibly counts.
  if (panic?.active) {
    const needed = Math.max(1, panic.choresNeeded);
    return `The fish are scared! ${needed} more ${needed === 1 ? "chore" : "chores"} to save them.`;
  }
  if (mood === "happy") return "The fish are well fed today.";
  if (mood === "content") return "The fish are doing okay today.";
  if (mood === "peckish") return "The fish could use a little more help today.";
  // From here down the tank is hungry/very_hungry/sad. Never claim "no chores"
  // when chores actually happened — always acknowledge the completed count.
  if (todayChildCount === 1) return "Only 1 chore completed today.";
  if (todayChildCount > 1) {
    return `${todayChildCount} chores done — the fish need more of the family to pitch in.`;
  }
  return "No chores completed today!";
}

type FishNotificationHistoryRow = {
  id: number;
  message_body: string | null;
  created_at: string;
};

type HungerObligationRow = {
  chore_id: number;
  chore_name: string;
  frequency_type: FrequencyType;
  responsible_member_id: number;
  member_name: string;
  last_completed_at: string | null;
};

type HungerObligationScore = HungerObligationRow & {
  points: number;
  period_start: string | null;
  period_end: string | null;
  completed_in_period: boolean;
  period_applies: boolean;
};

type HungerCalculation = {
  score: number;
  mood: FishHungerMood;
  allAssignedChoresComplete: boolean;
  obligations: HungerObligationScore[];
};

type SmsProviderResult = {
  recipient: string;
  providerMessageId: string | null;
  providerStatus: string | null;
};

type SmsConfigDiagnostics = {
  smsEnabled: boolean;
  testMode: boolean;
  hasAccountSid: boolean;
  hasAuthToken: boolean;
  hasApiKeySid: boolean;
  hasApiKeySecret: boolean;
  authMethod: "auth_token" | "api_key" | "missing";
  hasFromPhoneNumber: boolean;
  recipientCount: number;
  configuredFishTextRecipientCount: number;
  quietHoursBlockedRecipientCount: number;
  completedTodayBlockedRecipientCount: number;
  recipientTimeZone: string;
  recipientLocalTime: string;
  missingSettings: string[];
};

type SmsDiagnosticContext = {
  sms: SmsConfigDiagnostics;
  provider?: {
    recipient?: string;
    httpStatus?: number;
    twilioStatus?: string | null;
    twilioCode?: string | null;
    twilioMoreInfo?: string | null;
  };
};

type SmsFailureDetails = {
  errorMessage: string;
  providerStatus: string | null;
  providerStatusCode: number | null;
  providerErrorCode: string | null;
  providerErrorMessage: string | null;
  diagnosticContext: SmsDiagnosticContext | null;
};

type FishNotificationRecordOptions = {
  recipientMemberId?: number | null;
  choreDate?: string | null;
  completedChoresToday?: number | null;
  fishMoodAtSendTime?: AquariumMood | null;
  chorePoints?: number | null;
  fishMoodModifier?: number | null;
  finalRewardScore?: number | null;
  errorMessage?: string | null;
  providerStatus?: string | null;
  providerStatusCode?: number | null;
  providerErrorCode?: string | null;
  providerErrorMessage?: string | null;
  diagnosticContext?: unknown;
  // Which /api/fish-image/<name>.png rode along as MMS media (e.g. "hook-clownfish").
  imageName?: string | null;
  // Which special fish "sent" the text (benny-fish, starfish, danio, lobster).
  senderSpecies?: string | null;
};

type FishNotificationResult = {
  sent: boolean;
  skipped: boolean;
  reason: string;
  type: FishNotificationType;
  mood: FishHungerMood | null;
  hungerScore: number;
  message: string | null;
  errorMessage?: string;
  diagnostics?: SmsDiagnosticContext | null;
};

type CurrentModeNotificationResult = FishNotificationResult & {
  aquariumMood: AquariumMood;
};

type DailyMoodNotificationResult = FishNotificationResult & {
  aquariumMood: AquariumMood | null;
};

type EveningEditionOverrides = {
  series?: EveningSeries;
  tier?: EveningTier;
  art?: boolean;
};

type EveningEditionResult = DailyMoodNotificationResult & {
  series: EveningSeries | null;
  tier: EveningTier | null;
  lineKey: string | null;
  imageName: string | null;
};

type ScheduledHungerNotificationResult = FishNotificationResult & {
  aquariumMood: AquariumMood;
  calculation: HungerCalculation;
  individualAccountability: IndividualHungerAccountabilityResult[];
};

type FishTextActiveRow = {
  active_until: string;
};

type HouseholdDayWindow = {
  date: string;
  start: string;
  end: string;
};

type IndividualZeroChoreRow = {
  member_id: number;
  member_name: string;
  day_0_count: number;
  day_1_count: number;
  day_2_count: number;
  day_3_count: number;
};

type IndividualHungerAccountabilityResult = FishNotificationResult & {
  memberId: number;
  memberName: string;
  zeroChoreStreak: number;
};

type RewardTier = keyof typeof rewardMessageTemplates;

type ChildRewardCandidate = {
  member_id: number;
  member_name: string;
  completed_chores_today: number;
};

type FishRewardThankYouResult = FishNotificationResult & {
  memberId: number;
  memberName: string;
  choreDate: string;
  completedChoresToday: number;
  aquariumMood: AquariumMood;
  chorePoints: number;
  fishMoodModifier: number;
  finalRewardScore: number;
  tier: RewardTier;
};

type ScheduledRewardNotificationResult = {
  ran: boolean;
  skipped: boolean;
  reason: string;
  choreDate: string;
  aquariumMood: AquariumMood | null;
  results: FishRewardThankYouResult[];
};

function parseDbTimestampMs(value: string) {
  return Date.parse(`${value.replace(" ", "T")}Z`);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function getFishHungerMood(score: number): FishHungerMood {
  if (score >= 11) return "emergency_hunger";
  if (score >= 8) return "very_hungry";
  if (score >= 5) return "hungry";
  if (score >= 3) return "slightly_hungry";
  return "happy";
}

function fishHungerMoodIsHungryOrWorse(mood: FishHungerMood) {
  return mood === "hungry" || mood === "very_hungry" || mood === "emergency_hunger";
}

function individualHungerMessageForZeroChoreStreak(streak: number) {
  if (streak === 2) return "🐟😐🍽️❓";
  if (streak === 3) return "🐟😟🍽️‼️";
  return "🐟💀🍽️🚨";
}

function getChorePoints(completedChoresToday: number) {
  if (completedChoresToday <= 0) return 0;
  return Math.min(completedChoresToday, 3);
}

function getFishMoodModifier(fishMood: AquariumMood) {
  if (fishMood === "happy") return 1;
  if (fishMood === "hungry" || fishMood === "very_hungry" || fishMood === "sad") return -1;
  return 0;
}

function getFinalRewardScore(completedChoresToday: number, fishMood: AquariumMood) {
  const chorePoints = getChorePoints(completedChoresToday);
  if (chorePoints === 0) return 0;
  return clamp(chorePoints + getFishMoodModifier(fishMood), 1, 4);
}

function rewardTierForScore(score: number): RewardTier {
  if (score >= 4) return "tier4";
  if (score === 3) return "tier3";
  if (score === 2) return "tier2";
  return "tier1";
}

function chooseRewardMessage(tier: RewardTier, lastMessage: string | null) {
  return chooseEmojiFromPool(rewardMessageTemplates[tier], lastMessage);
}

function isInsideRewardSendWindow(now = new Date()) {
  const minutes = timeOfDayMinutes(localTimeOfDay(now));
  return minutes >= 20 * 60 && minutes < 21 * 60;
}

function getHouseholdDayWindows(count: number, now = new Date()): HouseholdDayWindow[] {
  const today = localDateParts(now);

  return Array.from({ length: count }, (_, index) => {
    const day = addLocalDays(today, -index);
    const nextDay = addLocalDays(day, 1);
    return {
      date: `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`,
      start: utcTimestamp(localMidnightUtc(day.year, day.month, day.day)),
      end: utcTimestamp(localMidnightUtc(nextDay.year, nextDay.month, nextDay.day)),
    };
  });
}

function zeroChoreStreakFromCounts(row: IndividualZeroChoreRow) {
  const counts = [row.day_0_count, row.day_1_count, row.day_2_count, row.day_3_count];
  let streak = 0;

  for (const count of counts) {
    if (count > 0) break;
    streak += 1;
  }

  return streak;
}

function periodForFrequency(frequency: FrequencyType, calendar: HouseholdCalendar) {
  if (frequency === "daily") return { start: calendar.todayStart, end: calendar.todayEnd, applies: true };
  if (frequency === "weekdays") {
    return { start: calendar.todayStart, end: calendar.todayEnd, applies: calendar.weekday >= 1 && calendar.weekday <= 5 };
  }
  if (frequency === "weekends") {
    return { start: calendar.todayStart, end: calendar.todayEnd, applies: calendar.weekday === 0 || calendar.weekday === 6 };
  }
  if (frequency === "weekly") return { start: calendar.weekStart, end: calendar.weekEnd, applies: true };
  if (frequency === "monthly") return { start: calendar.monthStart, end: calendar.monthEnd, applies: true };
  return { start: null, end: null, applies: false };
}

function hungerPointsForObligation(row: HungerObligationRow, calendar: HouseholdCalendar, nowMs: number): HungerObligationScore {
  const period = periodForFrequency(row.frequency_type, calendar);

  if (!period.applies || !period.start || !period.end) {
    return {
      ...row,
      points: 0,
      period_start: period.start,
      period_end: period.end,
      completed_in_period: false,
      period_applies: false,
    };
  }

  const completedInPeriod = completionIsInPeriod(row.last_completed_at, period.start, period.end);
  if (completedInPeriod) {
    return {
      ...row,
      points: 0,
      period_start: period.start,
      period_end: period.end,
      completed_in_period: true,
      period_applies: true,
    };
  }

  const startMs = parseDbTimestampMs(period.start);
  const endMs = parseDbTimestampMs(period.end);
  const elapsedRatio = Math.max(0, (nowMs - startMs) / Math.max(1, endMs - startMs));
  const points = elapsedRatio >= 1 ? 3 : elapsedRatio >= 0.5 ? 2 : elapsedRatio >= 0.25 ? 1 : 0;

  return {
    ...row,
    points,
    period_start: period.start,
    period_end: period.end,
    completed_in_period: false,
    period_applies: true,
  };
}

async function calculateHungerScore(db: D1Database, now = new Date()): Promise<HungerCalculation> {
  const calendar = getHouseholdCalendar(now);
  const { results } = await db
    .prepare(
      `SELECT
        c.id AS chore_id,
        c.name AS chore_name,
        c.frequency_type,
        ca.family_member_id AS responsible_member_id,
        ${publicMemberNameSql("fm")} AS member_name,
        lc.completed_at AS last_completed_at
       FROM chores c
       JOIN chore_assignments ca ON ca.chore_id = c.id AND ca.active = 1
       JOIN family_members fm ON fm.id = ca.family_member_id
       LEFT JOIN (
        SELECT chore_id, responsible_member_id, MAX(completed_at) AS completed_at
        FROM chore_completions
        GROUP BY chore_id, responsible_member_id
       ) lc ON lc.chore_id = c.id AND lc.responsible_member_id = ca.family_member_id
       WHERE c.active = 1
        AND c.assignment_mode IN ('assigned_individual', 'per_person')
        AND COALESCE(c.feeds_aquarium, 1) = 1
        AND fm.active = 1
        AND fm.member_type = 'child'
       ORDER BY fm.sort_order, member_name, c.name`,
    )
    .all<HungerObligationRow>();

  const obligations = results.map((row) => hungerPointsForObligation(row, calendar, now.getTime()));
  const score = obligations.reduce((total, row) => total + row.points, 0);
  const activePeriodObligations = obligations.filter((row) => row.period_applies);
  const allAssignedChoresComplete =
    activePeriodObligations.length > 0 && activePeriodObligations.every((row) => row.completed_in_period);

  return {
    score,
    mood: getFishHungerMood(score),
    allAssignedChoresComplete,
    obligations,
  };
}

async function getLastSentNotification(
  db: D1Database,
  type: FishNotificationType | null = null,
  mood: FishHungerMood | null = null,
) {
  const filters = ["status = 'sent'", "message_body IS NOT NULL"];
  const binds: string[] = [];

  if (type) {
    filters.push("notification_type = ?");
    binds.push(type);
  }

  if (mood) {
    filters.push("mood = ?");
    binds.push(mood);
  }

  return db
    .prepare(
      `SELECT id, message_body, created_at
       FROM fish_notification_history
       WHERE ${filters.join(" AND ")}
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 1`,
    )
    .bind(...binds)
    .first<FishNotificationHistoryRow>();
}

async function getLastSentFishVoiceNotification(db: D1Database, mood: FishHungerMood) {
  return db
    .prepare(
      `SELECT id, message_body, created_at
       FROM fish_notification_history
       WHERE status = 'sent'
        AND message_body IS NOT NULL
        AND notification_type IN ('hunger', 'daily_mood')
        AND mood = ?
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 1`,
    )
    .bind(mood)
    .first<FishNotificationHistoryRow>();
}

// Claims the current household hour for the SMS jobs. Cloudflare cron delivery
// is at-least-once and two cron expressions can land on the same minute, so
// two scheduled invocations may run concurrently; only the one whose single
// atomic upsert changes the row gets to send. Returns false if this hour was
// already claimed.
async function claimFishSmsTick(db: D1Database, now = new Date()) {
  const { year, month, day } = localDateParts(now);
  const hour = localTimeOfDay(now).slice(0, 2);
  const slot = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${hour}`;
  const result = await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('fish_sms_last_tick', ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at
       WHERE app_settings.value < excluded.value`,
    )
    .bind(slot)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

function getCooldownHours(type: FishNotificationType, mood: FishHungerMood | null) {
  if (type === "tank_success") return 24;
  if (type === "hunger" && mood && mood !== "happy") return hungerCooldownHours[mood];
  return 0;
}

function isInsideCooldown(lastSent: FishNotificationHistoryRow | null, cooldownHours: number) {
  if (!lastSent || cooldownHours <= 0) return false;
  const lastSentMs = parseDbTimestampMs(lastSent.created_at);
  return Date.now() - lastSentMs < cooldownHours * 3_600_000;
}

function escalationMessageForScore(score: number) {
  const index = score >= 11 ? 6 : score >= 8 ? 5 : score >= 5 ? 3 : score >= 3 ? 0 : 0;
  return fishEscalationSequence[index];
}

function chooseEmojiFromPool(pool: readonly string[], lastMessage: string | null) {
  const eligible = pool.length > 1 && lastMessage ? pool.filter((message) => message !== lastMessage) : [...pool];
  return eligible[randomInteger(eligible.length)];
}

// Shared first-pass-in-order / then-random-no-repeat selection for the Benny
// message pools. Usage is tracked across BOTH hunger texts and daily mood
// texts so a despair line the tank already texted this week does not repeat
// while unheard lines remain.
async function chooseBennyPoolMessage(
  db: D1Database,
  pool: readonly string[],
  lastMessage: string | null,
): Promise<string> {
  const placeholders = pool.map(() => "?").join(", ");
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT message_body) AS used
       FROM fish_notification_history
       WHERE status = 'sent' AND notification_type IN ('hunger', 'daily_mood') AND message_body IN (${placeholders})`,
    )
    .bind(...pool)
    .first<{ used: number }>();
  const used = row?.used ?? 0;

  // First pass: walk the collection in order. A message only counts as "used"
  // once it has actually been sent, so failed/skipped runs retry the same line.
  if (used < pool.length) return pool[used];

  const eligible = lastMessage && pool.length > 1 ? pool.filter((message) => message !== lastMessage) : [...pool];
  return eligible[randomInteger(eligible.length)];
}


function bennyPoolForAquariumMood(mood: AquariumMood): readonly string[] {
  if (mood === "happy" || mood === "content") return bennyHappyMessages;
  if (mood === "peckish") return bennyPeckishMessages;
  return bennyDespairMessages;
}

// Maps a hunger mood to the BennyFish art mood used for the MMS image.
function bennyImageMoodForHungerMood(mood: FishHungerMood): BennyImageMood | null {
  if (mood === "slightly_hungry") return "peckish";
  if (mood === "hungry") return "hungry";
  if (mood === "very_hungry") return "very_hungry";
  if (mood === "emergency_hunger") return "sad";
  return null;
}


// Maps a tank mood to the BennyFish art mood for the daily mood MMS. Content
// shares the happy art (same message pool, same cheerful face).
function bennyImageMoodForAquariumMood(mood: AquariumMood): BennyImageMood {
  if (mood === "happy" || mood === "content") return "happy";
  if (mood === "peckish") return "peckish";
  if (mood === "hungry") return "hungry";
  if (mood === "very_hungry") return "very_hungry";
  return "sad";
}


const isAquariumMoodValue = (value: unknown): value is AquariumMood =>
  value === "happy" || value === "content" || value === "peckish" || value === "hungry" || value === "very_hungry" || value === "sad";

const isFishHungerMoodValue = (value: unknown): value is FishHungerMood =>
  value === "happy" || value === "slightly_hungry" || value === "hungry" || value === "very_hungry" || value === "emergency_hunger";

// Which BennyFish face a recorded notification attached (or would have
// attached) to its MMS. Hunger texts pick art from the hunger mood; daily mood
// texts pick it from the tank mood recorded at send time. Other notification
// types are text-only, so they get no art.
function bennyImageMoodForHistoryRow(row: {
  notification_type: string;
  mood: string | null;
  fish_mood_at_send_time: string | null;
}): BennyImageMood | null {
  if (row.notification_type === "daily_mood") {
    return isAquariumMoodValue(row.fish_mood_at_send_time) ? bennyImageMoodForAquariumMood(row.fish_mood_at_send_time) : null;
  }
  if (row.notification_type === "hunger") {
    return isFishHungerMoodValue(row.mood) ? bennyImageMoodForHungerMood(row.mood) : null;
  }
  return null;
}

function chooseFishMessage(
  type: FishNotificationType,
  mood: FishHungerMood | null,
  hungerScore: number,
  lastMessage: string | null,
  mode: FishMessageSelectionMode,
) {
  if (type === "hunger" && mode === "escalation") {
    const escalationMessage = escalationMessageForScore(hungerScore);
    if (escalationMessage !== lastMessage) return escalationMessage;
  }

  if (type === "hunger" && randomPercent() < 1.5) {
    return chooseEmojiFromPool(fishEmojiPools.rare_humorous, lastMessage);
  }

  if (type === "hunger" && mood && mood !== "happy") {
    return chooseEmojiFromPool(fishEmojiPools[mood], lastMessage);
  }

  if (type === "new_fish") return chooseEmojiFromPool(fishEmojiPools.new_fish, lastMessage);
  if (type === "fish_birthday") return chooseEmojiFromPool(fishEmojiPools.fish_birthday, lastMessage);
  if (type === "fish_growth") return chooseEmojiFromPool(fishEmojiPools.fish_growth, lastMessage);
  if (type === "tank_success") return chooseEmojiFromPool(fishEmojiPools.tank_success, lastMessage);
  return chooseEmojiFromPool(fishEmojiPools.happy, lastMessage);
}

function fishHungerMoodForAquariumMood(mood: AquariumMood): FishHungerMood {
  if (mood === "peckish") return "slightly_hungry";
  if (mood === "hungry") return "hungry";
  if (mood === "very_hungry") return "very_hungry";
  if (mood === "sad") return "emergency_hunger";
  return "happy";
}

function hungerScoreForAquariumMood(mood: AquariumMood) {
  if (mood === "peckish") return 3;
  if (mood === "hungry") return 5;
  if (mood === "very_hungry") return 8;
  if (mood === "sad") return 11;
  return 0;
}

function chooseCurrentAquariumModeMessage(mood: AquariumMood, lastMessage: string | null) {
  if (mood === "hungry") return chooseEmojiFromPool(fishEmojiPools.hungry, lastMessage);
  if (mood === "very_hungry") return chooseEmojiFromPool(fishEmojiPools.very_hungry, lastMessage);
  if (mood === "sad") return chooseEmojiFromPool(fishEmojiPools.emergency_hunger, lastMessage);
  return chooseEmojiFromPool(fishEmojiPools.happy, lastMessage);
}

function shouldTextOnlyMembersWithoutChoresToday(type: FishNotificationType, mood: FishHungerMood | null) {
  if (type === "hunger") return mood !== "happy";
  if (type === "test") return mood === "slightly_hungry" || mood === "hungry" || mood === "very_hungry" || mood === "emergency_hunger";
  return false;
}

function normalizePhoneNumber(value: unknown) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/[^\d]/g, "");

  if (trimmed.startsWith("+") && /^\+\d{8,15}$/.test(trimmed.replace(/[\s().-]/g, ""))) {
    return `+${digits}`;
  }

  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

function normalizeFishTextTime(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed) ? trimmed : fallback;
}

function timeOfDayMinutes(value: string) {
  const [hours, minutes] = value.split(":").map((part) => Number(part));
  return hours * 60 + minutes;
}

function isInsideFishTextWindow(localTime: string, startTime: string, stopTime: string) {
  const current = timeOfDayMinutes(localTime);
  const start = timeOfDayMinutes(startTime);
  const stop = timeOfDayMinutes(stopTime);

  if (start === stop) return true;
  if (start < stop) return current >= start && current < stop;
  return current >= start || current < stop;
}

type SmsRecipientState = {
  recipients: string[];
  configuredFishTextRecipientCount: number;
  quietHoursBlockedRecipientCount: number;
  completedTodayBlockedRecipientCount: number;
  localTime: string;
  timeZone: string;
};

type SmsRecipientOptions = {
  onlyMembersWithoutChoresToday?: boolean;
  onlyAdults?: boolean;
  targetMemberIds?: number[];
};

async function getMembersWithCompletionsToday(db: D1Database) {
  const calendar = getHouseholdCalendar();
  const { results } = await db
    .prepare(
      `SELECT DISTINCT completed_by_member_id
       FROM chore_completions
       WHERE completed_at >= ?
        AND completed_at < ?`,
    )
    .bind(calendar.todayStart, calendar.todayEnd)
    .all<{ completed_by_member_id: number }>();

  return new Set(results.map((row) => row.completed_by_member_id));
}

async function getSmsRecipientState(env: Env, options: SmsRecipientOptions = {}): Promise<SmsRecipientState> {
  const testMode = await isTestModeEnabled(env);
  const testNumber = env.SMS_TEST_NUMBER?.trim() || "+13105035221";
  const localTime = localTimeOfDay();
  // Household-wide blocks (workdayQuiet.ts): Mon-Fri 9-3, and every night from
  // 8:30pm. Nothing texts through either, whatever a member's own window says.
  const householdQuiet = isInsideHouseholdQuietHours();

  if (testMode) {
    // The household blocks apply in test mode too (the test number is a real
    // phone); only the explicit parent "send test text" button (onlyAdults)
    // goes through.
    const blocked = householdQuiet && !options.onlyAdults;
    return {
      recipients: blocked ? [] : [testNumber],
      configuredFishTextRecipientCount: 1,
      quietHoursBlockedRecipientCount: blocked ? 1 : 0,
      completedTodayBlockedRecipientCount: 0,
      localTime,
      timeZone: householdTimeZone,
    };
  }

  const targetMemberIds = options.targetMemberIds?.filter((id) => Number.isInteger(id) && id > 0) ?? [];
  const targetMemberFilter = targetMemberIds.length > 0 ? `AND id IN (${targetMemberIds.map(() => "?").join(", ")})` : "";
  const { results } = await env.DB
    .prepare(
      `SELECT id, phone_number, fish_text_start_time, fish_text_stop_time
       FROM family_members
       WHERE active = 1
        AND (? = 0 OR member_type = 'adult')
        ${targetMemberFilter}
        AND receives_fish_texts = 1
        AND phone_number IS NOT NULL
        AND TRIM(phone_number) <> ''
       ORDER BY sort_order, display_name`,
    )
    .bind(options.onlyAdults ? 1 : 0, ...targetMemberIds)
    .all<{ id: number; phone_number: string; fish_text_start_time: string | null; fish_text_stop_time: string | null }>();
  const configuredRecipients = new Set<string>();
  const eligibleRecipients = new Set<string>();
  const completedMemberIds = options.onlyMembersWithoutChoresToday ? await getMembersWithCompletionsToday(env.DB) : new Set<number>();
  let quietHoursBlockedRecipientCount = 0;
  let completedTodayBlockedRecipientCount = 0;

  for (const row of results) {
    const phoneNumber = normalizePhoneNumber(row.phone_number) ?? row.phone_number.trim();
    const startTime = normalizeFishTextTime(row.fish_text_start_time, defaultFishTextStartTime);
    const stopTime = normalizeFishTextTime(row.fish_text_stop_time, defaultFishTextStopTime);

    if (!phoneNumber) continue;

    configuredRecipients.add(phoneNumber);

    if (householdQuiet || !isInsideFishTextWindow(localTime, startTime, stopTime)) {
      quietHoursBlockedRecipientCount += 1;
      continue;
    }

    if (completedMemberIds.has(row.id)) {
      completedTodayBlockedRecipientCount += 1;
      continue;
    }

    eligibleRecipients.add(phoneNumber);
  }

  if (configuredRecipients.size > 0) {
    return {
      recipients: [...eligibleRecipients],
      configuredFishTextRecipientCount: configuredRecipients.size,
      quietHoursBlockedRecipientCount,
      completedTodayBlockedRecipientCount,
      localTime,
      timeZone: householdTimeZone,
    };
  }

  if (options.onlyMembersWithoutChoresToday || options.onlyAdults) {
    return {
      recipients: [],
      configuredFishTextRecipientCount: 0,
      quietHoursBlockedRecipientCount: 0,
      completedTodayBlockedRecipientCount: 0,
      localTime,
      timeZone: householdTimeZone,
    };
  }

  const fallbackRecipients = [...new Set((env.ALERTING_TO_PHONE_NUMBERS ?? "")
    .split(",")
    .map((number) => number.trim())
    .filter((number) => number.length > 0))];

  return {
    recipients: householdQuiet ? [] : fallbackRecipients,
    configuredFishTextRecipientCount: fallbackRecipients.length,
    quietHoursBlockedRecipientCount: householdQuiet ? fallbackRecipients.length : 0,
    completedTodayBlockedRecipientCount: 0,
    localTime,
    timeZone: householdTimeZone,
  };
}

async function smsRecipients(env: Env) {
  return (await getSmsRecipientState(env)).recipients;
}

function stringValue(value: unknown) {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

async function getSmsConfigDiagnostics(env: Env, options: SmsRecipientOptions = {}): Promise<SmsConfigDiagnostics> {
  const smsEnabled = envFlag(env.SMS_ENABLED, true);
  const testMode = await isTestModeEnabled(env);
  const hasAccountSid = Boolean(env.TWILIO_ACCOUNT_SID?.trim());
  const hasAuthToken = Boolean(env.TWILIO_AUTH_TOKEN?.trim());
  const hasApiKeySid = Boolean(env.TWILIO_API_KEY_SID?.trim());
  const hasApiKeySecret = Boolean(env.TWILIO_API_KEY_SECRET?.trim());
  const hasApiKeyCredentials = hasApiKeySid && hasApiKeySecret;
  const authMethod = hasApiKeyCredentials ? "api_key" : hasAuthToken ? "auth_token" : "missing";
  const hasFromPhoneNumber = Boolean(env.ALERTING_FROM_PHONE_NUMBER?.trim());
  const recipientState = await getSmsRecipientState(env, options);
  const recipientCount = recipientState.recipients.length;
  const missingSettings: string[] = [];

  if (!hasAccountSid) missingSettings.push("TWILIO_ACCOUNT_SID");
  if (!hasAuthToken && !hasApiKeyCredentials) {
    if (hasApiKeySid && !hasApiKeySecret) {
      missingSettings.push("TWILIO_API_KEY_SECRET");
    } else if (!hasApiKeySid && hasApiKeySecret) {
      missingSettings.push("TWILIO_API_KEY_SID");
    } else {
      missingSettings.push("TWILIO_AUTH_TOKEN or TWILIO_API_KEY_SID/TWILIO_API_KEY_SECRET");
    }
  }
  if (!hasFromPhoneNumber) missingSettings.push("ALERTING_FROM_PHONE_NUMBER");
  if (recipientCount === 0 && recipientState.configuredFishTextRecipientCount === 0) {
    missingSettings.push(testMode ? "SMS_TEST_NUMBER" : "fish text recipients");
  }

  return {
    smsEnabled,
    testMode,
    hasAccountSid,
    hasAuthToken,
    hasApiKeySid,
    hasApiKeySecret,
    authMethod,
    hasFromPhoneNumber,
    recipientCount,
    configuredFishTextRecipientCount: recipientState.configuredFishTextRecipientCount,
    quietHoursBlockedRecipientCount: recipientState.quietHoursBlockedRecipientCount,
    completedTodayBlockedRecipientCount: recipientState.completedTodayBlockedRecipientCount,
    recipientTimeZone: recipientState.timeZone,
    recipientLocalTime: recipientState.localTime,
    missingSettings,
  };
}

class SmsConfigurationError extends Error {
  readonly diagnostics: SmsDiagnosticContext;

  constructor(message: string, diagnostics: SmsDiagnosticContext) {
    super(message);
    this.name = "SmsConfigurationError";
    this.diagnostics = diagnostics;
  }
}

class SmsQuietHoursError extends Error {
  readonly diagnostics: SmsDiagnosticContext;

  constructor(message: string, diagnostics: SmsDiagnosticContext) {
    super(message);
    this.name = "SmsQuietHoursError";
    this.diagnostics = diagnostics;
  }
}

class SmsRecipientFilterError extends Error {
  readonly diagnostics: SmsDiagnosticContext;
  readonly reason: "completed_today";

  constructor(message: string, diagnostics: SmsDiagnosticContext, reason: "completed_today") {
    super(message);
    this.name = "SmsRecipientFilterError";
    this.diagnostics = diagnostics;
    this.reason = reason;
  }
}

class TwilioSmsError extends Error {
  readonly diagnostics: SmsDiagnosticContext;
  readonly httpStatus: number;
  readonly twilioStatus: string | null;
  readonly twilioCode: string | null;
  readonly twilioMessage: string | null;

  constructor(message: string, options: {
    diagnostics: SmsDiagnosticContext;
    httpStatus: number;
    twilioStatus: string | null;
    twilioCode: string | null;
    twilioMessage: string | null;
  }) {
    super(message);
    this.name = "TwilioSmsError";
    this.diagnostics = options.diagnostics;
    this.httpStatus = options.httpStatus;
    this.twilioStatus = options.twilioStatus;
    this.twilioCode = options.twilioCode;
    this.twilioMessage = options.twilioMessage;
  }
}

async function sendTwilioSms(
  env: Env,
  message: string,
  recipientOptions: SmsRecipientOptions = {},
  mediaUrls: string[] = [],
): Promise<SmsProviderResult[]> {
  const configDiagnostics = await getSmsConfigDiagnostics(env, recipientOptions);
  const baseDiagnostics: SmsDiagnosticContext = { sms: configDiagnostics };
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = env.TWILIO_AUTH_TOKEN?.trim();
  const apiKeySid = env.TWILIO_API_KEY_SID?.trim();
  const apiKeySecret = env.TWILIO_API_KEY_SECRET?.trim();
  const authUsername = apiKeySid && apiKeySecret ? apiKeySid : accountSid;
  const authPassword = apiKeySid && apiKeySecret ? apiKeySecret : authToken;
  const fromPhoneNumber = env.ALERTING_FROM_PHONE_NUMBER?.trim();
  const recipientState = await getSmsRecipientState(env, recipientOptions);
  const recipients = recipientState.recipients;

  if (!configDiagnostics.smsEnabled) {
    throw new SmsConfigurationError("SMS is disabled by configuration.", baseDiagnostics);
  }

  if (!accountSid || !authUsername || !authPassword || !fromPhoneNumber || (recipients.length === 0 && recipientState.configuredFishTextRecipientCount === 0)) {
    const missing = configDiagnostics.missingSettings.join(", ");
    throw new SmsConfigurationError(`SMS configuration is incomplete: missing ${missing}.`, baseDiagnostics);
  }

  if (recipients.length === 0) {
    if (recipientState.completedTodayBlockedRecipientCount > 0) {
      throw new SmsRecipientFilterError("No fish text recipients still need to do a chore today.", baseDiagnostics, "completed_today");
    }

    throw new SmsQuietHoursError("No fish text recipients are currently inside their allowed text window.", baseDiagnostics);
  }

  const authHeader = btoa(`${authUsername}:${authPassword}`);
  const results: SmsProviderResult[] = [];
  let firstSendError: TwilioSmsError | null = null;

  for (const recipient of recipients) {
    const form = new URLSearchParams();
    form.set("Body", message);
    form.set("From", fromPhoneNumber);
    form.set("To", recipient);
    // Any MediaUrl entry turns the message into an MMS; the From number must be
    // MMS-capable. Twilio fetches each URL, so they must be publicly reachable.
    for (const mediaUrl of mediaUrls) {
      form.append("MediaUrl", mediaUrl);
    }

    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });

    const responseBody = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    const providerStatus = stringValue(responseBody?.status);
    const twilioCode = stringValue(responseBody?.code ?? responseBody?.error_code);
    const twilioMessage = stringValue(responseBody?.message ?? responseBody?.error_message);
    const twilioMoreInfo = stringValue(responseBody?.more_info);

    if (!response.ok) {
      // Do not abort the whole batch on one failed recipient: recipients that
      // were already texted would be re-texted on the next cron run because
      // the run would be recorded as "failed". Remember the error, keep going,
      // and only fail the run if nobody received the message.
      firstSendError ??= new TwilioSmsError(twilioMessage ?? `Twilio SMS failed with status ${response.status}.`, {
        diagnostics: {
          ...baseDiagnostics,
          provider: {
            recipient,
            httpStatus: response.status,
            twilioStatus: providerStatus,
            twilioCode,
            twilioMoreInfo,
          },
        },
        httpStatus: response.status,
        twilioStatus: providerStatus,
        twilioCode,
        twilioMessage,
      });
      continue;
    }

    results.push({
      recipient,
      providerMessageId: stringValue(responseBody?.sid),
      providerStatus,
    });
  }

  if (results.length === 0 && firstSendError) {
    throw firstSendError;
  }
  if (firstSendError) {
    console.error("Twilio SMS partial failure (some recipients skipped):", firstSendError.message);
  }

  return results;
}

function smsFailureDetails(error: unknown): SmsFailureDetails {
  const fallbackMessage = error instanceof Error ? error.message : "Unknown SMS error.";

  if (error instanceof SmsConfigurationError || error instanceof SmsQuietHoursError || error instanceof SmsRecipientFilterError) {
    return {
      errorMessage: fallbackMessage,
      providerStatus: null,
      providerStatusCode: null,
      providerErrorCode: null,
      providerErrorMessage: null,
      diagnosticContext: error.diagnostics,
    };
  }

  if (error instanceof TwilioSmsError) {
    return {
      errorMessage: fallbackMessage,
      providerStatus: error.twilioStatus,
      providerStatusCode: error.httpStatus,
      providerErrorCode: error.twilioCode,
      providerErrorMessage: error.twilioMessage ?? fallbackMessage,
      diagnosticContext: error.diagnostics,
    };
  }

  return {
    errorMessage: fallbackMessage,
    providerStatus: null,
    providerStatusCode: null,
    providerErrorCode: null,
    providerErrorMessage: null,
    diagnosticContext: null,
  };
}

function diagnosticContextJson(context: unknown) {
  if (context === undefined || context === null) return null;

  try {
    return JSON.stringify(context);
  } catch {
    return JSON.stringify({ error: "Could not serialize SMS diagnostic context." });
  }
}

async function recordFishNotification(
  db: D1Database,
  type: FishNotificationType,
  mood: FishHungerMood | null,
  hungerScore: number,
  message: string | null,
  recipient: string | null,
  providerMessageId: string | null,
  status: "sent" | "skipped" | "failed",
  reason: string,
  options: FishNotificationRecordOptions = {},
) {
  const diagnosticContext = diagnosticContextJson(options.diagnosticContext);

  await db
    .prepare(
      `INSERT INTO fish_notification_history
        (notification_type, mood, hunger_score, message_body, recipient_member_id, recipient_phone_number, provider_message_id, status, reason, error_message,
         provider_status, provider_status_code, provider_error_code, provider_error_message, diagnostic_context, chore_date, completed_chores_today,
         fish_mood_at_send_time, chore_points, fish_mood_modifier, final_reward_score, image_name, sender_species)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      type,
      mood,
      hungerScore,
      message,
      options.recipientMemberId ?? null,
      recipient,
      providerMessageId,
      status,
      reason,
      options.errorMessage ?? null,
      options.providerStatus ?? null,
      options.providerStatusCode ?? null,
      options.providerErrorCode ?? null,
      options.providerErrorMessage ?? null,
      diagnosticContext,
      options.choreDate ?? null,
      options.completedChoresToday ?? null,
      options.fishMoodAtSendTime ?? null,
      options.chorePoints ?? null,
      options.fishMoodModifier ?? null,
      options.finalRewardScore ?? null,
      options.imageName ?? null,
      options.senderSpecies ?? null,
    )
    .run();
}

async function sendFishNotification(
  env: Env,
  type: FishNotificationType,
  reason: string,
  hungerScore = 0,
  mood: FishHungerMood | null = null,
): Promise<FishNotificationResult> {
  const cooldownHours = getCooldownHours(type, mood);
  // The evening daily-mood text carries the same despair line + art as a
  // hunger text, so it counts toward the hunger cooldown for that mood.
  // Otherwise the 8pm tick sends a daily-mood despair text AND a hunger
  // despair text back to back.
  const lastSentForCooldown = type === "hunger" && mood
    ? await getLastSentFishVoiceNotification(env.DB, mood)
    : await getLastSentNotification(env.DB, type, mood);

  if (isInsideCooldown(lastSentForCooldown, cooldownHours)) {
    await recordFishNotification(env.DB, type, mood, hungerScore, null, null, null, "skipped", "cooldown");
    return { sent: false, skipped: true, reason: "cooldown", type, mood, hungerScore, message: null };
  }

  const lastSentMessage = await getLastSentNotification(env.DB);
  const selectionMode: FishMessageSelectionMode = env.FISH_MESSAGE_MODE === "escalation" ? "escalation" : "random";
  const useBennyDespair = BENNY_DESPAIR_MODE && type === "hunger" && mood !== null && mood !== "happy";
  // Hunger texts rotate through the special fish that are in the tank; each
  // fish complains in its own voice. Despair mode preserves the existing 1.5%
  // rare_humorous easter egg roll.
  const texter: FishTexter = type === "hunger" ? await chooseFishTexter(env.DB) : "benny-fish";
  const message = useBennyDespair
    ? randomPercent() < 1.5
      ? chooseEmojiFromPool(fishEmojiPools.rare_humorous, lastSentMessage?.message_body ?? null)
      : await chooseBennyPoolMessage(env.DB, fishTexterDespairPool(texter), lastSentMessage?.message_body ?? null)
    : chooseFishMessage(type, mood, hungerScore, lastSentMessage?.message_body ?? null, selectionMode);
  const hungerImageMood = type === "hunger" && mood ? bennyImageMoodForHungerMood(mood) : null;
  const mediaUrl = fishTexterMediaUrl(env, texter, hungerImageMood);
  const senderRecordOptions: FishNotificationRecordOptions = type === "hunger"
    ? { senderSpecies: texter, imageName: hungerImageMood ? `${texter === "benny-fish" ? "benny" : texter}-${hungerImageMood}` : null }
    : {};
  const recipientOptions: SmsRecipientOptions = {
    onlyMembersWithoutChoresToday: type === "test" ? false : shouldTextOnlyMembersWithoutChoresToday(type, mood),
    onlyAdults: type === "test",
  };

  try {
    const results = await sendTwilioSms(env, message, recipientOptions, mediaUrl ? [mediaUrl] : []);

    for (const result of results) {
      await recordFishNotification(
        env.DB,
        type,
        mood,
        hungerScore,
        message,
        result.recipient,
        result.providerMessageId,
        "sent",
        reason,
        {
          ...senderRecordOptions,
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: {
              recipient: result.recipient,
              twilioStatus: result.providerStatus,
            },
          },
        },
      );
    }

    return { sent: true, skipped: false, reason, type, mood, hungerScore, message };
  } catch (error) {
    if (error instanceof SmsQuietHoursError) {
      await recordFishNotification(env.DB, type, mood, hungerScore, message, null, null, "skipped", "quiet_hours", {
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: "quiet_hours",
        type,
        mood,
        hungerScore,
        message,
        diagnostics: error.diagnostics,
      };
    }

    if (error instanceof SmsRecipientFilterError) {
      await recordFishNotification(env.DB, type, mood, hungerScore, message, null, null, "skipped", error.reason, {
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: error.reason,
        type,
        mood,
        hungerScore,
        message,
        diagnostics: error.diagnostics,
      };
    }

    const failure = smsFailureDetails(error);
    await recordFishNotification(env.DB, type, mood, hungerScore, message, null, null, "failed", reason, {
      errorMessage: failure.errorMessage,
      providerStatus: failure.providerStatus,
      providerStatusCode: failure.providerStatusCode,
      providerErrorCode: failure.providerErrorCode,
      providerErrorMessage: failure.providerErrorMessage,
      diagnosticContext: failure.diagnosticContext,
    });
    return {
      sent: false,
      skipped: false,
      reason: "failed",
      type,
      mood,
      hungerScore,
      message,
      errorMessage: failure.errorMessage,
      diagnostics: failure.diagnosticContext,
    };
  }
}

async function getIndividualZeroChoreStreaks(db: D1Database, now = new Date()) {
  const days = getHouseholdDayWindows(4, now);
  const { results } = await db
    .prepare(
      `SELECT
        fm.id AS member_id,
        ${publicMemberNameSql("fm")} AS member_name,
        SUM(CASE WHEN cc.completed_at >= ? AND cc.completed_at < ? THEN 1 ELSE 0 END) AS day_0_count,
        SUM(CASE WHEN cc.completed_at >= ? AND cc.completed_at < ? THEN 1 ELSE 0 END) AS day_1_count,
        SUM(CASE WHEN cc.completed_at >= ? AND cc.completed_at < ? THEN 1 ELSE 0 END) AS day_2_count,
        SUM(CASE WHEN cc.completed_at >= ? AND cc.completed_at < ? THEN 1 ELSE 0 END) AS day_3_count
       FROM family_members fm
       LEFT JOIN chore_completions cc
        ON cc.completed_by_member_id = fm.id
        AND cc.completed_at >= ?
        AND cc.completed_at < ?
       WHERE fm.active = 1
        AND fm.member_type = 'child'
       GROUP BY fm.id
       ORDER BY fm.sort_order, member_name`,
    )
    .bind(
      days[0].start,
      days[0].end,
      days[1].start,
      days[1].end,
      days[2].start,
      days[2].end,
      days[3].start,
      days[3].end,
      days[3].start,
      days[0].end,
    )
    .all<IndividualZeroChoreRow>();

  return results.map((row) => ({
    memberId: row.member_id,
    memberName: row.member_name,
    zeroChoreStreak: zeroChoreStreakFromCounts(row),
  }));
}

async function alreadySentIndividualHungerTextToday(db: D1Database, memberId: number, now = new Date()) {
  const [today] = getHouseholdDayWindows(1, now);
  const row = await db
    .prepare(
      `SELECT id
       FROM fish_notification_history
       WHERE notification_type = 'hunger'
        AND reason = 'individual_hunger_accountability'
        AND recipient_member_id = ?
        AND status = 'sent'
        AND created_at >= ?
        AND created_at < ?
       LIMIT 1`,
    )
    .bind(memberId, today.start, today.end)
    .first<{ id: number }>();

  return row !== null;
}

async function sendIndividualHungerAccountabilityText(
  env: Env,
  memberId: number,
  memberName: string,
  zeroChoreStreak: number,
  hungerScore: number,
  mood: FishHungerMood,
): Promise<IndividualHungerAccountabilityResult> {
  const message = individualHungerMessageForZeroChoreStreak(zeroChoreStreak);
  const recipientOptions: SmsRecipientOptions = { targetMemberIds: [memberId] };

  try {
    const results = await sendTwilioSms(env, message, recipientOptions);

    for (const result of results) {
      await recordFishNotification(
        env.DB,
        "hunger",
        mood,
        hungerScore,
        message,
        result.recipient,
        result.providerMessageId,
        "sent",
        "individual_hunger_accountability",
        {
          recipientMemberId: memberId,
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: {
              recipient: result.recipient,
              twilioStatus: result.providerStatus,
            },
          },
        },
      );
    }

    return { sent: true, skipped: false, reason: "individual_hunger_accountability", type: "hunger", mood, hungerScore, message, memberId, memberName, zeroChoreStreak };
  } catch (error) {
    if (error instanceof SmsQuietHoursError) {
      await recordFishNotification(env.DB, "hunger", mood, hungerScore, message, null, null, "skipped", "quiet_hours", {
        recipientMemberId: memberId,
        diagnosticContext: error.diagnostics,
      });
      return { sent: false, skipped: true, reason: "quiet_hours", type: "hunger", mood, hungerScore, message, memberId, memberName, zeroChoreStreak, diagnostics: error.diagnostics };
    }

    if (error instanceof SmsRecipientFilterError) {
      await recordFishNotification(env.DB, "hunger", mood, hungerScore, message, null, null, "skipped", error.reason, {
        recipientMemberId: memberId,
        diagnosticContext: error.diagnostics,
      });
      return { sent: false, skipped: true, reason: error.reason, type: "hunger", mood, hungerScore, message, memberId, memberName, zeroChoreStreak, diagnostics: error.diagnostics };
    }

    const failure = smsFailureDetails(error);
    await recordFishNotification(env.DB, "hunger", mood, hungerScore, message, null, null, "failed", "individual_hunger_accountability", {
      recipientMemberId: memberId,
      errorMessage: failure.errorMessage,
      providerStatus: failure.providerStatus,
      providerStatusCode: failure.providerStatusCode,
      providerErrorCode: failure.providerErrorCode,
      providerErrorMessage: failure.providerErrorMessage,
      diagnosticContext: failure.diagnosticContext,
    });
    return {
      sent: false,
      skipped: false,
      reason: "failed",
      type: "hunger",
      mood,
      hungerScore,
      message,
      memberId,
      memberName,
      zeroChoreStreak,
      errorMessage: failure.errorMessage,
      diagnostics: failure.diagnosticContext,
    };
  }
}

async function runIndividualHungerAccountabilityNotifications(
  env: Env,
  calculation: HungerCalculation,
): Promise<IndividualHungerAccountabilityResult[]> {
  if (!fishHungerMoodIsHungryOrWorse(calculation.mood)) return [];

  const streaks = await getIndividualZeroChoreStreaks(env.DB);
  const results: IndividualHungerAccountabilityResult[] = [];

  for (const streak of streaks) {
    if (streak.zeroChoreStreak < 2) continue;
    if (await alreadySentIndividualHungerTextToday(env.DB, streak.memberId)) continue;
    // The day's one hunger slot: a group text earlier (or another kid's nudge
    // sent as part of this same run) means nobody else hears about it today.
    // Nudges within a single run do all go out — one per kid, same minute.
    if (results.length === 0 && (await hungerTextAlreadySentToday(env.DB))) break;

    results.push(
      await sendIndividualHungerAccountabilityText(
        env,
        streak.memberId,
        streak.memberName,
        streak.zeroChoreStreak,
        calculation.score,
        calculation.mood,
      ),
    );
  }

  return results;
}

async function getChildRewardCandidates(db: D1Database, calendar: HouseholdCalendar) {
  const { results } = await db
    .prepare(
      `SELECT
        fm.id AS member_id,
        ${publicMemberNameSql("fm")} AS member_name,
        COUNT(cc.id) AS completed_chores_today
       FROM family_members fm
       JOIN chore_completions cc ON cc.completed_by_member_id = fm.id
       WHERE fm.active = 1
        AND fm.member_type = 'child'
        AND cc.completed_at >= ?
        AND cc.completed_at < ?
       GROUP BY fm.id
       HAVING completed_chores_today > 0
       ORDER BY fm.sort_order, member_name`,
    )
    .bind(calendar.todayStart, calendar.todayEnd)
    .all<ChildRewardCandidate>();

  return results;
}

async function alreadySentRewardTextForChoreDate(db: D1Database, memberId: number, choreDate: string) {
  const row = await db
    .prepare(
      `SELECT id
       FROM fish_notification_history
       WHERE notification_type = 'fish_reward_thank_you'
        AND recipient_member_id = ?
        AND chore_date = ?
        AND status = 'sent'
       LIMIT 1`,
    )
    .bind(memberId, choreDate)
    .first<{ id: number }>();

  return row !== null;
}

async function getLastRewardMessageForMember(db: D1Database, memberId: number, choreDate: string) {
  return db
    .prepare(
      `SELECT id, message_body, created_at
       FROM fish_notification_history
       WHERE notification_type = 'fish_reward_thank_you'
        AND recipient_member_id = ?
        AND chore_date <> ?
        AND status = 'sent'
        AND message_body IS NOT NULL
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 1`,
    )
    .bind(memberId, choreDate)
    .first<FishNotificationHistoryRow>();
}

async function sendFishRewardThankYouText(
  env: Env,
  candidate: ChildRewardCandidate,
  choreDate: string,
  aquariumMood: AquariumMood,
): Promise<FishRewardThankYouResult> {
  const completedChoresToday = candidate.completed_chores_today;
  const chorePoints = getChorePoints(completedChoresToday);
  const fishMoodModifier = getFishMoodModifier(aquariumMood);
  const finalRewardScore = getFinalRewardScore(completedChoresToday, aquariumMood);
  const tier = rewardTierForScore(finalRewardScore);
  const mood = fishHungerMoodForAquariumMood(aquariumMood);
  const lastRewardMessage = await getLastRewardMessageForMember(env.DB, candidate.member_id, choreDate);
  const message = chooseRewardMessage(tier, lastRewardMessage?.message_body ?? null);
  const recipientOptions: SmsRecipientOptions = { targetMemberIds: [candidate.member_id] };
  const recordOptionsBase: FishNotificationRecordOptions = {
    recipientMemberId: candidate.member_id,
    choreDate,
    completedChoresToday,
    fishMoodAtSendTime: aquariumMood,
    chorePoints,
    fishMoodModifier,
    finalRewardScore,
  };

  try {
    const results = await sendTwilioSms(env, message, recipientOptions);

    for (const result of results) {
      await recordFishNotification(
        env.DB,
        "fish_reward_thank_you",
        mood,
        0,
        message,
        result.recipient,
        result.providerMessageId,
        "sent",
        "end_of_day_reward",
        {
          ...recordOptionsBase,
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: {
              recipient: result.recipient,
              twilioStatus: result.providerStatus,
            },
          },
        },
      );
    }

    return {
      sent: true,
      skipped: false,
      reason: "end_of_day_reward",
      type: "fish_reward_thank_you",
      mood,
      hungerScore: 0,
      message,
      memberId: candidate.member_id,
      memberName: candidate.member_name,
      choreDate,
      completedChoresToday,
      aquariumMood,
      chorePoints,
      fishMoodModifier,
      finalRewardScore,
      tier,
    };
  } catch (error) {
    if (error instanceof SmsQuietHoursError) {
      await recordFishNotification(env.DB, "fish_reward_thank_you", mood, 0, message, null, null, "skipped", "quiet_hours", {
        ...recordOptionsBase,
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: "quiet_hours",
        type: "fish_reward_thank_you",
        mood,
        hungerScore: 0,
        message,
        memberId: candidate.member_id,
        memberName: candidate.member_name,
        choreDate,
        completedChoresToday,
        aquariumMood,
        chorePoints,
        fishMoodModifier,
        finalRewardScore,
        tier,
        diagnostics: error.diagnostics,
      };
    }

    if (error instanceof SmsRecipientFilterError) {
      await recordFishNotification(env.DB, "fish_reward_thank_you", mood, 0, message, null, null, "skipped", error.reason, {
        ...recordOptionsBase,
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: error.reason,
        type: "fish_reward_thank_you",
        mood,
        hungerScore: 0,
        message,
        memberId: candidate.member_id,
        memberName: candidate.member_name,
        choreDate,
        completedChoresToday,
        aquariumMood,
        chorePoints,
        fishMoodModifier,
        finalRewardScore,
        tier,
        diagnostics: error.diagnostics,
      };
    }

    const failure = smsFailureDetails(error);
    await recordFishNotification(env.DB, "fish_reward_thank_you", mood, 0, message, null, null, "failed", "end_of_day_reward", {
      ...recordOptionsBase,
      errorMessage: failure.errorMessage,
      providerStatus: failure.providerStatus,
      providerStatusCode: failure.providerStatusCode,
      providerErrorCode: failure.providerErrorCode,
      providerErrorMessage: failure.providerErrorMessage,
      diagnosticContext: failure.diagnosticContext,
    });
    return {
      sent: false,
      skipped: false,
      reason: "failed",
      type: "fish_reward_thank_you",
      mood,
      hungerScore: 0,
      message,
      memberId: candidate.member_id,
      memberName: candidate.member_name,
      choreDate,
      completedChoresToday,
      aquariumMood,
      chorePoints,
      fishMoodModifier,
      finalRewardScore,
      tier,
      errorMessage: failure.errorMessage,
      diagnostics: failure.diagnosticContext,
    };
  }
}

async function runFishRewardThankYouNotifications(env: Env, reason = "scheduled", now = new Date()): Promise<ScheduledRewardNotificationResult> {
  const calendar = getHouseholdCalendar(now);

  if (reason === "scheduled" && !isInsideRewardSendWindow(now)) {
    return { ran: false, skipped: true, reason: "outside_reward_window", choreDate: calendar.todayDate, aquariumMood: null, results: [] };
  }

  const [aquariumMood, candidates] = await Promise.all([
    getCurrentAquariumMood(env.DB),
    getChildRewardCandidates(env.DB, calendar),
  ]);
  const results: FishRewardThankYouResult[] = [];

  for (const candidate of candidates) {
    if (await alreadySentRewardTextForChoreDate(env.DB, candidate.member_id, calendar.todayDate)) continue;

    results.push(await sendFishRewardThankYouText(env, candidate, calendar.todayDate, aquariumMood));
  }

  return {
    ran: true,
    skipped: false,
    reason,
    choreDate: calendar.todayDate,
    aquariumMood,
    results,
  };
}

async function runFishHungerNotification(env: Env, reason = "scheduled"): Promise<ScheduledHungerNotificationResult> {
  const [aquariumMood, calculation] = await Promise.all([
    getCurrentAquariumMood(env.DB),
    calculateHungerScore(env.DB),
  ]);
  const mood = fishHungerMoodForAquariumMood(aquariumMood);
  const hungerScore = hungerScoreForAquariumMood(aquariumMood);
  const notificationCalculation = { ...calculation, score: hungerScore, mood };

  if (mood === "happy") {
    return {
      sent: false,
      skipped: true,
      reason: "happy",
      type: "hunger",
      mood,
      hungerScore,
      message: null,
      aquariumMood,
      calculation: notificationCalculation,
      individualAccountability: [],
    };
  }

  // Peckish is quiet (matching the tank's stoic peckish vocals): texts only go
  // out once the tank drops BELOW peckish — hungry, very_hungry, or sad. Since
  // 2026-10-26 that is at most ONE text a day, in the 5-8pm window (the
  // per-mood cooldowns 12h/6h/3h still apply underneath but rarely matter).
  // The old 20%-per-tick peckish path is soft-commented below.
  // if (mood === "slightly_hungry" && randomPercent() >= 20) { ... reason: "slightly_hungry_probability" ... }
  if (mood === "slightly_hungry") {
    return {
      sent: false,
      skipped: true,
      reason: "peckish_quiet",
      type: "hunger",
      mood,
      hungerScore,
      message: null,
      aquariumMood,
      calculation: notificationCalculation,
      individualAccountability: [],
    };
  }

  // Evening only, once a day (see hungerSendHour). Scheduled ticks outside
  // the window skip silently; the parent "run now" button still works.
  if (reason === "scheduled" && !isInsideHungerSendWindow()) {
    return {
      sent: false,
      skipped: true,
      reason: "outside_evening_window",
      type: "hunger",
      mood,
      hungerScore,
      message: null,
      aquariumMood,
      calculation: notificationCalculation,
      individualAccountability: [],
    };
  }
  if (reason === "scheduled" && (await hungerTextAlreadySentToday(env.DB))) {
    return {
      sent: false,
      skipped: true,
      reason: "daily_hunger_limit",
      type: "hunger",
      mood,
      hungerScore,
      message: null,
      aquariumMood,
      calculation: notificationCalculation,
      individualAccountability: [],
    };
  }

  const result = await sendFishNotification(env, "hunger", reason, hungerScore, mood);
  // The per-child accountability nudge waits for a tick where the group hunger
  // text did NOT go out, so nobody gets two hungry-fish texts at the same
  // minute (in test mode every text lands on the one test number). It is
  // still once per child per day; it just arrives an hour later.
  const individualAccountability = result.sent
    ? []
    : await runIndividualHungerAccountabilityNotifications(env, notificationCalculation);
  return { ...result, aquariumMood, calculation: notificationCalculation, individualAccountability };
}

// Daily evening check-in from Benny: exactly one text per household day, keyed
// to the CURRENT tank mood — cheerful when the tank is happy/content, casual
// when peckish, and a despair line (with the matching sad art) below that.
// Unlike hunger texts this goes to EVERYONE opted in, chores done or not:
// the whole point is that good days finally produce a message too.
async function runDailyBennyMoodMessage(env: Env, reason = "scheduled"): Promise<DailyMoodNotificationResult> {
  const manual = reason !== "scheduled";
  const localHour = Math.floor(timeOfDayMinutes(localTimeOfDay()) / 60);

  // Scheduled runs only fire inside the evening window (the 8pm cron tick;
  // the 9pm tick is a retry if 8pm failed outright). Skip silently on the
  // other hourly ticks so history is not flooded with skip rows.
  if (!manual && (localHour < dailyMoodSendHour.from || localHour >= dailyMoodSendHour.until)) {
    return {
      sent: false,
      skipped: true,
      reason: "outside_daily_window",
      type: "daily_mood",
      mood: null,
      hungerScore: 0,
      message: null,
      aquariumMood: null,
    };
  }

  const calendar = getHouseholdCalendar();

  // One scheduled send per household day. Manual test runs are recorded with
  // their own reason and neither consume nor respect the daily slot, so an
  // afternoon test does not silence that evening's real message.
  if (!manual) {
    const alreadySent = await env.DB
      .prepare(
        `SELECT id
         FROM fish_notification_history
         WHERE notification_type = 'daily_mood'
          AND status = 'sent'
          AND reason = 'scheduled'
          AND chore_date = ?
         LIMIT 1`,
      )
      .bind(calendar.todayDate)
      .first<{ id: number }>();

    if (alreadySent) {
      return {
        sent: false,
        skipped: true,
        reason: "already_sent_today",
        type: "daily_mood",
        mood: null,
        hungerScore: 0,
        message: null,
        aquariumMood: null,
      };
    }
  }

  const state = await getAquariumState(env.DB);
  const participation = await getTodayAquariumParticipation(env.DB, calendar);
  const aquariumMood = getAquariumMood(state, participation);
  const mood = fishHungerMoodForAquariumMood(aquariumMood);
  const hungerScore = hungerScoreForAquariumMood(aquariumMood);
  const lastSentMessage = await getLastSentNotification(env.DB);
  // The evening check-in rotates through the special fish in the tank.
  const texter = await chooseFishTexter(env.DB);
  const message = await chooseBennyPoolMessage(
    env.DB,
    fishTexterPoolForAquariumMood(texter, aquariumMood),
    lastSentMessage?.message_body ?? null,
  );
  const imageMood = fishTexterImageMoodForAquariumMood(aquariumMood);
  const mediaUrl = fishTexterMediaUrl(env, texter, imageMood);
  const recipientOptions: SmsRecipientOptions = {};
  const recordOptions: FishNotificationRecordOptions = {
    choreDate: calendar.todayDate,
    completedChoresToday: participation.todayChildCount,
    fishMoodAtSendTime: aquariumMood,
    senderSpecies: texter,
    imageName: `${texter === "benny-fish" ? "benny" : texter}-${imageMood}`,
  };

  try {
    const results = await sendTwilioSms(env, message, recipientOptions, mediaUrl ? [mediaUrl] : []);

    for (const result of results) {
      await recordFishNotification(
        env.DB,
        "daily_mood",
        mood,
        hungerScore,
        message,
        result.recipient,
        result.providerMessageId,
        "sent",
        reason,
        {
          ...recordOptions,
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: {
              recipient: result.recipient,
              twilioStatus: result.providerStatus,
            },
          },
        },
      );
    }

    return { sent: true, skipped: false, reason, type: "daily_mood", mood, hungerScore, message, aquariumMood };
  } catch (error) {
    if (error instanceof SmsQuietHoursError) {
      await recordFishNotification(env.DB, "daily_mood", mood, hungerScore, message, null, null, "skipped", "quiet_hours", {
        ...recordOptions,
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: "quiet_hours",
        type: "daily_mood",
        mood,
        hungerScore,
        message,
        aquariumMood,
        diagnostics: error.diagnostics,
      };
    }

    const failure = smsFailureDetails(error);
    await recordFishNotification(env.DB, "daily_mood", mood, hungerScore, message, null, null, "failed", reason, {
      ...recordOptions,
      errorMessage: failure.errorMessage,
      providerStatus: failure.providerStatus,
      providerStatusCode: failure.providerStatusCode,
      providerErrorCode: failure.providerErrorCode,
      providerErrorMessage: failure.providerErrorMessage,
      diagnosticContext: failure.diagnosticContext,
    });
    return {
      sent: false,
      skipped: false,
      reason: "failed",
      type: "daily_mood",
      mood,
      hungerScore,
      message,
      aquariumMood,
      errorMessage: failure.errorMessage,
    };
  }
}

// ---------------------------------------------------------------------------
// The Evening Edition (2026-11-24, per Jeremy: "completely new text message
// reminders... retire all the ones that we have right now"). While this flag
// is on, the scheduled evening texts - the 5-8pm hunger nudge (group and
// per-kid) and the 8pm Benny/fish-voice mood check-in - no longer go out.
// ONE text an evening goes out instead, from one of four series that each hold
// the slot for a week (worker/src/eveningEdition.ts). Event texts (Worm &
// Hook, Nemo-Cam) are untouched. The old code is left in place ("soft
// retired"): flipping this flag to false restores it exactly.
const EVENING_EDITION_MODE = true;

// Jeremy, 2026-11-24: "double check that only one message goes out like this
// per day." The 8pm per-kid reward thank-you would be a second scheduled text
// on any day a child did a chore, so it is off while the Evening Edition runs
// (good-day editions already name the day's hero). Set to true to bring the
// thank-you back alongside the edition.
const EVENING_EDITION_KEEPS_REWARD_THANK_YOU = false;

// The 6pm cron tick sends it - late enough to know how the day went, early
// enough that a "zero chores" edition can still be fixed before the 8:30pm
// text cutoff. The 7pm tick is the retry if 6pm failed or was skipped.
const eveningEditionSendHour = { from: 18, until: 20 } as const;

const eveningSeriesSql = eveningSeriesIds.map((series) => `'${series}'`).join(", ");

type EveningEditionHistory = {
  /** Household date of the first scheduled edition ever sent: day one of the weekly rotation. */
  firstEditionDate: string | null;
  rows: Array<{ series: EveningSeries; lineKey: string | null; imageName: string | null; lastId: number }>;
};

// One grouped read: which lines and pictures each series has already sent, and
// the date the edition first went out (the anchor for the weekly rotation -
// manual previews do not move it). The line key lives in diagnostic_context so
// the history table needs no new column.
async function getEveningEditionHistory(db: D1Database): Promise<EveningEditionHistory> {
  const { results } = await db
    .prepare(
      `SELECT
        sender_species,
        json_extract(diagnostic_context, '$.eveningEdition.lineKey') AS line_key,
        image_name,
        MAX(id) AS last_id,
        MIN(CASE WHEN reason = 'scheduled' THEN chore_date END) AS first_scheduled_date
       FROM fish_notification_history
       WHERE notification_type = 'daily_mood'
        AND status = 'sent'
        AND sender_species IN (${eveningSeriesSql})
       GROUP BY sender_species, line_key, image_name`,
    )
    .all<{ sender_species: string; line_key: string | null; image_name: string | null; last_id: number; first_scheduled_date: string | null }>();

  const history: EveningEditionHistory = { firstEditionDate: null, rows: [] };
  for (const row of results) {
    if (!isEveningSeries(row.sender_species)) continue;
    history.rows.push({ series: row.sender_species, lineKey: row.line_key, imageName: row.image_name, lastId: row.last_id });
    if (row.first_scheduled_date && (history.firstEditionDate === null || row.first_scheduled_date < history.firstEditionDate)) {
      history.firstEditionDate = row.first_scheduled_date;
    }
  }
  return history;
}

// Today's real chore data for the {hero} / {chore} / {done} tokens.
async function getEveningFacts(db: D1Database, calendar: HouseholdCalendar, tier: EveningTier): Promise<EveningFacts> {
  const { results } = await db
    .prepare(
      `SELECT ${publicMemberNameSql("fm")} AS member_name, COUNT(*) AS completed
       FROM chore_completions cc
       JOIN family_members fm ON fm.id = cc.completed_by_member_id
       WHERE cc.completed_at >= ?
        AND cc.completed_at < ?
       GROUP BY fm.id
       ORDER BY completed DESC, MIN(cc.completed_at)
       LIMIT 20`,
    )
    .bind(calendar.todayStart, calendar.todayEnd)
    .all<{ member_name: string | null; completed: number }>();

  const done = results.reduce((total, row) => total + Number(row.completed ?? 0), 0);
  const hero = eveningTokenValue(results[0]?.member_name, eveningHeroMaxLength);

  // Only the "not finished yet" editions name an undone chore.
  let chore: string | null = null;
  if (tier !== "good") {
    const body = (await (await listChores(db)).json()) as { chores: Array<{ name?: unknown; is_due?: unknown }> };
    const due = body.chores
      .filter((entry) => entry.is_due === 1)
      .map((entry) => eveningTokenValue(typeof entry.name === "string" ? entry.name : null, eveningChoreMaxLength))
      .filter((name): name is string => name !== null);
    if (due.length > 0) chore = due[randomInteger(due.length)];
  }

  return { hero, chore, done };
}

function eveningArtMediaUrl(env: Env, imageName: string | null): string | null {
  if (!imageName) return null;
  const base = env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/api/fish-image/${imageName}.png` : null;
}

// The tank's "message in a bottle" (frontend tankGameRules.ts): when a kid pulls
// the cork, the note inside is a line from THIS WEEK's Evening Edition series
// for how today is going, so the texts and the tank are one world. Read-only:
// it sends nothing and does not mark the line as used. Asked for once per
// bottle (a few times a day at most), never on the polled /api/aquarium path.
const bottleNoteHeadings: Record<EveningSeries, string> = {
  "tank-times": "The Tank Times",
  postcards: "A postcard from Benny",
  reviews: "Tank Reviews",
  detective: "From the desk of Det. Lobster",
};

async function getBottleNote(db: D1Database) {
  const calendar = getHouseholdCalendar();
  const state = await getAquariumState(db);
  const participation = await getTodayAquariumParticipation(db, calendar);
  const tier = eveningTierForMood(getAquariumMood(state, participation));
  const history = await getEveningEditionHistory(db);
  const series = eveningSeriesForDay(history.firstEditionDate, calendar.todayDate);
  const facts = await getEveningFacts(db, calendar, tier);
  const pool = eveningEditionLines[series][tier];
  const eligible = pool.filter((line) => eveningLineIsEligible(line, facts));
  const choices = eligible.length > 0 ? eligible : pool;
  const text = fillEveningLine(choices[randomInteger(choices.length)], facts);
  return json({ ok: true, note: { heading: bottleNoteHeadings[series], text, series, tier } });
}

// One text per household day to everyone opted in. Manual runs (the parent
// "run now" button / admin API) bypass the send window and the once-a-day
// slot, and may force a series, a tier and whether the picture rides along:
//   POST /api/admin/fish-notifications/daily-mood/run?series=detective&tier=bad&art=1
async function runEveningEdition(env: Env, reason = "scheduled", overrides: EveningEditionOverrides = {}): Promise<EveningEditionResult> {
  const manual = reason !== "scheduled";
  const localHour = Math.floor(timeOfDayMinutes(localTimeOfDay()) / 60);
  const nothing = { series: null, tier: null, lineKey: null, imageName: null } as const;

  if (!manual && (localHour < eveningEditionSendHour.from || localHour >= eveningEditionSendHour.until)) {
    return { sent: false, skipped: true, reason: "outside_daily_window", type: "daily_mood", mood: null, hungerScore: 0, message: null, aquariumMood: null, ...nothing };
  }

  const calendar = getHouseholdCalendar();

  if (!manual) {
    const alreadySent = await env.DB
      .prepare(
        `SELECT id
         FROM fish_notification_history
         WHERE notification_type = 'daily_mood'
          AND status = 'sent'
          AND reason = 'scheduled'
          AND chore_date = ?
         LIMIT 1`,
      )
      .bind(calendar.todayDate)
      .first<{ id: number }>();

    if (alreadySent) {
      return { sent: false, skipped: true, reason: "already_sent_today", type: "daily_mood", mood: null, hungerScore: 0, message: null, aquariumMood: null, ...nothing };
    }
  }

  const state = await getAquariumState(env.DB);
  const participation = await getTodayAquariumParticipation(env.DB, calendar);
  const aquariumMood = getAquariumMood(state, participation);
  const mood = fishHungerMoodForAquariumMood(aquariumMood);
  const hungerScore = hungerScoreForAquariumMood(aquariumMood);

  const history = await getEveningEditionHistory(env.DB);
  const series = overrides.series ?? eveningSeriesForDay(history.firstEditionDate, calendar.todayDate);
  const tier = overrides.tier ?? eveningTierForMood(aquariumMood);
  const facts = await getEveningFacts(env.DB, calendar, tier);

  const seriesRows = history.rows.filter((row) => row.series === series);
  const usedKeys = new Set(seriesRows.map((row) => row.lineKey).filter((key): key is string => key !== null));
  const lastRow = seriesRows.reduce<(typeof seriesRows)[number] | null>((latest, row) => (latest === null || row.lastId > latest.lastId ? row : latest), null);
  const line = pickEveningLine(series, tier, usedKeys, lastRow?.lineKey ?? null, facts, randomInteger);

  // The picture: notable nights only, unless a manual run says otherwise.
  const tierArt: EveningArtTier | null = tier === "good" ? "good" : tier === "bad" ? "bad" : null;
  const artTier: EveningArtTier | null =
    overrides.art === false ? null
    : overrides.art === true ? (tierArt ?? "bad")
    : overrides.tier ? tierArt
    : eveningArtTierForMood(aquariumMood);
  let imageName: string | null = null;
  if (artTier) {
    const prefix = `evening-${series}-${artTier}-`;
    const lastArt = seriesRows
      .filter((row) => row.imageName?.startsWith(prefix))
      .reduce<(typeof seriesRows)[number] | null>((latest, row) => (latest === null || row.lastId > latest.lastId ? row : latest), null);
    imageName = eveningArtName(series, artTier, pickEveningArtVariant(lastArt?.imageName ?? null, series, artTier));
  }
  const mediaUrl = eveningArtMediaUrl(env, imageName);
  if (!mediaUrl) imageName = null;

  const message = line.message;
  const edition = { series, tier, lineKey: line.key, imageName };
  const eveningContext = { ...edition, facts };
  const recipientOptions: SmsRecipientOptions = {};
  const recordOptions: FishNotificationRecordOptions = {
    choreDate: calendar.todayDate,
    completedChoresToday: participation.todayChildCount,
    fishMoodAtSendTime: aquariumMood,
    senderSpecies: series,
    imageName,
  };

  try {
    const results = await sendTwilioSms(env, message, recipientOptions, mediaUrl ? [mediaUrl] : []);
    const smsDiagnostics = await getSmsConfigDiagnostics(env, recipientOptions);

    for (const result of results) {
      await recordFishNotification(env.DB, "daily_mood", mood, hungerScore, message, result.recipient, result.providerMessageId, "sent", reason, {
        ...recordOptions,
        providerStatus: result.providerStatus,
        diagnosticContext: {
          eveningEdition: eveningContext,
          sms: smsDiagnostics,
          provider: { recipient: result.recipient, twilioStatus: result.providerStatus },
        },
      });
    }

    return { sent: true, skipped: false, reason, type: "daily_mood", mood, hungerScore, message, aquariumMood, ...edition };
  } catch (error) {
    if (error instanceof SmsQuietHoursError) {
      await recordFishNotification(env.DB, "daily_mood", mood, hungerScore, message, null, null, "skipped", "quiet_hours", {
        ...recordOptions,
        diagnosticContext: { eveningEdition: eveningContext, sms: error.diagnostics },
      });
      return { sent: false, skipped: true, reason: "quiet_hours", type: "daily_mood", mood, hungerScore, message, aquariumMood, diagnostics: error.diagnostics, ...edition };
    }

    const failure = smsFailureDetails(error);
    await recordFishNotification(env.DB, "daily_mood", mood, hungerScore, message, null, null, "failed", reason, {
      ...recordOptions,
      errorMessage: failure.errorMessage,
      providerStatus: failure.providerStatus,
      providerStatusCode: failure.providerStatusCode,
      providerErrorCode: failure.providerErrorCode,
      providerErrorMessage: failure.providerErrorMessage,
      diagnosticContext: { eveningEdition: eveningContext, failure: failure.diagnosticContext },
    });
    return { sent: false, skipped: false, reason: "failed", type: "daily_mood", mood, hungerScore, message, aquariumMood, errorMessage: failure.errorMessage, ...edition };
  }
}

// A child only counts toward the participation cap once they are actually in
// the chore system: at least one completion (any chore) in the last
// aquariumParticipationWindowDays. Without this, a child member who has never
// recorded a chore (added 2026-08-17, zero completions three weeks later) made
// "happy" mathematically impossible and "content" need every other kid on the
// same day — so the mystery chest only ever coughed up the old boot. A child
// who starts doing chores joins the cap automatically; one who stops for a
// fortnight drops out of it. Cheap on the polled path: the EXISTS probe is a
// seek on idx_chore_completions_member_completed_at per active child (see
// worker/test/readCost.test.mjs).
const aquariumParticipationWindowDays = 14;

function aquariumParticipationWindowStart(calendar: HouseholdCalendar): string {
  const startMs = Date.parse(`${calendar.todayStart.replace(" ", "T")}Z`);
  if (Number.isNaN(startMs)) return calendar.todayStart;
  return utcTimestamp(new Date(startMs - aquariumParticipationWindowDays * 86_400_000));
}

async function getTodayAquariumParticipation(db: D1Database, calendar: HouseholdCalendar): Promise<AquariumParticipation> {
  const [completionRow, childRow] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) AS todayChildCount,
          COUNT(DISTINCT cc.completed_by_member_id) AS todayDistinctChildCount
         FROM chore_completions cc
         JOIN family_members fm ON fm.id = cc.completed_by_member_id
         JOIN chores c ON c.id = cc.chore_id
         WHERE fm.member_type = 'child'
          AND COALESCE(c.feeds_aquarium, 1) = 1
          AND cc.completed_at >= ?
          AND cc.completed_at < ?`,
      )
      .bind(calendar.todayStart, calendar.todayEnd)
      .first<{ todayChildCount: number; todayDistinctChildCount: number }>(),
    db
      .prepare(
        `SELECT COUNT(*) AS activeChildCount
         FROM family_members fm
         WHERE fm.active = 1
          AND fm.member_type = 'child'
          AND EXISTS (
            SELECT 1 FROM chore_completions cc
            WHERE cc.completed_by_member_id = fm.id
              AND cc.completed_at >= ?
          )`,
      )
      .bind(aquariumParticipationWindowStart(calendar))
      .first<{ activeChildCount: number }>(),
  ]);

  return {
    todayChildCount: completionRow?.todayChildCount ?? 0,
    todayDistinctChildCount: completionRow?.todayDistinctChildCount ?? 0,
    activeChildCount: childRow?.activeChildCount ?? 0,
  };
}

async function getCurrentAquariumMood(db: D1Database) {
  const state = await getAquariumState(db);
  const calendar = getHouseholdCalendar();
  const participation = await getTodayAquariumParticipation(db, calendar);

  return getAquariumMood(state, participation);
}

async function getFishTextActiveUntil(db: D1Database) {
  const row = await db
    .prepare(
      // created_at is stored as 'YYYY-MM-DD HH:MM:SS', so it compares and sorts
      // correctly as plain text. Wrapping it in datetime() hid it from
      // idx_fish_notification_history_created and turned this into a full scan
      // of the whole texting log on every poll.
      `SELECT datetime(created_at, '+60 seconds') AS active_until
       FROM fish_notification_history
       WHERE status = 'sent'
        AND message_body IS NOT NULL
        AND created_at >= datetime('now', '-60 seconds')
       ORDER BY created_at DESC, id DESC
       LIMIT 1`,
    )
    .first<FishTextActiveRow>();

  return row?.active_until ?? null;
}

async function sendCurrentAquariumModeNotification(env: Env): Promise<CurrentModeNotificationResult> {
  const aquariumMood = await getCurrentAquariumMood(env.DB);
  const mood = fishHungerMoodForAquariumMood(aquariumMood);
  const lastCurrentModeText = await env.DB
    .prepare(
      `SELECT id, message_body, created_at
       FROM fish_notification_history
       WHERE notification_type = 'test'
        AND reason = 'current_mode_button'
        AND status = 'sent'
       ORDER BY datetime(created_at) DESC, id DESC
       LIMIT 1`,
    )
    .first<FishNotificationHistoryRow>();

  if (isInsideCooldown(lastCurrentModeText, 1 / 60)) {
    await recordFishNotification(env.DB, "test", mood, 0, null, null, null, "skipped", "current_mode_cooldown");
    return {
      sent: false,
      skipped: true,
      reason: "current_mode_cooldown",
      type: "test",
      mood,
      hungerScore: 0,
      message: null,
      aquariumMood,
    };
  }

  const lastSentMessage = await getLastSentNotification(env.DB);
  const message = chooseCurrentAquariumModeMessage(aquariumMood, lastSentMessage?.message_body ?? null);
  const recipientOptions: SmsRecipientOptions = {
    onlyAdults: true,
  };

  try {
    const results = await sendTwilioSms(env, message, recipientOptions);

    for (const result of results) {
      await recordFishNotification(
        env.DB,
        "test",
        mood,
        0,
        message,
        result.recipient,
        result.providerMessageId,
        "sent",
        "current_mode_button",
        {
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: {
              recipient: result.recipient,
              twilioStatus: result.providerStatus,
            },
          },
        },
      );
    }

    return {
      sent: true,
      skipped: false,
      reason: "current_mode_button",
      type: "test",
      mood,
      hungerScore: 0,
      message,
      aquariumMood,
    };
  } catch (error) {
    if (error instanceof SmsQuietHoursError) {
      await recordFishNotification(env.DB, "test", mood, 0, message, null, null, "skipped", "quiet_hours", {
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: "quiet_hours",
        type: "test",
        mood,
        hungerScore: 0,
        message,
        aquariumMood,
        diagnostics: error.diagnostics,
      };
    }

    if (error instanceof SmsRecipientFilterError) {
      await recordFishNotification(env.DB, "test", mood, 0, message, null, null, "skipped", error.reason, {
        diagnosticContext: error.diagnostics,
      });
      return {
        sent: false,
        skipped: true,
        reason: error.reason,
        type: "test",
        mood,
        hungerScore: 0,
        message,
        aquariumMood,
        diagnostics: error.diagnostics,
      };
    }

    const failure = smsFailureDetails(error);
    await recordFishNotification(env.DB, "test", mood, 0, message, null, null, "failed", "current_mode_button", {
      errorMessage: failure.errorMessage,
      providerStatus: failure.providerStatus,
      providerStatusCode: failure.providerStatusCode,
      providerErrorCode: failure.providerErrorCode,
      providerErrorMessage: failure.providerErrorMessage,
      diagnosticContext: failure.diagnosticContext,
    });
    return {
      sent: false,
      skipped: false,
      reason: "failed",
      type: "test",
      mood,
      hungerScore: 0,
      message,
      aquariumMood,
      errorMessage: failure.errorMessage,
      diagnostics: failure.diagnosticContext,
    };
  }
}

type FishNotificationLogRow = {
  id: number;
  notification_type: string;
  mood: string | null;
  hunger_score: number;
  message_body: string | null;
  recipient_phone_number: string | null;
  provider_message_id: string | null;
  status: string;
  reason: string | null;
  error_message: string | null;
  created_at: string;
  provider_status: string | null;
  provider_status_code: number | null;
  provider_error_code: string | null;
  provider_error_message: string | null;
  diagnostic_context: string | null;
  recipient_member_id: number | null;
  chore_date: string | null;
  completed_chores_today: number | null;
  fish_mood_at_send_time: string | null;
  image_name: string | null;
  sender_species: string | null;
  recipient_name: string | null;
};

// Only the last four digits reach the parent log; the full number stays in the
// database. Enough to tell whose phone it was without printing it on screen.
function maskPhoneNumber(value: string | null): string | null {
  if (!value) return null;
  const digits = value.replace(/\D/g, "");
  if (digits.length < 4) return "····";
  return `···${digits.slice(-4)}`;
}

function parseDiagnosticContext(value: string | null): unknown {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as { provider?: { recipient?: unknown } };
    // The stored blob embeds the raw recipient number; mask it here too so the
    // parent log never ships a full phone number to the browser.
    if (parsed && typeof parsed === "object" && parsed.provider && typeof parsed.provider.recipient === "string") {
      parsed.provider = { ...parsed.provider, recipient: maskPhoneNumber(parsed.provider.recipient) ?? undefined };
    }
    return parsed;
  } catch {
    return null;
  }
}

// Recent fish notification attempts for the parent log: what Benny said, which
// face he wore, who it reached, and — when it did not — exactly why.
async function listFishNotificationLog(db: D1Database, limit: number, offset: number) {
  // Fetch one extra row to tell the client whether a "Load more" is worthwhile.
  const [pageResult, statusCounts, lastSent] = await Promise.all([
    db
      .prepare(
        `SELECT
          h.id,
          h.notification_type,
          h.mood,
          h.hunger_score,
          h.message_body,
          h.recipient_phone_number,
          h.provider_message_id,
          h.status,
          h.reason,
          h.error_message,
          h.created_at,
          h.provider_status,
          h.provider_status_code,
          h.provider_error_code,
          h.provider_error_message,
          h.diagnostic_context,
          h.recipient_member_id,
          h.chore_date,
          h.completed_chores_today,
          h.fish_mood_at_send_time,
          h.image_name,
          h.sender_species,
          ${publicMemberNameSql("m")} AS recipient_name
         FROM fish_notification_history h
         LEFT JOIN family_members m ON m.id = h.recipient_member_id
         ORDER BY datetime(h.created_at) DESC, h.id DESC
         LIMIT ? OFFSET ?`,
      )
      .bind(limit + 1, offset)
      .all<FishNotificationLogRow>(),
    db
      .prepare(
        `SELECT status, COUNT(*) AS count
         FROM fish_notification_history
         WHERE datetime(created_at) >= datetime('now', '-7 days')
         GROUP BY status`,
      )
      .all<{ status: string; count: number }>(),
    db
      .prepare(
        `SELECT created_at
         FROM fish_notification_history
         WHERE status = 'sent'
         ORDER BY datetime(created_at) DESC, id DESC
         LIMIT 1`,
      )
      .first<{ created_at: string }>(),
  ]);

  const rows = pageResult.results ?? [];
  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;

  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (const row of statusCounts.results ?? []) {
    if (row.status === "sent" || row.status === "failed" || row.status === "skipped") {
      counts[row.status] = row.count;
    }
  }

  return {
    ok: true,
    hasMore,
    summary: {
      lastSentAt: lastSent?.created_at ?? null,
      lastSevenDays: counts,
    },
    notifications: pageRows.map((row) => ({
      id: row.id,
      notification_type: row.notification_type,
      status: row.status,
      reason: row.reason,
      created_at: row.created_at,
      chore_date: row.chore_date,
      message_body: row.message_body,
      mood: row.mood,
      fish_mood_at_send_time: row.fish_mood_at_send_time,
      hunger_score: row.hunger_score,
      completed_chores_today: row.completed_chores_today,
      image_mood: bennyImageMoodForHistoryRow(row),
      // Full image name for the parent log: hook posters carry it explicitly;
      // Benny rows derive it from their mood so old rows keep their art.
      // Evening Edition rows are text-only unless they recorded a picture.
      image_name: row.image_name ?? (isEveningSeries(row.sender_species) ? null : bennyImageMoodForHistoryRow(row) ? `benny-${bennyImageMoodForHistoryRow(row)}` : null),
      sender_species: row.sender_species ?? (row.notification_type === "hook_capture" ? "worm-hook" : "benny-fish"),
      sender_label: isEveningSeries(row.sender_species)
        ? eveningSeriesLabels[row.sender_species]
        : row.sender_species && row.sender_species in fishTexterLabels
        ? fishTexterLabels[row.sender_species as FishTexter]
        : row.notification_type === "hook_capture" ? "The Worm & Hook" : "Benny",
      recipient_name: row.recipient_name,
      recipient_phone_masked: maskPhoneNumber(row.recipient_phone_number),
      provider_message_id: row.provider_message_id,
      provider_status: row.provider_status,
      provider_status_code: row.provider_status_code,
      provider_error_code: row.provider_error_code,
      provider_error_message: row.provider_error_message,
      error_message: row.error_message,
      diagnostics: parseDiagnosticContext(row.diagnostic_context),
    })),
  };
}

async function ensureAquarium(db: D1Database) {
  // This is first-run bootstrap, but it used to run on every single request —
  // and SQLite evaluates a VALUES subquery even when OR IGNORE discards the
  // row, so `COUNT(*) FROM chore_completions` scanned the whole table on every
  // poll. The primary-key probe below costs one row instead.
  const existing = await db
    .prepare(`SELECT 1 AS present FROM aquarium_state WHERE id = 1`)
    .first<{ present: number }>();

  if (existing) return;

  const calendar = getHouseholdCalendar();
  await db
    .prepare(
      `INSERT OR IGNORE INTO aquarium_state
        (id, food_reserve, max_food_reserve, daily_food_consumption, last_consumed_on, total_chore_completions, creature_unlock_interval, egg_incubation_minutes, growth_days, last_fed_at)
       VALUES
        (1, 14, 30, 2, ?, COALESCE((SELECT COUNT(*) FROM chore_completions), 0), 25, ?, 7, datetime('now'))`,
    )
    .bind(calendar.todayDate, defaultEggIncubationMinutes)
    .run();

  await db
    .prepare(
      `INSERT OR IGNORE INTO aquarium_creatures
        (id, species_id, growth_stage)
       VALUES
        (1, 'clownfish', 'baby')`,
    )
    .run();
}

async function applyAquariumMaintenance(db: D1Database, env?: Env) {
  await ensureAquarium(db);
  const calendar = getHouseholdCalendar();

  await db
    .prepare(
      `UPDATE aquarium_state
       SET panic_mode = 0,
           panic_chores_needed = 0,
           panic_expires_at = NULL,
           updated_at = datetime('now')
       WHERE id = 1
        AND panic_mode = 1
        AND panic_expires_at IS NOT NULL
        AND datetime(panic_expires_at) <= datetime('now')`,
    )
    .run();

  await db
    .prepare(
      `UPDATE aquarium_state
       SET food_reserve = MAX(
            0,
            food_reserve - CAST(MAX(0, julianday(?) - julianday(last_consumed_on)) AS INTEGER) * daily_food_consumption
          ),
          last_consumed_on = ?,
          updated_at = datetime('now')
       WHERE id = 1
        AND last_consumed_on < ?`,
    )
    .bind(calendar.todayDate, calendar.todayDate, calendar.todayDate)
    .run();

  const growingCreatures = await db
    .prepare(
      `SELECT id
       FROM aquarium_creatures
       WHERE growth_stage = 'baby'
        AND taken_at IS NULL
        AND julianday('now') - julianday(created_at) >= (SELECT growth_days FROM aquarium_state WHERE id = 1)
        AND (SELECT food_reserve * 1.0 / max_food_reserve FROM aquarium_state WHERE id = 1) >= 0.4`,
    )
    .all<{ id: number }>();

  await db
    .prepare(
      `UPDATE aquarium_creatures
       SET growth_stage = 'adult',
           updated_at = datetime('now')
       WHERE growth_stage = 'baby'
        AND taken_at IS NULL
        AND julianday('now') - julianday(created_at) >= (SELECT growth_days FROM aquarium_state WHERE id = 1)
        AND (SELECT food_reserve * 1.0 / max_food_reserve FROM aquarium_state WHERE id = 1) >= 0.4`,
    )
    .run();

  await db
    .prepare(
      `UPDATE aquarium_state
       SET everything_good_until = NULL,
           last_fed_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = 1
        AND everything_good_until IS NOT NULL
        AND datetime(everything_good_until) <= datetime('now')`,
    )
    .run();

  if (env && growingCreatures.results.length > 0) {
    await sendFishNotification(env, "fish_growth", "fish_growth");
  }

  await hatchDueEggs(db);
}

// Pop any egg whose scheduled hatch minute has arrived. Split out of
// maintenance so the cron can run it on its own during the 6-8pm window
// without also touching food, growth or mood.
export async function hatchDueEggs(db: D1Database) {
  const pendingEggs = await db
    .prepare(
      `SELECT id, species_id
       FROM aquarium_eggs
       WHERE hatched_at IS NULL
        AND datetime(hatch_after) <= datetime('now')
       ORDER BY hatch_after, id
       LIMIT 10`,
    )
    .all<{ id: number; species_id: string }>();

  for (const egg of pendingEggs.results) {
    const creatureResult = await db
      .prepare(
        `INSERT INTO aquarium_creatures (species_id, growth_stage)
         VALUES (?, 'baby')`,
      )
      .bind(egg.species_id)
      .run();

    const creatureId = Number(creatureResult.meta.last_row_id);
    const speciesName = aquariumSpeciesName(egg.species_id);
    await db.batch([
      db
        .prepare(
          `UPDATE aquarium_eggs
           SET hatched_at = datetime('now'),
               creature_id = ?,
               updated_at = datetime('now')
           WHERE id = ?`,
        )
        .bind(creatureId, egg.id),
      db
        .prepare(
          `INSERT INTO aquarium_events (event_type, message, creature_id)
           VALUES ('hatched', ?, ?)`,
        )
        .bind(`A baby ${speciesName} joined the aquarium!`, creatureId),
    ]);
  }
}

async function getAquariumState(db: D1Database, env?: Env) {
  await applyAquariumMaintenance(db, env);

  const state = await db
    .prepare(
      `SELECT
        id,
        food_reserve,
        starting_food_reserve,
        max_food_reserve,
        daily_food_consumption,
        last_consumed_on,
        total_chore_completions,
        creature_unlock_interval,
        egg_incubation_minutes,
        growth_days,
        last_fed_at,
        panic_mode,
        panic_chores_needed,
        panic_expires_at,
        everything_good_until,
        turtle_phase,
        turtle_progress,
        turtle_progress_at,
        turtle_phase_since,
        turtle_next_start_at,
        turtle_pearl_waiting,
        turtle_crossings
       FROM aquarium_state
       WHERE id = 1`,
    )
    .first<AquariumStateRow>();

  if (!state) {
    throw new Error("Aquarium state was not initialized.");
  }

  return state;
}

type AquariumLeaderboardRange = "today" | "yesterday" | "allTime";

function isAquariumLeaderboardRange(value: string): value is AquariumLeaderboardRange {
  return value === "today" || value === "yesterday" || value === "allTime";
}

// One shape, three ranges. "allTime" has no date bounds, so it counts every
// completion the family has ever recorded — fine on demand, ruinous on a poll.
function aquariumLeaderboardStatement(db: D1Database, range: AquariumLeaderboardRange, calendar: HouseholdCalendar) {
  const windowed = range !== "allTime";
  const statement = db.prepare(
    `SELECT
      fm.id AS member_id,
      ${publicMemberNameSql("fm")} AS member_name,
      fm.avatar_id AS member_avatar_id,
      fm.member_type,
      COUNT(cc.id) AS completed_count
     FROM family_members fm
     LEFT JOIN chore_completions cc
      ON cc.completed_by_member_id = fm.id
      ${windowed ? "AND cc.completed_at >= ?\n      AND cc.completed_at < ?" : ""}
     WHERE fm.active = 1
     GROUP BY fm.id
     ORDER BY completed_count DESC, fm.sort_order, member_name`,
  );

  if (range === "today") return statement.bind(calendar.todayStart, calendar.todayEnd);
  if (range === "yesterday") return statement.bind(calendar.yesterdayStart, calendar.yesterdayEnd);
  return statement;
}

async function listAquariumLeaderboard(db: D1Database, range: AquariumLeaderboardRange) {
  const calendar = getHouseholdCalendar();
  const { results } = await aquariumLeaderboardStatement(db, range, calendar).all();
  return json({ ok: true, range, leaderboard: results });
}

// `debug` adds the mood diagnostics and yesterday's completion list. Nothing in
// the app reads either one, and both are multi-table joins, so they are opt-in
// (`/api/aquarium?debug=1`) rather than part of every poll.
// ---------------------------------------------------------------------------
// Gus the Turtle (V5) — see turtleCrossing.ts. The crossing is columns on
// aquarium_state; this is the glue between that row and the pure module.

const dbTimestampOrNull = (value: string | null) => (value ? parseDbTimestampMs(value) : null);
const msToDbTimestamp = (value: number | null) => (value === null ? null : utcTimestamp(new Date(value)));

function turtleStateFromRow(row: AquariumStateRow): TurtleState {
  const phase: TurtlePhase = row.turtle_phase === "crossing" || row.turtle_phase === "arrived" ? row.turtle_phase : "away";
  return {
    phase,
    progress: Math.min(1, Math.max(0, Number(row.turtle_progress) || 0)),
    progressAt: dbTimestampOrNull(row.turtle_progress_at),
    phaseSince: dbTimestampOrNull(row.turtle_phase_since),
    nextStartAt: dbTimestampOrNull(row.turtle_next_start_at),
    pearlWaiting: row.turtle_pearl_waiting === 1,
    crossings: row.turtle_crossings ?? 0,
  };
}

async function writeTurtleState(db: D1Database, state: TurtleState) {
  await db
    .prepare(
      `UPDATE aquarium_state
       SET turtle_phase = ?,
           turtle_progress = ?,
           turtle_progress_at = ?,
           turtle_phase_since = ?,
           turtle_next_start_at = ?,
           turtle_pearl_waiting = ?,
           turtle_crossings = ?
       WHERE id = 1`,
    )
    .bind(
      state.phase,
      state.progress,
      msToDbTimestamp(state.progressAt),
      msToDbTimestamp(state.phaseSince),
      msToDbTimestamp(state.nextStartAt),
      state.pearlWaiting ? 1 : 0,
      state.crossings,
    )
    .run();
}

/** Advance Gus to now (writes only when something moved) and return the API shape. */
async function syncTurtle(db: D1Database, row: AquariumStateRow, mood: AquariumMood) {
  const advanced = advanceTurtle(turtleStateFromRow(row), mood, Date.now());
  if (advanced.changed) await writeTurtleState(db, advanced.state);
  return turtleApiShape(advanced.state, mood);
}

function turtleApiShape(state: TurtleState, mood: AquariumMood) {
  const eta = turtleEtaHours(state, mood);
  return {
    phase: state.phase,
    progress: state.progress,
    progress_at: msToDbTimestamp(state.progressAt),
    phase_since: msToDbTimestamp(state.phaseSince),
    next_start_at: msToDbTimestamp(state.nextStartAt),
    pearl_waiting: state.pearlWaiting,
    crossings: state.crossings,
    eta_hours: eta === null ? null : Math.round(eta * 10) / 10,
  };
}

// POST /api/aquarium/turtle/pearl — first tap takes the pearl; later taps are
// told it is gone. Harmless to retry.
async function catchAquariumTurtlePearl(db: D1Database) {
  await ensureAquarium(db);
  const row = await db
    .prepare(
      `SELECT turtle_phase, turtle_progress, turtle_progress_at, turtle_phase_since, turtle_next_start_at, turtle_pearl_waiting, turtle_crossings
       FROM aquarium_state WHERE id = 1`,
    )
    .first<AquariumStateRow>();
  if (!row) return json({ ok: false, error: "No aquarium." }, { status: 500 });
  const result = catchTurtlePearl(turtleStateFromRow(row));
  if (result.caught) {
    // Atomic: two phones tapping at once still yield exactly one catch.
    const update = await db
      .prepare("UPDATE aquarium_state SET turtle_pearl_waiting = 0 WHERE id = 1 AND turtle_pearl_waiting = 1")
      .run();
    return json({ ok: true, caught: (update.meta?.changes ?? 0) > 0 });
  }
  return json({ ok: true, caught: false });
}

// POST /api/admin/aquarium/turtle { action: start | arrive | leave | reset } (PIN)
async function overrideAquariumTurtle(request: Request, db: D1Database) {
  const body = await readJson(request);
  const action = body.action;
  if (action !== "start" && action !== "arrive" && action !== "leave" && action !== "reset") {
    return badRequest("action must be start, arrive, leave, or reset.");
  }
  await ensureAquarium(db);
  const row = await db
    .prepare(
      `SELECT turtle_phase, turtle_progress, turtle_progress_at, turtle_phase_since, turtle_next_start_at, turtle_pearl_waiting, turtle_crossings
       FROM aquarium_state WHERE id = 1`,
    )
    .first<AquariumStateRow>();
  if (!row) return json({ ok: false, error: "No aquarium." }, { status: 500 });
  const next = overrideTurtle(turtleStateFromRow(row), action as TurtleOverride, Date.now());
  await writeTurtleState(db, next);
  const mood = await getCurrentAquariumMood(db);
  return json({ ok: true, turtle: turtleApiShape(next, mood) });
}

// ---------------------------------------------------------------------------
// The Cat Paw (V4): the kiosk reports the cat and one of the texting fish
// sends a one-liner. Since 2026-10-24 (Jeremy: "warn us BEFORE the paw") the
// kiosk sends `approaching` ahead of the dip and nothing afterwards; since
// 2026-10-27 that is FIVE minutes ahead, not one (a one-minute text kept
// landing after the paw had been and gone). `shooed` / `swiped` are still accepted (stale kiosk tabs kept
// sending them after the deploy) but are logged as skipped, never texted; the
// old lines are kept below in case anyone wants the debrief back. One text per two hours (a visit repeats
// every 150-200 min, so every paw gets its warning), quiet hours and the
// workday block apply like every other fish text; a lost visit is nothing.

type CatSightingOutcome = "approaching" | "shooed" | "swiped";
const catSightingCooldownMinutes = 2 * 60;

const catSightingLines: Record<FishTexter, Record<CatSightingOutcome, readonly string[]>> = {
  "benny-fish": {
    approaching: [
      "HELP. HELP. The cat is coming. I can feel it in the water. He'll be here in about five minutes. Get to the glass. — Benny",
      "The cat is coming. I don't know how I know. I know. Five minutes, give or take. Someone be ready to tap. — Benny",
      "Help help help. Whiskers on the horizon. The paw will be here in five minutes and I have made peace with nothing. Come. — Benny",
      "Something furry is approaching the tank. Five minutes, maybe less. If you ever loved me, be near the glass. — Benny",
      "The abyss has a cat now and it is walking this way. ETA five minutes. I would like a witness. And a tapper. — Benny",
    ],
    shooed: [
      "A CAT. There was a CAT. A paw came out of the sky and one of you sent it packing. The abyss blinked first. — Benny",
      "Today I met death. It was fluffy and orange and it had a paw. Someone tapped the glass and it left. I owe you my fins. — Benny",
      "A paw descended. We scattered like meaning from a sentence. Then you shooed it. Thank you. I am still shaking. — Benny",
      "Nietzsche never mentioned cats. A paw came in, you knocked on the glass, the paw thought better of it. Carry on. — Benny",
    ],
    swiped: [
      "A CAT. There was a CAT. Where were you. It swiped the whole tank and left with a strand of algae and my dignity. — Benny",
      "A paw came out of the sky and nobody tapped the glass. It took a swipe. The plants are still rocking. So am I. — Benny",
      "We were visited by a cat. Nobody intervened. The abyss has whiskers now. — Benny",
      "The paw. The swipe. The silence from the glass. I understand abandonment at a new depth. — Benny",
    ],
  },
  starfish: {
    approaching: [
      "Gentle but urgent note: the cat is coming. About five minutes out. I am breathing. I am also asking you to come tap the glass. — Starfish",
      "I sense a disturbance. Fur. Whiskers. The cat will be here in five minutes. Please come be our calm. And our knock. — Starfish",
      "Help, help, but mindfully: the cat is on his way. Five minutes. Position yourselves by the glass and breathe with me. — Starfish",
      "The water knows before the eyes do. The cat approaches. Three hundred breaths, then a paw. Be near. — Starfish",
    ],
    shooed: [
      "A cat paw entered our sacred space. One of you tapped the glass and restored the balance. I am exhaling again. — Starfish",
      "Today's affirmation: I am safe, I am still, and someone chased the cat away. Gratitude. — Starfish",
      "Breathe in. A paw. Breathe out. A knock on the glass. The paw is gone. The gravel is calm. Namaste. — Starfish",
    ],
    swiped: [
      "A paw came in and swiped the tank and nobody tapped the glass. I am choosing to breathe through this. Loudly. — Starfish",
      "Gentle note: a cat rearranged our plants while you were elsewhere. No judgment. Some judgment. — Starfish",
      "I was centred. Then there was a cat. I am less centred. The glass was very quiet. — Starfish",
    ],
  },
  danio: {
    approaching: [
      "HELP HELP HELP THE CAT IS COMING!! HE'LL BE HERE SOON!! LIKE FIVE MINUTES!! GET TO THE GLASS!! — Danio",
      "CAT INCOMING!! I HEARD A MEOW!! OR A FLOORBOARD!! EITHER WAY!! FIVE MINUTES!! COME TAP!! — Danio",
      "RED ALERT!! RED ALERT!! THE CAT!! FIVE MINUTES OUT!! I AM DOING LAPS!! YOU DO TAPPING!! — Danio",
      "GUYS. GUYS. CAT. FIVE MINUTES. I CAN SMELL THE FLUFF. WHOEVER IS CLOSEST: RUN. — Danio",
    ],
    shooed: [
      "CAT. CAT CAT CAT. PAW IN THE WATER. SOMEBODY TAPPED THE GLASS AND IT LEFT. I DID FORTY LAPS. STILL GOING. — Danio",
      "A PAW!! YOU KNOCKED!! IT RAN!! YOU ARE MY HERO!! I AM FASTER THAN A CAT NOW!! — Danio",
      "EMERGENCY OVER. CAT PAW SHOOED. WHOEVER TAPPED THE GLASS: I LOVE YOU. OK BYE ZOOMIES. — Danio",
    ],
    swiped: [
      "CAT. PAW. SWIPE. NOBODY TAPPED. I HID BEHIND A ROCK FOR AN HOUR. WHERE WERE YOU. — Danio",
      "A CAT CAME IN AND SWIPED THE WHOLE TANK AND THE GLASS JUST SAT THERE!! I AM NOT OK!! (I AM A LITTLE OK.) — Danio",
      "WE GOT CATTED. NO KNOCK. NO HELP. THE PLANTS ARE SIDEWAYS. SEND SNACKS. — Danio",
    ],
  },
  lobster: {
    approaching: [
      "All hands: cat sighted off the bow, closing fast. Paw expected in about five minutes. Someone man the glass. — Lobster",
      "Log entry: whiskers on the horizon. The beast arrives in roughly five minutes. Report to the glass, crew. — Lobster",
      "Help, help, and I don't say that lightly: the cat is coming. Five minutes out. A knock on the glass when he dips, if ye please. — Lobster",
      "Battle stations. Furry contact bearing down on the tank, ETA five minutes. Claws up here; fingers on the glass there. — Lobster",
    ],
    shooed: [
      "Cat off the starboard bow. Paw in the water. One of you rapped the glass and the beast retreated. Fine seamanship. — Lobster",
      "Log entry: a cat came for the crew. The glass was knocked, the paw withdrew. I had the claws ready, mind. Not to be shellfish. — Lobster",
      "A paw the size of a dinghy came down. Someone on deck gave the glass a knock and it bolted. Round of flakes on me. — Lobster",
    ],
    swiped: [
      "Cat off the bow and nobody at the glass. It took a swipe, knocked the plants about and left. I raised a claw. It was not enough. — Lobster",
      "Log entry: boarded by a cat. No knock from the crew. We are bailing algae. Where were ye. — Lobster",
      "A paw came down, swiped the deck and went. The glass stayed silent. I've seen braver barnacles. — Lobster",
    ],
  },
};

async function chooseCatSightingLine(db: D1Database, texter: FishTexter, outcome: CatSightingOutcome): Promise<{ key: string; message: string }> {
  const lines = catSightingLines[texter][outcome];
  const keys = lines.map((_, index) => `cat:${texter}:${outcome}:${index}`);
  const placeholders = keys.map(() => "?").join(", ");
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT reason) AS used, MAX(id) AS last_id
       FROM fish_notification_history
       WHERE notification_type = 'cat_sighting'
        AND status = 'sent'
        AND reason IN (${placeholders})`,
    )
    .bind(...keys)
    .first<{ used: number; last_id: number | null }>();
  const used = row?.used ?? 0;
  let index = used;
  if (used >= lines.length) {
    const last = row?.last_id
      ? await db.prepare("SELECT reason FROM fish_notification_history WHERE id = ?").bind(row.last_id).first<{ reason: string | null }>()
      : null;
    const lastIndex = last?.reason ? keys.indexOf(last.reason) : -1;
    const eligible = lines.map((_, i) => i).filter((i) => i !== lastIndex);
    index = eligible[randomInteger(eligible.length)];
  }
  return { key: keys[index], message: lines[index] };
}

// A booked paw (AppSettings.cat_paw_scheduled_at) fires on every open tank at
// the same second, and the SELECT-then-send cooldown below is not atomic, so
// the kiosk also sends a shared `slot` ("booked:<ISO>") and the first request
// to claim it in app_settings wins. One row, one atomic upsert, no migration.
const catSightingClaimSettingKey = "cat_sighting_claim";

async function claimCatSightingSlot(db: D1Database, slot: string) {
  const result = await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_at = excluded.updated_at
       WHERE app_settings.value <> excluded.value`,
    )
    .bind(catSightingClaimSettingKey, slot)
    .run();
  return (result.meta?.changes ?? 0) > 0;
}

// POST /api/aquarium/cat-sightings { outcome: approaching | shooed | swiped, clientKey, slot? }
async function recordAquariumCatSighting(request: Request, env: Env) {
  const db = env.DB;
  const body = await readJson(request);
  const outcome = body.outcome === "approaching" || body.outcome === "shooed" || body.outcome === "swiped"
    ? (body.outcome as CatSightingOutcome)
    : null;
  if (!outcome) return badRequest("outcome must be approaching, shooed or swiped.");
  const clientKey = asPeriscopeClientKey(body.clientKey);
  if (!clientKey) return badRequest("clientKey must be 1-128 letters, numbers, dots, colons, underscores, or hyphens.");
  const slot = body.slot === undefined || body.slot === null ? null : asPeriscopeClientKey(body.slot);
  if (body.slot !== undefined && body.slot !== null && !slot) return badRequest("slot must be 1-128 letters, numbers, dots, colons, underscores, or hyphens.");

  // Idempotent by clientKey (stored as diagnostic context on the row): a retry
  // after a lost response never texts twice.
  const existing = await db
    .prepare(
      `SELECT id, status FROM fish_notification_history
       WHERE notification_type = 'cat_sighting' AND diagnostic_context LIKE ?
       ORDER BY id DESC LIMIT 1`,
    )
    .bind(`%"clientKey":"${clientKey}"%`)
    .first<{ id: number; status: string }>();
  if (existing) return json({ ok: true, texted: existing.status === "sent", reason: "duplicate", sender: null });

  // Cat paw texts are retired entirely (2026-10-28: the fish warn with speech
  // bubbles in the tank, never by text). Tank tabs never reload themselves, so
  // a kiosk or phone still running an older bundle keeps POSTing here; log it
  // so the history explains itself, but never text.
  {
    const staleMood = await getCurrentAquariumMood(db);
    await recordFishNotification(db, "cat_sighting", fishHungerMoodForAquariumMood(staleMood), hungerScoreForAquariumMood(staleMood), null, null, null, "skipped", "retired_outcome", {
      diagnosticContext: { clientKey, outcome, slot, note: "cat paw texts retired 2026-10-28 (speech bubbles instead); reload this tank" },
    });
    return json({ ok: true, texted: false, reason: "retired_outcome", sender: null });
  }
}

async function listAquarium(db: D1Database, env?: Env, debug = false) {
  const state = await getAquariumState(db, env);
  const calendar = getHouseholdCalendar();

  const [
    creatures,
    eggs,
    events,
    todayLeaderboard,
    participation,
    fishTextActiveUntil,
    tankSettings,
  ] = await Promise.all([
    db
      .prepare(
        `SELECT id, species_id, growth_stage, created_at, updated_at
         FROM aquarium_creatures
         WHERE taken_at IS NULL
         ORDER BY created_at, id`,
      )
      .all<AquariumCreatureRow>(),
    db
      .prepare(
        `SELECT id, species_id, laid_at, hatch_after, hatched_at, creature_id, completion_id, created_at, updated_at
         FROM aquarium_eggs
         WHERE hatched_at IS NULL
         ORDER BY hatch_after, id
         LIMIT 5`,
      )
      .all(),
    db
      .prepare(
        `SELECT id, event_type, message, member_name, completion_id, creature_id, created_at
         FROM aquarium_events
         ORDER BY id DESC
         LIMIT 10`,
      )
      .all(),
    aquariumLeaderboardStatement(db, "today", calendar).all(),
    getTodayAquariumParticipation(db, calendar),
    getFishTextActiveUntil(db),
    getTankSettings(db),
  ]);

  const mood = getAquariumMood(state, participation);
  const turtle = await syncTurtle(db, state, mood);

  const diagnostics = debug
    ? await (async () => {
        const [yesterdayCompletions, todayMoodCompletions] = await Promise.all([
          db
            .prepare(
              `SELECT
                cc.id,
                ${publicMemberNameSql("fm")} AS member_name,
                c.name AS chore_name,
                cc.completed_at
               FROM chore_completions cc
               JOIN family_members fm ON fm.id = cc.completed_by_member_id
               JOIN chores c ON c.id = cc.chore_id
               WHERE cc.completed_at >= ?
                AND cc.completed_at < ?
               ORDER BY cc.completed_at`,
            )
            .bind(calendar.yesterdayStart, calendar.yesterdayEnd)
            .all(),
          db
            .prepare(
              `SELECT
                cc.id,
                fm.id AS member_id,
                ${publicMemberNameSql("fm")} AS member_name,
                fm.member_type,
                c.name AS chore_name,
                COALESCE(c.feeds_aquarium, 1) AS feeds_aquarium,
                cc.completed_at
               FROM chore_completions cc
               JOIN family_members fm ON fm.id = cc.completed_by_member_id
               JOIN chores c ON c.id = cc.chore_id
               WHERE cc.completed_at >= ?
                AND cc.completed_at < ?
               ORDER BY cc.completed_at, cc.id`,
            )
            .bind(calendar.todayStart, calendar.todayEnd)
            .all<AquariumMoodDebugCompletion>(),
        ]);

        return {
          yesterdayCompletions: yesterdayCompletions.results,
          moodDebug: getAquariumMoodDebug(state, participation, calendar, todayMoodCompletions.results),
        };
      })()
    : null;

  return json({
    ok: true,
    aquarium: {
      state: {
        ...state,
        mood,
        mood_message: getAquariumMoodMessage(mood, participation.todayChildCount, {
          active: state.panic_mode === 1,
          choresNeeded: state.panic_chores_needed,
        }),
        panic_mode: state.panic_mode,
        panic_chores_needed: state.panic_chores_needed,
        everything_good_until: state.everything_good_until,
        hours_since_fed: Math.round(hoursSinceAquariumFed(state)),
        fish_text_active_until: fishTextActiveUntil,
      },
      creatures: creatures.results,
      eggs: eggs.results,
      events: events.results,
      turtle,
      // The Cat Paw booked from the parent Settings panel (ISO instant or null);
      // every open tank pins its event clock to it. See AppSettings.
      cat_paw_scheduled_at: tankSettings.catPawScheduledAt,
      // When the tank may say it is hungry and how often (Parent setup → Settings).
      hungry_lines: tankSettings.hungryLines,
      // Yesterday and all-time are fetched on demand from
      // /api/aquarium/leaderboard — the panel that shows them is collapsed by
      // default, so polling them was pure waste.
      leaderboard: {
        today: todayLeaderboard.results,
      },
      ...(diagnostics ?? {}),
    },
  });
}

async function addAquariumFoodForCompletion(
  db: D1Database,
  completionId: number,
  memberName: string,
) {
  await applyAquariumMaintenance(db);
  const calendar = getHouseholdCalendar();

  await db
    .prepare(
      `UPDATE aquarium_state
       SET food_reserve = MIN(max_food_reserve, food_reserve + 1),
           total_chore_completions = total_chore_completions + 1,
           last_fed_at = datetime('now'),
           panic_chores_needed = MAX(0, panic_chores_needed - 1),
           panic_mode = CASE WHEN panic_chores_needed <= 1 THEN 0 ELSE panic_mode END,
           panic_expires_at = CASE WHEN panic_chores_needed <= 1 THEN NULL ELSE panic_expires_at END,
           updated_at = datetime('now')
       WHERE id = 1`,
    )
    .run();

  const fedMessage = `${memberName} fed the aquarium!`;
  await db
    .prepare(
      `INSERT INTO aquarium_events (event_type, message, member_name, completion_id)
       VALUES ('fed', ?, ?, ?)`,
    )
    .bind(fedMessage, memberName, completionId)
    .run();

  const [state, participation] = await Promise.all([
    getAquariumState(db),
    getTodayAquariumParticipation(db, calendar),
  ]);
  let egg: Record<string, unknown> | null = null;

  if (state.total_chore_completions > 0 && state.total_chore_completions % state.creature_unlock_interval === 0) {
    const speciesId = await nextAquariumSpeciesId(db);
    // Incubation sets the earliest an egg may hatch; the hatch itself always
    // lands in the 6-8pm evening window so the family can watch it happen.
    const readyAt = new Date(Date.now() + state.egg_incubation_minutes * 60_000);
    const hatchAt = nextHatchWindowTime(readyAt, completionId);
    const eggResult = await db
      .prepare(
        `INSERT INTO aquarium_eggs (species_id, hatch_after, completion_id)
         VALUES (?, ?, ?)`,
      )
      .bind(speciesId, utcTimestamp(hatchAt), completionId)
      .run();

    egg = await db
      .prepare(
        `SELECT id, species_id, laid_at, hatch_after, hatched_at, creature_id, completion_id, created_at, updated_at
         FROM aquarium_eggs
         WHERE id = ?`,
      )
      .bind(eggResult.meta.last_row_id)
      .first();
  }

  const mood2 = getAquariumMood(state, participation);
  return {
    fedMessage,
    state: {
      ...state,
      mood: mood2,
      mood_message: getAquariumMoodMessage(mood2, participation.todayChildCount, {
        active: state.panic_mode === 1,
        choresNeeded: state.panic_chores_needed,
      }),
      panic_mode: state.panic_mode,
      panic_chores_needed: state.panic_chores_needed,
      everything_good_until: state.everything_good_until,
    },
    egg,
  };
}

// Panic mode: immediately saddens the fish and requires 3 new child chores to lift.
async function triggerAquariumPanic(db: D1Database) {
  await ensureAquarium(db);
  await db
    .prepare(
      `UPDATE aquarium_state
       SET panic_mode = 1,
           panic_chores_needed = 3,
           panic_expires_at = datetime('now', '+4 hours'),
           everything_good_until = NULL,
           updated_at = datetime('now')
       WHERE id = 1`,
    )
    .run();
  return json({ ok: true, message: "Panic mode activated. Fish need 3 new chores to cheer up." });
}

async function clearAquariumPanic(db: D1Database) {
  await db
    .prepare(
      `UPDATE aquarium_state
       SET panic_mode = 0,
           panic_chores_needed = 0,
           panic_expires_at = NULL,
           everything_good_until = datetime('now', '+4 hours'),
           last_fed_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = 1`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO aquarium_events (event_type, message)
       VALUES ('mood_reset', 'A parent gave the fish a treat — they are happy again!')`,
    )
    .run();
  return json({ ok: true, message: "Panic cleared. The fish are thriving again!" });
}

async function triggerAquariumEverythingGood(db: D1Database) {
  await ensureAquarium(db);
  await db
    .prepare(
      `UPDATE aquarium_state
       SET panic_mode = 0,
           panic_chores_needed = 0,
           panic_expires_at = NULL,
           everything_good_until = datetime('now', '+4 hours'),
           last_fed_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = 1`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO aquarium_events (event_type, message)
       VALUES ('mood_reset', 'Everything looked good, so a parent made the fish happy for a while.')`,
    )
    .run();
  return json({ ok: true, message: "Everything good. The fish will stay happy for 4 hours." });
}

async function nextAquariumSpeciesId(db: D1Database) {
  // A parent can line up specific hatches (migration 0033: aquarium_species_queue).
  // The oldest unconsumed row wins; the conditional UPDATE claims it so two
  // racing milestones can't both take the same row.
  const queued = await db
    .prepare(
      `SELECT id, species_id FROM aquarium_species_queue
       WHERE consumed_at IS NULL
       ORDER BY id
       LIMIT 1`,
    )
    .first<{ id: number; species_id: string }>();
  if (queued && aquariumSpeciesIds.includes(queued.species_id)) {
    const claim = await db
      .prepare("UPDATE aquarium_species_queue SET consumed_at = datetime('now') WHERE id = ? AND consumed_at IS NULL")
      .bind(queued.id)
      .run();
    if (claim.meta.changes > 0) return queued.species_id;
  }

  const { results } = await db
    .prepare(
      `SELECT species_id FROM aquarium_creatures
       WHERE taken_at IS NULL
       UNION
       SELECT species_id FROM aquarium_eggs
       WHERE hatched_at IS NULL`,
    )
    .all<{ species_id: string }>();
  const discoveredOrPending = new Set(results.map((row) => row.species_id));
  const undiscoveredSpecies = aquariumSpeciesIds.find((speciesId) => !discoveredOrPending.has(speciesId));
  if (undiscoveredSpecies) return undiscoveredSpecies;

  // Once the collection is complete, keep both of the playful duplicate fish
  // populations available for hook stories. Count active creatures and pending
  // eggs so rapid milestones alternate instead of stacking one species.
  const repeatSpecies = await db
    .prepare(
      `WITH repeatable(species_id, preference) AS (
         VALUES ('pufferfish', 1), ('seahorse', 2)
       ), inventory(species_id) AS (
         SELECT species_id
         FROM aquarium_creatures
         WHERE taken_at IS NULL
          AND species_id IN ('pufferfish', 'seahorse')
         UNION ALL
         SELECT species_id
         FROM aquarium_eggs
         WHERE hatched_at IS NULL
          AND species_id IN ('pufferfish', 'seahorse')
       )
       SELECT r.species_id
       FROM repeatable r
       LEFT JOIN inventory i ON i.species_id = r.species_id
       GROUP BY r.species_id, r.preference
       ORDER BY COUNT(i.species_id), r.preference
       LIMIT 1`,
    )
    .first<{ species_id: string }>();

  return repeatSpecies?.species_id ?? "pufferfish";
}

function aquariumSpeciesName(speciesId: string) {
  if (speciesId === "clownfish") return "clownfish";
  if (speciesId === "angelfish") return "angelfish";
  if (speciesId === "seahorse") return "seahorse";
  if (speciesId === "crab") return "crab";
  if (speciesId === "pufferfish") return "pufferfish";
  if (speciesId === "starfish") return "starfish";
  if (speciesId === "clam") return "clam";
  if (speciesId === "happy-jellyfish") return "happy jellyfish";
  if (speciesId === "benny-fish") return "Benny fish";
  if (speciesId === "danio") return "danio";
  if (speciesId === "lobster") return "lobster";
  if (speciesId === "pleco") return "plecostomus";
  return "aquarium friend";
}

function aquariumMoodAllowsHookCapture(mood: AquariumMood) {
  return mood === "hungry" || mood === "very_hungry" || mood === "sad";
}

// The hook only takes fish in the evening (household local time, 5pm until
// midnight): a tank that is merely hungry from overnight/morning decay should
// not cost anyone a fish before the kids have had their day to do chores.
const hookCaptureOpensAtLocalHour = 17;

function aquariumHookCaptureWindowOpen(now = new Date()) {
  const localHour = Math.floor(timeOfDayMinutes(localTimeOfDay(now)) / 60);
  return localHour >= hookCaptureOpensAtLocalHour;
}

// cycleMs must match frontend fishHook.ts so both sides derive the same
// cycleKey. baseCaptureChance is the per-baited-cycle chance for a comfortably
// populated tank; crowding adds to it (see getAquariumHookCaptureChance).
function getAquariumHookCaptureProfile(mood: AquariumMood) {
  if (mood === "hungry") return { cycleMs: 10 * 60_000, baseCaptureChance: 0.05 };
  if (mood === "very_hungry") return { cycleMs: 7 * 60_000, baseCaptureChance: 0.1 };
  if (mood === "sad") return { cycleMs: 5 * 60_000, baseCaptureChance: 0.2 };
  return null;
}

async function countActiveAquariumCreatures(db: D1Database) {
  const row = await db
    .prepare("SELECT COUNT(*) AS count FROM aquarium_creatures WHERE taken_at IS NULL")
    .first<{ count: number }>();
  return row?.count ?? 0;
}

function computeAquariumHookCaptureChance(baseCaptureChance: number, activeCreatures: number) {
  const crowding = Math.max(0, activeCreatures - hookComfortablePopulation);
  return Math.min(hookMaxCaptureChance, baseCaptureChance + crowding * hookCrowdingBonusPerFish);
}

async function getAquariumHookCaptureChance(db: D1Database, mood: AquariumMood) {
  const profile = getAquariumHookCaptureProfile(mood);
  if (!profile) return 0;
  return computeAquariumHookCaptureChance(profile.baseCaptureChance, await countActiveAquariumCreatures(db));
}

// One-shot override: while `app_settings.hook_force_next_capture` is '1', the
// next baited evening cycle skips the capture roll (100% chance) and takes a
// fish. Everything else still applies — mood gate, 5pm window, cooldown, keeper
// rule — and the flag is only cleared once a fish is actually taken, so it
// carries over if the cycle is skipped for cooldown/no surplus fish. Arm it with:
//   npx wrangler d1 execute family-chores --remote --config worker/wrangler.toml --command
//     "INSERT INTO app_settings (key, value, updated_at) VALUES ('hook_force_next_capture', '1', datetime('now'))
//      ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')"
const hookForceNextCaptureSettingKey = "hook_force_next_capture";

async function aquariumHookForceNextCaptureArmed(db: D1Database) {
  try {
    const row = await db
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .bind(hookForceNextCaptureSettingKey)
      .first<{ value: string }>();
    const value = row?.value?.trim().toLowerCase();
    return value === "1" || value === "true" || value === "on";
  } catch {
    return false;
  }
}

async function disarmAquariumHookForceNextCapture(db: D1Database) {
  try {
    await db.prepare("DELETE FROM app_settings WHERE key = ?").bind(hookForceNextCaptureSettingKey).run();
  } catch {
    // Best effort; a stale flag just means one more guaranteed capture next time.
  }
}

function getCurrentAquariumHookCycleKey(mood: AquariumMood, nowMs = Date.now()) {
  const profile = getAquariumHookCaptureProfile(mood);
  return profile ? `${mood}:${Math.floor(nowMs / profile.cycleMs)}` : null;
}

async function getAquariumHookCaptureRoll(cycleKey: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`family-chores:aquarium-hook:${cycleKey}`),
  );
  return new DataView(digest).getUint32(0, false) / 0x1_0000_0000;
}

async function getAquariumHookCapture(db: D1Database, cycleKey: string) {
  return db
    .prepare(
      `SELECT id, cycle_key, mood, result, reason, creature_id, message, created_at, updated_at
       FROM aquarium_hook_captures
       WHERE cycle_key = ?`,
    )
    .bind(cycleKey)
    .first<AquariumHookCaptureRow>();
}

async function aquariumHookCaptureResponse(db: D1Database, capture: AquariumHookCaptureRow) {
  if (capture.result === "taken") {
    const takenCreature = capture.creature_id
      ? await db
          .prepare(
            `SELECT id, species_id, growth_stage, created_at, updated_at
             FROM aquarium_creatures
             WHERE id = ?`,
          )
          .bind(capture.creature_id)
          .first<AquariumCreatureRow>()
      : null;

    if (!takenCreature) {
      throw new Error("A completed aquarium hook capture is missing its creature.");
    }

    return json({
      ok: true,
      takenCreature,
      message: capture.message,
      skipped: false,
    });
  }

  if (capture.result === "reserved") {
    throw new Error("An aquarium hook reservation was returned before it was finalized.");
  }

  return json({
    ok: true,
    takenCreature: null,
    message: capture.message,
    skipped: true,
    reason: capture.reason,
  });
}

async function recordAquariumHookSkip(
  db: D1Database,
  cycleKey: string,
  mood: AquariumMood,
  reason: string,
) {
  await db
    .prepare(
      `INSERT OR IGNORE INTO aquarium_hook_captures
        (cycle_key, mood, result, reason, creature_id, message)
       VALUES (?, ?, 'skipped', ?, NULL, NULL)`,
    )
    .bind(cycleKey, mood, reason)
    .run();

  const capture = await getAquariumHookCapture(db, cycleKey);
  if (!capture) throw new Error("Could not record the aquarium hook result.");
  return capture;
}

async function finalizeAquariumHookSkip(db: D1Database, captureId: number, reason: string) {
  await db
    .prepare(
      `UPDATE aquarium_hook_captures
       SET result = 'skipped',
           reason = ?,
           message = NULL,
           updated_at = datetime('now')
       WHERE id = ?
        AND result = 'reserved'`,
    )
    .bind(reason, captureId)
    .run();
}

async function aquariumHookCaptureIsBlocked(db: D1Database, exceptCaptureId = 0) {
  const blocker = await db
    .prepare(
      `SELECT id
       FROM aquarium_hook_captures
       WHERE id <> ?
        AND (
          (result = 'taken' AND datetime(updated_at) > datetime('now', ${hookCaptureCooldownSql}))
          OR (result = 'reserved' AND datetime(updated_at) > datetime('now', '-2 minutes'))
        )
       LIMIT 1`,
    )
    .bind(exceptCaptureId)
    .first<{ id: number }>();

  return blocker !== null;
}

async function reserveAquariumHookCapture(db: D1Database, cycleKey: string, mood: AquariumMood) {
  await db
    .prepare(
      `INSERT OR IGNORE INTO aquarium_hook_captures
        (cycle_key, mood, result, reason, creature_id, message)
       SELECT ?, ?, 'reserved', 'reserved', c.id, NULL
       FROM aquarium_creatures c
       WHERE c.taken_at IS NULL
        AND c.species_id IN (${hookableSpeciesSql})
        AND c.id <> (
          SELECT keeper.id
          FROM aquarium_creatures keeper
          WHERE keeper.species_id = c.species_id
           AND keeper.taken_at IS NULL
          ORDER BY datetime(keeper.created_at), keeper.id
          LIMIT 1
        )
        AND NOT EXISTS (
          SELECT 1
          FROM aquarium_hook_captures blocker
          WHERE (blocker.result = 'taken' AND datetime(blocker.updated_at) > datetime('now', ${hookCaptureCooldownSql}))
             OR (blocker.result = 'reserved' AND datetime(blocker.updated_at) > datetime('now', '-2 minutes'))
        )
       ORDER BY
        CASE c.species_id
          WHEN 'pufferfish' THEN 1
          ELSE 2
        END,
        datetime(c.created_at) DESC,
        c.id DESC
       LIMIT 1`,
    )
    .bind(cycleKey, mood)
    .run();

  return getAquariumHookCapture(db, cycleKey);
}

async function finalizeAquariumHookCapture(db: D1Database, capture: AquariumHookCaptureRow) {
  if (!capture.creature_id) {
    await finalizeAquariumHookSkip(db, capture.id, "capture_race_lost");
    return getAquariumHookCapture(db, capture.cycle_key);
  }

  // Re-acquire a short global reservation. This makes stale retries safe while
  // ensuring two different browser tabs cannot complete different captures.
  const reservation = await db
    .prepare(
      `UPDATE aquarium_hook_captures
       SET updated_at = datetime('now')
       WHERE id = ?
        AND result = 'reserved'
        AND NOT EXISTS (
          SELECT 1
          FROM aquarium_hook_captures blocker
          WHERE blocker.id <> ?
           AND (
             (blocker.result = 'taken' AND datetime(blocker.updated_at) > datetime('now', ${hookCaptureCooldownSql}))
             OR (blocker.result = 'reserved' AND datetime(blocker.updated_at) > datetime('now', '-2 minutes'))
           )
        )`,
    )
    .bind(capture.id, capture.id)
    .run();

  if (!reservation.meta.changes) {
    const current = await getAquariumHookCapture(db, capture.cycle_key);
    if (current?.result === "reserved") {
      await finalizeAquariumHookSkip(db, capture.id, "cooldown");
    }
    return getAquariumHookCapture(db, capture.cycle_key);
  }

  // Mood can improve while a hook animation is running, so check it again as
  // close as possible to the destructive write.
  const currentMood = await getCurrentAquariumMood(db);
  if (!aquariumMoodAllowsHookCapture(currentMood)) {
    await finalizeAquariumHookSkip(db, capture.id, "mood_not_dangerous");
    return getAquariumHookCapture(db, capture.cycle_key);
  }
  if (!aquariumHookCaptureWindowOpen()) {
    await finalizeAquariumHookSkip(db, capture.id, "before_capture_window");
    return getAquariumHookCapture(db, capture.cycle_key);
  }

  const candidate = await db
    .prepare(
      `SELECT id, species_id, growth_stage, created_at, updated_at
       FROM aquarium_creatures
       WHERE id = ?`,
    )
    .bind(capture.creature_id)
    .first<AquariumCreatureRow>();

  if (!candidate) {
    await finalizeAquariumHookSkip(db, capture.id, "capture_race_lost");
    return getAquariumHookCapture(db, capture.cycle_key);
  }

  const message = `The Worm & Hook took a ${aquariumSpeciesName(candidate.species_id)}! Nobody fed the tank…`;

  // The first statement revalidates every safety condition at write time:
  // active fish, hookable species, a separate oldest representative, and no
  // competing global reservation/cooldown. The second statement only finalizes
  // this capture if that exact reservation marked the creature.
  await db.batch([
    db
      .prepare(
        `UPDATE aquarium_creatures
         SET taken_at = datetime('now'),
             taken_reason = 'fish_hook',
             taken_hook_capture_id = ?,
             updated_at = datetime('now')
         WHERE id = ?
          AND taken_at IS NULL
          AND species_id IN (${hookableSpeciesSql})
          AND id <> (
            SELECT keeper.id
            FROM aquarium_creatures keeper
            WHERE keeper.species_id = aquarium_creatures.species_id
             AND keeper.taken_at IS NULL
            ORDER BY datetime(keeper.created_at), keeper.id
            LIMIT 1
          )
          AND EXISTS (
            SELECT 1
            FROM aquarium_hook_captures owner
            WHERE owner.id = ?
             AND owner.creature_id = aquarium_creatures.id
             AND owner.result = 'reserved'
          )
          AND NOT EXISTS (
            SELECT 1
            FROM aquarium_hook_captures blocker
            WHERE blocker.id <> ?
             AND (
               (blocker.result = 'taken' AND datetime(blocker.updated_at) > datetime('now', ${hookCaptureCooldownSql}))
               OR (blocker.result = 'reserved' AND datetime(blocker.updated_at) > datetime('now', '-2 minutes'))
             )
          )`,
      )
      .bind(capture.id, capture.creature_id, capture.id, capture.id),
    db
      .prepare(
        `UPDATE aquarium_hook_captures
         SET result = 'taken',
             reason = 'taken',
             message = ?,
             updated_at = datetime('now')
         WHERE id = ?
          AND result = 'reserved'
          AND EXISTS (
            SELECT 1
            FROM aquarium_creatures c
            WHERE c.id = aquarium_hook_captures.creature_id
             AND c.taken_at IS NOT NULL
             AND c.taken_reason = 'fish_hook'
             AND c.taken_hook_capture_id = aquarium_hook_captures.id
          )`,
      )
      .bind(message, capture.id),
  ]);

  const finalized = await getAquariumHookCapture(db, capture.cycle_key);
  if (finalized?.result === "reserved") {
    await finalizeAquariumHookSkip(db, capture.id, "capture_race_lost");
  }

  return getAquariumHookCapture(db, capture.cycle_key);
}

async function takeAquariumFishFromHook(request: Request, db: D1Database, env: Env) {
  const body = await readJson(request);
  const cycleKey = asAquariumHookCycleKey(body.cycleKey);
  if (!cycleKey) {
    return badRequest("cycleKey must be 1-128 letters, numbers, dots, colons, underscores, or hyphens.");
  }

  await ensureAquarium(db);
  let capture = await getAquariumHookCapture(db, cycleKey);

  // Completed and skipped cycles are immutable idempotency results, including
  // retries long after the global cooldown has elapsed.
  if (capture && capture.result !== "reserved") {
    return aquariumHookCaptureResponse(db, capture);
  }

  const mood = await getCurrentAquariumMood(db);
  const blockedReason = !aquariumMoodAllowsHookCapture(mood)
    ? "mood_not_dangerous"
    : !aquariumHookCaptureWindowOpen()
      ? "before_capture_window"
      : null;
  if (blockedReason) {
    if (capture) {
      await finalizeAquariumHookSkip(db, capture.id, blockedReason);
      capture = await getAquariumHookCapture(db, cycleKey);
    } else {
      return json({
        ok: true,
        takenCreature: null,
        message: null,
        skipped: true,
        reason: blockedReason,
      });
    }

    if (!capture || capture.result === "reserved") {
      throw new Error("Could not finalize the aquarium hook mood check.");
    }
    return aquariumHookCaptureResponse(db, capture);
  }

  if (!capture) {
    const profile = getAquariumHookCaptureProfile(mood);
    const expectedCycleKey = getCurrentAquariumHookCycleKey(mood);
    if (!profile || cycleKey !== expectedCycleKey) {
      return badRequest("cycleKey is not the current dangerous aquarium hook cycle.");
    }

    const captureRoll = await getAquariumHookCaptureRoll(cycleKey);
    const captureChance = (await aquariumHookForceNextCaptureArmed(db))
      ? 1
      : computeAquariumHookCaptureChance(profile.baseCaptureChance, await countActiveAquariumCreatures(db));
    if (captureRoll >= captureChance) {
      capture = await recordAquariumHookSkip(db, cycleKey, mood, "capture_roll");
    } else {
      capture = await reserveAquariumHookCapture(db, cycleKey, mood);
    }
  }

  if (!capture) {
    const reason = (await aquariumHookCaptureIsBlocked(db)) ? "cooldown" : "no_surplus_fish";
    capture = await recordAquariumHookSkip(db, cycleKey, mood, reason);
  }

  if (capture.result === "reserved") {
    capture = await finalizeAquariumHookCapture(db, capture);
    // Only the request that actually flipped the row to 'taken' gets here with
    // a taken result straight out of finalize; retries return early above.
    if (capture?.result === "taken") {
      await disarmAquariumHookForceNextCapture(db);
      await sendWormHookCaptureText(env, capture, mood);
    }
  }

  if (!capture || capture.result === "reserved") {
    throw new Error("Could not finalize the aquarium hook capture.");
  }

  return aquariumHookCaptureResponse(db, capture);
}

function wormHookMediaUrl(env: Env, speciesId: string): string | null {
  const base = env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base || !isHookImageSpecies(speciesId)) return null;
  return `${base}/api/fish-image/hook-${speciesId}.png`;
}

// Same selection rule as Benny's pools: strictly in order on the first pass
// (a poem only counts as used once a text actually went out), then random with
// no back-to-back repeats. The template index rides along in history.reason
// as "poem:N" because the stored body has the species filled in.
async function chooseWormHookPoem(db: D1Database, speciesId: string): Promise<{ poemKey: string; message: string }> {
  const placeholders = wormHookPoems.map(() => "?").join(", ");
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT reason) AS used, MAX(id) AS last_id
       FROM fish_notification_history
       WHERE notification_type = 'hook_capture'
        AND status = 'sent'
        AND reason IN (${placeholders})`,
    )
    .bind(...wormHookPoems.map((_, index) => `poem:${index}`))
    .first<{ used: number; last_id: number | null }>();
  const used = row?.used ?? 0;

  let index = used;
  if (used >= wormHookPoems.length) {
    const last = row?.last_id
      ? await db.prepare("SELECT reason FROM fish_notification_history WHERE id = ?").bind(row.last_id).first<{ reason: string | null }>()
      : null;
    const lastIndex = last?.reason?.startsWith("poem:") ? Number(last.reason.slice(5)) : -1;
    const eligible = wormHookPoems.map((_, i) => i).filter((i) => i !== lastIndex);
    index = eligible[randomInteger(eligible.length)];
  }

  return {
    poemKey: `poem:${index}`,
    message: wormHookPoems[index].replace(/\{species\}/g, aquariumSpeciesName(speciesId)),
  };
}

// The Worm & Hook texts the household once per capture. Never lets a text
// failure break the capture response — the fish is already gone.
async function sendWormHookCaptureText(env: Env, capture: AquariumHookCaptureRow, tankMood: AquariumMood) {
  try {
    if (!capture.creature_id) return;
    const creature = await env.DB
      .prepare("SELECT species_id FROM aquarium_creatures WHERE id = ?")
      .bind(capture.creature_id)
      .first<{ species_id: string }>();
    if (!creature) return;

    const { poemKey, message } = await chooseWormHookPoem(env.DB, creature.species_id);
    const mediaUrl = wormHookMediaUrl(env, creature.species_id);
    const calendar = getHouseholdCalendar();
    const participation = await getTodayAquariumParticipation(env.DB, calendar);
    const mood = fishHungerMoodForAquariumMood(tankMood);
    const hungerScore = hungerScoreForAquariumMood(tankMood);
    const recipientOptions: SmsRecipientOptions = {};
    const recordOptions: FishNotificationRecordOptions = {
      choreDate: calendar.todayDate,
      completedChoresToday: participation.todayChildCount,
      fishMoodAtSendTime: tankMood,
      imageName: isHookImageSpecies(creature.species_id) ? `hook-${creature.species_id}` : null,
      senderSpecies: "worm-hook",
    };

    try {
      const results = await sendTwilioSms(env, message, recipientOptions, mediaUrl ? [mediaUrl] : []);
      for (const result of results) {
        await recordFishNotification(env.DB, "hook_capture", mood, hungerScore, message, result.recipient, result.providerMessageId, "sent", poemKey, {
          ...recordOptions,
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: { recipient: result.recipient, twilioStatus: result.providerStatus },
          },
        });
      }
    } catch (error) {
      if (error instanceof SmsQuietHoursError) {
        await recordFishNotification(env.DB, "hook_capture", mood, hungerScore, message, null, null, "skipped", "quiet_hours", {
          ...recordOptions,
          diagnosticContext: error.diagnostics,
        });
        return;
      }
      const failure = smsFailureDetails(error);
      await recordFishNotification(env.DB, "hook_capture", mood, hungerScore, message, null, null, "failed", poemKey, {
        ...recordOptions,
        errorMessage: failure.errorMessage,
        providerStatus: failure.providerStatus,
        providerStatusCode: failure.providerStatusCode,
        providerErrorCode: failure.providerErrorCode,
        providerErrorMessage: failure.providerErrorMessage,
        diagnosticContext: failure.diagnosticContext,
      });
    }
  } catch (error) {
    console.error("Worm & Hook capture text failed", error);
  }
}

// ---------------------------------------------------------------------------
// "The Periscope" (2026-08-17, tank event V7). A brass periscope rises in the
// tank and snaps a photo of it; the client captures the tank to a JPEG and
// POSTs it here, and one of the texting fish MMSes it to the household with a
// caption in its voice. Two caption pools per fish: "you pressed the button"
// when a kid tapped the periscope, "sneaky sub" when it fired on its own.
// Same selection rule as the other pools: in order on the first pass, then
// random with no back-to-back repeats; the pool + index ride along in
// history.reason as "caption:<texter>:<pool>:<n>".
// ---------------------------------------------------------------------------

type PeriscopeCaptionPool = "tapped" | "auto";

const periscopeCaptions: Record<FishTexter, Record<PeriscopeCaptionPool, readonly string[]>> = {
  "benny-fish": {
    auto: [
      "Some weirdo in a submarine took our picture. I think my fin looks great. Existentially. — Benny",
      "A periscope rose from the sand and photographed us without consent. Such is the abyss. Attached: the abyss. — Benny",
      "We were watched. We were captured (on film). Nietzsche warned me about this. Here is the evidence. — Benny",
      "The sub took our photo and sank without a word. Like all things. Enjoy the picture. — Benny",
    ],
    tapped: [
      "Some weirdo in a submarine took our picture — and one of YOU pressed the button. Bold. — Benny",
      "You tapped the periscope. It photographed my soul. Here it is. Judge for yourself. — Benny",
      "One of you fired the shutter. I was mid-brood. Now the whole family has seen it. Fine. — Benny",
      "You pressed the button on the submarine. I have questions about your loyalties. Photo attached. — Benny",
    ],
  },
  starfish: {
    auto: [
      "A little submarine popped up and took our picture! I did not move. I never move. I look serene. Look! — Starfish",
      "Surprise photo from a periscope today. Five arms, one glorious pose, zero warning. Namaste. — Starfish",
      "Someone in a submarine wanted a photo of us. I'm flattered. I'm sunbathing. I'm in it. — Starfish",
      "Ocean paparazzi! A periscope came up, click, gone. Here's us being lovely. — Starfish",
    ],
    tapped: [
      "One of you tapped the periscope and it took our picture! Best day. Look at us. Look at ME. — Starfish",
      "You pressed the button on the little sub! I was ready. I am always ready. Photo attached, hugs attached. — Starfish",
      "Thank you for the photo shoot! Someone tapped the periscope and I held my pose for AGES. — Starfish",
      "A family photo, taken by a family member, on a submarine. This is everything. — Starfish",
    ],
  },
  danio: {
    auto: [
      "A SUBMARINE!!! It took our picture!!! I was ZOOMING so I might be a blur!!! LOOK!!! — Danio",
      "periscope!!! flash!!! photo!!! I did NOT stop moving!!! see if you can find me!!! — Danio",
      "SNEAKY SUB took a photo of the whole tank!!! No warning!!! I posed anyway!!! (I always pose) — Danio",
      "we got PHOTOGRAPHED by a PERISCOPE!!! is this fame?? I think this is fame!!! — Danio",
    ],
    tapped: [
      "ONE OF YOU PRESSED THE BUTTON!!! flash!!! photo!!! I was READY!!! LOOK HOW READY!!! — Danio",
      "you tapped the periscope!!! it took our picture!!! do it again!!! do it again!!! — Danio",
      "SOMEBODY hit the shutter and I did a lap SO FAST during the flash!!! am I in it?? AM I IN IT?? — Danio",
      "best!!! photo!!! ever!!! thanks for pressing the button!!! zoom zoom!!! — Danio",
    ],
  },
  lobster: {
    auto: [
      "A periscope came up through the sand and took our picture. Didn't ask. Attached for the record. — Lobster",
      "Captain's log: photographed by an unidentified submarine. Claws were up. Photo enclosed. — Lobster",
      "Some sub took a picture of the tank. I was on the floor as usual. You'll find me at the bottom. — Lobster",
      "Ocean's got paparazzi now. Here's the shot. I'm the handsome one on the sand. — Lobster",
    ],
    tapped: [
      "One of you pressed the button on the submarine. Bold move. Photo attached. Claws were up. — Lobster",
      "You tapped the periscope. It took our picture. I didn't smile. Lobsters don't. Here it is. — Lobster",
      "Captain's log: a crew member fired the shutter. Nobody was warned. Photo enclosed for the record. — Lobster",
      "So you're a photographer now. Fine. Here's the tank. I'm the one on the floor, not posing. — Lobster",
    ],
  },
};

const periscopeTextCooldownMinutes = 90;
const periscopeImageMaxBase64Bytes = 400 * 1024;

// Periscope texts are OFF BY DEFAULT (2026-08-18). Jeremy asked on 2026-08-17
// to "pause all text messages about a periscope" and was still getting them,
// because the original switch was opt-OUT: quiet required a D1 row that never
// got written. Inverted here so the safe state needs no ceremony — nothing
// texts a periscope photo unless someone deliberately switches it back on:
//   npx wrangler d1 execute family-chores --remote --config worker/wrangler.toml --command
//     "INSERT INTO app_settings (key, value, updated_at) VALUES ('periscope_texts_enabled', '1', datetime('now'))
//      ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')"
// Silence it again by deleting that row. The legacy 'periscope_texts_paused'
// row still forces quiet if it is set, so an armed pause can't be undone by
// accident. Either way the photo is still captured and stored: the in-tank
// periscope event and the parent-log "Nemo-Cam" thumbnail keep working, only
// the MMS is gated.
const periscopeTextsEnabledSettingKey = "periscope_texts_enabled";
const periscopeTextsPausedSettingKey = "periscope_texts_paused";

async function aquariumAppSettingFlagOn(db: D1Database, key: string) {
  try {
    const row = await db
      .prepare("SELECT value FROM app_settings WHERE key = ?")
      .bind(key)
      .first<{ value: string }>();
    const value = row?.value?.trim().toLowerCase();
    return value === "1" || value === "true" || value === "on";
  } catch {
    return false;
  }
}

// Fails closed: an unreadable flag means no text, never an accidental text.
async function aquariumPeriscopeTextsPaused(db: D1Database) {
  if (await aquariumAppSettingFlagOn(db, periscopeTextsPausedSettingKey)) return true;
  return !(await aquariumAppSettingFlagOn(db, periscopeTextsEnabledSettingKey));
}

type AquariumPeriscopePhotoRow = {
  id: number;
  client_key: string;
  taken_at: string;
  mood: string | null;
  tapped: number;
  image_mime: string | null;
  image_base64: string | null;
  texted_at: string | null;
  sender_species: string | null;
  caption: string | null;
  text_status: string | null;
};

const asPeriscopeClientKey = (value: unknown) => {
  if (typeof value !== "string") return null;
  const clientKey = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(clientKey) ? clientKey : null;
};

// Accepts "data:image/jpeg;base64,..." or "data:image/png;base64,..." with a
// plausible base64 body of at most 400 KB. Anything else is treated as "no
// photo" (the fallback poster) rather than an error, except an oversized one.
function parsePeriscopeImageDataUrl(value: unknown): { mime: string; base64: string } | null | "too_large" | "invalid" {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string") return "invalid";
  const match = /^data:(image\/jpeg|image\/png);base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) return "invalid";
  const base64 = match[2].replace(/\s+/g, "");
  if (base64.length === 0) return "invalid";
  if (base64.length > periscopeImageMaxBase64Bytes) return "too_large";
  return { mime: match[1], base64 };
}

function periscopePhotoMediaUrl(env: Env, photoId: number): string | null {
  const base = env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "");
  if (!base) return null;
  return `${base}/api/fish-image/periscope/${photoId}.jpg`;
}

function periscopePhotoResponse(row: AquariumPeriscopePhotoRow) {
  const texted = row.texted_at !== null;
  return json({
    ok: true,
    photoId: row.id,
    texted,
    reason: row.text_status ?? (texted ? "sent" : "pending"),
    sender: row.sender_species,
  });
}

async function getAquariumPeriscopePhotoByKey(db: D1Database, clientKey: string) {
  return db
    .prepare("SELECT * FROM aquarium_periscope_photos WHERE client_key = ?")
    .bind(clientKey)
    .first<AquariumPeriscopePhotoRow>();
}

async function setAquariumPeriscopePhotoTextStatus(db: D1Database, photoId: number, status: string) {
  await db
    .prepare("UPDATE aquarium_periscope_photos SET text_status = ? WHERE id = ?")
    .bind(status, photoId)
    .run();
}

async function choosePeriscopeCaption(db: D1Database, texter: FishTexter, pool: PeriscopeCaptionPool): Promise<{ captionKey: string; message: string }> {
  const captions = periscopeCaptions[texter][pool];
  const keys = captions.map((_, index) => `caption:${texter}:${pool}:${index}`);
  const placeholders = keys.map(() => "?").join(", ");
  const row = await db
    .prepare(
      `SELECT COUNT(DISTINCT reason) AS used, MAX(id) AS last_id
       FROM fish_notification_history
       WHERE notification_type = 'periscope_photo'
        AND status = 'sent'
        AND reason IN (${placeholders})`,
    )
    .bind(...keys)
    .first<{ used: number; last_id: number | null }>();
  const used = row?.used ?? 0;

  let index = used;
  if (used >= captions.length) {
    const last = row?.last_id
      ? await db.prepare("SELECT reason FROM fish_notification_history WHERE id = ?").bind(row.last_id).first<{ reason: string | null }>()
      : null;
    const lastIndex = last?.reason ? keys.indexOf(last.reason) : -1;
    const eligible = captions.map((_, i) => i).filter((i) => i !== lastIndex);
    index = eligible[randomInteger(eligible.length)];
  }

  return { captionKey: keys[index], message: captions[index] };
}

// Text the photo from whichever fish is up. Returns what happened so the POST
// can report it; never throws (a text failure must not 500 the photo save).
async function sendPeriscopePhotoText(env: Env, photo: AquariumPeriscopePhotoRow, tankMood: AquariumMood): Promise<{ texted: boolean; reason: string; sender: FishTexter | null }> {
  // Belt and braces: the POST handler already short-circuits, but any future
  // caller (cron, backfill, test hook) gets the same silence for free.
  if (await aquariumPeriscopeTextsPaused(env.DB)) {
    return { texted: false, reason: "paused", sender: null };
  }
  let texter: FishTexter | null = null;
  try {
    texter = await chooseFishTexter(env.DB);
    const pool: PeriscopeCaptionPool = photo.tapped ? "tapped" : "auto";
    const { captionKey, message } = await choosePeriscopeCaption(env.DB, texter, pool);
    const mediaUrl = periscopePhotoMediaUrl(env, photo.id);
    const calendar = getHouseholdCalendar();
    const participation = await getTodayAquariumParticipation(env.DB, calendar);
    const mood = fishHungerMoodForAquariumMood(tankMood);
    const hungerScore = hungerScoreForAquariumMood(tankMood);
    const recipientOptions: SmsRecipientOptions = {};
    const recordOptions: FishNotificationRecordOptions = {
      choreDate: calendar.todayDate,
      completedChoresToday: participation.todayChildCount,
      fishMoodAtSendTime: tankMood,
      imageName: `periscope/${photo.id}`,
      senderSpecies: texter,
    };

    try {
      const results = await sendTwilioSms(env, message, recipientOptions, mediaUrl ? [mediaUrl] : []);
      for (const result of results) {
        await recordFishNotification(env.DB, "periscope_photo", mood, hungerScore, message, result.recipient, result.providerMessageId, "sent", captionKey, {
          ...recordOptions,
          providerStatus: result.providerStatus,
          diagnosticContext: {
            sms: await getSmsConfigDiagnostics(env, recipientOptions),
            provider: { recipient: result.recipient, twilioStatus: result.providerStatus },
          },
        });
      }
      await env.DB
        .prepare(
          `UPDATE aquarium_periscope_photos
           SET texted_at = datetime('now'), sender_species = ?, caption = ?, text_status = 'sent'
           WHERE id = ?`,
        )
        .bind(texter, message, photo.id)
        .run();
      return { texted: true, reason: "sent", sender: texter };
    } catch (error) {
      if (error instanceof SmsQuietHoursError) {
        await recordFishNotification(env.DB, "periscope_photo", mood, hungerScore, message, null, null, "skipped", "quiet_hours", {
          ...recordOptions,
          diagnosticContext: error.diagnostics,
        });
        await env.DB
          .prepare("UPDATE aquarium_periscope_photos SET sender_species = ?, caption = ?, text_status = 'quiet_hours' WHERE id = ?")
          .bind(texter, message, photo.id)
          .run();
        return { texted: false, reason: "quiet_hours", sender: texter };
      }
      const failure = smsFailureDetails(error);
      await recordFishNotification(env.DB, "periscope_photo", mood, hungerScore, message, null, null, "failed", captionKey, {
        ...recordOptions,
        errorMessage: failure.errorMessage,
        providerStatus: failure.providerStatus,
        providerStatusCode: failure.providerStatusCode,
        providerErrorCode: failure.providerErrorCode,
        providerErrorMessage: failure.providerErrorMessage,
        diagnosticContext: failure.diagnosticContext,
      });
      await env.DB
        .prepare("UPDATE aquarium_periscope_photos SET sender_species = ?, caption = ?, text_status = 'failed' WHERE id = ?")
        .bind(texter, message, photo.id)
        .run();
      return { texted: false, reason: "failed", sender: texter };
    }
  } catch (error) {
    console.error("Periscope photo text failed", error);
    try {
      await setAquariumPeriscopePhotoTextStatus(env.DB, photo.id, "failed");
    } catch {
      // The photo is saved either way.
    }
    return { texted: false, reason: "failed", sender: texter };
  }
}

// POST /api/aquarium/periscope-photos { imageDataUrl?, tapped, clientKey }
async function recordAquariumPeriscopePhoto(request: Request, env: Env) {
  const db = env.DB;
  const body = await readJson(request);
  const clientKey = asPeriscopeClientKey(body.clientKey);
  if (!clientKey) {
    return badRequest("clientKey must be 1-128 letters, numbers, dots, colons, underscores, or hyphens.");
  }
  const tapped = body.tapped === true || body.tapped === 1 || body.tapped === "true";
  const image = parsePeriscopeImageDataUrl(body.imageDataUrl);
  if (image === "invalid") {
    return badRequest("imageDataUrl must be a base64 data URL of type image/jpeg or image/png.");
  }
  if (image === "too_large") {
    return badRequest("imageDataUrl must be at most 400 KB of base64.");
  }

  await ensureAquarium(db);

  // Idempotent by clientKey: a retry after a lost response gets the original
  // outcome, and never a second text.
  const existing = await getAquariumPeriscopePhotoByKey(db, clientKey);
  if (existing) return periscopePhotoResponse(existing);

  const mood = await getCurrentAquariumMood(db);
  const inserted = await db
    .prepare(
      `INSERT OR IGNORE INTO aquarium_periscope_photos (client_key, mood, tapped, image_mime, image_base64, text_status)
       VALUES (?, ?, ?, ?, ?, 'pending')`,
    )
    .bind(clientKey, mood, tapped ? 1 : 0, image?.mime ?? null, image?.base64 ?? null)
    .run();
  const photo = await getAquariumPeriscopePhotoByKey(db, clientKey);
  if (!photo) {
    return json({ ok: false, error: "Could not store the periscope photo." }, { status: 500 });
  }
  // A concurrent duplicate got there first (the unique index swallowed our
  // insert) and is (or was) handling the text: report its outcome, never text
  // twice.
  if (!inserted.meta.changes || photo.text_status !== "pending") return periscopePhotoResponse(photo);

  // Parent-paused: the photo is still captured and saved (the periscope event
  // and the parent-log thumbnail keep working), but no fish ever texts it.
  if (await aquariumPeriscopeTextsPaused(db)) {
    await setAquariumPeriscopePhotoTextStatus(db, photo.id, "paused");
    return json({ ok: true, photoId: photo.id, texted: false, reason: "paused", sender: null });
  }

  // Cooldown: one texted photo per 90 minutes so a Test-button spree can't
  // spam the household. The photo is still saved and viewable in the log.
  const recent = await db
    .prepare(
      `SELECT id FROM aquarium_periscope_photos
       WHERE texted_at IS NOT NULL
        AND id != ?
        AND datetime(texted_at) >= datetime('now', ?)
       ORDER BY texted_at DESC
       LIMIT 1`,
    )
    .bind(photo.id, `-${periscopeTextCooldownMinutes} minutes`)
    .first<{ id: number }>();
  if (recent) {
    await setAquariumPeriscopePhotoTextStatus(db, photo.id, "cooldown");
    return json({ ok: true, photoId: photo.id, texted: false, reason: "cooldown", sender: null });
  }

  const outcome = await sendPeriscopePhotoText(env, photo, mood);
  return json({ ok: true, photoId: photo.id, texted: outcome.texted, reason: outcome.reason, sender: outcome.sender });
}

// GET /api/fish-image/periscope/<id>.jpg — public; Twilio fetches the MMS
// media from here and the parent text log shows it as a thumbnail. Rows with
// no stored image get the bundled fallback poster.
async function getAquariumPeriscopePhotoImage(db: D1Database, photoId: number) {
  const row = await db
    .prepare("SELECT image_mime, image_base64 FROM aquarium_periscope_photos WHERE id = ?")
    .bind(photoId)
    .first<{ image_mime: string | null; image_base64: string | null }>();
  if (!row) {
    return json({ error: "Unknown fish image." }, { status: 404 });
  }
  if (row.image_base64 && row.image_mime) {
    let bytes: Uint8Array | null = null;
    try {
      const binary = atob(row.image_base64);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    } catch {
      bytes = null;
    }
    if (bytes) {
      return new Response(bytes, {
        headers: {
          "Content-Type": row.image_mime,
          "Cache-Control": "public, max-age=31536000, immutable",
          ...corsHeaders,
        },
      });
    }
  }
  return new Response(getPeriscopeFallbackPng(), {
    headers: {
      "Content-Type": periscopeFallbackMime,
      "Cache-Control": "public, max-age=86400",
      ...corsHeaders,
    },
  });
}

async function createDeviceSession(
  db: D1Database,
  mode: SessionMode,
  memberId: number | null,
  deviceLabel: string | null,
) {
  const result = await db
    .prepare(
      `INSERT INTO device_sessions (mode, member_id, device_label, last_seen_at)
       VALUES (?, ?, ?, datetime('now'))`,
    )
    .bind(mode, memberId, deviceLabel)
    .run();

  return result.meta.last_row_id;
}

async function listMembers(db: D1Database, includeInactive = false, includeSmsPreferences = false) {
  const smsColumns = includeSmsPreferences ? ", phone_number, receives_fish_texts, fish_text_start_time, fish_text_stop_time" : "";
  const { results } = await db
    .prepare(
      `SELECT id, display_name, nickname, avatar_id, member_type, sort_order, active, created_at, updated_at${smsColumns}
       FROM family_members
       ${includeInactive ? "" : "WHERE active = 1"}
       ORDER BY sort_order, display_name`,
    )
    .all();

  return json({ ok: true, members: results });
}

// Chores are wide open (Jeremy, 2026-11-24: "If a chore exists, anyone can log
// it, and it can be done any number of times during the day"). Every active
// chore is listed once for everybody; frequency and assignment are ignored
// (the columns still exist but nothing on the record path reads them).
// `is_due` now only means "nobody has logged this yet today" - a hint for
// ordering and for the evening texts, never a gate.
async function listChores(db: D1Database) {
  const calendar = getHouseholdCalendar();

  const { results } = await db
    .prepare(
      `SELECT
        c.id,
        c.name,
        c.description,
        c.frequency_type,
        c.assignment_mode,
        c.assigned_member_id,
        NULL AS assigned_member_name,
        NULL AS assigned_member_avatar_id,
        c.alert_if_overdue,
        COALESCE(c.needs_reminder, 0) AS needs_reminder,
        COALESCE(c.feeds_aquarium, 1) AS feeds_aquarium,
        c.active,
        c.created_at,
        c.updated_at,
        NULL AS responsible_member_id,
        NULL AS responsible_member_name,
        NULL AS responsible_member_avatar_id,
        lc.completed_at AS last_completed_at,
        ${publicMemberNameSql("fm")} AS last_completed_by,
        fm.avatar_id AS last_completed_by_avatar_id
       FROM chores c
       LEFT JOIN (
        SELECT chore_id, completed_by_member_id, MAX(completed_at) AS completed_at
        FROM chore_completions
        GROUP BY chore_id
       ) lc ON lc.chore_id = c.id
       LEFT JOIN family_members fm ON fm.id = lc.completed_by_member_id
       WHERE c.active = 1
       ORDER BY c.name COLLATE NOCASE`,
    )
    .all();

  const chores = results.map((chore) => ({
    ...chore,
    is_due: completionIsInPeriod(chore.last_completed_at, calendar.todayStart, calendar.todayEnd) ? 0 : 1,
    is_overdue: 0,
  }));

  return json({ ok: true, chores });
}

async function listAdminChores(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT
        c.id,
        c.name,
        c.description,
        c.frequency_type,
        c.assignment_mode,
        c.assigned_member_id,
        legacy_assignee.display_name AS assigned_member_name,
        legacy_assignee.avatar_id AS assigned_member_avatar_id,
        c.alert_if_overdue,
        COALESCE(c.needs_reminder, 0) AS needs_reminder,
        COALESCE(c.feeds_aquarium, 1) AS feeds_aquarium,
        c.active,
        c.created_at,
        c.updated_at,
        GROUP_CONCAT(ca.family_member_id) AS assignment_member_ids,
        GROUP_CONCAT(fm.display_name) AS assignment_member_names,
        GROUP_CONCAT(fm.avatar_id) AS assignment_member_avatar_ids,
        NULL AS responsible_member_id,
        NULL AS responsible_member_name,
        NULL AS responsible_member_avatar_id,
        lc.completed_at AS last_completed_at,
        last_member.display_name AS last_completed_by,
        last_member.avatar_id AS last_completed_by_avatar_id,
        0 AS is_due,
        0 AS is_overdue
       FROM chores c
       LEFT JOIN family_members legacy_assignee ON legacy_assignee.id = c.assigned_member_id
       LEFT JOIN chore_assignments ca ON ca.chore_id = c.id AND ca.active = 1
       LEFT JOIN family_members fm ON fm.id = ca.family_member_id
       LEFT JOIN (
        SELECT chore_id, completed_by_member_id, MAX(completed_at) AS completed_at
        FROM chore_completions
        GROUP BY chore_id
       ) lc ON lc.chore_id = c.id
       LEFT JOIN family_members last_member ON last_member.id = lc.completed_by_member_id
       WHERE c.active = 1
       GROUP BY c.id
       ORDER BY
        CASE c.frequency_type
          WHEN 'daily' THEN 1
          WHEN 'weekdays' THEN 2
          WHEN 'weekends' THEN 3
          WHEN 'weekly' THEN 4
          WHEN 'monthly' THEN 5
          ELSE 6
        END,
        c.name`,
    )
    .all();

  return json({ ok: true, chores: results });
}

async function todayView(db: D1Database) {
  const calendar = getHouseholdCalendar();
  const choresResponse = await listChores(db);
  const choresBody = (await choresResponse.json()) as { chores: Array<Record<string, unknown>> };
  const chores = choresBody.chores;

  const { results: completedToday } = await db
    .prepare(
      `SELECT
        cc.id,
        ${publicMemberNameSql("fm")} AS member_name,
        fm.avatar_id AS member_avatar_id,
        ${publicMemberNameSql("responsible")} AS responsible_member_name,
        responsible.avatar_id AS responsible_member_avatar_id,
        c.name AS chore_name,
        cc.completed_at
       FROM chore_completions cc
       JOIN family_members fm ON fm.id = cc.completed_by_member_id
       JOIN chores c ON c.id = cc.chore_id
       LEFT JOIN family_members responsible ON responsible.id = cc.responsible_member_id
       WHERE cc.completed_at >= ?
        AND cc.completed_at < ?
       ORDER BY cc.completed_at DESC
       LIMIT 30`,
    )
    .bind(calendar.todayStart, calendar.todayEnd)
    .all();

  return json({
    ok: true,
    due: chores.filter((chore) => chore.is_due === 1 && chore.is_overdue !== 1),
    overdue: chores.filter((chore) => chore.is_overdue === 1),
    completedToday,
  });
}

async function householdStatus(db: D1Database) {
  const calendar = getHouseholdCalendar();
  const { results: weeklyRows } = await db
    .prepare(
      `SELECT
        fm.id AS member_id,
        ${publicMemberNameSql("fm")} AS member_name,
        fm.avatar_id AS member_avatar_id,
        COUNT(cc.id) AS completed_count,
        COALESCE(SUM(cc.points), COUNT(cc.id)) AS points
       FROM family_members fm
       LEFT JOIN chore_completions cc
        ON cc.completed_by_member_id = fm.id
        AND cc.completed_at >= ?
        AND cc.completed_at < ?
       WHERE fm.active = 1
       GROUP BY fm.id
       ORDER BY completed_count DESC, fm.sort_order`,
    )
    .bind(calendar.weekStart, calendar.weekEnd)
    .all();

  const { results: reminderRows } = await db
    .prepare(
      `SELECT
        c.id,
        c.name,
        c.frequency_type,
        c.needs_reminder,
        c.alert_if_overdue,
        lc.completed_at AS last_completed_at,
        CAST(julianday('now') - julianday(lc.completed_at) AS INTEGER) AS days_since_completed,
        ${publicMemberNameSql("fm")} AS last_completed_by,
        fm.avatar_id AS last_completed_by_avatar_id,
        0 AS is_due
       FROM chores c
       LEFT JOIN (
        SELECT chore_id, completed_by_member_id, MAX(completed_at) AS completed_at
        FROM chore_completions
        GROUP BY chore_id
       ) lc ON lc.chore_id = c.id
       LEFT JOIN family_members fm ON fm.id = lc.completed_by_member_id
       WHERE c.active = 1
        AND (c.needs_reminder = 1 OR c.alert_if_overdue = 1)
       ORDER BY is_due DESC, c.name
       LIMIT 8`,
    )
    .all<HouseholdReminderRow>();

  const reminderRowsWithDue = reminderRows.map((row) => ({
    ...row,
    is_due: choreIsDue(row.frequency_type, row.last_completed_at, calendar) ? 1 : 0,
  }));

  const totalCompletedThisWeek = weeklyRows.reduce((total, row) => total + Number(row.completed_count ?? 0), 0);
  const mostActive = weeklyRows.find((row) => Number(row.completed_count ?? 0) > 0) ?? null;
  const suggestions = reminderRowsWithDue
    .filter((row) => row.is_due === 1)
    .map((row) => ({
      chore_id: row.id,
      message: `${row.name} is due${
        row.last_completed_by
          ? `; last completed by ${row.last_completed_by}${
              Number(row.days_since_completed) > 0 ? ` ${row.days_since_completed} day(s) ago` : ""
            }`
          : ""
      }.`,
    }));

  return json({
    ok: true,
    weekly: {
      totalCompleted: totalCompletedThisWeek,
      byMember: weeklyRows,
      mostActive,
    },
    reminders: reminderRowsWithDue,
    suggestions,
  });
}

async function recordCompletion(request: Request, env: Env, ctx: ExecutionContext) {
  const db = env.DB;
  const body = await readJson(request);
  const memberId = asPositiveInteger(body.memberId);
  const choreId = asPositiveInteger(body.choreId);
  const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim() : null;
  const points = 1;

  if (!memberId || !choreId) {
    return badRequest("memberId and choreId are required.");
  }

  // Wide open: any active member may log any active chore, as often as they
  // like. There is no assignment check and no once-per-period limit.
  const [member, chore] = await Promise.all([getActiveMember(db, memberId), getActiveChore(db, choreId)]);
  const obligation = { chore, responsibleMemberId: null as number | null };

  if (!member) {
    return badRequest("Member was not found.");
  }

  if (!obligation.chore) {
    return badRequest("Chore was not found.");
  }

  const completionSessionId = await createDeviceSession(db, "kiosk", null, "Shared aquarium");

  const result = await db
    .prepare(
      `INSERT INTO chore_completions
        (chore_id, completed_by_member_id, responsible_member_id, device_session_id, notes, points)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(choreId, memberId, obligation.responsibleMemberId, completionSessionId, notes, points)
    .run();

  const completionId = Number(result.meta.last_row_id);
  const bugId = chooseRandomBugId();
  const earnedBugResult = await db
    .prepare(
      `INSERT INTO earned_bugs
        (family_member_id, bug_id, chore_id, completion_id, earned_at, expires_at)
       VALUES (?, ?, ?, ?, datetime('now'), datetime('now', '+3 days'))`,
    )
    .bind(memberId, bugId, choreId, completionId)
    .run();

  const earnedBug = await db
    .prepare(
      `SELECT
        id,
        family_member_id,
        bug_id,
        chore_id,
        completion_id,
        earned_at,
        expires_at
       FROM earned_bugs
       WHERE id = ?`,
    )
    .bind(earnedBugResult.meta.last_row_id)
    .first();

  const publicMemberName = member.nickname?.trim() || member.display_name;
  const aquariumEvent =
    member.member_type === "child" && obligation.chore.feeds_aquarium === 1
      ? await addAquariumFoodForCompletion(db, completionId, publicMemberName)
      : null;

  if (aquariumEvent?.egg) {
    ctx.waitUntil(
      sendFishNotification(env, "new_fish", "new_fish_unlocked").catch((error) => {
        console.error("Fish celebration SMS failed", error);
      }),
    );
  }

  const storyUnlock =
    member.member_type === "child"
      ? await advanceStoryProgressForCompletion(db, memberId).catch((error) => {
          console.error("Story unlock failed", error);
          return null;
        })
      : null;

  return json({
    ok: true,
    completion: {
      id: completionId,
      choreId,
      memberId,
      responsibleMemberId: obligation.responsibleMemberId,
      deviceSessionId: completionSessionId,
    },
    earnedBug,
    aquariumEvent,
    storyUnlock,
  });
}

async function listMemberBugs(db: D1Database, memberId: number) {
  const member = await getActiveMember(db, memberId);
  if (!member) return badRequest("Member was not found.");

  const { results } = await db
    .prepare(
      `SELECT
        id,
        family_member_id,
        bug_id,
        chore_id,
        completion_id,
        earned_at,
        expires_at,
        removed_at,
        removed_reason
       FROM earned_bugs
       WHERE family_member_id = ?
        AND datetime(expires_at) > datetime('now')
        AND removed_at IS NULL
       ORDER BY earned_at DESC, id DESC
       LIMIT 50`,
    )
    .bind(memberId)
    .all();

  return json({ ok: true, bugs: results, truncated: results.length >= 50 });
}

async function removeEarnedBug(request: Request, db: D1Database, earnedBugId: number) {
  if (!earnedBugId || earnedBugId < 1) return badRequest("A valid earned bug id is required.");

  const body = await readJson(request);
  const reason = body.reason === "overclicked" ? "overclicked" : "removed";

  const result = await db
    .prepare(
      `UPDATE earned_bugs
       SET removed_at = datetime('now'), removed_reason = ?
       WHERE id = ?
        AND removed_at IS NULL
        AND datetime(expires_at) > datetime('now')`,
    )
    .bind(reason, earnedBugId)
    .run();

  if (!result.meta.changes) return badRequest("Earned bug was not found or is already removed.");

  const removedBug = await db
    .prepare(
      `SELECT
        id,
        family_member_id,
        bug_id,
        chore_id,
        completion_id,
        earned_at,
        expires_at,
        removed_at,
        removed_reason
       FROM earned_bugs
       WHERE id = ?`,
    )
    .bind(earnedBugId)
    .first();

  return json({ ok: true, bug: removedBug });
}

async function recentCompletions(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT
        cc.id,
        ${publicMemberNameSql("fm")} AS member_name,
        fm.avatar_id AS member_avatar_id,
        ${publicMemberNameSql("responsible")} AS responsible_member_name,
        responsible.avatar_id AS responsible_member_avatar_id,
        c.name AS chore_name,
        cc.completed_at,
        cc.notes
       FROM chore_completions cc
       JOIN family_members fm ON fm.id = cc.completed_by_member_id
       JOIN chores c ON c.id = cc.chore_id
       LEFT JOIN family_members responsible ON responsible.id = cc.responsible_member_id
       ORDER BY cc.completed_at DESC
       LIMIT 50`,
    )
    .all();

  return json({ ok: true, completions: results });
}

async function saveMember(request: Request, db: D1Database, id: number | null) {
  const body = await readJson(request);
  const displayName = typeof body.display_name === "string" ? body.display_name.trim().slice(0, 80) : "";
  const nickname = typeof body.nickname === "string" && body.nickname.trim() ? body.nickname.trim() : null;
  const avatarId = typeof body.avatar_id === "string" && avatarIds.has(body.avatar_id) ? body.avatar_id : null;
  const memberType = isMemberType(body.member_type) ? body.member_type : null;
  const sortOrder = asInteger(body.sort_order);
  const active = asActiveFlag(body.active);
  const phoneNumber = normalizePhoneNumber(body.phone_number);
  const receivesFishTexts = asActiveFlag(body.receives_fish_texts, 0);
  const fishTextStartTime = normalizeFishTextTime(body.fish_text_start_time, defaultFishTextStartTime);
  const fishTextStopTime = normalizeFishTextTime(body.fish_text_stop_time, defaultFishTextStopTime);

  if (!displayName || !memberType) {
    return badRequest("Display name and member type are required.");
  }

  if (receivesFishTexts === 1 && !phoneNumber) {
    return badRequest("A valid phone number is required for fish text messages.");
  }

  if (id) {
    await db
      .prepare(
        `UPDATE family_members
         SET display_name = ?, nickname = ?, avatar_id = ?, member_type = ?, sort_order = ?, active = ?, phone_number = ?, receives_fish_texts = ?, fish_text_start_time = ?, fish_text_stop_time = ?, updated_at = datetime('now')
         WHERE id = ?`,
      )
      .bind(displayName, nickname, avatarId, memberType, sortOrder, active, phoneNumber, receivesFishTexts, fishTextStartTime, fishTextStopTime, id)
      .run();

    return json({
      ok: true,
      member: {
        id,
        display_name: displayName,
        nickname,
        avatar_id: avatarId,
        member_type: memberType,
        sort_order: sortOrder,
        active,
        phone_number: phoneNumber,
        receives_fish_texts: receivesFishTexts,
        fish_text_start_time: fishTextStartTime,
        fish_text_stop_time: fishTextStopTime,
      },
    });
  }

  const result = await db
    .prepare(
      `INSERT INTO family_members (display_name, nickname, avatar_id, member_type, sort_order, active, phone_number, receives_fish_texts, fish_text_start_time, fish_text_stop_time)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(displayName, nickname, avatarId, memberType, sortOrder, active, phoneNumber, receivesFishTexts, fishTextStartTime, fishTextStopTime)
    .run();

  return json({
    ok: true,
    member: {
      id: result.meta.last_row_id,
      display_name: displayName,
      nickname,
      avatar_id: avatarId,
      member_type: memberType,
      sort_order: sortOrder,
      active,
      phone_number: phoneNumber,
      receives_fish_texts: receivesFishTexts,
      fish_text_start_time: fishTextStartTime,
      fish_text_stop_time: fishTextStopTime,
    },
  });
}

async function deleteMember(db: D1Database, id: number) {
  const member = await db
    .prepare("SELECT id FROM family_members WHERE id = ?")
    .bind(id)
    .first<{ id: number }>();

  if (!member) {
    return badRequest("Member was not found.");
  }

  await db.batch([
    db
      .prepare(
        `UPDATE family_members
         SET active = 0, updated_at = datetime('now')
         WHERE id = ?`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE chores
         SET assigned_member_id = NULL, updated_at = datetime('now')
         WHERE assigned_member_id = ?`,
      )
      .bind(id),
    db
      .prepare(
        `UPDATE chore_assignments
         SET active = 0, updated_at = datetime('now')
         WHERE family_member_id = ?`,
      )
      .bind(id),
  ]);

  return json({ ok: true, member: { id, active: 0 } });
}

async function deleteChore(db: D1Database, id: number) {
  const chore = await db
    .prepare("SELECT id FROM chores WHERE id = ?")
    .bind(id)
    .first<{ id: number }>();

  if (!chore) {
    return badRequest("Chore was not found.");
  }

  await db
    .prepare(
      `UPDATE chores
       SET active = 0, updated_at = datetime('now')
       WHERE id = ?`,
    )
    .bind(id)
    .run();

  return json({ ok: true, chore: { id, active: 0 } });
}

async function saveChore(request: Request, db: D1Database, id: number | null) {
  const body = await readJson(request);
  const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
  const description = typeof body.description === "string" && body.description.trim() ? body.description.trim().slice(0, 500) : null;
  // Frequency no longer does anything; default it so the parent form need not send one.
  const frequencyType = isFrequencyType(body.frequency_type) ? body.frequency_type : "as_needed";
  const assignmentMode = isAssignmentMode(body.assignment_mode) ? body.assignment_mode : "household_anyone";
  const assignmentMemberIds =
    assignmentMode === "household_anyone"
      ? []
      : asPositiveIntegerList(body.assignment_member_ids).length > 0
        ? asPositiveIntegerList(body.assignment_member_ids)
        : asPositiveInteger(body.assigned_member_id)
          ? [asPositiveInteger(body.assigned_member_id) as number]
          : [];
  const assignedMemberId = assignmentMode === "assigned_individual" ? assignmentMemberIds[0] ?? null : null;
  const alertIfOverdue = asActiveFlag(body.alert_if_overdue, 0);
  const needsReminder = asActiveFlag(body.needs_reminder, 0);
  const feedsAquarium = asActiveFlag(body.feeds_aquarium, 1);
  const active = asActiveFlag(body.active);

  if (!name) {
    return badRequest("Chore name is required.");
  }

  if (assignmentMode === "assigned_individual" && assignmentMemberIds.length !== 1) {
    return badRequest("Choose one assigned family member.");
  }

  if (assignmentMode === "per_person" && assignmentMemberIds.length === 0) {
    return badRequest("Choose at least one family member.");
  }

  for (const memberId of assignmentMemberIds) {
    const member = await getActiveMember(db, memberId);
    if (!member) return badRequest("Assigned member was not found.");
  }

  if (id) {
    await db
      .prepare(
        `UPDATE chores
         SET name = ?,
             description = ?,
             frequency_type = ?,
             assignment_mode = ?,
             assigned_member_id = ?,
             alert_if_overdue = ?,
             needs_reminder = ?,
             feeds_aquarium = ?,
             active = ?,
             updated_at = datetime('now')
         WHERE id = ?`,
      )
      .bind(name, description, frequencyType, assignmentMode, assignedMemberId, alertIfOverdue, needsReminder, feedsAquarium, active, id)
      .run();

    await replaceChoreAssignments(db, id, assignmentMemberIds);

    return json({ ok: true, chore: { id, name, description, frequency_type: frequencyType, assignment_mode: assignmentMode, assigned_member_id: assignedMemberId, assignment_member_ids: assignmentMemberIds, alert_if_overdue: alertIfOverdue, needs_reminder: needsReminder, feeds_aquarium: feedsAquarium, active } });
  }

  const result = await db
    .prepare(
      `INSERT INTO chores
        (name, description, frequency_type, assignment_mode, assigned_member_id, alert_if_overdue, needs_reminder, feeds_aquarium, active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(name, description, frequencyType, assignmentMode, assignedMemberId, alertIfOverdue, needsReminder, feedsAquarium, active)
    .run();

  const choreId = Number(result.meta.last_row_id);
  await replaceChoreAssignments(db, choreId, assignmentMemberIds);

  return json({
    ok: true,
    chore: { id: choreId, name, description, frequency_type: frequencyType, assignment_mode: assignmentMode, assigned_member_id: assignedMemberId, assignment_member_ids: assignmentMemberIds, alert_if_overdue: alertIfOverdue, needs_reminder: needsReminder, feeds_aquarium: feedsAquarium, active },
  });
}

async function replaceChoreAssignments(db: D1Database, choreId: number, memberIds: number[]) {
  await db
    .prepare(
      `UPDATE chore_assignments
       SET active = 0, updated_at = datetime('now')
       WHERE chore_id = ?`,
    )
    .bind(choreId)
    .run();

  for (const memberId of memberIds) {
    await db
      .prepare(
        `INSERT INTO chore_assignments (chore_id, family_member_id, active, updated_at)
         VALUES (?, ?, 1, datetime('now'))
         ON CONFLICT(chore_id, family_member_id)
         DO UPDATE SET active = 1, updated_at = datetime('now')`,
      )
      .bind(choreId, memberId)
      .run();
  }
}

async function listNotes(db: D1Database, includeInactive = false) {
  const { results } = await db
    .prepare(
      `SELECT id, note_type, text, active, created_at, updated_at
       FROM household_notes
       ${includeInactive ? "" : "WHERE active = 1"}
       ORDER BY active DESC, updated_at DESC, id DESC`,
    )
    .all();

  return json({ ok: true, notes: results });
}

async function saveNote(request: Request, db: D1Database, id: number | null) {
  const body = await readJson(request);
  const noteType =
    body.note_type === "shopping" || body.note_type === "reminder" || body.note_type === "note"
      ? body.note_type
      : "note";
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 300) : "";
  const active = asActiveFlag(body.active);

  if (!text) {
    return badRequest("Note text is required.");
  }

  if (id) {
    await db
      .prepare(
        `UPDATE household_notes
         SET note_type = ?, text = ?, active = ?, updated_at = datetime('now')
         WHERE id = ?`,
      )
      .bind(noteType, text, active, id)
      .run();

    return json({ ok: true, note: { id, note_type: noteType, text, active } });
  }

  const result = await db
    .prepare(
      `INSERT INTO household_notes (note_type, text, active)
       VALUES (?, ?, ?)`,
    )
    .bind(noteType, text, active)
    .run();

  return json({ ok: true, note: { id: result.meta.last_row_id, note_type: noteType, text, active } });
}

async function getAquariumConfig(db: D1Database) {
  const state = await getAquariumState(db);
  return json({ ok: true, config: state });
}

async function saveAquariumConfig(request: Request, db: D1Database) {
  await ensureAquarium(db);

  const body = await readJson(request);
  const current = await getAquariumState(db);
  const maxFoodReserve = Math.max(1, asInteger(body.max_food_reserve, current.max_food_reserve));
  const startingFoodReserve = Math.max(0, Math.min(maxFoodReserve, asInteger(body.starting_food_reserve, current.starting_food_reserve)));
  const dailyFoodConsumption = Math.max(0, asInteger(body.daily_food_consumption, current.daily_food_consumption));
  const creatureUnlockInterval = Math.max(1, asInteger(body.creature_unlock_interval, current.creature_unlock_interval));
  const eggIncubationMinutes = Math.max(0, asInteger(body.egg_incubation_minutes, current.egg_incubation_minutes));
  const growthDays = Math.max(0, asInteger(body.growth_days, current.growth_days));
  const foodReserve =
    typeof body.food_reserve === "number" || typeof body.food_reserve === "string"
      ? Math.max(0, Math.min(maxFoodReserve, asInteger(body.food_reserve, current.food_reserve)))
      : Math.min(current.food_reserve, maxFoodReserve);

  await db
    .prepare(
      `UPDATE aquarium_state
       SET food_reserve = ?,
           starting_food_reserve = ?,
           max_food_reserve = ?,
           daily_food_consumption = ?,
           creature_unlock_interval = ?,
           egg_incubation_minutes = ?,
           growth_days = ?,
           updated_at = datetime('now')
       WHERE id = 1`,
    )
    .bind(
      foodReserve,
      startingFoodReserve,
      maxFoodReserve,
      dailyFoodConsumption,
      creatureUnlockInterval,
      eggIncubationMinutes,
      growthDays,
    )
    .run();

  const updated = await getAquariumState(db);
  return json({ ok: true, config: updated });
}

async function exportData(db: D1Database) {
  const [
    members,
    chores,
    assignments,
    completions,
    sessions,
    notes,
    aquariumState,
    aquariumCreatures,
    aquariumHookCaptures,
    aquariumEggs,
    aquariumEvents,
    appSettings,
  ] = await Promise.all([
    db.prepare("SELECT * FROM family_members ORDER BY sort_order, id").all(),
    db.prepare("SELECT * FROM chores ORDER BY active DESC, id").all(),
    db.prepare("SELECT * FROM chore_assignments ORDER BY chore_id, family_member_id").all(),
    db.prepare("SELECT * FROM chore_completions ORDER BY completed_at DESC, id DESC LIMIT 1000").all(),
    db.prepare("SELECT id, mode, member_id, device_label, created_at, last_seen_at FROM device_sessions ORDER BY last_seen_at DESC LIMIT 500").all(),
    db.prepare("SELECT * FROM household_notes ORDER BY updated_at DESC, id DESC").all(),
    db.prepare("SELECT * FROM aquarium_state WHERE id = 1").all(),
    db.prepare("SELECT * FROM aquarium_creatures ORDER BY created_at, id").all(),
    db.prepare("SELECT * FROM aquarium_hook_captures ORDER BY created_at DESC, id DESC").all(),
    db.prepare("SELECT * FROM aquarium_eggs ORDER BY created_at, id").all(),
    db.prepare("SELECT * FROM aquarium_events ORDER BY created_at DESC, id DESC LIMIT 500").all(),
    getAppSettings(db),
  ]);

  return json({
    ok: true,
    exportedAt: new Date().toISOString(),
    members: members.results,
    chores: chores.results,
    choreAssignments: assignments.results,
    completions: completions.results,
    deviceSessions: sessions.results,
    notes: notes.results,
    aquariumState: aquariumState.results,
    aquariumCreatures: aquariumCreatures.results,
    aquariumHookCaptures: aquariumHookCaptures.results,
    aquariumEggs: aquariumEggs.results,
    aquariumEvents: aquariumEvents.results,
    appSettings,
  });
}

// ---- Story engine ------------------------------------------------------
// Comic scenes unlocked by chores, paced by a per-scene release calendar.

type StorySeriesRow = {
  id: number;
  slug: string;
  title: string;
  total_scenes: number;
  start_date: string;
  status: string;
};

type StorySceneRow = {
  id: number;
  scene_order: number;
  release_offset_days: number;
  title: string;
  setting: string;
  script: string;
};

function parseDateToUtc(dateStr: string): number {
  const [y, m, d] = String(dateStr).split("-").map((part) => Number(part));
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function daysBetween(startDate: string, todayDate: string): number {
  const start = parseDateToUtc(startDate);
  const today = parseDateToUtc(todayDate);
  if (Number.isNaN(start) || Number.isNaN(today)) return 0;
  return Math.floor((today - start) / 86400000);
}

function addDaysToDate(dateStr: string, days: number): string {
  const next = new Date(parseDateToUtc(dateStr) + days * 86400000);
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  const d = String(next.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

async function getActiveStorySeries(db: D1Database): Promise<StorySeriesRow | null> {
  return await db
    .prepare(
      "SELECT id, slug, title, total_scenes, start_date, status FROM story_series WHERE status = 'active' ORDER BY id LIMIT 1",
    )
    .first<StorySeriesRow>();
}

async function getStorySceneRows(db: D1Database, seriesId: number): Promise<StorySceneRow[]> {
  const { results } = await db
    .prepare(
      "SELECT id, scene_order, release_offset_days, title, setting, script FROM story_scenes WHERE series_id = ? ORDER BY scene_order",
    )
    .bind(seriesId)
    .all<StorySceneRow>();
  return results ?? [];
}

async function getStorySeriesRows(db: D1Database): Promise<StorySeriesRow[]> {
  const { results } = await db
    .prepare("SELECT id, slug, title, total_scenes, start_date, status FROM story_series ORDER BY status = 'active' DESC, id")
    .all<StorySeriesRow>();
  return results ?? [];
}

// Story progress is shared by the whole household: the pointer is the MAX
// unlocked_index across all active children.
async function getHouseholdUnlockedIndex(db: D1Database, seriesId: number): Promise<number> {
  const row = await db
    .prepare(
      `SELECT COALESCE(MAX(sp.unlocked_index), 1) AS unlocked_index
       FROM story_progress sp
       JOIN family_members fm ON fm.id = sp.member_id
       WHERE sp.series_id = ?
        AND fm.member_type = 'child'
        AND fm.active = 1`,
    )
    .bind(seriesId)
    .first<{ unlocked_index: number }>();
  return Math.max(1, Number(row?.unlocked_index ?? 1));
}

function parseSceneScript(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    return { narration: "", beats: [] };
  }
}

function countReleasedScenes(scenes: StorySceneRow[], daysSinceStart: number): number {
  return scenes.filter((scene) => scene.release_offset_days <= daysSinceStart).length;
}

// memberId is accepted for API compatibility; progress is household-shared.
async function getStoryForMember(db: D1Database, _memberId: number | null) {
  const series = await getActiveStorySeries(db);
  if (!series) {
    return {
      ok: true,
      series: null,
      releasedCount: 0,
      accessibleCount: 0,
      totalScenes: 0,
      nextReleaseDate: null,
      canUnlockMore: false,
      scenes: [],
    };
  }

  const calendar = getHouseholdCalendar();
  const scenes = await getStorySceneRows(db, series.id);
  // Two clocks: the release calendar gates the frontier (nobody can binge past it),
  // and the per-member chore clock gates how far each member has caught up to it.
  const daysSinceStart = daysBetween(series.start_date, calendar.todayDate);
  const releasedCount = Math.max(1, Math.min(scenes.length, countReleasedScenes(scenes, daysSinceStart)));
  // Progress is household-shared, so every member (and the communal aquarium
  // page) sees the same story position regardless of memberId.
  const unlocked = await getHouseholdUnlockedIndex(db, series.id);
  const accessibleCount = Math.min(releasedCount, Math.max(unlocked, 1));
  const nextScene = scenes.find((scene) => scene.release_offset_days > daysSinceStart);
  const nextReleaseDate = nextScene ? addDaysToDate(series.start_date, nextScene.release_offset_days) : null;

  const accessibleScenes = scenes.slice(0, accessibleCount).map((scene) => ({
    scene_order: scene.scene_order,
    title: scene.title,
    setting: scene.setting,
    script: parseSceneScript(scene.script),
  }));

  return {
    ok: true,
    series: { slug: series.slug, title: series.title, total_scenes: series.total_scenes || scenes.length },
    releasedCount,
    accessibleCount,
    totalScenes: scenes.length,
    nextReleaseDate,
    canUnlockMore: accessibleCount < releasedCount,
    scenes: accessibleScenes,
  };
}

// Story unlock rule: each UNIQUE child who completes at least one chore today
// unlocks one scene for the household. The trigger is the child's FIRST chore
// of the day — extra chores by the same child do not unlock more scenes. With
// N active children, at most N scenes can unlock per day, and the release
// calendar (frontier) still caps everything, so nobody can binge ahead.
// Progress is household-shared. (docs/features/STORY_ENGINE.md §mechanic)
async function advanceStoryProgressForCompletion(db: D1Database, memberId: number) {
  const series = await getActiveStorySeries(db);
  if (!series) return null;

  const calendar = getHouseholdCalendar();
  const scenes = await getStorySceneRows(db, series.id);
  if (scenes.length === 0) return null;

  const daysSinceStart = daysBetween(series.start_date, calendar.todayDate);
  const releasedCount = Math.max(1, Math.min(scenes.length, countReleasedScenes(scenes, daysSinceStart)));

  // This runs AFTER the completion insert, so a count of exactly 1 means this
  // was the member's first completed chore of the day.
  const todayCountRow = await db
    .prepare(
      `SELECT COUNT(*) AS completed_count
       FROM chore_completions
       WHERE completed_by_member_id = ?
        AND completed_at >= ?
        AND completed_at < ?`,
    )
    .bind(memberId, calendar.todayStart, calendar.todayEnd)
    .first<{ completed_count: number }>();
  const isFirstChoreToday = Number(todayCountRow?.completed_count ?? 0) === 1;

  const previousIndex = await getHouseholdUnlockedIndex(db, series.id);

  if (!isFirstChoreToday || previousIndex >= releasedCount) {
    return {
      seriesSlug: series.slug,
      unlockedIndex: Math.min(previousIndex, releasedCount),
      releasedCount,
      caughtUp: previousIndex >= releasedCount,
      newlyUnlocked: false,
    };
  }

  // Advance the household pointer by one scene. The new index is computed
  // inside the statement so two children unlocking near-simultaneously are
  // each counted (D1 serializes statements).
  await db
    .prepare(
      `INSERT INTO story_progress (member_id, series_id, unlocked_index, last_unlocked_at)
       VALUES (
         ?, ?,
         MIN(
           ?,
           1 + (SELECT COALESCE(MAX(sp.unlocked_index), 1)
                FROM story_progress sp
                JOIN family_members fm ON fm.id = sp.member_id
                WHERE sp.series_id = ?
                 AND fm.member_type = 'child'
                 AND fm.active = 1)
         ),
         datetime('now')
       )
       ON CONFLICT(member_id, series_id)
       DO UPDATE SET unlocked_index = MAX(story_progress.unlocked_index, excluded.unlocked_index),
                     last_unlocked_at = datetime('now')`,
    )
    .bind(memberId, series.id, releasedCount, series.id)
    .run();

  const unlockedIndex = await getHouseholdUnlockedIndex(db, series.id);

  return {
    seriesSlug: series.slug,
    unlockedIndex,
    releasedCount,
    caughtUp: unlockedIndex >= releasedCount,
    newlyUnlocked: unlockedIndex > previousIndex,
  };
}

async function getAllStoryScenes(db: D1Database, slug: string | null) {
  const seriesList = await getStorySeriesRows(db);
  const series = slug
    ? seriesList.find((storySeries) => storySeries.slug === slug) ?? null
    : seriesList.find((storySeries) => storySeries.status === "active") ?? seriesList[0] ?? null;
  if (!series) return { ok: true, series: null, seriesList: [], scenes: [] };
  const scenes = await getStorySceneRows(db, series.id);
  return {
    ok: true,
    series: { slug: series.slug, title: series.title, total_scenes: series.total_scenes || scenes.length, status: series.status },
    seriesList: seriesList.map((storySeries) => ({
      slug: storySeries.slug,
      title: storySeries.title,
      total_scenes: storySeries.total_scenes,
      status: storySeries.status,
    })),
    scenes: scenes.map((scene) => ({
      scene_order: scene.scene_order,
      title: scene.title,
      setting: scene.setting,
      script: parseSceneScript(scene.script),
    })),
  };
}

async function handleApiRequest(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const memberMatch = url.pathname.match(/^\/api\/admin\/members\/(\d+)$/);
    const memberChoresMatch = url.pathname.match(/^\/api\/members\/(\d+)\/chores$/);
    const memberBugsMatch = url.pathname.match(/^\/api\/members\/(\d+)\/bugs$/);
    const earnedBugRemoveMatch = url.pathname.match(/^\/api\/bugs\/(\d+)\/remove$/);
    const choreMatch = url.pathname.match(/^\/api\/admin\/chores\/(\d+)$/);
    const noteMatch = url.pathname.match(/^\/api\/admin\/notes\/(\d+)$/);

    if (url.pathname === "/health" || url.pathname === "/api/health") {
      return json({
        ok: true,
        service: "family-chores-api",
        phase: "phase-3-household-beta",
      });
    }

    if (request.method === "GET" && url.pathname === "/api/members") {
      return listMembers(env.DB);
    }

    if (request.method === "GET" && url.pathname === "/api/chores") {
      return listChores(env.DB);
    }

    if (request.method === "GET" && memberChoresMatch) {
      const member = await getActiveMember(env.DB, Number(memberChoresMatch[1]));
      if (!member) return badRequest("Member was not found.");
      // Same list for everyone: no chore is reserved for a particular member.
      return listChores(env.DB);
    }

    if (request.method === "GET" && memberBugsMatch) {
      return listMemberBugs(env.DB, Number(memberBugsMatch[1]));
    }

    if (request.method === "POST" && earnedBugRemoveMatch) {
      return removeEarnedBug(request, env.DB, Number(earnedBugRemoveMatch[1]));
    }

    if (request.method === "GET" && url.pathname === "/api/today") {
      return todayView(env.DB);
    }

    if (request.method === "GET" && url.pathname === "/api/status") {
      return householdStatus(env.DB);
    }

    if (request.method === "GET" && url.pathname === "/api/settings") {
      return listAppSettings(env.DB);
    }

    if (request.method === "GET" && url.pathname === "/api/aquarium") {
      return listAquarium(env.DB, env, url.searchParams.get("debug") === "1");
    }

    if (request.method === "GET" && url.pathname === "/api/aquarium/leaderboard") {
      const range = url.searchParams.get("range") ?? "today";
      if (!isAquariumLeaderboardRange(range)) return badRequest("Unknown leaderboard range.");
      return listAquariumLeaderboard(env.DB, range);
    }

    if (request.method === "POST" && url.pathname === "/api/aquarium/hook-take") {
      return takeAquariumFishFromHook(request, env.DB, env);
    }

    if (request.method === "POST" && url.pathname === "/api/aquarium/periscope-photos") {
      return recordAquariumPeriscopePhoto(request, env);
    }

    if (request.method === "POST" && url.pathname === "/api/aquarium/turtle/pearl") {
      return catchAquariumTurtlePearl(env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/aquarium/cat-sightings") {
      return recordAquariumCatSighting(request, env);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/aquarium/turtle") {
      if (!requireParentPin(request, env)) return unauthorized();
      return overrideAquariumTurtle(request, env.DB);
    }

    if (request.method === "GET" && url.pathname === "/api/notes") {
      return listNotes(env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/notes") {
      return saveNote(request, env.DB, null);
    }

    if (request.method === "POST" && url.pathname === "/api/fish-notifications/current-mode") {
      // Always require the parent PIN — test mode must not open an
      // unauthenticated SMS-sending endpoint to the internet.
      if (!requireParentPin(request, env)) {
        return unauthorized();
      }

      const result = await sendCurrentAquariumModeNotification(env);
      if (!result.sent && !result.skipped) {
        return json({ ok: false, error: result.errorMessage ?? "Text send failed.", result }, { status: 500 });
      }

      return json({ ok: true, result });
    }

    if (request.method === "POST" && url.pathname === "/api/completions") {
      return recordCompletion(request, env, ctx);
    }

    if (request.method === "GET" && url.pathname === "/api/story/scenes") {
      return json(await getAllStoryScenes(env.DB, url.searchParams.get("slug")));
    }

    if (request.method === "GET" && url.pathname === "/api/story") {
      const memberIdParam = url.searchParams.get("memberId");
      const memberId = memberIdParam ? asPositiveInteger(memberIdParam) : null;
      return json(await getStoryForMember(env.DB, memberId));
    }

    // Public "Nemo-Cam" periscope photos: /api/fish-image/periscope/<id>.jpg
    if (request.method === "GET" && url.pathname.startsWith("/api/fish-image/periscope/") && url.pathname.endsWith(".jpg")) {
      const rawId = url.pathname.slice("/api/fish-image/periscope/".length, -".jpg".length);
      const photoId = /^[0-9]{1,12}$/.test(rawId) ? Number(rawId) : null;
      if (!photoId) {
        return json({ error: "Unknown fish image." }, { status: 404 });
      }
      return getAquariumPeriscopePhotoImage(env.DB, photoId);
    }

    // Public BennyFish MMS images (Twilio fetches these; no auth, cache hard).
    if (request.method === "GET" && url.pathname.startsWith("/api/fish-image/benny-") && url.pathname.endsWith(".png")) {
      const imageMood = url.pathname.slice("/api/fish-image/benny-".length, -".png".length);
      if (!isBennyImageMood(imageMood)) {
        return json({ error: "Unknown fish image." }, { status: 404 });
      }
      return new Response(getBennyImagePng(imageMood), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, immutable",
          ...corsHeaders,
        },
      });
    }

    if (request.method === "GET" && url.pathname === "/api/aquarium/bottle-note") {
      return getBottleNote(env.DB);
    }

    // Public Evening Edition MMS art: /api/fish-image/evening-<series>-<good|bad>-<n>.png
    if (request.method === "GET" && url.pathname.startsWith("/api/fish-image/evening-") && url.pathname.endsWith(".png")) {
      const name = url.pathname.slice("/api/fish-image/".length, -".png".length);
      if (!isEveningArtName(name)) {
        return json({ error: "Unknown fish image." }, { status: 404 });
      }
      return new Response(getEveningArtPng(name), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, immutable",
          ...corsHeaders,
        },
      });
    }

    // Public MMS art for the other texting fish: /api/fish-image/<species>-<mood>.png
    if (request.method === "GET" && url.pathname.startsWith("/api/fish-image/") && url.pathname.endsWith(".png")) {
      const name = url.pathname.slice("/api/fish-image/".length, -".png".length);
      const dash = name.indexOf("-");
      const species = dash > 0 ? name.slice(0, dash) : "";
      const imageMood = dash > 0 ? name.slice(dash + 1) : "";
      if (isTexterSpecies(species) && isTexterImageMood(imageMood)) {
        return new Response(getTexterImagePng(species, imageMood), {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=31536000, immutable",
            ...corsHeaders,
          },
        });
      }
    }

    // Public "Worm & Hook" MISSING-poster MMS images, one per hookable species.
    if (request.method === "GET" && url.pathname.startsWith("/api/fish-image/hook-") && url.pathname.endsWith(".png")) {
      const species = url.pathname.slice("/api/fish-image/hook-".length, -".png".length);
      if (!isHookImageSpecies(species)) {
        return json({ error: "Unknown fish image." }, { status: 404 });
      }
      return new Response(getHookImagePng(species), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, immutable",
          ...corsHeaders,
        },
      });
    }

    if (url.pathname.startsWith("/api/admin/") && !requireParentPin(request, env)) {
      return unauthorized();
    }

    // The OpenAI client the talking fish lab and the talking tank share. Only with a key.
    const fishTalkOpenAi = () =>
      env.OPENAI_API_KEY
        ? createFishTalkOpenAi(env.OPENAI_API_KEY, {
            models: {
              voice: env.FISH_TALK_OPENAI_VOICE_MODEL,
              transcription: env.FISH_TALK_OPENAI_TRANSCRIPTION_MODEL,
              reply: env.FISH_TALK_OPENAI_REPLY_MODEL,
            },
          })
        : undefined;
    const withCors = (response: Response) => {
      const headers = new Headers(response.headers);
      for (const [name, value] of Object.entries(corsHeaders)) headers.set(name, value);
      return new Response(response.body, { status: response.status, headers });
    };

    // Talking fish lab (voices, transcription, replies). PIN already checked.
    if (url.pathname.startsWith(FISH_TALK_PREFIX)) {
      // A talking tank open house (./tankTalk.ts) doubles the lab's daily call limit as well.
      const openHouseRow = await env.DB.prepare("SELECT value FROM app_settings WHERE key = ?1")
        .bind(tankTalkKeys.openHouse)
        .first<{ value: string }>();
      const openHouse = openHouseUntil(parseOpenHouse(openHouseRow?.value), Date.now()) !== null;
      return withCors(
        await handleFishTalkRequest(request, env, url.pathname, {
          ...createFishTalkStore(env.DB),
          // Until there is a key the lab runs on Workers AI alone.
          openai: fishTalkOpenAi(),
          limitFactor: openHouse ? openHouseFactor : 1,
        }),
      );
    }

    // The talking tank (./tankTalk.ts): the tank's own routes take the tablet's
    // key instead of the PIN; Parent setup's side is under /api/admin/, so the
    // PIN is already checked.
    if (url.pathname.startsWith(TANK_TALK_PREFIX) || url.pathname === TANK_TALK_ADMIN_PATH || url.pathname.startsWith(`${TANK_TALK_ADMIN_PATH}/`)) {
      const settingsRow = (key: string) => env.DB.prepare("SELECT value FROM app_settings WHERE key = ?1").bind(key).first<{ value: string }>();
      const deps: TankTalkDeps = {
        read: async (key) => (await settingsRow(key))?.value ?? null,
        write: async (key, value) => {
          await env.DB.prepare(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES (?1, ?2, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          )
            .bind(key, value)
            .run();
        },
        addToDay: async (key, day, amount) => {
          await env.DB.prepare(addToDayCounterSql).bind(key, day, Math.round(amount)).run();
        },
        // The lab's own checks, without its daily call limit: the tank has a spending cap of its own.
        lab: (route, labRequest) =>
          handleFishTalkRequest(labRequest, env, `${FISH_TALK_PREFIX}${route}`, {
            openai: fishTalkOpenAi(),
            counter: { take: async () => true, read: async () => 0 },
          }),
        defer: (work) => ctx.waitUntil(work.catch((error) => console.warn("Talking tank bookkeeping failed", error))),
        openAiReady: Boolean(env.OPENAI_API_KEY),
        log: createTankTalkLogStore(env.DB),
      };
      return withCors(
        url.pathname.startsWith(TANK_TALK_PREFIX)
          ? await handleTankTalkRequest(request, url.pathname, deps)
          : await handleTankTalkAdminRequest(request, url.pathname, deps),
      );
    }

    if (request.method === "GET" && url.pathname === "/api/admin/members") {
      return listMembers(env.DB, true, true);
    }

    if (request.method === "GET" && url.pathname === "/api/admin/completions") {
      return recentCompletions(env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/members") {
      return saveMember(request, env.DB, null);
    }

    if (request.method === "PUT" && memberMatch) {
      return saveMember(request, env.DB, Number(memberMatch[1]));
    }

    if (request.method === "DELETE" && memberMatch) {
      return deleteMember(env.DB, Number(memberMatch[1]));
    }

    if (request.method === "GET" && url.pathname === "/api/admin/chores") {
      return listAdminChores(env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/chores") {
      return saveChore(request, env.DB, null);
    }

    if (request.method === "PUT" && choreMatch) {
      return saveChore(request, env.DB, Number(choreMatch[1]));
    }

    if (request.method === "DELETE" && choreMatch) {
      return deleteChore(env.DB, Number(choreMatch[1]));
    }

    if (request.method === "GET" && url.pathname === "/api/admin/notes") {
      return listNotes(env.DB, true);
    }

    if (request.method === "PUT" && url.pathname === "/api/admin/settings") {
      return saveAppSettings(request, env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/notes") {
      return saveNote(request, env.DB, null);
    }

    if (request.method === "PUT" && noteMatch) {
      return saveNote(request, env.DB, Number(noteMatch[1]));
    }

    if (request.method === "GET" && url.pathname === "/api/admin/aquarium-config") {
      return getAquariumConfig(env.DB);
    }

    if (request.method === "PUT" && url.pathname === "/api/admin/aquarium-config") {
      return saveAquariumConfig(request, env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/aquarium-panic") {
      return triggerAquariumPanic(env.DB);
    }

    if (request.method === "DELETE" && url.pathname === "/api/admin/aquarium-panic") {
      return clearAquariumPanic(env.DB);
    }

    if (request.method === "POST" && url.pathname === "/api/admin/aquarium-everything-good") {
      return triggerAquariumEverythingGood(env.DB);
    }

    if (request.method === "GET" && url.pathname === "/api/admin/fish-notifications/status") {
      const calculation = await calculateHungerScore(env.DB);
      return json({
        ok: true,
        sms: {
          enabled: envFlag(env.SMS_ENABLED, true),
          testMode: await isTestModeEnabled(env),
          recipients: await smsRecipients(env),
          diagnostics: await getSmsConfigDiagnostics(env),
        },
        hunger: calculation,
      });
    }

    if (request.method === "GET" && url.pathname === "/api/admin/fish-notifications/history") {
      const requestedLimit = asPositiveInteger(url.searchParams.get("limit") ?? "") ?? 50;
      const requestedOffset = Number(url.searchParams.get("offset") ?? "0");
      const limit = Math.min(Math.max(requestedLimit, 1), 200);
      const offset = Number.isFinite(requestedOffset) && requestedOffset > 0 ? Math.floor(requestedOffset) : 0;
      return json(await listFishNotificationLog(env.DB, limit, offset));
    }

    if (request.method === "POST" && url.pathname === "/api/admin/fish-notifications/run") {
      const result = await runFishHungerNotification(env, "manual_run");
      return json({ ok: true, result });
    }

    if (request.method === "POST" && url.pathname === "/api/admin/fish-notifications/rewards/run") {
      const result = await runFishRewardThankYouNotifications(env, "manual_run");
      return json({ ok: true, result });
    }

    if (request.method === "POST" && url.pathname === "/api/admin/fish-notifications/daily-mood/run") {
      if (EVENING_EDITION_MODE) {
        // Optional ?series=&tier=&art= let a parent preview any series/day.
        const series = url.searchParams.get("series");
        const tier = url.searchParams.get("tier");
        const art = url.searchParams.get("art");
        const result = await runEveningEdition(env, "manual_run", {
          series: isEveningSeries(series) ? series : undefined,
          tier: isEveningTier(tier) ? tier : undefined,
          art: art === null ? undefined : art === "1" || art === "true",
        });
        return json({ ok: true, result });
      }
      const result = await runDailyBennyMoodMessage(env, "manual_run");
      return json({ ok: true, result });
    }

    if (request.method === "POST" && url.pathname === "/api/admin/fish-notifications/test") {
      const result = await sendFishNotification(env, "test", "manual_test");
      return json({ ok: true, result });
    }

    if (request.method === "GET" && url.pathname === "/api/admin/export") {
      return exportData(env.DB);
    }

    return json({ ok: false, error: "Not found" }, { status: 404 });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Catch-all so unhandled errors return JSON with CORS headers instead of
    // an opaque 500 the browser reports as a network failure.
    try {
      return await handleApiRequest(request, env, ctx);
    } catch (error) {
      console.error("Unhandled API error:", error);
      return json({ ok: false, error: "Internal server error." }, { status: 500 });
    }
  },
  // Hourly cron: daily mood + fish hunger + reward thank-you notifications.
  // The evening five-minute cron only hatches eggs. It shares minute :00 with
  // the hourly cron, which used to run every SMS job twice at once (double
  // hunger texts in the evening).
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        if (controller.cron === hourlyCronExpression && (await claimFishSmsTick(env.DB))) {
          // Daily mood first so an 8pm despair check-in suppresses the
          // same-mood hunger text (shared cooldown) instead of doubling it.
          if (EVENING_EDITION_MODE) {
            // One Evening Edition text replaces the mood check-in AND the
            // hunger nudges (group + per-kid).
            await runEveningEdition(env);
          } else {
            await runDailyBennyMoodMessage(env);
            await runFishHungerNotification(env);
          }
          if (!EVENING_EDITION_MODE || EVENING_EDITION_KEEPS_REWARD_THANK_YOU) {
            await runFishRewardThankYouNotifications(env);
          }
        }
        // Eggs are scheduled to the minute inside the 6-8pm window; the
        // five-minute cron in that window makes them hatch on time even when
        // nobody has the tank open.
        await hatchDueEggs(env.DB);
      })().catch((error) => {
        console.error("Scheduled fish SMS failed", error);
      }),
    );
  },
};
