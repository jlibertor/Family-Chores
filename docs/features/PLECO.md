# The Plecostomus — design sheet

**Date:** 2026-10-16. **Status:** built, tested, NOT deployed (frontend +
Worker; no migration).

Jeremy: "Let's add an algae eater, Plecostoma fish. There can be only one of
them, and it will hatch after … the next three Danio fish. The pleco will be
sucking on the tank … you'll see its sucker scraping the tank facing outwards.
I don't want it to react to any tapping or anything. It will move around
slowly … stay in place for a long time and then start swimming and attach
itself to a new spot and slowly go up or down. After quite a long time, let's
say 90 minutes, start swimming around for about 20 seconds and attach again. I
don't want it to react to any events at all or have an affinity towards moving
to the center."

## Hatching: one, after the danios

Species id `pleco`, label "Plecostomus" (Worker name "plecostomus"). It is
appended to the Worker's `aquariumSpeciesIds` after `lobster`. Species are
chosen when an egg is laid: `nextAquariumSpeciesId` first pops the
`aquarium_species_queue` (the danios from migration 0033), and only when that is
empty falls back to undiscovered-first — which is now the pleco. Undiscovered-
first fires once per species, and the repeat rules only ever pick pufferfish or
seahorse, so there is exactly one pleco. (If the family ever lost him, the same
rule would hatch a replacement.) Not in `hookableSpeciesIds`; not a texter.

## Behaviour: `frontend/src/components/aquarium/pleco.ts` (pure, 8 tests)

- `attached` — stuck to one spot for 70–110 min. Every 90–240 s he creeps
  15–40 s up or down the glass at ~0.25 % of the height per second (~1.7 px/s),
  heading down from the top band, up from the bottom band, coin flip between.
  The sucker rasps the whole time (CSS); faster while creeping.
- `swimming` — 17–24 s to a new spot picked **uniformly** over the glass
  (x 8–92 %, y 14–82 %): no centre bias, by design. A gentle arc, a lean of up
  to ±28° into the travel, tail wag and fin flap in CSS, mouth still.
- Wall-clock based and saved in localStorage (`family-chores:pleco:v1:<id>`),
  so a reload or a trip to Record chore and back finds him where he was. Away
  longer than a whole cycle → he is simply attached somewhere new (no replay).
- A newborn (no saved state) swims from where he spawned to his first spot.

## Immunity

`AquariumView` handles `species_id === 'pleco'` at the top of the per-creature
loop and `continue`s, so the whole behaviour chain — feeds, taps/knocks, cat
paw, conga, mermaid, chest, Sheldon, submarine, hook, pearl chase, rave, night
mode — never reaches him. Also: `isNightImmune` (nightMode.ts),
`congaExcludedSpecies` (congaLine.ts), the interaction-ended re-target skips him
(like the clam), the rave CSS excludes `.aquarium-creature-pleco`. Mood only
shows as heavy eyelids when the tank is hungry/sad. Night lighting still dims
him (it is the light, not him).

## Art

`Pleco` in `CreatureArt.tsx`: seen through the glass — belly towards us, the
sucker (`.pleco-mouth`) in the middle of the face with lip ridges, pectoral
fins splayed (`.pleco-fin-left/right`), pelvic fins, tail fan at the bottom
(`.pleco-tail`), eyes peeking over the top of the head, cream spots on olive-
brown. Size ×1.3; z-index 6 (he is nearest the viewer). CSS at the end of
`App.css`.

## Verified (2026-10-16)

`tsc -b` + `vite build` clean; `pleco.test.mjs` 8/8; built bundle in headless
Chromium with a faked pleco creature: attached pose (144 px at 1280 wide,
in front of the school) and swimming pose (`is-swimming`, rotate 23°).
