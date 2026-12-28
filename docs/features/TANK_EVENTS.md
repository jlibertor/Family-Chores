# Tank Events — Canonical Backlog

**Status:** living document. This is the open list of random tank events for the Family Chores
aquarium. When Jeremy says "let's work on the next event," pick from here. Work items move
through: `backlog → design → approved → built → deployed`.

Created 2026-07-30. Companion design sheets live alongside this file
(first one: `TANK_EVENTS_DESIGN_MERMAID_CONGA.md`; latest: `TANK_EVENTS_DESIGN_CAT_TURTLE.md`).

---

## Design principles (from family feedback, 2026-07-29)

The family rated features 1–10. Winners (BennyFish 9, feeding shaker 9, Happy Jelly Fish 8,
Benny texts 7) share three traits; the loser (comic story, 3) has none of them:

1. **In-tank and alive** — happens in the living aquarium, not on a separate page.
2. **Tactile** — you can tap it and it reacts.
3. **Character-driven / personal** — creatures with personality; ideally it talks to YOU.

Additional rule learned from the fish hook: **sparse events must lead somewhere.** A rare
event with no reaction, payoff, or story attached feels like nothing happened. Every event
below should have at least one of: a fish reaction, a tap interaction, a chore/mood tie-in,
or a Benny-text callback.

**Mood is the economy.** Good events are *shaped* by tank mood (chores feed the tank, the tank
earns bigger/faster/more frequent visitors) — but never *gated off* entirely. Sad-tank events
should motivate, not punish.

**Frequency rule (2026-08-15).** After several weeks in production nobody had witnessed a
single conga line, mermaid, or surprise. Two causes: (1) events were hard-gated to
happy/content, and the tank rarely sits there; (2) a React dependency bug re-armed the conga
scheduler every 20s (the household poll replaces the creatures array), so its 45s+ first
delay could never elapse. New rule: **every headline event fires at every mood, on the same
clock regardless of mood**. Mood only shapes the event (conga participation/pace, pearl vs
boot). If a slot is blocked by another headline event, the scheduler retries in 15–30s instead
of waiting a whole repeat window.

**Frequency table (all windows halved 2026-08-18 — see below).**

| Event | First, after mount/mood change | Repeat | Constants live in |
| --- | --- | --- | --- |
| Conga line | 3–8 min | 30–45 min | `congaLine.ts` |
| Mermaid | 5–10 min | 45–60 min | `mermaidVisitor.ts` |
| Mystery chest | 8–15 min | 15–45 min, snapped to :00/:10/:20 | `tankSurprise.ts` |
| Sheldon (snail) | resident since 2026-09-04 — always on screen; first job 20–40 s after mount, then naps 5–9 min between jobs | — | `windowWasher.ts` |
| Submarine | 50–100 min | 250–400 min | `submarine.ts` |
| Cat paw | 20–35 min | 150–200 min | `catPaw.ts` |
| Gus the turtle | server-paced: one crossing per 2–3 days, then 2–4 days away | — | `turtleCrossing.ts` (worker + frontend) |

**Why halved (2026-08-18).** Jeremy reported the family still had not seen a conga, a mermaid,
a chest or the periscope. This time it was NOT a bug: the live Pages bundle was verified to
contain every scheduler with the expected constants, and the periscope was provably firing
(it had been sending MMS photos). It is an exposure problem. An event is on screen for roughly
10–30 seconds; at one per hour that is under 1% of the time, so somebody wandering past the
kiosk essentially never coincides with one. Halving every window doubles the odds. If the
events still feel invisible after this, the next lever is NOT frequency — it is persistence
(leave a trace on screen: a "you missed it" badge, or hold the event until someone looks).

**Persistence lever, first pull (2026-08-23).** Jeremy again reported never seeing algae or
Sheldon. Root cause this time was design, not schedulers: (1) scrubbed algae never regrew, so
Sheldon's first dawn visit left nothing to see all day in a happy/content tank (next natural
smudge: 10pm); (2) a spotless visit was crawl-in → crawl-out ≈ 5 s, under 0.5% of wall-clock
time on screen. Fix in `windowWasher.ts`: **algae regrows in place** (happy 90 min → sad 25,
capped at the mood target; legacy id-array localStorage records still mean gone-for-day), and
**Sheldon hangs out** — ~35% slower crawl, longer scrubs (2.2–5.2 s), a 1.5–3 s inspect squint
per smudge, and a 25–45 s post-work loiter by the plants (spotless: mid-glass patrol +
suspicious look-around + 15–23 s loiter). Typical visit is now ≈1–2.5 min. Cleaned-record
format changed to `{id: minuteScrubbed}` under the same `sheldon-cleaned:<date>` key.

