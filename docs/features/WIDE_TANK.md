# The wide tank

> **Changed 2026-12-28.** The water is still this wide, but fish no longer wander it at random.
> A few are in view and the rest wait in the wings, taking turns; the crab and lobster take
> turns on the sand; the danios swim as a school. See `TANK_CAST_AND_STAGE.md`, which is the
> current rule. What follows is how the wide water came about.

**Status:** built 2026-09-06, verified in a real build with 14 residents; **not deployed**
(frontend only — ships with the next `deploy-frontend.ps1 -Rebuild`).

## Why

Fourteen residents made the glass feel like a bus at rush hour. Jeremy: "make the tank one
hundred percent larger, fifty percent on the left side, fifty percent on the right side, and
we're just seeing them swim around."

## The rule

The glass is a window onto a wider tank. The water extends **half a visible width past each
edge** (`tankOverhang = 0.5` in `wideTank.ts`), so free swimmers roam a stretch twice as wide
as what you see. They drift off the left, come back in from the right, cross the middle on the
way somewhere else. At steady state about half of them are out of view at any moment.

Only *roaming* got wider. Everything anchored to the scene stays where the family can see it:

| Stays in view | Why |
| --- | --- |
| Plants, algae, the egg(s), the sand | scenery, positioned in visible coordinates |
| Clams | parked between 30% and 70% of the glass, unchanged |
| Crab, lobster | floor-walkers on the visible sand, unchanged |
| Mermaid, conga, chest, Sheldon, periscope, shrimp, hook, feeding | all computed in visible coordinates; they pull fish back into view when they want them |
| New arrivals | spawn inside the glass (`visibleOnly`) so a newborn is never revealed off-screen |

## How it works

- `wideTank.ts`: `roamingRange` / `visibleRange` / `pickRoamX` / `isInView` /
  `expectedHiddenShare` — pure, 5 tests.
- `AquariumView.tsx`: `pickTarget` now takes `{ visibleOnly }`; roaming picks from the wide
  range, spawns from the visible one. `pickCreatureTarget` threads the option through.
  Nothing else changed — `.aquarium-tank` already has `overflow: hidden`, so a sprite at a
  negative x is simply clipped.

## Verified (container, real build, local worker, 14 residents)

Over 75 seconds: pufferfish out the left to −236px and back, angelfish out the right past
1065px on a 932px glass, Benny out the left; clams held at 0.31 and 0.59 of the glass;
crab/lobster within the visible sand. No console errors. Spawns take ~30 s to disperse since
every fish starts in view.

## Knobs

`tankOverhang` is the whole feature. 0.5 = "100% larger". If the tank ever feels too empty,
0.35 brings the hidden share down to about 40%; if the next dozen fish arrive, 0.75.
