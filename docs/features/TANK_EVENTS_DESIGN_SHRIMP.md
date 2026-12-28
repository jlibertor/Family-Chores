# Design Sheet — V8 The Shrimp Crew (+ Sheldon hang-out retune)

**Date:** 2026-08-23 · **Status:** approved by Jeremy (interactive HTML preview with live
animations + sounds), built same day. Companion change in the same build: the Sheldon
retune described at the bottom.

## The idea

The opposite of Sheldon: not a worker who appears because things got dirty, but guests who
appear because things are going **well**. Freshwater shrimp move in while the tank mood is
happy or content and simply live there — a standing, visible reward the kids can walk past
and see, and poke at. This is the one deliberate exception to the "mood never gates an
event" house rule: being mood-gated is the entire point.

## The crew

| Morph | Color | Home side |
| --- | --- | --- |
| Cherry | red | left plants |
| Lemon | yellow | right plants |
| Blueberry | blue | left plants |

Happy = all 3, content = Cherry + Lemon, anything below = nobody. Kid-claimable favorites.

## Rules

- **Arrival:** mood must hold happy/content for 2 min (`shrimpArrivalDebounceMs`) so a
  boundary-bouncing tank doesn't strobe shrimp; then they fade in from behind the plants.
  Notice: *"The shrimp crew is here! Things must be going well. 🦐"*
- **Count changes** while present (happy ↔ content) apply silently.
- **Departure:** the moment mood dips below content they fade out (1.8 s). Notice: *"The
  shrimp have wandered off. They'll be back when the tank cheers up."*
- **Ambient life:** hover near the home plant clump (~40%), graze nose-down at the sand
  (~28%), slow cross-tank drift (~20%), quick hop-dart (~12%); swimmerets always fluttering.
- **Taps:** one trick per tap from a shuffle-bag of seven — all seven play before any
  repeats, never the same twice in a row. Durations pinned in `shrimpReactionDurationsMs`
  and matched by CSS. Each has its own WebAudio blip (same oscillator style as the feed
  chime): backflip 0.95s, pirouette 1.5s, turn-and-look 1.7s, dance 1.6s, squeak 1.1s
  (+3 hearts), zoomies 1.7s, shy peek 2s.
- **Not headline events:** shrimp never block (or get blocked by) conga/mermaid/chest/
  Sheldon/periscope/hook; they're furniture-level residents like the fish.
- **Frontend-only.** No worker, no migration, no texts, not in the friends gallery.
  `Test shrimp` button forces the crew in for 3 min at any mood.

## Files

- `frontend/src/components/aquarium/shrimpCrew.ts` — pure module (gating, counts,
  shuffle-bag, ambient behavior targets/speeds/holds, entry points, sizes, copy).
- `frontend/test/shrimpCrew.test.mjs` — 8 tests pinning all of the above.
- `AquariumView.tsx` — ShrimpArt (house-style SVG, one big friendly eye), sounds,
  presence effect, tap handler, tick-loop wandering, JSX layer (z-index 5), test button.
- `App.css` — arrival/leave fades, grazing tilt, swimmeret flutter, 7 reaction keyframes,
  reduced-motion support.

## Sheldon retune (same build — see TANK_EVENTS.md "Persistence lever, first pull")

Algae regrows in place (happy 90 / content 75 / peckish 60 / hungry 45 / very hungry 35 /
sad 25 min, capped at mood target; cleaned records now store the scrub minute). Sheldon:
crawl 0.00034 → 0.00022 w/ms, scrubs 2.2–5.2 s, 1.5–3 s inspect per smudge, post-work amble
to a plant corner + 25–45 s loiter; spotless = patrol + 5 s look-around + 15–23 s loiter.
New phases: inspect / amble / look-around / loiter. Typical visit ≈1–2.5 min.
