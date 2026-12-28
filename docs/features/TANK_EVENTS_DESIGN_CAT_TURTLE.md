# Tank events V4 "The Cat Paw" + V5 "Gus the Turtle" — design sheet

**Date:** 2026-10-06. **Status:** built, tested, NOT deployed (needs
`scripts\deploy-frontend.ps1 -Worker` — the Worker ships migration 0034).

Jeremy asked for two new events and left the creativity to Claude. Pitched: the
cat paw (comedy, tactile, a text payoff) and the slow turtle (retention). Both
approved as pitched.

## V4 — The Cat Paw

**The warning (2026-10-24: warn *before*, not after; 2026-10-27: five minutes,
not one; 2026-10-28, Jeremy: "fish will no longer text about the cat paw. they
still huddle. they have periodic speech bubbles with a cat head or paw. they
still do this for 5 minutes").** A visit opens with a 5 min `approach` phase
(`catPawWarningMs`). Nothing is drawn of the paw; the school goes *wary* —
sinks into the lower third in a loose line, fidgets, glances over its shoulder
— and **worries out loud in the tank instead of on the phones**: every 2.6 s
(`catPawSpeechSlotMs`) one fish in the huddle pops a speech bubble for 1.7 s
with a black cat's face or a paw print in it (`getCatPawWarySpeech`, a pure
function of time so every open tank shows the same fish at the same moment;
about one slot in four is quiet; clam / pleco / floor crew never get the
bubble). Kiosk notice: "The fish look nervous… something's coming in 5 min 🐾".
**No text goes out any more** — the kiosk no longer POSTs
`/api/aquarium/cat-sightings`; the Worker endpoint, the `cat_sighting` type and
the four texters' "approaching" lines are still there, dormant, if the texts
are ever wanted back. Booking (below) still pins the paw; the per-booking
`slot` claim is unused now that nothing is sent. Then `dipAt` arrives, the splash
plays and:

A black cat's paw dips in from the top of the glass — deep, to about 42 % of
the tank height — and then **hunts for 30 seconds** (`catPawHuntMs`, every
mood; 2026-10-27, Jeremy: "make the cat paw a black cat's paw, have it swipe
around and stay for 30 seconds, have the paw now so low that it interacts with
the fish, it should look like it's about to get the fish, the fish avoid and
swim around frantically"). The hunt is a little state machine in `catPaw.ts`
(`CatPawHunt`, stepped every frame by `stepCatPawHunt` with the nearest free
swimmer in the glass as prey):

- **Stalk** — hover ~0.9 sprite above the nearest fish, prowling side to side,
  drifting over at `0.00014 × width` px/ms (a healthy fish stays ahead).
- **Lunge** — every 0.65–1.4 s after the last one: snap in 460 ms to where the
  fish *is right now*, overshoot 10 %, settle. The fish has usually moved by
  then — that gap is the show. Claws are out for the whole hunt; the lunge
  spreads the toes (`.lunging`).
- The tip stays between 18 % and 84 % of the tank height, so it reaches the
  fish's whole water column but never the gravel.

The school (`getCatPawFleeTarget`): a fish within 3 sprite-widths of the tip
**panics** — it tries twelve headings and takes the one that ends furthest from
the paw once the glass is accounted for (straight away in open water, along the
glass when pinned, back *under* the paw when cornered), zig-zagging, at ×1.45
speed. Out of reach, fish dart to a fresh spot on their own side of the paw
every ~0.7 s (hash-picked, so nothing has to be stored) and cross under it when
their side runs out of room. Flee speed is `cruise × 7 × mood`:

| Tank mood | Scatter speed | What it looks like |
| --- | --- | --- |
| happy / content | ×1.3 / ×1.2 | the paw is always a fish-length behind |
| peckish | ×1.0 | near misses |
| hungry | ×0.7 | very near misses |
| very hungry / sad | ×0.6 / ×0.55 | the paw lands on them and they wriggle out |

Paw size is `clamp(width × 0.14, 120, 190)` px — a bit bigger than a grown
fish. Art: `CatPawArt` (black fur with a sheen down one side, charcoal pads,
cream claws; `xMidYMax slice` so the leg always reaches the top edge).

- **Tap it** (any time in the 30 s; the node moves, so a lunge is harder to hit) → flinch up with an offended "mrrp" (synth), paw retreats, and the
  fish drift back to press up to the glass around the tap point for ~4 s.
- **Leave it** → a swipe (claws out, a plant pokes, gravel puffs via murk bubble
  bursts); the paw retreats with a strand of algae stuck to it; the fish stay
  rattled in the corners for ~3 s.
- The only text is the warning above (`/api/aquarium/cat-sightings`, idempotent
  by clientKey). The Worker picks the next texting fish (round-robin includes
  `cat_sighting`), chooses a line from that fish's `approaching` pool (in order
  first, then random no-repeat — same as periscope captions), attaches the
  fish's very_hungry (panic) art, and sends. One text per 2 hours so every visit
  (150–200 min apart) gets its warning; quiet hours + the workday block apply —
  in those windows the paw still comes, just unannounced. The old after-the-fact
  `shooed` / `swiped` pools are still in `catSightingLines`; the endpoint still
  accepts those outcomes but logs them as `skipped / retired_outcome` and never
  texts (2026-10-26: a kiosk tab that had not reloaded since the deploy kept
  posting them and the family kept getting "the cat already came" texts).
  **After any frontend deploy, reload the kiosk tab** — it never reloads itself.
- Test panel: **Test cat paw** starts the full 5 min warning (so the text can be
  checked end to end); pressing it again hurries the paw in (`hurryCatPaw`).
