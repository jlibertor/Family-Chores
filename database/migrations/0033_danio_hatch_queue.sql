-- Jeremy, 2026-10-06: "Ensure the next three fish to hatch are Danio fish."
--
-- Species are chosen when an egg is LAID, so "the next three hatches" means:
--   1. any egg already in the nest (not yet hatched) becomes a danio, and
--   2. the next eggs laid draw from a queue until three danios are lined up.
--
-- Only species_id changes on pending eggs. hatch_after is NOT touched — the
-- standing rule is that nobody rewrites a pending egg's hatch time.
--
-- The queue is generic: nextAquariumSpeciesId() pops the oldest unconsumed
-- row before falling back to the usual undiscovered-first / repeat rules.
-- To line up more special hatches later, INSERT rows here; nothing else.

CREATE TABLE IF NOT EXISTS aquarium_species_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  species_id TEXT NOT NULL,
  note TEXT,
  consumed_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_aquarium_species_queue_pending
  ON aquarium_species_queue (consumed_at, id);

-- Queue enough danios that pending eggs + queued eggs = 3 (computed BEFORE
-- the pending eggs are converted, so the count is of eggs still in the nest).
INSERT INTO aquarium_species_queue (species_id, note)
SELECT 'danio', 'Next three hatches are danios (2026-10-06)'
FROM (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3)
LIMIT MAX(0, 3 - (SELECT COUNT(*) FROM aquarium_eggs WHERE hatched_at IS NULL));

UPDATE aquarium_eggs
SET species_id = 'danio',
    updated_at = datetime('now')
WHERE id IN (
  SELECT id FROM aquarium_eggs
  WHERE hatched_at IS NULL
  ORDER BY hatch_after, id
  LIMIT 3
);