**Persistence lever, second pull — Sheldon moves in (2026-09-04).** Still "never around". The
live bundle was verified again under a fast-forwarded clock: he arrived 8 min after mount,
scrubbed everything in ~90 s, and was gone. The real problem is that the aquarium screen is
unmounted every time someone records a chore and re-mounted — clocks reset to a fresh 4–10 min
countdown — when they come back, which is exactly when a kid is watching. No visitor schedule
survives that. So Sheldon is now a **resident** (`windowWasher.ts`): he is on screen 100% of
the time, napping by the left plant (slow breathing, "z z"), wakes 20–40 s after the tank
opens and then every 5–9 min, works only if there is algae (a quiet glass just means another
nap — no patrol, no announcement), loiters 25–45 s after a job and heads home. Tapping Sheldon
wakes him early (spotless glass → the suspicious patrol). Only a real job (≥2 smudges) earns
the fish line-up + chime; a one-smudge touch-up gets a nod, so a resident cannot chime the
household to death. Other headline events treat him as furniture unless he is actually
working (`isWindowWasherBusy`), and he dozes 15–30 s longer if one has the floor when he wakes.
Naps are deliberately long enough that fresh algae hangs around for the kids to scrub.

**Mystery chest tiers (2026-09-04).** "It always has an old boot." It did: the pearl needed
content/happy, and with four active children the participation cap needed three of them on
the same day — one of whom had never recorded a chore. Two fixes: the worker now only counts a
child toward the cap if they have recorded a chore in the last 14 days (`AQUARIUM_MOOD.md`),
and the chest has three tiers (`pickTankSurpriseKind` in `tankSurprise.ts`): happy/content →
disco pearl, peckish/hungry → **gold doubloon** (modest fizz, fish drift over curious, feed
chime), very_hungry/sad → old boot. Mood still picks the prize; it just no longer has one
answer.

---

## Already shipped (for reference — the machinery new events reuse)

- **Fish hook** (`fishHook.ts`, migration 0027/0029) — mood-gated automatic cycles, worm bait,
  server-authoritative captures. v2 "The Worm & Hook" cull (2026-08-16): hungry+ moods, crowding
  bonus, duplicates of pufferfish/clownfish/angelfish only, one per day, MMS poem + MISSING poster.
  Design: `TANK_EVENTS_DESIGN_HOOK_CULL.md`.
- **Tank surprises** (`disco-pearl`, `gold-coin`, `old-boot` — `pickTankSurpriseKind` in `tankSurprise.ts`, art in `AquariumView.tsx`) — the random-event
  scheduler pattern: setTimeout loop, visibility-checked, one-at-a-time, retry-when-blocked.
  Fires at every mood every 120–180 min (pearl for happy/content, boot otherwise) since 2026-08-15.
- **Tank taps** (`tankInteraction.ts`) — startled → wary → curious → engaged escalation.
- **Celebration feeder** (FISH FLAKES canister) — post-chore tactile reward.
- **Phone bubble** — fish huddle around Benny's phone when a text lands.
- **Feeding frenzy, hearts, bubbles, mood behaviors** (`tankMood.ts`).
- **Tank sounds** (`tankSounds.ts`, 2026-09-07) — one cue per moment, several rotating takes each,
  level-matched to -16 LUFS; the bug game's mourn cries are no longer borrowed. New events add a
  cue entry and call `playTankCue(id)`; audition everything on the test-mode Sound board.
  Prompts + pipeline: `TANK_SOUNDS.md`, `TANK_SOUND_SHOPPING_LIST.md`.

---

## The open list

### Visitors (rare; spotting one is the event)

