# Design sheet — Fish Hook v2: "The Worm & Hook" cull

**Status:** approved + BUILT 2026-08-16 (Jeremy: "very good, I like it — but make the seahorse immune too"). Awaiting deploy (worker + migration 0029 + frontend).
Companion to `TANK_EVENTS.md`. Existing machinery: `frontend/src/components/aquarium/fishHook.ts`,
`worker/src/index.ts` (`takeAquariumFishFromHook` and friends), migration `0027_aquarium_hook_captures.sql`.

## Why (production, 2026-08-16)

Tank has 12 creatures (2 clownfish, 2 seahorse, 2 clam, 1 each of the rest). Nobody believes a
fish has ever been hooked. The math agrees — a capture today needs ALL of:

1. Tank mood `very_hungry` or `sad` (worker `aquariumMoodAllowsHookCapture`). With the day-progress
   mood rules that is essentially **zero chores by 5pm** (very hungry) / **by 8pm** (sad). One chore
   by any of four kids parks the tank at `hungry`, where the hook is baited 75% of the time but
   `captureChance` is **0**.
2. Kiosk on screen during the 20s "hold" of a 7-min (very hungry) / 5-min (sad) cycle.
3. Server hash roll under 10% / 25%.
4. A duplicate of an eligible species (oldest of each species is a protected "keeper").
5. No capture in the last 8h.

(1) alone makes it rare; (1)×(3) makes it a once-a-season event. Confirm the history from Windows:

```
npx wrangler d1 execute family-chores --remote --config worker/wrangler.toml --command "SELECT result, reason, mood, COUNT(*) n, MAX(updated_at) last FROM aquarium_hook_captures GROUP BY 1,2,3 ORDER BY n DESC"
```

## Proposed rules

| Rule | Today | Proposed |
|---|---|---|
| Moods that can lose a fish | very_hungry, sad | **hungry, very_hungry, sad** ("the tank has hungry fish"), **and only 5pm–midnight local** |
| Hookable species | pufferfish, seahorse, clownfish, angelfish, **benny-fish** | **pufferfish, clownfish, angelfish** only. Never Benny, clam, starfish, jellyfish, crab — and the **seahorse is immune for now** (Jeremy, 2026-08-16) |
| Keeper rule | oldest of each species is safe | keep — the hook culls duplicates, never the last of a kind |
| Capture chance per baited cycle | vh 10%, sad 25% | **base by mood + crowding bonus**: hungry 5%, very_hungry 10%, sad 20%, **+6% per fish over the comfortable population (8)**, capped at 60%. At 12 fish today: hungry 29%, very hungry 34%, sad 44%. |
| Cooldown after a take | 8h | **20h** — at most one fish a day ("not quickly"), so a hungry day costs one fish, reliably |
| Cycle / worm | 10 min / 75% (hungry), 7 / 100%, 5 / 100% | unchanged |
| Comfortable population | — | new aquarium-config knob `hook_comfortable_population` (default 8) so Jeremy can tune from the parent page |

Expected behaviour at 12 fish: on a day where the tank sits `hungry` from ~1pm until chores get
done in the evening (≈6h ≈ 36 cycles, 27 baited), P(at least one take) ≈ 1 − (1 − 0.29)^27 ≈ 99.99%.
i.e. **a hungry afternoon = one fish gone, guaranteed but never more than one.** As the tank shrinks
toward 8 the bonus fades to the base rate (hungry 5% → ~75% over that same window; still likely).

## Text message — new sender persona: "The Worm & Hook"

Sent through the existing Twilio path (`sendTwilioSms`, MMS via `/api/fish-image/*.png`), same
recipients as Benny's texts, logged in Benny's text log with a new `kind`. One text per capture,
sent by the Worker inside `finalizeAquariumHookCapture` (server-authoritative → exactly once).
Species-specific art reuses `CreatureArt` for the taken species (pre-rendered like `bennyFish.ts`).

