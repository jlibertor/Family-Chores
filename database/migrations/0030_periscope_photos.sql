-- "The Periscope" (2026-08-17, tank event V7): a periscope rises in the tank,
-- snaps a photo of it, and one of the texting fish MMSes that photo to the
-- household. This adds the photo store and the 'periscope_photo' notification
-- type. SQLite cannot alter a CHECK constraint in place, so the history table
-- is rebuilt (same pattern as 0023 / 0028 / 0029) copying every column.

CREATE TABLE IF NOT EXISTS aquarium_periscope_photos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  -- The client's idempotency key ("periscope:<visit id>"); retries return the
  -- original row's result.
  client_key TEXT NOT NULL,
  taken_at TEXT NOT NULL DEFAULT (datetime('now')),
  mood TEXT,
  tapped INTEGER NOT NULL DEFAULT 0 CHECK (tapped IN (0, 1)),
  -- image/jpeg or image/png; NULL when the client could not capture (the
  -- image route then serves the bundled fallback poster).
  image_mime TEXT,
  image_base64 TEXT,
  -- Set when a fish actually texted this photo; the 90-minute cooldown between
  -- texted photos is measured on this column.
  texted_at TEXT,
  sender_species TEXT,
  caption TEXT,
  -- What happened to the text: 'sent', 'cooldown', 'quiet_hours', 'failed',
  -- 'no_recipients', 'pending' (still deciding), etc.
  text_status TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_aquarium_periscope_photos_client_key
  ON aquarium_periscope_photos(client_key);

CREATE INDEX IF NOT EXISTS idx_aquarium_periscope_photos_texted_at
  ON aquarium_periscope_photos(texted_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_aquarium_periscope_photos_taken_at
  ON aquarium_periscope_photos(taken_at DESC, id DESC);

-- Prod note (2026-08-17): the live table had been rebuilt by an EARLIER revision of
-- 0029 that lacked sender_species, so this copy failed once. Fix was a manual
-- `ALTER TABLE fish_notification_history ADD COLUMN sender_species TEXT` before
-- re-running. The DROP below makes a retry safe if a previous attempt left the
-- staging table behind.
DROP TABLE IF EXISTS fish_notification_history_new;

CREATE TABLE fish_notification_history_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  notification_type TEXT NOT NULL
    CHECK (notification_type IN ('hunger', 'new_fish', 'fish_birthday', 'fish_growth', 'tank_success', 'test', 'fish_reward_thank_you', 'daily_mood', 'hook_capture', 'periscope_photo')),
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