| # | Event | Hook | Status |
|---|-------|------|--------|
| V1 | **Mermaid drive-by** — swims through at every mood, every 45–60 min. Tap her: she waves and scatters hearts/pearls; fish escort her across the tank. | Status symbol; chore tie-in | **deployed** 2026-07-30; frequency + all-moods rework 2026-08-15 |
| V2 | **Scuba diver** — drifts down, squeegees the glass, snaps a photo (flash!) and fish rush in to photobomb. On sad-tank days he instead holds up a "FEED US?" slate. | Comedy + motivation on bad days | superseded by V6 + V7 (2026-08-17) |
| V3 | **Message in a bottle** — sinks slowly to the gravel; tap to uncork a tiny note from Benny. Piggybacks personal messages (rated 7). | Tactile + personal | **built** 2026-11-24 (undeployed): the note is that week's Evening Edition line. See `TANK_EVENTS_DESIGN_TANK_GAMES.md` |
| V4 | **The Cat Paw** — a **black** cat's paw dips in from the top, deep into the water the fish swim in, and **hunts for 30 s** (2026-10-27, was a 5–8 s pat at one spot): it stalks the nearest fish, lunges at where it was, misses, picks the next one. The school swims for its life the whole time — anything within reach bolts (zig-zagging, along the glass, back under the paw out of a corner), the rest dart about on the far side and never settle; mood sets the fish's speed, so a hungry tank gets very near misses. Tap the paw any time in the 30 s and it flinches out with a "mrrp" and the fish press up to the glass at whoever knocked. Leave it and it gives up with one last swipe: a plant wobbles, gravel puffs, it leaves with algae on its paw. **Five-minute warning (2026-10-24, stretched from 60 s on 2026-10-27 because the text kept landing after the paw):** the fish sense it first — the school sinks low and fidgets for five minutes while one of the texting fish warns the family ("HELP HELP HELP THE CAT IS COMING!! LIKE FIVE MINUTES!!") — then the paw dips. **No texts since 2026-10-28:** the warning is in the tank — every ~2.6 s one huddled fish pops a speech bubble with a black cat's face or a paw print for the whole five minutes (`getCatPawWarySpeech`); the Worker's `cat_sighting` text path is dormant. **Bookable (2026-10-27):** Parent → Settings → *Book the cat paw* pins every open tank to a moment ("Tonight at 8"); see the design doc. Rare: 20–35 min first, 150–200 min repeat, on the shared event clock; never at night. Design: `TANK_EVENTS_DESIGN_CAT_TURTLE.md`. | Kids will scream; tactile; mood-shaped; text payoff | **built** 2026-10-06 |
| V6 | **Sheldon the Window Washer** — algae smudges grow on the glass through the day (more when hungry) and regrow after scrubs (2026-08-23); a resident snail with a squeegee (lives in the tank since 2026-09-04) naps by the plants, wakes every 5–9 min, inspects and scrubs them, then loiters; tap a smudge to help, tap Sheldon to wake him; a real clean = fish press up and wiggle. Design: `TANK_EVENTS_DESIGN_SHELDON_PERISCOPE.md`. | Tactile; passive chore-state display that isn't a nag | **built** 2026-08-17; hang-out retune 2026-08-23; resident 2026-09-04 |
| V7 | **The Submarine** (2nd edition) — a yellow submarine surfaces a little out of the sand; two divers in deep-dive suits climb out through a fore hatch, walk to the flat deck and take pictures, then climb back in through an aft hatch and the sub sinks. Tap the sub during the shoot and a diver turns to face the glass for the photo (kept the Nemo-Cam mechanic from the periscope); a texting fish MMSes it out with a caption in its voice. Every 250–400 min — 5× rarer than the periscope, both because Jeremy said it had gotten boring and because the periscope's own scheduler had a bug that re-armed its timer on every mood change, so it was firing far more often than intended. Design: `TANK_EVENTS_DESIGN_SHELDON_PERISCOPE.md`. | Tactile + personal + payoff on the phone | **built** 2026-09-08 |
| V8 | **The Shrimp Crew** — Cherry, Lemon and Blueberry, freshwater shrimp who are residents (not visitors) while the tank is happy (3) or content (2); they hover the plants, graze the sand, and each tap draws one of seven tricks from a shuffle-bag (backflip, pirouette, turn-and-look, dance, squeak, zoomies, shy peek), each with its own sound. The one deliberate exception to "mood never gates an event" — being a reward for a well-fed tank is its entire job. Design: `TANK_EVENTS_DESIGN_SHRIMP.md`. | Positive reward; tactile ×7 | **built** 2026-08-23 |
| V9 | **The Fish Tank Rave** — feed the fish while the tank is *happy* and a disco ball drops from the ceiling, dark. Tap it and it spins; five taps light it up and the rave starts on its own: a truss of stage lights comes down, red/green/orange beams sweep, the fish take the floor in two rows and bop on the beat with staggered 360s, a synthesised techno track plays, a soft strobe pulses. Twenty seconds, then the lights lift, the ball retracts, the tank is a tank. Mood-gated like V8 — it is a reward for a feed that made the fish happy. Design: `TANK_EVENTS_DESIGN_RAVE.md`. | Payoff for feeding; tactile (5 taps); spectacle | **built** 2026-09-06 |
| V5 | **Gus the Turtle** — a turtle takes two to three REAL days to cross the tank (48 h fed → 72 h sad; pace is set by tank mood). Server-owned: his crossing lives on `aquarium_state` (migration 0034, `worker/src/turtleCrossing.ts`), advanced on the poll (written at most every 10 min), so every phone and remount shows the same Gus. Tap him: head in, legs in, he counts "one… two… three…" and carries on. At the far plant he naps 10 h and drops a pearl the fish circle; first tap takes it (`POST /api/aquarium/turtle/pearl`, atomic). Then he's gone 2–4 days and sets off again from the left. A kiosk hint says "Gus is 38% of the way across — about 1.5 days to go." Admin override: `POST /api/admin/aquarium/turtle {action: start|arrive|leave|reset}` (PIN). Design: `TANK_EVENTS_DESIGN_CAT_TURTLE.md`. | Running gag; retention; pearl payoff (P2 folded in) | **built** 2026-10-06 |
| V10 | **Hide and Seek** — Benny counts to five; up to five fish duck behind bushes that sprout for the game. Tap a bush to flush out its fish. A happy tank hides well, a hungry one leaves tails sticking out. | Tactile game | **built** 2026-11-24 (undeployed). `TANK_EVENTS_DESIGN_TANK_GAMES.md` |
| V11 | **Detective Lobster's Stakeout** — the resident lobster in a fedora inspects three evidence markers (tap one to send him there next), then stamps CASE CLOSED / CASE OPEN or pins a WANTED poster by mood. Needs a hatched lobster. | Character + tactile | **built** 2026-11-24 (undeployed). `TANK_EVENTS_DESIGN_TANK_GAMES.md` |
| V12 | **The Rubber Duck** — a bath duck drifts across the surface; fish boop it, the danio races it. Tap to squeak; the fifth tap flips it until a fish rights it. | Tactile + sound | **built** 2026-11-24 (undeployed). `TANK_EVENTS_DESIGN_TANK_GAMES.md` |

