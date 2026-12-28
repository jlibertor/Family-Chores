# Handoff: The Submarine (tank event V7, second edition)

Written 2026-09-08. The work is ~95% done; the pre-fix version was verified in a real build
and the layout fix compiles but has not been looked at. It is **not in the working tree yet**. Everything sits in `docs/handoff/submarine-wip/` (this folder's sibling)
as full files plus review diffs. One visible layout bug remains, with the exact fix below.
Budget for the rest: about an hour including the visual pass.

## What Jeremy asked for (his words, 2026-09-08)

> The submarine comes too often and is now boring. We need to make it more rare, probably
> twenty percent as often. But let's change what it does. Now maybe the vessel will surface
> a little bit out of the sand, and we can see a bit of the submarine. And then some little
> people in deep dive suits come out with cameras and start taking pictures, and then go
> back in the sub. There will be a hatch they come out of, and a hatch they go back into.

Decisions he made when asked: **tap the sub → a diver turns and snaps the glass** (keeps
today's Nemo-Cam mechanic: the tapped photo is the one the fish text out; untapped visits
still auto-snap), and **two divers**.

## What exists today (before this work)

"The Periscope" — `frontend/src/components/aquarium/periscope.ts` (pure state machine),
`periscope.css`, `PeriscopeArt` inside `AquariumView.tsx`, `frontend/test/periscope.test.mjs`.
Rises from the sand at 62% width, scans, arms (tappable), snaps a photo which
`tankPhoto.ts` renders to a canvas and `App.tsx` POSTs to `/api/aquarium/periscope-photos`;
the Worker texts it out (that text is OFF by default via an `app_settings` flag). Design doc:
`docs/features/TANK_EVENTS_DESIGN_SHELDON_PERISCOPE.md`. Row V7 in `docs/features/TANK_EVENTS.md`.

### Why it "comes too often" — a real bug, not just the schedule

The scheduler effect in `AquariumView.tsx` had `[mood, startPeriscopeVisit]` as deps, but
never used `mood` (it read a ref). So **every mood change re-armed the timer and restarted
the short 10–20 min first-visit delay**. Moods change several times a day (every feed and
every decay step), so the periscope was showing up 10–20 min after each of those instead of
every 50–80 min. The new scheduler depends only on `[startSubmarineVisit]` — one clock per
mount. Keep that; it matters more than the 5× numbers.

## What's built (all in `submarine-wip/`)

| File | Status | Notes |
|---|---|---|
| `submarine.ts` | done, tested | Pure module replacing `periscope.ts`. Schedule 50–100 min first, 250–400 min repeat (5× the periscope's 50–80). Phases `surface → hatch-open → emerge → shoot → return → hatch-close → sink → done`. Per-diver state (`pose`, `x`, `facing`, `reveal`, `flash`). Ambient flashes at 1.8/4.0/5.9/7.8/9.6 s into the 12 s session, alternating divers, none after the capture. Capture = tap, or auto 1.3 s before the session ends; diver #1 turns to the glass (`pose: 'front'`) for the hold. Fish pose geometry per camera. Client key `sub:<id>`. |
| `submarine.test.mjs` | 10/10 pass | Timeline, hull extension, hatches, diver choreography (no two at the aft hatch at once), tap semantics, ambient flashes, participation, pose geometry, client keys. |
| `SubmarineArt.tsx` | done | `SubmarineArt` (yellow hull, conning tower with a little periscope, orange band, portholes, two hatches with hinged brass lids, viewBox 300×150, deck at y=58, hatches at x=102 / x=210) and `DiverArt` (brass helmet, canvas suit, weight belt, boots, air tank, boxy camera; side view + a front view for the glass pose; flash burst groups). |
| `submarine.css` | done | Container/hull/diver layout, hatch lid swing (`.fore-open` / `.aft-open`), arm raise (`.shooting`), walk cycle (`.walking`), reveal via node height, `--diver-flash` bursts, sand puff, full-tank flash, reduced-motion. |
| `AquariumView.tsx` | done, builds | Full file (CRLF, as the repo keeps it) and `AquariumView.diff` for review. Replaces every periscope reference: imports, refs, the four "another event has the floor" guards, callbacks (`fireSubmarineShutter`, `startSubmarineVisit`, `handleSubmarineTap`), scheduler, tick-loop state + DOM updates + fish posing, JSX node (`.aquarium-submarine` with hull, two `.aquarium-diver` nodes, puff, flash), `PeriscopeArt` removed, test button renamed **Test submarine**, new `playHatchClank()` synth, Sound board rows. |
| `tankPhoto.ts` | done | `drawPeriscopeGlyph` → `drawSubmarineGlyph` (hull top + diver with camera in the photo). |
| `tankSounds.ts` | done | Only the `periscope-creak` cue's label/when changed ("Sub surfaces"). |
| `serve-dist.mjs`, `sub-smoke.mjs` | tooling | Read-only static+proxy server (`node serve-dist.mjs <dist> 4173`; GET-only proxy to the prod API, rewrites `/api/settings` to `test_mode: 1` for the browser only) and the Playwright script that runs a full visit, taps mid-session, checks every phase and saves screenshots. Both hard-code `/home/claude/...` and `/opt/pw-browsers/...` paths from the cloud container — adjust for wherever you run them. |

`App.tsx` and the Worker are **untouched**: the photo hand-off still goes through
`onPeriscopePhoto` / `POST /api/aquarium/periscope-photos`. That naming is the endpoint's;
leave it.

### Verified (cloud-container recipe, see project memory `deploy-verify-recipe.md`)

- `tsc -b` clean; `npm test` 128/128 (10 new); `eslint .` 11 problems, all pre-existing
  (baseline was 13 — two `react-hooks/refs` errors in the old periscope code are gone).
- `vite build` OK; `sub-smoke.mjs` against the built app: 15/15 checks — surface, hatch,
  climb out, walk, both shooting + armed, ambient flash, tap → capture flash + front pose,
  aft hatch open on return, climb in, sink, gone, photo POST attempted, no console errors
  (the POST 405s because the smoke proxy is read-only — expected).

## The one remaining bug — fix applied in the WIP, NOT yet verified visually

See `screenshot-shooting-divers-floating.png` (taken before the fix): the divers hover
~15 px above the deck and are too small next to the fish. Cause: `.aquarium-submarine-hull`
had `inset: 12px 0 0 0`, so the 2:1 hull SVG letterboxed inside a not-2:1 box
(`xMidYMid meet`) — it shrank and centred, and the deck line no longer sat at 39% of the
container where the divers were anchored (`bottom: 61%`).

The fix is **already applied in the `submarine-wip/` files** (it compiles — `tsc -b` clean,
128/128 tests — but the build has not been re-run and nobody has looked at it):

1. `submarine.ts` — `submarineHeadroom = 0.14` (extra container height for the periscope
   stub); `diverHeightRatio` 0.44 → 0.56; shoot spots moved inboard onto the flat deck:
   `{ x: 0.15, facing: -1 }, { x: 0.87, facing: 1 }`.
2. `SubmarineArt.tsx` — deck flattened so it is level where the divers stand: hull path
   `M 8 110 C 8 74 26 60 60 58 L 240 58 C 274 60 292 74 292 110 …`, deck stripe `M 60 58 L 240 58`.
3. `submarine.css` — hull is `left/right/bottom: 0; height: 100%` (the tick overrides height
   in px); diver `bottom: 0` (the tick sets it in px).
4. `AquariumView.tsx` tick loop — container height = hull height × (1 + headroom); hull
   height set in px; `deckBottom = hullHeight × (1 − submarineDeckY)` applied to each diver's
   `bottom`. `getDiverCameraPoint` already assumes hull top = sand line − hull height at full
   extension, which this layout makes true.

**Your job:** rebuild, run `sub-smoke.mjs`, and look at the screenshots — the smoke script
asserts DOM state, not pixels. Check: feet on the deck at the hatch and at both spots; the
reveal clips exactly at the deck line (no diver visible below it while climbing); diver size
reads as "little people" next to the fish (aim ~75–85 px on a 930 px tank); the periscope
stub above the tower is not clipped; lids swing without clipping. If the divers still look
off-deck at the bow/stern, nudge `diverShootSpots` x or the hull path before touching
anything else — `submarine.test.mjs` pins the choreography, not those two numbers.

Then run the whole verification list again (tsc, `npm test`, eslint vs baseline, build,
smoke) — it's ten minutes and it has caught real bugs three times on this project.

## Finishing steps

1. Copy `submarine.ts`, `SubmarineArt.tsx`, `submarine.css` into
   `frontend/src/components/aquarium/`, `submarine.test.mjs` into `frontend/test/`, and
   overwrite `AquariumView.tsx` (keep CRLF — the repo's copy is CRLF; edit it as LF and
   convert back, or use `python newline=''`), `tankPhoto.ts`, `tankSounds.ts`. The diffs
   are for review only.
2. Move `periscope.ts`, `periscope.css` and `test/periscope.test.mjs` out of the tree (the
   device VM cannot delete: `mv` them into `frontend/public/sounds/_to_delete/` or a
   `_to_delete/` beside them). `npm test` fails if `periscope.test.mjs` stays, because it
   imports the removed module.
3. Build, run the smoke script, look at the screenshots (see the bug section); tune if needed.
4. Docs: `docs/features/TANK_EVENTS.md` row V7 (describe the sub, note "5× rarer + the
   mood-rearm bug", date); a short "second edition" section in
   `TANK_EVENTS_DESIGN_SHELDON_PERISCOPE.md` (timeline table below); `TANK_SOUNDS.md` cue
   map (periscope-creak → "Sub surfaces"; add the hatch clank synth). Project memory:
   `sheldon-periscope.md` + the index line.
5. Deploy is frontend-only: `.\scripts\deploy-frontend.ps1 -Rebuild` from the repo root.

## Reference: the timeline (untapped)

| From button press | Phase | What happens |
|---|---|---|
| 0–2.6 s | surface | hull rises (sand puff, `periscope-creak` clip) |
| 2.6–3.3 s | hatch-open | fore lid swings (hatch clank) |
| 3.3–6.8 s | emerge | diver 0 climbs out (1.1 s) then walks to the bow spot (1.5 s); diver 1 starts 0.9 s later |
| 6.8–18.8 s | shoot | both cameras up; ambient flashes at +1.8/4.0/5.9/7.8/9.6 s; **tappable**; auto capture at +10.7 s with diver 1 facing the glass; 1.3 s hold |
| 18.8–22.8 s | return | aft lid opens (clank); diver 0 walks to the aft hatch and climbs in; diver 1 follows 1.4 s later |
| 22.8–23.5 s | hatch-close | aft lid closes (clank) |
| 23.5–26.1 s | sink | hull sinks (puff) |

A tap at time T during shoot makes the capture happen at T and everything after shift
earlier (`getSubmarineReturnStart = snapAt + 1.3 s`). Ambient flashes after T are dropped.

## Reference: geometry and classes

- Container `.aquarium-submarine`: `left: 62%`, `bottom: 13%` (sand line), z 3 (behind fish, z 5),
  `overflow: hidden`, `data-aquarium-control`, `role=button`, tabbable only while `canSnap`.
- Hull box from `getSubmarineSize(w, h)`: width clamp(36% of tank, 220–440), height = width/2.
- Deck at `submarineDeckY = 0.39` of hull height; fore hatch `x = 0.34`; aft hatch `x = 0.70`.
- Diver node: width = height × 0.62; height = reveal × (hull height × `diverHeightRatio`);
  SVG pinned to the top so the reveal clips at the deck. Transform
  `translate3d(x·hullWidth − w/2, (1 − extension)·hullHeight, 0) scaleX(facing)`.
  Classes: `visible`, `walking`, `shooting`, `front`, `climbing`; `--diver-flash` 0..1.
- Container classes: `visiting`, `surfacing`, `sinking`, `armed`, `fore-open`, `aft-open`.
- Full-tank flash `.aquarium-submarine-flash` (z 30) opacity = `state.flash`.

## Open / nice-to-have (not blocking)

- Worker captions (`worker/src/index.ts` `periscopeCaptions`) still say "periscope" — those
  texts are off by default; reword when the flag is turned on. Worker deploy needed then.
- Sounds: the hatch clank is a Web Audio synth; a diver-suit footstep clip and a real hatch
  clank could join the ElevenLabs list (`TANK_SOUND_SHOPPING_LIST.md` style tag applies).
- Reduced-motion: walk cycle and puff are disabled; the reveal/positions still animate via
  the tick, which is fine.
- Small screens: the sub is 220 px minimum; on a phone-width tank the divers' fish clusters
  clamp to the tank edges (`getSubmarinePoseTarget` clamps) — glance at it once.
