# Tank Sounds

How the aquarium makes noise, where the clips come from, and how to add more.
Built 2026-09-07 from Jeremy's first ElevenLabs batch (64 takes, 18 cues).

## The short version

- Every recorded sound is a **cue** in `frontend/src/components/aquarium/tankSounds.ts`:
  an id, a label, the moment it plays, its takes, and a mix volume. Events call
  `playTankCue('fish-caught-oops')`; nothing else in the tank knows a file name.
- Cues with several takes **rotate**: random, but never the same take twice in a row
  (`pickTake`, unit-tested in `frontend/test/tankSounds.test.mjs`).
- Every clip is **level-matched** to −16 LUFS / −1 dBFS true peak by
  `scripts/level-match-tank-sounds.py`, so the `volume` on a cue is a real mix decision.
  The original 18 clips were 30 dB apart (feeding-3 at −36 LUFS, creature-happy-3 at
  −7); they were re-leveled too, and `small_creature_happy_#N.mp3` became
  `small-creature-happy-N.mp3` (no more `#` to URL-encode).
- The **bug game's mourn cries are no longer used by the tank.** They were standing in
  for five different moments (sad-tank moan, armed hook, caught fish, old boot, periscope
  creak). Each has its own sound now. `bugs/` is untouched — the Bug Box still uses them.
- **Sound board** (test mode → Aquarium → "Sound board" button in the test row): every
  clip cue and every synthesized cue on one panel, each playing at its in-tank volume.
  This is how a take gets judged without waiting for a periscope to show up.

## Cue map

| Cue | Takes | Vol | Plays when |
|---|---|---|---|
| `tank-bubble` | 4 | 11% (×1.2 happy, ×0.8 otherwise) | Ambient, every 2–9 min by mood |
| `phone-buzz` | 1 | 34% | A Benny text goes live |
| `feed-splash` | 4 | 30% | A chore feeds the fish |
| `feeder-shake` | 4 | 34% | Each celebration-feeder tap (tin rattle + tiny jackpot) |
| `fish-content-sigh` | 5 | 30% | 9 s after a feed; 5.2 s after the last shaker tap |
| `fish-delight` | 4 | mood table | Happy tank vocal (70%); `small-creature-happy` the other 30% |
| `small-creature-happy` | 4 | 40% | Happy alternate; 0.9 s after the disco pearl |
| `hungry-complaint` | 4 | mood table | **Not played since 2026-12-28** (see "A hungry tank is quiet"). Was: hungry vocal (70%), grumble the other 30%; and the fish muttering at a harmless worm on the hook |
| `tank-grumble` | 4 | mood table | **Not played since 2026-12-28.** Was: very hungry/starving vocal (65%), complaint the other 35% |
| `hook-armed-dun` | 4 | 38% | A baited hook that can take a fish |
| `fish-caught-oops` | 4 | 45% | The hook lifts a fish out |
| `pearl-shimmer` | 4 | 42% | Tank surprise: disco pearl |
| `coin-clink` | 4 | 50% | Tank surprise: gold doubloon |
| `boot-splodge` | 4 | 40% | Tank surprise: old boot |
| `conga-whistle` | 1 | 40% | The conga line forms |
| `mermaid-call` | 4 | 32% | Mermaid arrives (layered on her synth shimmer) |
| `sheldon-scrub` | 2 | 26% (×0.8 for kid taps) | Sheldon starts a smudge; a kid taps one |
| `sheldon-sparkle` | 1 | 38% | Sheldon finishes the glass |
| `periscope-creak` | 4 | 30% | The submarine rises (cue id kept from the periscope it replaced 2026-09-08; label now "Sub surfaces") |
| `egg-arrives` | 4 | 36% | A new egg lands during this visit (eggs already there at open stay quiet) |
| `egg-crack` | 4 | 45% | Hatch ceremony start, with the synth sweep |
| `hatch-debut` | 4 | 50% | Hatch ceremony rise phase (900 ms after the crack) |
| `rave-cheer` | 4 | 45% | The disco ball lights up, over the rave track |

"Mood table" volumes come from `tankMood.ts` (`vocalVolume`: delight 0.34, complaint 0.23,
moan 0.31, starving 0.42) — meaningful now that the clips are level-matched.

### A hungry tank is quiet (2026-12-28)

A hungry tank used to complain every two to three minutes, a very hungry one every 45 to
90 seconds and a starving one every 20 to 45 seconds. On a screen that stays open all day
that was a lot of crying, and Jeremy asked for it to stop. `hungryTankCries` in
`tankMood.ts` is now `false`, which silences both hungry cues in the mood loop and the
mutter at a harmless worm. A happy tank still cheers, and nothing visual changed: hungry
fish are still sluggish, the water still darkens, and very hungry and starving fish still
show tears.

The clips, the cue entries and the per-mood timing in the mood table are all kept. The
plan is for the tank's characters to say a line in their own voices at these moments
(the talking fish lab's voices), and `moodVocalCue` in `tankMood.ts` is where that line
will be chosen. Both cues still play from the sound board. To hear the old behaviour, set
`hungryTankCries` to `true`.

Synthesized cues (Web Audio, no files) are unchanged: feed chime (mood reset, coin),
mermaid shimmer, the submarine's hatch clank (`playHatchClank()`, added 2026-09-08, fore
and aft), the hatch countdown bells/ticks/chord, the disco ball drop, the charge blips, the
rave track, and the seven shrimp tricks. `egg-crack` and
`hatch-debut` respect the hatch 🔔 sound toggle like the rest of the ceremony.

## Adding or replacing clips

1. Generate takes (prompts and the house style tag live in `TANK_SOUND_SHOPPING_LIST.md`).
2. Put them in a folder per cue base name: `TankSounds/<base>/<anything>.mp3`.
3. `python scripts/level-match-tank-sounds.py --takes TankSounds --out frontend/public/sounds/fish`
   (ffmpeg on PATH). Files land as `<base>-1.mp3`, `<base>-2.mp3`, … and a `report.json`
   says what gain each one got. Delete `report.json` before committing, or leave it — it is
   harmless.
4. For a **new** cue, add an entry to `tankCues` in `tankSounds.ts` (id, label, when,
   `takes('<base>', N)`, volume) and call `playTankCue('<id>')` from the event. For **more
   takes** of an existing cue, just bump the count. `npm test` fails if a referenced file is
   missing or a name has a capital letter, space or `#`.
5. Turn test mode on, open the Aquarium, hit **Sound board**, and listen.

## Level-matching notes

- Target −16 LUFS integrated, true peak ≤ −1 dBFS, pure gain + fast limiter. No dynamic
  loudnorm — short cartoon SFX pump badly under it.
- Leading silence below −50 dB is trimmed to 40 ms, trailing to 80 ms. Most ElevenLabs takes
  fill their requested duration, so some clips got a second shorter.
- Clicks and clinks (`coin-clink`, `egg-crack`) end up 2–5 LU under target because the
  limiter is protecting the peak. That is right for a transient; their cue volume compensates.
- Several raw takes clipped (true peak up to +2.7 dBFS on the conga whistle). Gain down
  removes the over, not the distortion baked into the file; if one sounds crunchy, regenerate
  it.

## Not done yet

- Species-specific hatch debuts (`debut-lobster`, …) — prompts are in the shopping list;
  `hatch-debut` is generic for now.
- No sound for the clams or the message-in-a-bottle/cat-paw backlog events (they have no
  visuals yet either).
