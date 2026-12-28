-- Eggs now only hatch during the family's evening window: 6:00pm to 8:00pm
-- Pacific. New eggs get a scheduled minute inside that window when they are
-- laid (see worker/src/eggWindow.ts). Eggs already incubating were scheduled
-- for whatever minute their three days happened to run out on, so slide each
-- one forward to 6:30pm Pacific on the first evening at or after the later of
-- its current hatch time and right now.
--
-- The '-7 hours' / '+7 hours' pair converts between UTC and Pacific daylight
-- time; this is a one-shot backfill for the handful of eggs in flight, not a
-- general-purpose conversion.

UPDATE aquarium_eggs
SET hatch_after = CASE
      WHEN max(datetime(hatch_after), datetime('now'))
             <= datetime(date(max(datetime(hatch_after), datetime('now')), '-7 hours') || ' 18:30:00', '+7 hours')
        THEN datetime(date(max(datetime(hatch_after), datetime('now')), '-7 hours') || ' 18:30:00', '+7 hours')
      ELSE datetime(date(max(datetime(hatch_after), datetime('now')), '-7 hours', '+1 day') || ' 18:30:00', '+7 hours')
    END,
    updated_at = datetime('now')
WHERE hatched_at IS NULL;
