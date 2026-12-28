// D1 bills rows SCANNED, not rows returned, and /api/aquarium is polled all
// day. In September 2026 four queries on that path were each walking a whole
// growing table on every poll, which burned the 5M/day free allowance and took
// the app offline.
//
// These tests rebuild the hot-path schema and assert the query plans stay
// seeks. If someone drops an index, or wraps an indexed column in a function
// again, this fails instead of the family's aquarium.

import assert from 'node:assert/strict'
import test from 'node:test'
import { DatabaseSync } from 'node:sqlite'

const memberName = "COALESCE(NULLIF(TRIM(fm.nickname), ''), fm.display_name)"

function schema() {
  const db = new DatabaseSync(':memory:')
  db.exec(`
    CREATE TABLE family_members (id INTEGER PRIMARY KEY, display_name TEXT, nickname TEXT,
      avatar_id TEXT, member_type TEXT, sort_order INTEGER, active INTEGER DEFAULT 1);
    CREATE TABLE chores (id INTEGER PRIMARY KEY, name TEXT, feeds_aquarium INTEGER DEFAULT 1);
    CREATE TABLE chore_completions (id INTEGER PRIMARY KEY, chore_id INTEGER,
      completed_by_member_id INTEGER, responsible_member_id INTEGER, completed_at TEXT);
    CREATE TABLE fish_notification_history (id INTEGER PRIMARY KEY, notification_type TEXT,
      reason TEXT, status TEXT, message_body TEXT, member_id INTEGER, created_at TEXT);
    CREATE TABLE aquarium_state (id INTEGER PRIMARY KEY, total_chore_completions INTEGER);

    CREATE INDEX idx_chore_completions_completed_at ON chore_completions (completed_at);
    CREATE INDEX idx_chore_completions_chore ON chore_completions (chore_id);
    CREATE INDEX idx_chore_completions_member ON chore_completions (completed_by_member_id);
    CREATE INDEX idx_chore_completions_responsible ON chore_completions (responsible_member_id);
    CREATE INDEX idx_family_members_active_sort ON family_members (active, sort_order);
    CREATE INDEX idx_fish_notification_history_created ON fish_notification_history (created_at);

    -- migrations/0032_leaderboard_read_cost.sql
    CREATE INDEX idx_chore_completions_member_completed_at
      ON chore_completions (completed_by_member_id, completed_at);
  `)
  return db
}

function plan(db, sql) {
  return db
    .prepare(`EXPLAIN QUERY PLAN ${sql}`)
    .all()
    .map((row) => String(row.detail))
}

// Mirrors aquariumLeaderboardStatement() in worker/src/index.ts.
const todayLeaderboard = `
  SELECT fm.id AS member_id, ${memberName} AS member_name, fm.avatar_id, fm.member_type,
    COUNT(cc.id) AS completed_count
  FROM family_members fm
  LEFT JOIN chore_completions cc
    ON cc.completed_by_member_id = fm.id
    AND cc.completed_at >= '2026-09-03 00:00:00'
    AND cc.completed_at < '2026-09-04 00:00:00'
  WHERE fm.active = 1
  GROUP BY fm.id
  ORDER BY completed_count DESC, fm.sort_order, member_name`

test("the polled leaderboard seeks the day, it does not walk all history", () => {
  const db = schema()
  const detail = plan(db, todayLeaderboard).join(' | ')

  assert.ok(
    /idx_chore_completions_member_completed_at/.test(detail),
    `expected the composite index to be used, got: ${detail}`,
  )
  assert.ok(
    /completed_at>/.test(detail),
    `expected the date range to be pushed into the index seek, got: ${detail}`,
  )
  assert.ok(!/SCAN chore_completions/.test(detail), `expected no table scan, got: ${detail}`)
})

test("without the composite index the same query degrades to a full member walk", () => {
  // Proves the index is what is doing the work, so the test above cannot pass
  // for the wrong reason.
  const db = schema()
  db.exec('DROP INDEX idx_chore_completions_member_completed_at')
  const detail = plan(db, todayLeaderboard).join(' | ')

  assert.ok(/idx_chore_completions_member/.test(detail))
  assert.ok(!/completed_at>/.test(detail), 'the date range should NOT be seekable without the composite index')
})