Voice: smug, chipper, rhyming — the opposite of Benny's Nietzsche gloom. Four lines, signs off
`— The Worm & Hook`. Poem pool per species + a generic pool; strictly in order on the first pass,
then random without back-to-back repeats (same rule as Benny's despair pool).

### Poems (draft pool)

1. Nobody fed 'em, the tank got so still, / so I dangled on down for a bite of my fill. / One pufferfish lighter — hey, don't look at me: / a chore or two, kids, and I'll let the rest be.
2. Roses are red, the gravel is blue, / the fish were all hungry, and I was too. / Took a seahorse — he came without fuss. / Feed the tank, kids, or the next one's on us.
3. Down came the hook, all shiny and slow, / the tank was starving (as you probably know). / A clownfish bit. Whoops. Now he's history. / Dishes tonight? That's the remedy.
4. Twelve little fishies, then eleven, then ten… / nobody's feeding, so I'm fishing again. / I'll be back tomorrow at a quarter past one — / unless the chores get done. Then I'm done.
5. (angelfish) An angel went up — no, not to the sky, / just up on my line with a flip and a sigh. / She was extra anyway; the tank's still stocked. / Do a chore, and the hook stays locked.
6. (generic) I'm a worm on a hook, I don't ask for much: / an empty food flap and a fish I can touch. / Got one! Thanks for nothing — the tank's still fine. / Feed it by five, or I'm back on the line.

Optional teaser (hungry, no take yet, once a day, ~3pm): "Psst. Tank's hungry. Line's in the water. Just sayin'. — The Worm"

### Artwork concepts (512×512, same pipeline as Benny)

1. **The Worm, hero shot** — smug pink worm curled on the hook, shades + tiny hat, "GONE FISHIN'" banner. Generic, one image.
2. **MISSING poster** — taped to the glass, real CreatureArt of the taken species (sad face), "Last seen 5:12 PM near a worm / Chores done today: 0 / REWARD: 1 CHORE". Per species (4 renders).
3. **Receipt** — "THE WORM & HOOK CO. — We take what you don't feed", 1× SEAHORSE … TAKEN, tank mood, chores today, fish remaining, BALANCE DUE 1 CHORE. Per species; numbers filled at render time would need runtime SVG→PNG (not available in Workers) — so pre-render per species and keep the numbers in the text instead.

Recommendation: ship 2 (poster) as the capture image, 1 (worm hero) for the optional teaser.

## Decisions (2026-08-16)

Crab not hookable; `hungry` included; one per day (20h cooldown); label "The Worm & Hook";
seahorse immune. **Evening only:** captures are allowed from 5pm household local time until
midnight (`hookCaptureOpensAtLocalHour` in the Worker, `fishHookCaptureOpensAtHour` in
`fishHook.ts`) — a tank that is hungry from overnight/morning decay never costs a fish before the
kids have had the day. Before 5pm the hook still drops and dangles a worm, but is harmless
(client shows it as non-dangerous, Worker skips with reason `before_capture_window`). Comfortable population is a worker constant (`hookComfortablePopulation = 8`)
for now, not yet an aquarium-config knob.

## What shipped where

- Worker `worker/src/index.ts`: moods hungry+, `hookableSpeciesIds`, crowding math
  (`computeAquariumHookCaptureChance`), 20h cooldown, `sendWormHookCaptureText` (poem pool
  `wormHookPoems`, in-order-then-random), `/api/fish-image/hook-<species>.png` route, history
  `image_name`. New `worker/src/wormHook.ts` (3 MISSING posters, base64 PNG).
- Migration `0029_hook_capture_notifications.sql`: `hook_capture` type + `image_name` column.
- Frontend: `fishHook.ts` hungry captureChance 0.05 (enables the client to ask), parent text log
  shows "Worm & Hook" rows with the poster art; tests updated.
- Test panel: existing "Test hook" button drops a hook; a real capture still needs the Worker
  (mood hungry+ and a duplicate hookable fish).

**Heads-up:** with the keeper rule and the seahorse immune, today's tank has exactly ONE
takeable fish (the younger clownfish). The milestone hatcher alternates pufferfish/seahorse once
the collection is complete, so future pufferfish get culled and seahorses accumulate — revisit
seahorse immunity (or the hatch pool) if the tank stays crowded.

## Forcing a guaranteed capture (one-shot)

Set `app_settings.hook_force_next_capture = '1'` and the next baited evening cycle skips the
roll (100% chance). Mood gate, 5pm window, cooldown and keeper rule still apply; the flag is
cleared automatically once a fish is actually taken (so it survives cooldown/no-surplus skips).
Arm it:

```
npx wrangler d1 execute family-chores --remote --config worker/wrangler.toml --command "INSERT INTO app_settings (key, value, updated_at) VALUES ('hook_force_next_capture', '1', datetime('now')) ON CONFLICT(key) DO UPDATE SET value = '1', updated_at = datetime('now')"
```

Disarm early: `DELETE FROM app_settings WHERE key = 'hook_force_next_capture'`.
