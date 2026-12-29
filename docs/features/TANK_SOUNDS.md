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
| `hungry-complaint` | 4 | mood table | **Not played since 2026-12-28** (see "A hungry tank asks in words"). Was: hungry vocal (70%), grumble the other 30%; and the fish muttering at a harmless worm on the hook |
| `tank-grumble` | 4 | mood table | **Not played since 2026-12-28.** Was: very hungry/starving vocal (65%), complaint the other 35% |
| `voice-<character>-hungry` (six cues) | 4 each | 42% | A hungry tank: one character says a line, at most six times a day, 6 pm to 9 pm (set in Parent setup) |
| `voice-<character>-urgent` (six cues) | 4 each | 42% | A very hungry or starving tank, on the same rule |
| `voice-<character>-talk-<kind>` (42 cues) | 2 or 3 each | 62% | Talking tank: the answer to small talk (see "Small talk is answered from recordings") |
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

### A hungry tank asks in words (2026-12-28)

A hungry tank used to complain every two to three minutes, a very hungry one every 45 to
90 seconds and a starving one every 20 to 45 seconds. On a screen that stays open all day
that was a lot of crying, and Jeremy asked for it to stop. `hungryTankCries` in
`tankMood.ts` is `false`, which silences both hungry cues in the mood loop and the mutter
at a harmless worm.

In its place, one of the tank's six talking characters (Benny, Pufferfish, Gus, Sheldon,
Crab, Jellyfish: the talking fish lab's cast) says a short line in its own voice.

- **The words** are in `frontend/src/components/aquarium/hungryLines.ts`: four mild lines
  and four urgent ones for each character, 48 in all. They nudge towards chores and are
  meant to be funny, not to make a child feel bad; a test keeps scolding words out.
- **How often, and when.** At most six times a day, at least half an hour apart, between
  6 pm and 9 pm household time: Jeremy's rule (2026-12-28), which replaced a first version
  that spoke every 3 to 14 minutes all day. With the tank hungry throughout, that is a
  line at 6:00, 6:30, 7:00, 7:30, 8:00 and 8:30. A tank that turns hungry at 7:47 speaks
  then, and again at 8:17 and 8:47. A very hungry or starving tank follows the same rule
  with the urgent lines.
- **The window is set in Parent setup**, under Settings, "When the fish say they are
  hungry": from, until, lines a day (0 switches them off) and minutes between lines. The
  Worker keeps the four values in `app_settings` (`worker/src/hungryLineSettings.ts`) and
  sends them with every tank poll as `hungry_lines`, in the same read as the cat paw
  booking, so a change reaches an open tank within half a minute.
- **The count is kept by each screen**, in its browser (`tank.hungry-lines.v1`), so a
  reload does not start the day again. Two screens open in the same room would each say
  up to six; the tank is meant to be one communal screen.
- **Who.** They take turns round the tank, starting with a random one, and only a
  character that is in the tank speaks: Benny, Pufferfish, the crab and the jellyfish
  when that creature is there, Gus while he is crossing or has arrived, Sheldon always.
- **The window is the only quiet-hours rule.** The first version stayed silent once the
  tank was drowsy or asleep (`nightMode.ts`), but in winter night mode starts before 7 pm,
  inside the window Jeremy asked for, so that rule was dropped: a sleepy fish can still
  say it is hungry.
- **A caption** shows who is speaking and the words for six seconds, in the tank's usual
  notice, unless another notice is already up. A tank event that starts while it is
  showing (a submarine, say) takes the notice over.
- **Recorded, not live.** The tank has no parent PIN, so it cannot ask a cloud voice for
  anything. The clips are made once and played like any other tank sound, as cues
  `voice-<character>-hungry` and `voice-<character>-urgent`, where take N is line N.
- **Fetched when played.** These twelve cues are marked `lazy`: the 48 clips (5.4 MB) are
  left out of the first-touch warm-up and each is fetched when it is due, through one
  shared player that the first touch starts with a moment of silence.

Nothing visual changed: hungry fish are still sluggish, the water still darkens, and very
hungry and starving fish still show tears.

#### Recording the lines

`scripts/generate-hungry-lines.mjs` asks the talking fish lab's `speak` route for each
line with the character's OpenAI voice and written direction (`fishVoices.ts`), applies
the same speed-and-pitch lift the lab plays that voice with, and then plays the finished
take back into the lab's hearing. A take is kept when it comes back word for word; if
none of the attempts does, the clearest is kept and the line is reported.