### Fish doing fish things (mood made visible, socially)

| # | Event | Hook | Status |
|---|-------|------|--------|
| F1 | **Conga line / follow-the-leader** — fish form a conga behind a leader at every mood; happy = whole school at full tilt, hungry = a thin, slow shuffle. The social behavior IS the mood indicator. | Mood display, no meter | **deployed** 2026-07-30 (never fired: scheduler-reset bug); fixed + all-moods 2026-08-15 |
| F2 | **Staring contest** — two fish face off nose-to-nose; one blinks and darts away. | Character comedy | backlog |
| F3 | **Bubble hoops** — Benny blows a bubble ring; others swim through it. Jellyfish gets stuck. | Character comedy | backlog |
| F4 | **Hiccups** — Benny gets burst-bubble hiccups; tapping the glass startles them away. Kid is the hero. | Tactile fix | backlog |
| F5 | **Nightcap mode** — after 8pm one fish dozes at 45° in a tiny nightcap. | Time-of-day charm | backlog |

### Payoff layer (makes sparse events matter)

| # | Event | Hook | Status |
|---|-------|------|--------|
| P1 | **Benny sighting texts** — rare events trigger a Benny text: "You'll NEVER guess who swam by while you were at school." Turns a missed event into a story. Reuses the fish-SMS path (`bennyFish.ts` / Twilio). | Personal; rescues missed events | backlog |
| P2 | **Pearl drops** — visitors occasionally drop a pearl the fish chase; first tap "catches" it. Possible future: pearls as a light collectible. | Tactile treasure | first instance shipped with V5 (Gus's pearl, 2026-10-06); collectible still backlog |

---

## Working agreement

- A couple of events at a time. Each event gets a short design sheet → Jeremy approves →
  build → family verdict → update status here.
- New random-event logic follows the house pattern: **pure-function module** (like
  `fishHook.ts` / `tankInteraction.ts`) + **tests** in `frontend/test/` + wiring in
  `AquariumView.tsx` refs/tick, with a parent test-panel trigger for demos.
- Only one headline event on screen at a time (existing `tankSurpriseRef`-style guard).
- **Scheduler gotcha:** a scheduler `useEffect` must not depend on a callback that depends on
  `creatures` (or anything the 20s household poll replaces) — read those through refs so the
  timer is only re-armed on mood change. See the `startCongaParty` comment in `AquariumView.tsx`.