- **Booking the paw (2026-10-27, Jeremy: "I would like the cat paw to arrive
  tonight at 8 p.m.").** Parent → Settings → *Book the cat paw* (datetime
  picker, a "Tonight at 8" shortcut, Clear). `PUT /api/admin/settings
  {cat_paw_scheduled_at: ISO|null}` stores `app_settings.cat_paw_scheduled_at`;
  `/api/aquarium` carries it (null once >30 min old) and every open tank calls
  `eventClock.pin('cat', at - catPawWarningMs)`: the random due time is
  replaced, the booking is honoured once per browser (localStorage `honored`),
  other headline events wait out the 15 min before it, and the booked paw
  itself skips the post-event gap. Missed by >10 min (`pinGraceMs`: tab hidden,
  tank asleep) → `reschedule`, not served at breakfast. Because every open tank
  fires at the same second, the kiosk sends `slot: "booked:<ISO>"` with the
  warning and the Worker claims it atomically in `app_settings.cat_sighting_claim`
  (`duplicate_slot` in the history for the losers) so one text goes out.
  Manual fallback: `npx wrangler d1 execute family-chores --remote --config
  worker/wrangler.toml --command "INSERT INTO app_settings (key, value,
  updated_at) VALUES ('cat_paw_scheduled_at', '2026-10-28T03:00:00.000Z',
  datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value,
  updated_at = excluded.updated_at"` (that ISO is 8pm PDT).
- Scheduling: shared event clock (`'cat'` in `eventClock.ts`), 20–35 min first,
  150–200 min repeat, retries 15–30 s when another headline event has the floor
  or the tank is asleep (night mode). Every other scheduler now treats the paw
  as a headline event (`catPawRef` in every `blocked` list).
- Files: `frontend/src/components/aquarium/catPaw.ts` (pure; 9 tests in
  `test/catPaw.test.mjs`), `CatPawArt` + wiring in `AquariumView.tsx`, CSS at the
  end of `App.css` (`.aquarium-cat-paw`), synth cues `playCatPawSplash` /
  `playCatPawMrrp` (on the sound board). Test panel: **Test cat paw**.
- Migration 0034 rebuilds `fish_notification_history` to allow the
  `cat_sighting` type (same pattern as 0023/0028/0029/0030).

## V5 — Gus the Turtle

A turtle takes two to three real days to cross the visible glass, left to the
far plant. The Worker owns the crossing so every phone and every remount shows
the same Gus:

- Columns on `aquarium_state` (no extra read on the polled path):
  `turtle_phase` (away | crossing | arrived), `turtle_progress` (0..1),
  `turtle_progress_at`, `turtle_phase_since`, `turtle_next_start_at`,
  `turtle_pearl_waiting`, `turtle_crossings`. `/api/aquarium` returns
  `aquarium.turtle` (+ `eta_hours`).
- `advanceTurtle` (`worker/src/turtleCrossing.ts`, 8 tests) runs on every poll
  but writes at most every 10 minutes (≤144 writes/day). Crossing hours by mood:
  happy/content 48, peckish 56, hungry 64, very_hungry/sad 72. A gap longer
  than 6 h (tank closed) credits only 6 h of walking. On arrival: `arrived`,
  pearl dropped, crossings+1; after a 10 h nap he leaves and the next start is
  2–4 days out. The pearl stays on the sand until somebody takes it.
- Frontend (`turtleCrossing.ts`, 6 tests): progress is interpolated between
  polls at the eta rate so a poll never makes him jump. Tap him → head and legs
  tuck in, "one… two… three…" over his shell (3.6 s), woody "tuk" synth. Arrived
  → napping pose with z z. The pearl is a glowing button near the far plant;
  half the awake school circles it (lowest-priority fish behaviour) until the
  first tap: gold bursts + `pearl-shimmer` cue, `POST /api/aquarium/turtle/pearl`
  (atomic `UPDATE … WHERE turtle_pearl_waiting = 1`, so two phones get one
  catch). Kiosk hint under the mood chip: `describeTurtle`.
- Migration 0034 sets `turtle_next_start_at = now`, so Gus sets off on the
  first poll after deploy.
- Admin: `POST /api/admin/aquarium/turtle {action: start|arrive|leave|reset}`
  with the parent PIN. Test panel: **Test Gus** cycles a local-only Gus —
  crossing (40 s, visibly walking) → arrived with pearl → gone — without
  touching the server.

## Verified (2026-10-06, cloud container, deploy-verify recipe)

frontend 158/158 tests, `tsc -b` clean, `vite build` clean; worker 30/30 tests,
`tsc` clean, `wrangler deploy --dry-run` clean; migration 0034 applied to a
local D1; real worker: Gus started on first poll, admin `arrive` → pearl
catch race returns exactly one `caught: true`, cat sightings dedupe by
clientKey and honour quiet hours; Playwright against the built app: paw pats,
shoo flinch, swipe with claws, fish scatter to corners; Gus walks, hides on
tap with the count, naps on arrival, pearl catch bursts.

## 2026-10-16 — "I don't see a pearl"

Gus's first pearl sat on the live tank for a day untouched. It was 18–30 px,
flat on the sand line (y 0.9) at x 0.7 — right in the clam/crab/nursery-egg
cluster — and once Gus wandered off (`away`) the kiosk hint went silent even
though the pearl was still there. Changes: pearl is 32–52 px at z 9 with a
pulse ring and a "Gus's pearl — tap!" label, hovers at y 0.78 / x 0.76 (over the
rock, short of the far plant), and `describeTurtle` keeps the hint up while
`away && pearl_waiting`. What a tap does is unchanged: shimmer + gold burst,
"You caught Gus's pearl!", the pearl is gone for everyone (first phone wins).
There is no prize behind it yet.
