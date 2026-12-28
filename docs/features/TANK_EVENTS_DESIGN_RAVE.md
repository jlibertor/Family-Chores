# V9 — The Fish Tank Rave

**Status:** built 2026-09-06, verified end to end in a real build; **not deployed** (frontend only).

## The ask (Jeremy, 2026-09-06)

> When somebody feeds the fish and they go to the highest level of happiness, it will show a
> disco ball, and the disco ball's off. If you click the disco ball, it starts spinning. If you
> keep tapping it over and over, it starts to light up. Then you don't have to do anything —
> lights come down from the top of the tank like stage lights at a rock concert, red, green,
> orange beams; the fish all dance and techno plays; they bop up and down, spin 360s, strobe
> lights flash. Twenty seconds, then the lights retract, the disco ball retracts, back to normal.

## The rule

1. **Trigger:** a feed just ended (feeder or test feed) **and** the tank is `happy` — in either
   order, because the mood flip arrives with the next poll up to 30 s after the food. A feed
   counts for 90 s. One ball per feed.
2. **The ball** lowers on a string, dark, with a soft descending whoosh and a "Tap me!" hint.
   Untouched for 90 s it lifts away quietly.
3. **Taps:** the first starts it spinning; each tap turns the brightness up a notch with a
   rising blip (five notches). The fifth tap starts the rave — with a little three-note fanfare.
4. **The rave, 20 s:** a truss drops in 1.2 s; five fixtures (red, green, orange, green, red)
   swing at their own tempos with screen-blended beams; coloured pools slide over the sand; the
   fish leave whatever they were doing and take **dance-floor spots** — spread across the visible
   glass in two rows — then hold and bop on the half-beat (128 BPM) with per-fish stagger; free
   swimmers pull a 360 about every 7 s on their own schedule; clams, crab and lobster just bop.
   A soft strobe: two flashes a second at ~22 % opacity, nothing near the 3 Hz photosensitivity
   line; off under `prefers-reduced-motion`. The track: four-on-the-floor kick, offbeat hats,
   claps on two and four, filtered-saw bass riff in A minor, chord stabs in the back half, a
   riser while the lights drop, and a 1.2 s fade at the end — synthesised on the shared, tap-primed
   AudioContext, so no files.
5. **After:** truss lifts, beams fade, ball retracts (1.6 s), swimmers get fresh roaming targets.

While the ball is out (any phase) the other headline events are blocked — the rave has the stage.

## Where it lives

| Piece | File |
| --- | --- |
| State machine (`hidden → arriving → idle → charging → raving → retracting`), timings, offer rule, dance-floor layout, per-fish stagger — pure, 10 tests | `discoRave.ts` |
| Track + tap blips + drop whoosh | `raveMusic.ts` (uses `tankAudioContext()` from `hatchSounds.ts`) |
| Ball on a string, truss, beams, pools, strobe, fish bop/spin | `discoRave.css` |
| Wiring: feed-ended hook in the tick loop, mood effect, phase-transition effect (music, spots, notice), scheduled ticks, dance-floor movement branch, blocked guards, `Test rave` button | `AquariumView.tsx` |

## Gotchas

- The dance uses **individual transform properties** (`translate`, `rotate`) on
  `.aquarium-creature-art`, so it composes with the inline `transform: scaleX(...) rotate(...)`
  the tick loop writes for facing. Do not switch the keyframes to `transform` — it would fight
  the swim code.
- The disco ball is a real `<button data-aquarium-control>` so the tank's own tap handler
  ignores it; `.disco-rig` is `pointer-events: none` and the ball re-enables them.
- `discoRave.ts` imports `./wideTank.ts` with the explicit extension so `node --test` can
  resolve it (tsconfig `allowImportingTsExtensions`; Vite is fine either way).

## Verified (2026-09-06, real build, local worker, 14 residents)

Test rave → arriving → idle "Tap me!" → charge 0.2/0.4/0.6/0.8 with "Keep tapping!" → "One
more!" → fifth tap → 5 lights, 14 bopping, 10 spinning (all but 2 clams + crab + lobster),
"🪩 Fish tank rave!" → **20.1 s** → retracting → hidden; 11 of 14 moving again 3 s later
(the clams do not move). No console errors.

## Knobs

`raveTapsToStart` (5), `raveDurationMs` (20 000), `discoBallIdleMs` (90 s), `raveBpm` (128),
`raveLightColors`. Strobe opacity/frequency in `discoRave.css` `@keyframes rave-strobe` — keep it
gentle.
