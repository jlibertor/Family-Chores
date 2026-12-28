# Tank Games: Hide and Seek, Message in a Bottle, Detective Lobster, The Rubber Duck

Built 2026-11-24. Jeremy asked for four new events and approved all four as pitched.
All four are tappable, none of them text, and mood shapes each one without hiding it.

Code: `frontend/src/components/aquarium/tankGameRules.ts` (rules, 24 tests in
`frontend/test/tankGameRules.test.mjs`), `TankGames.tsx` (actors, taps, sounds, scheduling),
`tankGames.css`. AquariumView only asks `fishTarget()` where each fish should go and treats
`busy()` like any other headline event.

## Hide and Seek

- Benny turns his back and counts to five in a bubble. Up to five fish duck behind bushes
  that sprout along the sand for the game. If Benny is not in the tank, the first fish seeks.
- Tap a bush to flush out whoever is in it. Bushes with a fish still in them shiver every few
  seconds as a hint.
- 42 seconds to find everyone, or it ends as soon as the last one is found.
- Mood: a happy tank hides right inside the bush. The hungrier the tank, the worse they hide;
  a sad tank leaves most of the fish sticking out.
- Needs at least two swimming fish.

## Message in a Bottle

- A corked bottle sinks to the sand and the fish gather round it.
- Tap it once it has landed: the cork pops and a note unrolls on the glass. Tap the note to
  put it away (or it rolls up after 13 seconds).
- The note is a line from this week's Evening Edition series for how today is going, filled
  with real chore data (`GET /api/aquarium/bottle-note`, asked once per bottle, sends
  nothing). If the server cannot be reached there are four built-in notes.
- Left alone for 70 seconds, the bottle floats away unopened.

## Detective Lobster's Stakeout

- The resident lobster puts on a fedora and a magnifying glass. Three numbered evidence
  markers drop onto the sand.
- He walks to each and squints at it for about three seconds. Tap a marker and he goes to
  that one next.
- Verdict, stamped on the glass: happy/content = CASE CLOSED, peckish/hungry = CASE OPEN,
  very hungry/sad = a WANTED poster ("one chore, any chore. Reward: dinner").
- Only runs once a lobster has hatched; until then it quietly skips its turn.

## The Rubber Duck

- A bath duck drifts across the surface, about 40 seconds edge to edge.
- Fish come up underneath and boop it (4 when happy, down to 1 when sad). The danio races it.
- Tap it: it squeaks and spins. Every fifth tap flips it upside down. Tapping cannot right
  it; a fish swims over and noses it upright (it bobs back on its own after 7 seconds if
  nobody makes it).

## How often

Each is a headline event on the shared clock, so at least 15 minutes from any other event.

| Game | First, after the tank opens | Then every |
| --- | --- | --- |
| Hide and Seek | 20-50 min | 2.5-4 h |
| Rubber Duck | 30-70 min | 3-4.5 h |
| Message in a Bottle | 40-90 min | 3.5-5 h |
| Detective Lobster | 50-110 min | 4-5.5 h |

Daylight only (not while the tank is drowsy or asleep), and never while another event,
a feed or the hook has the floor. Numbers are in `gameSchedules`.

## Trying them

Test mode adds four buttons under the tank: Test hide and seek, Test message in a bottle,
Test Detective Lobster, Test rubber duck. They skip the clock but still run one at a time.

Reload the kiosk and phones after deploying: an old tab keeps the old build.
