# The D1 read budget

**Status:** fixed 2026-09-03, tested on device, **not deployed**.

On 2026-09-02 Cloudflare mailed us to say the account had blown the D1 free
tier's 5,000,000 `rows_read`/day, and the app started returning errors until the
limit reset at 00:00 UTC. This is what was eating it.

## The thing to understand about D1

**D1 bills rows SCANNED, not rows returned.** `SELECT COUNT(*)` returning a
single number can bill fifty thousand rows. So the cost of a query is the cost
of its *query plan*, and the only way to know it is `EXPLAIN QUERY PLAN`.

The second thing: `/api/aquarium` is polled from every open tab, all day. A
kitchen kiosk left on is ~4,300 polls a day. Anything on that path gets
multiplied by four thousand.

## What was actually happening

Five queries on the polled path each walked an entire growing table, every
20 seconds:

| # | Where | Why it scanned |
| --- | --- | --- |
| 1 | `ensureAquarium()` | `INSERT OR IGNORE ... VALUES (1, (SELECT COUNT(*) FROM chore_completions), ...)`. SQLite evaluates the VALUES row **before** it detects the conflict, so this first-run bootstrap counted every completion on every request, forever. |
| 2 | leaderboard: today | `LEFT JOIN chore_completions ON completed_by_member_id = fm.id AND completed_at >= ? AND < ?`. With only `idx_chore_completions_member`, SQLite seeks to the member then walks **all** their completions ever, discarding the ones outside today. |
| 3 | leaderboard: yesterday | Same shape, same cost. |
| 4 | leaderboard: all time | No date filter at all — the whole table, by design. Served on every poll for a panel that is collapsed by default. |
| 5 | `getFishTextActiveUntil()` | `WHERE datetime(created_at) >= ...  ORDER BY datetime(created_at) DESC`. Wrapping the column in a function hid it from `idx_fish_notification_history_created`: full scan of the whole texting log **plus** a temp B-tree to sort it. |

Two more queries — `yesterdayCompletions` and the `moodDebug` completion list —
were three-table joins computed on every poll for payload **the frontend never
read**. Both were only ever declared in a type.

Estimated at the family's current data size: ~3,800 rows per poll × ~4,300 polls
= **~16M rows/day, about 325% of the allowance.** The shape of the problem is
worse than the size: cost #1-#4 grow with the family's history, so every chore
the kids ever complete makes every future poll more expensive.

## The fixes

1. **`ensureAquarium()` probes the primary key first** and returns before the
   bootstrap INSERT. One row instead of a full scan.
2. **`migrations/0032`: `idx_chore_completions_member_completed_at`** on
   `(completed_by_member_id, completed_at)`. Today's leaderboard now plans as
   `SEARCH cc USING COVERING INDEX ... (completed_by_member_id=? AND
   completed_at>? AND completed_at<?)` — it seeks straight to the day and never
   touches the table.
3. **Yesterday and all-time moved to `GET /api/aquarium/leaderboard?range=`**,
   fetched by the frontend only when someone taps that tab. They are also always
   freshly counted now, instead of being up to 20 seconds stale.
4. **`getFishTextActiveUntil()` compares the bare column.** `created_at` is
   stored as `YYYY-MM-DD HH:MM:SS`, which compares and sorts correctly as text,
   so the index does the work and the ORDER BY comes free.
5. **The diagnostics are opt-in** at `/api/aquarium?debug=1`. Nothing is lost —
   the smoke test asks for them explicitly.
6. **The poll is 30s, not 20s, and skips hidden tabs.** It catches up
   immediately on `visibilitychange`, so a kiosk waking up is still current. 30s
   rather than 60s because the "a fish is texting" phone only stays up for a
   minute; at 60s we would routinely miss it.
7. **The roster and settings refresh every 10 minutes, not every tick.** They
   only change when a parent edits them, and any explicit refresh still pulls
   all three endpoints.

Result: **~98 rows per poll, and flat** — it no longer grows with history.
Roughly 165k rows/day, about 3% of the allowance.

## Guard rails

`worker/test/readCost.test.mjs` rebuilds the hot-path schema with `node:sqlite`
and asserts the plans stay seeks — including two tests that deliberately
reproduce the old scans, so the good tests cannot pass for the wrong reason.

**Before putting anything new on the polled path, run `EXPLAIN QUERY PLAN` on
it.** `SCAN <table>` on the aquarium path is a bug, not a style opinion. And if
a query only feeds a collapsed panel or a diagnostic, it does not belong in the
poll at all.
