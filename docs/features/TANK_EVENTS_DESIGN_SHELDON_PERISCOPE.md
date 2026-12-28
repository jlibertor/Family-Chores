# Design sheet — Sheldon the Window Washer & The Periscope

**Status:** approved by Jeremy 2026-08-17 ("Very good. write these up and execute these both
fully."). Built same day. Companion to `TANK_EVENTS.md` (rows V6 and V7); together they
supersede the old V2 "scuba diver" idea (which was "squeegee the glass + take a photo" in one
visitor — now two characters with two payoffs).

Both follow the house rules: fire at **every mood** on a fixed clock, mood **shapes** the
event, one headline event on screen at a time, pure-function module + tests + AquariumView
wiring + a parent test-panel button.

---

## V6 — Sheldon the Window Washer

**One-liner.** Algae smudges slowly appear on the front glass through the day (more when the
tank is hungry). A snail with a squeegee crawls in on the event clock and scrubs them off one
by one; kids can tap a smudge to scrub it themselves. Clean glass = fish press up and wiggle.

### What the kids see

1. **Algae layer (always on).** Translucent green smudges on the *inside of the glass*
   (`z-index` above the fish, below the feed notice), a few in the morning, more as the day
   goes on. Count and growth are deterministic from the date + local time + mood, so every
   poll/re-render shows the same algae. Target count by mood at end of day:
   happy 3 · content 4 · peckish 6 · hungry 8 · very_hungry 10 · sad 12; scaled by
   day-progress (6am→10pm), minimum 2 once the day is underway. Positions come from a
   date-seeded RNG. Smudges that have been scrubbed stay gone for the rest of the day
   (persisted in `localStorage` under `sheldon-cleaned:<YYYY-MM-DD>` so a kiosk reload doesn't
   regrow them; new smudges can still appear later in the day).
2. **Sheldon arrives** (event clock: every 60–90 min, first 8–20 min after mount; retry in
   15–30 s if another headline event is on). A snail with a shell, a tiny squeegee and a
   bucket crawls in along the bottom edge of the glass from the left, then climbs to the
   nearest smudge (path is straight lines smudge→smudge, nearest-next).
3. **Scrubbing.** At each smudge Sheldon wipes for `scrubMs` (happy 1.4 s · content 1.7 s ·
   peckish 2.1 s · hungry 2.6 s · very_hungry 3.0 s · sad 3.4 s) with a little back-and-forth
   squeegee wiggle; the smudge fades out over the last 400 ms. Feed-notice copy while working:
   happy/content *"Sheldon's whistling. Barely any algae today. 🐌"*, peckish *"Sheldon's on
   the glass. Bit of algae today."*, hungry+ *"Sheldon sighs. So. Much. Algae. 🐌"*.
4. **Kids help.** Tapping a smudge scrubs it instantly (400 ms fade). Sheldon pops an "oh!"
   speech bubble for 900 ms and re-targets the next nearest smudge. Tapping counts as
   glass-tap interaction for the fish too (they still get curious).
5. **Finish.** When no smudges remain: every non-bottom-dweller fish swims to the front (a
   loose row across the middle third), does a 1.6 s wiggle (`moodBoostUntil`), small hearts
   ×6 (happy/content only), a soft chime; notice *"Squeaky clean! The fish approve. ✨"*.
   Sheldon tips his shell (a little rotate) and crawls off the right edge. If Sheldon arrives
   to a spotless tank he crawls straight across, notice *"Spotless. Sheldon is suspicious."*
   and leaves. Total visit ≈ 20–60 s depending on mood.

### Mood shaping (never gating)

Mood sets the smudge count and Sheldon's speed/patter. Even a sad tank gets Sheldon; it just
takes him longer, which makes the "help him" tap more meaningful.

### Build

- `frontend/src/components/aquarium/windowWasher.ts` — pure: `getAlgaeSmudges(dateKey,
  mood, minuteOfDay, cleanedIds, width, height)`, `windowWasherScheduleProfile`,
  `getWindowWasherScrubMs(mood)`, `planWindowWasherPath(...)`, `getWindowWasherState(visit,
  now)` (crawl-in → scrub loop → finish/exit), speech copy. Tests `test/windowWasher.test.mjs`.
- `AquariumView.tsx` — smudge layer (tap targets, `data-aquarium-control`), `SheldonArt`
  (SVG snail + squeegee + bucket), scheduler `useEffect` (refs only, no `creatures` dep),
  tick-chain branch for the finish wiggle, feed notices, `Test Sheldon` button.
- `App.css` — `.aquarium-algae`, `.aquarium-algae-smudge`, `.aquarium-sheldon` (+ scrub /
  wave / exit keyframes), reduced-motion fallbacks.
- No worker changes.

---

## V7 — The Periscope (Captain Nemo wants a photo)

**One-liner.** A brass periscope rises from the sand, scans the tank, blinks red — tap it (or
wait ~15 s) and it *snaps* a photo of the tank as it stands. Minutes later one of the texting
fish sends the household that photo as an MMS with a caption in their voice.

### What the kids see

1. **Rise** (2 s): periscope tube telescopes up out of the sand at ~62% tank width, sand
   puffs, a metallic *creeeak* (reuse an existing audio source at low volume; no new asset).
2. **Scan** (6 s): head swivels left–right–left; lens glints.
3. **Arm** (up to 15 s): red lamp on the head blinks; the periscope is a tap target
   (`data-aquarium-control`). Fish reaction by mood: happy/content → non-bottom-dwellers swim
   into a loose cluster in front of the lens and hold a pose (`getPeriscopePoseTarget`,
   like the surprise/escort targets); peckish → half of them drift over; hungry+ → they
   ignore it.
4. **Snap**: on tap, or when the arm window expires (auto). Full-tank white flash (180 ms),
   shutter click, and the client **captures the tank to a PNG** (see below). Notice:
   *"📸 Snap! Somebody in a submarine just took our picture."*
5. **Descend** (2 s): tube telescopes back into the sand. Whole visit ≈ 12–25 s.
6. **Payoff**: the Worker texts the photo (MMS) to the household from whichever texting fish
   is up in the round-robin (Benny / starfish / danio / lobster), with a caption in that
   fish's voice, e.g. Benny: *"Some weirdo in a submarine took our picture. I think my fin
   looks great. Existentially."*; starfish chipper; danio breathless; lobster deadpan. Caption
   pools live next to the other voices in the Worker; in order first, then random. If the kid
   tapped, the caption pool is the "you took it" set (*"…and one of YOU pressed the button.
   Bold."*); if it auto-fired, the "sneaky sub" set.

### Photo capture (client)

`frontend/src/components/aquarium/tankPhoto.ts` — `captureTankPhoto(tankEl, opts)`:
draws to an offscreen canvas at 960×(tank aspect) → water gradient background (matches
`.aquarium-tank` colours) → sand band → for every `.aquarium-creature` element: read its
tank-relative rect + `getComputedStyle().transform` (DOMMatrix `a < 0` = facing left),
`XMLSerializer` the inner `<svg>` (CreatureArt uses inline fills/gradients so it survives
serialization) → `Image` from an `image/svg+xml` blob → `drawImage` with the flip applied.
Also draws the periscope itself (small) and a brass "📷 Nemo-Cam · <date> <time>" plate. Returns
a JPEG data URL (quality 0.82, ~60–120 KB). Any failure → `null` and the Worker sends the
caption with a static fallback poster instead of the live photo.

### Worker

- Migration `0030_periscope_photos.sql`: table `aquarium_periscope_photos (id, taken_at,
  mood, tapped INTEGER, image_mime, image_base64 TEXT, texted_at, sender_species, caption)`
  and add `'periscope_photo'` to the `fish_notification_history.notification_type` CHECK
  (rebuild pattern from 0029).
- `POST /api/aquarium/periscope-photos` `{ imageDataUrl?: string, tapped: boolean,
  clientKey: string }` → stores the row (image capped at 400 KB base64), decides whether to
  text (**cooldown 90 min** between texted photos so a test-button spree doesn't spam;
  `SmsQuietHoursError` respected like every other fish text), picks the texter with
  `chooseFishTexter` (round-robin now also counts `periscope_photo`), sends MMS with media
  `${PUBLIC_BASE_URL}/api/fish-image/periscope/<id>.jpg`, records
  `fish_notification_history` type `periscope_photo`, `image_name` = `periscope/<id>`,
  `sender_species` = texter. Idempotent by `clientKey`. Returns `{ ok, photoId, texted,
  reason }`.
- `GET /api/fish-image/periscope/<id>.jpg` — public, serves the stored bytes (Twilio fetches
  it), long cache headers. Falls back to a bundled fallback poster if the row has no image.
- Parent text log: `periscope_photo` rows show the photo thumbnail + "Nemo-Cam" label.

### Schedule

Every 100–160 min, first 20–40 min after mount; retry 15–30 s when blocked. `Test periscope`
button in the parent test panel triggers a visit immediately (worker cooldown still applies
to the text — the response says `texted:false, reason:'cooldown'` and the client shows
*"(photo saved, the fish already texted one recently)"* in test mode).

### Files

`periscope.ts` (+ `test/periscope.test.mjs`) pure state machine & schedule; `tankPhoto.ts`
capture; `PeriscopeArt` SVG in AquariumView; `periscope.css` imported by AquariumView; Worker
`index.ts` (+ `periscopeFallback.ts` poster bytes if we render one), migration 0030; App.tsx
`requestPeriscopePhoto` API glue passed as `onPeriscopePhoto`.

---

## V7, second edition — The Submarine (2026-09-08)

**Status:** built and build-verified 2026-09-08 (WIP handoff completed same day). Replaces
the periscope wholesale — same slot in the schedule, same photo mechanic, new vessel and new
cast. `periscope.ts` / `periscope.css` / `periscope.test.mjs` are retired.

**Why.** Jeremy: "The submarine comes too often and is now boring." Two separate problems,
one fix each: the periscope's scheduler effect depended on `mood` without reading it, so
every mood change re-armed the 10–20 min first-visit timer (moods change several times a day,
so it fired far more than the intended 50–80 min repeat) — the new scheduler depends only on
`[startSubmarineVisit]`, one clock per mount. On top of that fix, the schedule itself moved to
5× the periscope's cadence.

**What the kids see (his words).** "Maybe the vessel will surface a little bit out of the
sand, and we can see a bit of the submarine. And then some little people in deep dive suits
come out with cameras and start taking pictures, and then go back in. There will be a hatch
they come out of, and a hatch they go back into." Decisions made with him: tapping the sub
mid-shoot makes a diver turn and snap the glass (this is what keeps the Nemo-Cam mechanic —
the tapped photo is the one that gets texted out; an untapped visit still auto-snaps near the
end); two divers, not one.

### Timeline (untapped)

| From button press | Phase | What happens |
|---|---|---|
| 0–2.6 s | surface | hull rises out of the sand (sand puff, `periscope-creak` clip — cue id kept, label now "Sub surfaces") |
| 2.6–3.3 s | hatch-open | fore lid swings open (hatch clank) |
| 3.3–6.8 s | emerge | diver 0 climbs out (1.1 s) then walks to the bow spot (1.5 s); diver 1 starts 0.9 s later |
| 6.8–18.8 s | shoot | both cameras up; ambient ("thinking about it") flashes at +1.8/4.0/5.9/7.8/9.6 s; tappable the whole time; auto capture at +10.7 s with diver 1 turning to face the glass; 1.3 s hold on the capture pose |
| 18.8–22.8 s | return | aft lid opens (clank); diver 0 walks back and climbs in; diver 1 follows 1.4 s later |
| 22.8–23.5 s | hatch-close | aft lid closes (clank) |
| 23.5–26.1 s | sink | hull sinks back into the sand (puff) |

A tap at time T during `shoot` makes the capture happen at T instead of +10.7 s and shifts
everything after it earlier; ambient flashes scheduled after T are dropped.

### Geometry (the one bug, and the fix)

First build (verified in a real browser, 15/15 DOM checks) had the divers floating ~15 px
above the deck and reading too small next to the fish. Cause: the hull container had a fixed
12 px inset on all sides, so the 2:1 hull SVG letterboxed inside a non-2:1 box — it shrank and
centered, and the deck line drifted away from where the divers were anchored. Fix (rebuilt
and looked at 2026-09-08, matches the target ~75–85 px diver height on a ~930 px tank):
hull and diver sizing moved from percentage insets to explicit pixel heights set from the
tick loop (`submarineHeadroom` reserves extra room above the hull for the periscope stub;
container height = hull height × (1 + headroom); each diver's `bottom` = hull height ×
(1 − deck fraction)); the hull's own deck line was flattened in the SVG path so it is level
where the divers stand; `diverHeightRatio` raised 0.44 → 0.56; the two shoot spots moved
inboard onto the flat part of the deck (x 0.15 / 0.87 instead of nearer the hull ends).

### Files

`submarine.ts` (+ `test/submarine.test.mjs`, 10 tests) pure state machine & schedule;
`SubmarineArt.tsx` (hull + two divers, side and front-facing poses); `submarine.css`;
`AquariumView.tsx` rewired (every periscope reference replaced, test button now
**Test submarine**, new `playHatchClank()` synth); `tankPhoto.ts` glyph swapped to a hull +
diver silhouette; `tankSounds.ts` periscope-creak cue relabeled "Sub surfaces". Worker,
migration, and endpoint are untouched — `POST /api/aquarium/periscope-photos` keeps its name.

## Verdict tracking

| Event | Built | Deployed | Family verdict |
|-------|-------|----------|----------------|
| V6 Sheldon | 2026-08-17 | — | — |
| V7 Periscope | 2026-08-17 | — | — |
| V7 Submarine (2nd ed.) | 2026-09-08 | — | — |
