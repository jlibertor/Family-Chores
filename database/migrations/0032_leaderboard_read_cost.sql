-- D1 bills rows SCANNED, not rows returned, and the aquarium poll runs the
-- daily leaderboard constantly. With only idx_chore_completions_member to work
-- with, SQLite could seek to a member but then had to walk every completion
-- that member had EVER recorded and discard the ones outside today — so the
-- cost of one poll grew with the family's whole history.
--
-- This composite lets the same query seek straight to (member, date range):
--   SEARCH cc USING COVERING INDEX ... (completed_by_member_id=? AND
--     completed_at>? AND completed_at<?)
-- It covers COUNT(cc.id) outright, so the table itself is never touched.
--
-- idx_chore_completions_member is left in place; it is now redundant as a
-- leftmost prefix of this one, but it is cheap and dropping it is a separate
-- decision.

CREATE INDEX IF NOT EXISTS idx_chore_completions_member_completed_at
  ON chore_completions (completed_by_member_id, completed_at);