// Mirrors the activeChildCount query in getTodayAquariumParticipation():
// "active children who have recorded a chore in the last 14 days". The EXISTS
// probe must be a seek per child on the composite index, never a walk of the
// completions table — this query runs on every poll.
const activeChildCount = `
  SELECT COUNT(*) AS activeChildCount
  FROM family_members fm
  WHERE fm.active = 1
    AND fm.member_type = 'child'
    AND EXISTS (
      SELECT 1 FROM chore_completions cc
      WHERE cc.completed_by_member_id = fm.id
        AND cc.completed_at >= '2026-08-20 07:00:00'
    )`

test("the participation-window child count probes each child with an index seek", () => {
  const db = schema()
  const detail = plan(db, activeChildCount).join(' | ')

  assert.ok(
    /idx_chore_completions_member_completed_at/.test(detail),
    `expected the composite index for the EXISTS probe, got: ${detail}`,
  )
  assert.ok(/completed_at>/.test(detail), `expected the window pushed into the seek, got: ${detail}`)
  assert.ok(!/SCAN chore_completions/.test(detail), `expected no completions scan, got: ${detail}`)
})

test("the participation-window count keeps the seek even without the composite index", () => {
  // Belt and braces: the older single-column member index still turns the
  // probe into a seek (it just reads that child's whole history), so this can
  // never regress to a full-table scan whichever index survives.
  const db = schema()
  db.exec('DROP INDEX idx_chore_completions_member_completed_at')
  const detail = plan(db, activeChildCount).join(' | ')
  assert.ok(!/SCAN chore_completions/.test(detail), `expected no completions scan, got: ${detail}`)
})

// Mirrors getFishTextActiveUntil() in worker/src/index.ts.
test("the fish-text lookup seeks the index instead of scanning the whole log", () => {
  const db = schema()
  const detail = plan(
    db,
    `SELECT datetime(created_at, '+60 seconds') AS active_until
     FROM fish_notification_history
     WHERE status = 'sent'
      AND message_body IS NOT NULL
      AND created_at >= datetime('now', '-60 seconds')
     ORDER BY created_at DESC, id DESC
     LIMIT 1`,
  ).join(' | ')

  assert.ok(/SEARCH fish_notification_history/.test(detail), `expected a seek, got: ${detail}`)
  assert.ok(!/SCAN fish_notification_history/.test(detail), `expected no full scan, got: ${detail}`)
  assert.ok(!/TEMP B-TREE/.test(detail), `the index should satisfy the ORDER BY, got: ${detail}`)
})

test("wrapping created_at in datetime() is what used to cause the scan", () => {
  const db = schema()
  const detail = plan(
    db,
    `SELECT id FROM fish_notification_history
     WHERE status = 'sent'
      AND datetime(created_at) >= datetime('now', '-60 seconds')
     ORDER BY datetime(created_at) DESC, id DESC
     LIMIT 1`,
  ).join(' | ')

  assert.ok(/SCAN fish_notification_history/.test(detail))
  assert.ok(/TEMP B-TREE/.test(detail))
})

test("a VALUES subquery still runs when INSERT OR IGNORE discards the row", () => {
  // This is why ensureAquarium() now probes the primary key first: the old
  // bootstrap counted every chore completion on every single request.
  const db = schema()
  db.exec('INSERT INTO aquarium_state (id, total_chore_completions) VALUES (1, 0)')
  db.exec("INSERT INTO chore_completions (chore_id, completed_by_member_id, completed_at) VALUES (1, 1, '2026-09-03 08:00:00')")

  const detail = plan(
    db,
    `INSERT OR IGNORE INTO aquarium_state (id, total_chore_completions)
     VALUES (1, COALESCE((SELECT COUNT(*) FROM chore_completions), 0))`,
  ).join(' | ')
  assert.ok(/SCAN chore_completions/.test(detail), `got: ${detail}`)

  const guarded = plan(db, 'SELECT 1 AS present FROM aquarium_state WHERE id = 1').join(' | ')
  assert.ok(/aquarium_state/.test(guarded))
  assert.ok(!/SCAN chore_completions/.test(guarded))
})
