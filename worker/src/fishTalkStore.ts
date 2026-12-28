// Talking fish lab: the two things the lab keeps in D1, both as single rows
// in the existing app_settings table (no migration).
//
//   fish_talk_usage    "YYYY-MM-DD:calls", the paid calls made on a UTC day
//   fish_talk_results  the trial's scorecard as JSON
//
// See ./fishTalk.ts for what uses them.

import type { FishTalkCounter, FishTalkResultsStore } from "./fishTalk";

export const FISH_TALK_USAGE_KEY = "fish_talk_usage";
export const FISH_TALK_RESULTS_KEY = "fish_talk_results";

/** The stored count is "YYYY-MM-DD:calls". Anything else, or another day, counts as none. */
export function parseUsageValue(value: string | null | undefined, day: string): number {
  if (typeof value !== "string" || !value.startsWith(`${day}:`)) return 0;
  const calls = Number(value.slice(day.length + 1));
  return Number.isInteger(calls) && calls > 0 ? calls : 0;
}

/** The slice of D1 this file needs, so the tests can stand in SQLite for it. */
export interface SettingsDatabase {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<{ meta?: { changes?: number } }>;
      first<T = Record<string, unknown>>(): Promise<T | null>;
    };
  };
}

// One atomic statement, so two requests arriving together cannot both take
// the last call. The row is rewritten only while the stored day is an earlier
// one or its count is still under the limit; `changes` says which happened.
export const takeCallSql = `
  INSERT INTO app_settings (key, value, updated_at)
  VALUES (?1, ?2 || ':1', datetime('now'))
  ON CONFLICT(key) DO UPDATE SET
    value = CASE
      WHEN substr(app_settings.value, 1, 10) = ?2
        THEN ?2 || ':' || (CAST(substr(app_settings.value, 12) AS INTEGER) + 1)
      ELSE ?2 || ':1'
    END,
    updated_at = datetime('now')
  WHERE substr(app_settings.value, 1, 10) <> ?2
     OR CAST(substr(app_settings.value, 12) AS INTEGER) < ?3`;

export function createFishTalkStore(db: SettingsDatabase): { counter: FishTalkCounter; results: FishTalkResultsStore } {
  const readValue = async (key: string) => {
    const row = await db.prepare("SELECT value FROM app_settings WHERE key = ?1").bind(key).first<{ value: string }>();
    return row?.value ?? null;
  };

  return {
    counter: {
      async take(day, limit) {
        if (!(limit > 0)) return false;
        const result = await db.prepare(takeCallSql).bind(FISH_TALK_USAGE_KEY, day, limit).run();
        return (result.meta?.changes ?? 0) > 0;
      },
      async read(day) {
        return parseUsageValue(await readValue(FISH_TALK_USAGE_KEY), day);
      },
    },
    results: {
      read: () => readValue(FISH_TALK_RESULTS_KEY),
      async write(value) {
        await db
          .prepare(
            `INSERT INTO app_settings (key, value, updated_at)
             VALUES (?1, ?2, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
          )
          .bind(FISH_TALK_RESULTS_KEY, value)
          .run();
      },
    },
  };
}
