# Tap personalities (2026-10-27)

Jeremy: "more interesting interaction for tapping… different fish produce
different reactions… some follow the tap and some run away… multiple taps do
different things… clams and lobsters have different reactions… the clams,
maybe you tap them and they blink… scoot around if you tap them enough… open
or close… get creative."

Code: `frontend/src/components/aquarium/creatureTaps.ts` (pure, 14 tests in
`test/creatureTaps.test.mjs`), wiring in `AquariumView.tsx` (`triggerTankTap`
hit-tests the creatures; the frame loop toggles `move-<kind>` classes and
drives the motion), CSS in `App.css` under "Tap personalities", named SVG
groups in `CreatureArt.tsx` (`.clam-lid`, `.lobster-claw-big/-small`,
`.crab-claw-left/-right`).

## 1. Knocking on the glass — temperaments

The old whole-school machine (`tankInteraction.ts`: startled → wary → curious
→ engaged as taps add up, cooling one step per 3 s) still runs, but each
species reads it through a temperament:

| Temperament | Species | One knock | Lots of knocks |
| --- | --- | --- | --- |
| bold | Benny, danio, clownfish | come straight over (curious) | bustle right up (engaged), 15 % faster |
| shy | angelfish, seahorse, pufferfish | flinch away | flinch again, then only ever a standoff (wary) |
| calm | jellyfish, starfish | sidle, no flinch | a loose ring at half speed, never the bustle |
| floor | crab, lobster | as before, along the floor | as before, a bit slower |
| rooted | clam | — | — |
| aloof | pleco | ignores it | ignores it |

## 2. Tapping a creature — moves

A tap within 0.55 sprite of a creature is personal: that creature makes a
move, and the knock still reaches the rest of the glass. Taps on the same
creature add up (cool one per 3 s, forgotten after 12 s) and the moves escalate:

| Species | 1st tap | 2nd | 3rd | 4th | 5th+ |
| --- | --- | --- | --- | --- | --- |
| clam | blink (double) | **snaps shut** 2.2 s | scoots: 3 bouncing hops away, lid shut | scoots back the other way | **sulks** shut 8 s |
| lobster | claws clack, half-step back, faces you | same | **charges** the finger along the floor, claws up, clacks on arrival | … | … |
| crab | scuttles off sideways | same | stands its ground, claws clacking | … | … |
| pufferfish | puffs ×1.34, floats up | puffs longer | longer still, up to the surface band | … | … |
| Benny | barrel roll | barrel roll | zooms a lap (far end, then back to the finger) | … | … |
| danio | zoom | zoom (longer) | … | … | … |
| clownfish | wiggle | barrel roll | zoom | … | … |
| angelfish | turns its back, retreats | longer sulk | … | … | … |
| seahorse | wiggle | turns its back | … | … | … |
| jellyfish | glows, bell pulsing fast | glows longer | … | … | … |
| starfish | wiggle | slow twirl | … | … | … |
| pleco | nothing (he answers to nobody) | | | | |

Kiosk notices only for the big ones: clam shut / scoot / sulk, lobster charge,
danio zoom. All the visuals live on the inner `svg` or a named group so they
never fight the frame loop's inline transform on `.aquarium-creature-art`.
Reduced motion disables the flip/twirl/wiggle.

## Status

Built + 195/195 tests, `tsc` clean, art checked in a headless render
(2026-10-27). Not live until the Windows build + deploy (`scripts\deploy-frontend.ps1`).
