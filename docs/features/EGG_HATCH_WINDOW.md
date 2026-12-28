# Egg watch: the evening hatch window

**Status:** window built 2026-09-03, ceremony 2026-09-04; tested on device, **not deployed** (needs the Windows
`npm --workspace frontend run build` + `npm run deploy:frontend` + worker deploy + migration).

## The problem

An egg used to hatch exactly `egg_incubation_minutes` after the chore that laid it —
three days later, to the minute. That minute was whatever time of day the chore happened
to land on, so most hatches happened while everyone was asleep or at school. The kids
found out a friend had arrived; they never got to watch it happen. And the tank gave no
sign of *when* to look, or *who* was coming.

## The rules

1. **Eggs only hatch between 6:00pm and 8:00pm household time, on the day incubation
   ends.** When the three days run out at 2am, the egg waits for that evening. When they run
   out at 8:55pm — *after* the window — the egg hatches that same evening anyway, a couple of
   hours early. (Until 2026-09-04 incubation was a hard floor and such an egg held 22 hours
   for the next window; the family's lobster did exactly that and Jeremy vetoed it: "there
   shouldn't be some 24-hour hold." The only egg that ever rolls to the next day is one laid
   after its own due-day window has already closed.)
2. **Each egg gets a fixed minute inside the window**, derived from its completion id, so
   the countdown never jitters and the family can trust the clock they are watching.
   Sibling eggs land on different minutes.
3. **The occupant is known from the moment the egg is laid.** Name on the Egg watch card,
   the creature itself visible through the shell both on the card and in the tank.
4. **A live countdown.** Days and hours while the egg incubates; once 6:00pm arrives it
   switches to a ticking `mm:ss` and turns red. Hatching hour should feel like hatching
   hour.

## How it works

| Piece | File |
| --- | --- |
| Window maths (snap forward, DST-safe, seeded minute) | `worker/src/eggWindow.ts` |
| Egg insert uses the snapped instant | `worker/src/index.ts` (`addAquariumFoodForCompletion`) |
| `hatchDueEggs()`, split out of maintenance so the cron can call it alone | `worker/src/index.ts` |
| Countdown copy + phases | `frontend/src/components/aquarium/eggHatch.ts` |
| The card | `frontend/src/components/aquarium/EggWatchCard.tsx` |
| Occupant + name tag on the tank egg | `AquariumView.tsx` (`AquariumScene`) |
| Backfill for eggs already incubating | `database/migrations/0031_evening_egg_hatch_window.sql` |

`hatch_after` still means exactly what it meant before — the instant the egg pops — so
nothing downstream had to change. It is simply always inside the window now.

### Why the cron changed

Hatching only ever ran when someone hit the API, so an egg due at 6:47pm would sit there
until the next person opened the app — possibly the next morning, which defeats the whole
point. `worker/wrangler.toml` now carries a second trigger, `*/5 1-4 * * *` (UTC), which
covers 6-8pm in both PDT and PST. The scheduled handler calls `hatchDueEggs` only — not
the whole maintenance sweep — so food, growth and mood are untouched by it.

That five-minute sweep is also why `hatchWindowLatestOffsetMinutes` is 114 (7:54pm) rather
than 119: an egg scheduled at 7:58pm could be missed until the 8:00pm sweep, and a hatch
at 8:00pm sharp is outside the window we promised.

## Gotchas

- SQLite hands back `YYYY-MM-DD HH:MM:SS` with no zone marker and it is **always UTC**.
  `parseSqlTimestamp` appends the `Z`; a bare `new Date(...)` would read it as local.
- Both window helpers resolve wall clock to instant with a **two-pass offset lookup**, so
  they stay correct across a daylight-saving change. Don't "simplify" that to one pass.
- The migration's `-7 hours` / `+7 hours` pair is a one-shot PDT backfill for the handful
  of eggs in flight, not a general-purpose conversion. Don't reach for it elsewhere.
- The card owns its own clock and ticks once a second **only** during hatching hour;
  20 seconds otherwise. Don't lift that tick into `AquariumView` — the whole tank would
  re-render every second.

## The hatch as an event (added 2026-09-04)