```bash
LAB_PIN=<parent PIN of that Worker> node scripts/generate-hungry-lines.mjs
python scripts/level-match-tank-sounds.py --takes tmp/hungry-lines --out frontend/public/sounds/fish
```

It needs a Worker with an `OPENAI_API_KEY` (the local `worker-lab-test` is fine), ffmpeg
on PATH, and about 0.7 cent of OpenAI credit a line. `--redo crab:hungry:1` re-records
single lines; `--only gus` one character.

The first full run (2026-12-28) cost about $0.47 with the retries. Eight takes came back
unclear on the first pass ("chore" heard as "sure", "No rush" as "No radish") and were
re-recorded; one line was reworded because "Chores, please!" was heard as "shores" five
times running in the crab's voice. A cartoon voice pitched up is harder to follow than a
plain one, which is the reason for the caption. Played back a second time after
level-matching, 44 of the 48 came back word for word and the other four differed by a
sigh ("Ohh", "Mm") or one near-miss ("counted" as "countered"). **Nobody has listened to
these clips yet**; a transcription model has. Gus is slow by design and his lines run
six to ten seconds.

In a desktop browser with the window set to include the moment, a hungry tank spoke 13
seconds after the page opened (Gus, fetched then through the shared player, with his
caption); a reload inside the half hour said nothing; with the gap over, the next
character spoke; and with the day's allowance used up, nothing more was said.

To change a line: edit `hungryLines.ts`, re-record it with `--redo`, level-match, and run
the tests (they check there is a clip on disk for every line). To hear the crying again,
set `hungryTankCries` to `true`.

Synthesized cues (Web Audio, no files) are unchanged: feed chime (mood reset, coin),
mermaid shimmer, the submarine's hatch clank (`playHatchClank()`, added 2026-09-08, fore
and aft), the hatch countdown bells/ticks/chord, the disco ball drop, the charge blips, the
rave track, and the seven shrimp tricks. `egg-crack` and
`hatch-debut` respect the hatch 🔔 sound toggle like the rest of the ceremony.

### Small talk is answered from recordings (2026-12-28)

At the talking tank a spoken reply from the AI costs about a cent, and hearing the sentence
costs a small fraction of that. Jeremy asked that hellos and how-are-yous not go through the
AI at all. So once a sentence has been heard, `smallTalkKind` in
`frontend/src/components/aquarium/tankSmallTalk.ts` decides whether the whole of it is small
talk, and if it is, the character that would have answered plays one of its own recorded lines.

- **Seven kinds:** a hello (`hi`), how are you (`how`), what's your name (`name`), what are
  you doing (`doing`), thank you (`thanks`), I love you (`love`), goodbye or good night (`bye`).
- **The whole sentence has to be small talk.** "Hi Benny!" is; "Hi Benny, why is the sky
  blue?" goes to the AI. A hello followed by something else small ("Hi, how are you?") counts
  as the something else. Names of the characters and padding words are ignored; a sentence
  over nine words is never small talk.
- **The lines:** 96, in the same file: for each character three hellos, three how-are-yous and
  two of each other kind. They name nobody and state nothing a recording could get wrong.
- **Playing one.** Each kind is a cue, `voice-<character>-talk-<kind>`, take N being line N,
  and the same take is not played twice running. The talking tank does not play it with
  `playTankCue`: it asks `takeTankCue` which file, and plays that through its own voice player
  (`VoicePlayer.playRecording`), the way a live answer is played, brought to the live voice's
  loudness. That player can tell whether the line really began; `playTankCue` cannot, and a
  line that silently failed left the tank showing "Talking" with nothing to hear. If the line
  does not begin, the live voice answers instead. (The sound board in Parent setup still
  plays these with `playTankCue`.)
  The character takes the stage and wobbles for it, as for a live answer
  (`TANK_CAST_AND_STAGE.md`); the exchange goes into the conversation's short memory, and into
  the day's log for a child, exactly as a live one does.
- **A lone "Hi"** is now answered. One-word sentences were ignored as noise before, and a lone
  "bye" or "thanks" still is, because that is what hearing tends to make of a clatter.
- **The switch** is `tankRecordedSmallTalk` in `frontend/src/components/fishtalk/tankTalk.ts`.
- **Recording them:** `node scripts/generate-hungry-lines.mjs --set talk --out tmp/small-talk`,
  then the level-matching script, as for the hungry lines below.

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
