# Who is in view, the danio school, and the stage

**Last verified against the code:** 2026-12-29.

Three rules for what the fish do when no tank event wants them. Each is a pure module with tests; `AquariumView.tsx` only wires them into the frame loop.

| Rule | Module | Tests |
| --- | --- | --- |
| A few fish are in view; the rest wait in the wings and take turns | `frontend/src/components/aquarium/tankCast.ts` | `frontend/test/tankCast.test.mjs` |
| The danios swim as one school | `danioSchool.ts` | `danioSchool.test.mjs` |
| Whoever is talking comes to the middle; the others give room | `tankStage.ts` | `tankStage.test.mjs` |

## Why

Jeremy, 2026-12-28: the tank is very crowded; the water added on either side (see `WIDE_TANK.md`) is hardly used; "have less fish in the tank at a time"; "the danio should cluster together, and the rest of the fish should just kind of come and go". And for the talking tank: the fish did not move when spoken to, so the one that is talking should float to the centre while the others slowly back away.

Random roaming over the wide water left about half the fish in view. With eighteen residents that was still about twelve on the glass.

## The cast: who is in view

- **Open-water swimmers** (every creature except the danios, the floor walkers, the clams and the pleco): **three are in view at a time**. The others mill about in the wings, out of sight. About every half minute one swims off to the nearer side and the one that has been away longest swims in, so the number in view does not change and everyone gets a turn. A stay lasts 50 to 120 seconds; a fish rests at least 25 seconds before it can come back.
- **Floor walkers** (crab, lobster): **one on the sand at a time**, changing every few minutes.
- **Unchanged:** the clams, the pleco, Sheldon and Gus stay where they were.
- **A fresh page** opens with the cast already in place: the fish that start "out" start in the wings. Who starts in view is random. Something that hatches arrives in view, and the longest-staying fish makes room.
- **At night** nobody comes or goes. Whoever was in view at dusk sleeps in view; the rest sleep in the wings.
- **Events still pull everyone in.** A feed, a knock on the glass, the hook, the conga, the mermaid and the rest work in visible coordinates as before. The cast is only what the fish do when nothing else is going on.

The numbers are `swimmerCast` and `floorCast` in `tankCast.ts`. `inView` is the one to change if the tank feels too empty or too full.

## The danio school

The danios share one roaming point and each keeps a slot beside it: a tight, slightly shifting cluster about two fish-lengths across. The school sweeps through the glass, out into a wing and back; about 65% of the places it heads for are in view (`schoolInViewShare`). A danio pulled away by an event or a tap races back to its slot. At night the danios bed down together. One danio is a school of one.

## The stage

`tankStage` is one small shared record: which character has the middle, until when, and whether it is speaking. The tank reads it every frame. Three things write to it:

- the talking tank (`fishtalk/TalkingTank.tsx`): the character that comes up to the glass when someone is recognised and the microphone is open for them (a character at the glass means the tank is listening; nobody the camera cannot name is visited), and whoever answers. Which character is random, except that someone who comes back within 45 seconds of going gets the same one again. Several people at the glass share one character, and it stays when the one who came first steps away and another carries the visit on. Calling another character by name, in a sentence or as the name alone, brings that one to the middle in its place; a character that is not in the tank cannot come, and whoever is at the glass answers for it;
- a hungry line (`hungryLines.ts`): the character that says it;
- a recorded hello, where those are switched on.

What happens on the glass:

- **A swimmer** (Benny, Pufferfish, the jellyfish) floats to the middle of the water, quickly from far off and easing in, and is drawn about a quarter bigger and in front of the others, as if up at the glass. It bobs gently while it waits and wobbles while its voice plays. If the cast had it in the wings it comes in from there; a sleeping fish wakes for it and dozes off again afterwards.
- **The crab** walks to the middle of the sand.
- **Gus and Sheldon** do not swim. They stay where they are and nod while their voice plays. If Gus is away from the tank, nothing shows but the caption.
- **The others** keep clear of a circle a fifth of the tank wide. A fish inside it backs away slowly, still facing the speaker (one right on top of the speaker clears out faster), and nobody picks a place to swim that is inside the circle or across it. The danio school flows round the edge.
- When the stage is given up, everyone goes back to what the cast had them doing.

A character that is not in this tank (no pufferfish has hatched, say) cannot come to the middle; its voice still plays.

## Checked

Unit tests for all three modules. In a desktop browser against a local Worker with a tank of nineteen (2026-12-28):

- Daytime, one minute: exactly three swimmers and one floor walker in view throughout, one swap seen; the four danios stayed within about 100 px of each other and left and re-entered together.
- Stage: a pufferfish waiting off-screen reached the middle in about two seconds, grew, wobbled for the speaking time, held, then left; the nearest fish stayed at the edge of the clearance and the danios went round. The crab walked to the middle of the sand.
- Night: only the three swimmers in view and the school slept in view; a sleeping jellyfish woke to take the stage and went back to bed.

Not checked: the kitchen tablet, and how it reads at kiosk size over a whole day.