Jeremy: "a big dramatic countdown … as the fish comes closer to hatching, I want
this to be a big event." The last five minutes now escalate on purpose:

| When | Tank | Card | Sound |
| --- | --- | --- | --- |
| T−5:00 | egg glows amber | amber countdown, "Five minutes. Gather round the tank!" | two soft bells |
| T−1:00 | room dims, spotlight cone on the egg, egg wobbles fast | red pulsing countdown, "One minute! Eyes on the egg." | three rising bells |
| T−0:10 → 0 | Times-Square ball descends a pole onto the egg; giant numerals 10…1 (gold for 3-2-1) | shaking egg, "Here it comes…" | woodblock tick per second, sharper for 3-2-1 |
| T+0 | flash, shell splits (top half flies off, bottom drops) | 🎉 "A Danio is born!" | rising sweep into a shimmering chord |
| T+0.9 → 3.3 | newborn rises out of *that* egg to centre stage, growing to ~3 fish tall (capped for short tanks), light beams bloom | | |
| T+3.3 → 7.1 | hero hold: bobbing, two counter-rotating ray layers, sparkles, banner | | |
| T+7.1 → 9.0 | shrinks to normal size and fades; room brightens; the real newborn is revealed | | |

### How it works

| Piece | File |
| --- | --- |
| Drama levels, cue crossings, final-second schedule, ceremony timeline, hero flight maths (pure, 11 tests) | `eggHatch.ts` |
| The director hook: one clock in state, everything derived; exact-boundary timers for the final ten seconds and the hatch | `useHatchDirector.ts` |
| Synthesised sounds (Web Audio, no asset files); prime-on-first-tap; localStorage `aquarium-hatch-sound` | `hatchSounds.ts` |
| Overlay anchored on the egg's spot: dim, spotlight, pole + ball, shells, hero, rays, sparkles, banner, numerals | `HatchCeremony.tsx` + `hatchCeremony.css` |
| Card escalation + 🔔 sound toggle + the celebrating row | `EggWatchCard.tsx` |
| Wiring: nearest egg takes the front spot, ceremony egg drawn by the stage, newborn hidden until the ceremony ends, `onEggHatched` → refresh | `AquariumView.tsx`, `App.tsx` |

**The newborn is real.** At T+0 the client asks the server (twice — at once and 4s
later, for kiosk clock skew); `hatchDueEggs` runs on that request and creates the
creature. It is filtered out of the scene until `onCeremonyEnd`, then appears.

### Rehearsing it

Test mode → **Test hatch (75s)**: hears the one-minute chime, then the whole finale.
`?hatchTest=310` in test mode gets the five-minute chime too. Test eggs have
negative ids and clean themselves up; no server row is created.

### Things that bit

- The `animation` shorthand resets `animation-fill-mode`. `forwards` must be
  repeated in each phase rule or the shell halves snap back after their flight.
- Percentages inside `translate()` are relative to the element, not the parent —
  sparkle distances are computed in px from the tank height.
- Anything that reads the clock during render trips `react-hooks/purity`. The
  ball's `animation-delay` is read once in a `useState` initializer (`TimeBall`);
  the director only ever sets its clock from timer callbacks.
- Screenshots have ~300ms latency; a numeral that looks faint in a still is
  usually just the fade tail. Probe `el.getAnimations()[0].currentTime` instead.

## Moving an egg by hand

`scripts/hatch-tonight.ps1 -At "21:30" [-EggId 12] [-Deploy]` (Windows, needs the Cloudflare
login). Sets `hatch_after` to that local minute today, puts the egg back in its shell first
if it already hatched (deletes the newborn + its event), verifies through the public API,
and with `-Deploy` chains into `deploy-frontend.ps1 -Rebuild -Worker`. Nothing else can
write prod D1: the cloud container and the device VM have no Cloudflare auth, terminals are
click-only for computer use, and the dashboard needs a signed-in browser.

## Possible follow-ups

- A fish text when an egg hatches (the texters already take turns — see the fish-texters
  work), so a missed hatch still reaches the family.
- A "hatching tonight!" nudge on the parent page or in the morning.
- Let the kids guess the species before the reveal, for eggs laid far enough out.
