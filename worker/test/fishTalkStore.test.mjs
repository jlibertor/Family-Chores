// The lab's daily counter and saved results, run against real SQLite (D1 is
// SQLite) so the upsert that enforces the limit is tested as written.

import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'

import { FISH_TALK_RESULTS_KEY, FISH_TALK_USAGE_KEY, createFishTalkStore, parseUsageValue } from '../src/fishTalkStore.ts'

/** The slice of the D1 API the store uses, over an in-memory SQLite database. */
function openDatabase() {
  const sqlite = new DatabaseSync(':memory:')
  // The table as migration 0021 creates it.
  sqlite.exec(`CREATE TABLE app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`)
  return {
    sqlite,
    prepare: (query) => ({
      bind: (...values) => ({
        run: async () => ({ meta: { changes: Number(sqlite.prepare(query).run(...values).changes) } }),
        first: async () => sqlite.prepare(query).get(...values) ?? null,
      }),
    }),
  }
}

const stored = (db, key) => db.sqlite.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value ?? null

test('the counter takes calls up to the limit and then refuses', async () => {
  const db = openDatabase()
  const { counter } = createFishTalkStore(db)

  assert.equal(await counter.read('2026-12-27'), 0)
  assert.equal(await counter.take('2026-12-27', 3), true)
  assert.equal(await counter.take('2026-12-27', 3), true)
  assert.equal(await counter.take('2026-12-27', 3), true)
  assert.equal(stored(db, FISH_TALK_USAGE_KEY), '2026-12-27:3')

  assert.equal(await counter.take('2026-12-27', 3), false)
  assert.equal(await counter.take('2026-12-27', 3), false)
  // A refused call is not counted, so the stored value cannot creep past the limit.
  assert.equal(stored(db, FISH_TALK_USAGE_KEY), '2026-12-27:3')
  assert.equal(await counter.read('2026-12-27'), 3)
})

test('a new UTC day starts the count again, in one row', async () => {
  const db = openDatabase()
  const { counter } = createFishTalkStore(db)

  await counter.take('2026-12-27', 1)
  assert.equal(await counter.take('2026-12-27', 1), false)

  assert.equal(await counter.take('2026-12-28', 1), true)
  assert.equal(stored(db, FISH_TALK_USAGE_KEY), '2026-12-28:1')
  assert.equal(await counter.read('2026-12-27'), 0)
  assert.equal(await counter.read('2026-12-28'), 1)
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS rows FROM app_settings').get().rows, 1)
})

test('raising the limit lets calls through again the same day', async () => {
  const db = openDatabase()
  const { counter } = createFishTalkStore(db)
  await counter.take('2026-12-27', 1)
  assert.equal(await counter.take('2026-12-27', 1), false)
  assert.equal(await counter.take('2026-12-27', 2), true)
  assert.equal(await counter.read('2026-12-27'), 2)
})

test('a limit of zero or a damaged stored value never lets a flood through', async () => {
  const db = openDatabase()
  const { counter } = createFishTalkStore(db)
  assert.equal(await counter.take('2026-12-27', 0), false)
  assert.equal(stored(db, FISH_TALK_USAGE_KEY), null)

  // Someone edits the row by hand: the count restarts rather than failing.
  db.sqlite.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?)').run(FISH_TALK_USAGE_KEY, 'garbage')
  assert.equal(await counter.read('2026-12-27'), 0)
  assert.equal(await counter.take('2026-12-27', 2), true)
  assert.equal(stored(db, FISH_TALK_USAGE_KEY), '2026-12-27:1')
})

test('many calls at once never take more than the limit', async () => {
  const db = openDatabase()
  const { counter } = createFishTalkStore(db)
  const taken = await Promise.all(Array.from({ length: 25 }, () => counter.take('2026-12-27', 10)))
  assert.equal(taken.filter(Boolean).length, 10)
  assert.equal(await counter.read('2026-12-27'), 10)
})

test('results are written over each other and leave the counter alone', async () => {
  const db = openDatabase()
  const { counter, results } = createFishTalkStore(db)
  await counter.take('2026-12-27', 5)

  assert.equal(await results.read(), null)
  await results.write('{"savedAt":"first"}')
  await results.write('{"savedAt":"second"}')
  assert.equal(await results.read(), '{"savedAt":"second"}')
  assert.equal(stored(db, FISH_TALK_RESULTS_KEY), '{"savedAt":"second"}')
  assert.equal(await counter.read('2026-12-27'), 1)
})

test('parseUsageValue reads only a count for the same day', () => {
  assert.equal(parseUsageValue('2026-12-27:17', '2026-12-27'), 17)
  assert.equal(parseUsageValue('2026-12-26:17', '2026-12-27'), 0)
  assert.equal(parseUsageValue('2026-12-27:', '2026-12-27'), 0)
  assert.equal(parseUsageValue('2026-12-27:-4', '2026-12-27'), 0)
  assert.equal(parseUsageValue('nonsense', '2026-12-27'), 0)
  assert.equal(parseUsageValue(null, '2026-12-27'), 0)
})
