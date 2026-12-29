-- What people say to the talking tank and what it answered, kept for a
-- parent to read back in Parent setup (behind the PIN) and see where the
-- characters fall short. Jeremy, 2026-12-29: on the server, for 30 days, with
-- who was at the tank. Rows older than that are removed as new ones arrive
-- (worker/src/tankTalkLog.ts).
--
-- Not on the /api/aquarium poll path: one small insert per sentence spoken to
-- the tank, and a read only when a parent opens the record.
CREATE TABLE IF NOT EXISTS tank_talk_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- When it was said, in milliseconds since 1970.
  at INTEGER NOT NULL,
  -- Which tablet heard it (an id from tank_talk_devices; never its key).
  device_id TEXT NOT NULL DEFAULT '',
  -- Who the tablet recognised at the tank: "Quinn", "Dad and Quinn".
  who TEXT NOT NULL DEFAULT '',
  -- 1 when any of them is a child.
  child INTEGER NOT NULL DEFAULT 0,
  -- The character that answered, or '' when none did.
  fish TEXT NOT NULL DEFAULT '',
  heard TEXT NOT NULL DEFAULT '',
  reply TEXT NOT NULL DEFAULT '',
  -- answered (by the AI), recorded (a recorded small-talk line),
  -- no_words (too short to be a sentence, so dropped), failed.
  outcome TEXT NOT NULL DEFAULT 'answered'
);

-- For removing what is older than 30 days.
CREATE INDEX IF NOT EXISTS idx_tank_talk_log_at ON tank_talk_log(at);
