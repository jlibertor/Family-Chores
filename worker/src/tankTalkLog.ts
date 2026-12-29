// Where the talking tank's record of what was said to it is kept: the
// tank_talk_log table (database/migrations/0035). What an entry may hold, and
// the routes that add to the record and read it back, are in ./tankTalk.ts.
//
// Not on the /api/aquarium poll path: one small insert per sentence spoken to
// the tank, and a read only when a parent opens the record.

import type { TankTalkLogRow, TankTalkLogStore } from "./tankTalk";

export const addLogSql = `
  INSERT INTO tank_talk_log (at, device_id, who, child, fish, heard, reply, outcome)
  VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`;
// Newest first, by the primary key: reads only the rows it returns.
export const listLogSql = `
  SELECT id, at, who, child, fish, heard, reply, outcome
  FROM tank_talk_log
  WHERE (?1 IS NULL OR id < ?1)
  ORDER BY id DESC
  LIMIT ?2`;
export const pruneLogSql = `DELETE FROM tank_talk_log WHERE at < ?1`;
export const clearLogSql = `DELETE FROM tank_talk_log`;

/** The slice of D1 this file needs, so the tests can stand in SQLite for it. */
export interface LogDatabase {
  prepare(query: string): {
    bind(...values: unknown[]): {
      run(): Promise<unknown>;
      all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
    };
  };
}

export function createTankTalkLogStore(db: LogDatabase): TankTalkLogStore {
  return {
    add: async (entry, at, deviceId) => {
      await db
        .prepare(addLogSql)
        .bind(at, deviceId, entry.who, entry.child ? 1 : 0, entry.fish, entry.heard, entry.reply, entry.outcome)
        .run();
    },
    list: async (limit, before) => {
      const { results } = await db
        .prepare(listLogSql)
        .bind(before, limit)
        .all<Omit<TankTalkLogRow, "child"> & { child: number }>();
      return results.map((row) => ({ ...row, child: row.child === 1 }));
    },
    prune: async (cutoff) => {
      await db.prepare(pruneLogSql).bind(cutoff).run();
    },
    clear: async () => {
      await db.prepare(clearLogSql).bind().run();
    },
  };
}
