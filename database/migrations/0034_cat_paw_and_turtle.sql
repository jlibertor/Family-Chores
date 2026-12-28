-- Tank events V4 "The Cat Paw" + V5 "Gus the Turtle" (2026-10-06).
--
-- Gus: a turtle that takes two to three real days to cross the tank. His
-- crossing lives on aquarium_state so the polled /api/aquarium path pays no
-- extra read for him (see worker/src/turtleCrossing.ts). next_start_at is
-- "now" so he sets off on the first poll after deploy.
ALTER TABLE aquarium_state ADD COLUMN turtle_phase TEXT NOT NULL DEFAULT 'away';
ALTER TABLE aquarium_state ADD COLUMN turtle_progress REAL NOT NULL DEFAULT 0;
ALTER TABLE aquarium_state ADD COLUMN turtle_progress_at TEXT;
ALTER TABLE aquarium_state ADD COLUMN turtle_phase_since TEXT;
ALTER TABLE aquarium_state ADD COLUMN turtle_next_start_at TEXT;
ALTER TABLE aquarium_state ADD COLUMN turtle_pearl_waiting INTEGER NOT NULL DEFAULT 0;
ALTER TABLE aquarium_state ADD COLUMN turtle_crossings INTEGER NOT NULL DEFAULT 0;

UPDATE aquarium_state SET turtle_next_start_at = datetime('now'), turtle_phase_since = datetime('now') WHERE id = 1;

-- The cat paw: after a visit, one of the texting fish sends a one-liner
-- ("A CAT. There was a CAT."). New notification type 'cat_sighting'; SQLite
-- cannot alter a CHECK in place, so the history table is rebuilt again (same
-- pattern as 0023 / 0028 / 0029 / 0030), copying every column.
DROP TABLE IF EXISTS fish_notification_history_new;

CREATE TABLE fish_notification_history_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN ('hunger', 'new_fish', 'fish_birthday', 'fish_growth', 'tank_success', 'test', 'fish_reward_thank_you', 'daily_mood', 'hook_capture', 'periscope_photo', 'cat_sighting')),
  mood TEXT,
  hunger_score INTEGER NOT NULL DEFAULT 0 CHECK (hunger_score >= 0),
  message_body TEXT,
  recipient_phone_number TEXT,
  provider_message_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('sent', 'skipped', 'failed')),
  reason TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  provider_status TEXT,
  provider_status_code INTEGER,
  provider_error_code TEXT,
  provider_error_message TEXT,
  diagnostic_context TEXT,
  recipient_member_id INTEGER REFERENCES family_members(id),
  chore_date TEXT,
  completed_chores_today INTEGER,
  fish_mood_at_send_time TEXT,
  chore_points INTEGER,
  fish_mood_modifier INTEGER,
  final_reward_score INTEGER,
  image_name TEXT,
  sender_species TEXT
);

INSERT INTO fish_notification_history_new (
  id, notification_type, mood, hunger_score, message_body, recipient_phone_number, provider_message_id, status, reason,
  error_message, created_at, provider_status, provider_status_code, provider_error_code, provider_error_message,
  diagnostic_context, recipient_member_id, chore_date, completed_chores_today, fish_mood_at_send_time, chore_points,
  fish_mood_modifier, final_reward_score, image_name, sender_species
)
SELECT
  id, notification_type, mood, hunger_score, message_body, recipient_phone_number, provider_message_id, status, reason,
  error_message, created_at, provider_status, provider_status_code, provider_error_code, provider_error_message,
  diagnostic_context, recipient_member_id, chore_date, completed_chores_today, fish_mood_at_send_time, chore_points,
  fish_mood_modifier, final_reward_score, image_name, sender_species
FROM fish_notification_history;

DROP TABLE fish_notification_history;
ALTER TABLE fish_notification_history_new RENAME TO fish_notification_history;

CREATE INDEX IF NOT EXISTS idx_fish_notification_history_type_created
  ON fish_notification_history(notification_type, mood, status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_fish_notification_history_created
  ON fish_notification_history(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_fish_notification_history_member_daily
  ON fish_notification_history(notification_type, reason, recipient_member_id, status, created_at DESC, id DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fish_reward_thank_you_once_per_child_day
  ON fish_notification_history(notification_type, recipient_member_id, chore_date)
  WHERE notification_type = 'fish_reward_thank_you'
    AND status = 'sent'
    AND recipient_member_id IS NOT NULL
    AND chore_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_fish_notification_history_daily_mood_day
  ON fish_notification_history(notification_type, status, reason, chore_date)
  WHERE notification_type = 'daily_mood';
