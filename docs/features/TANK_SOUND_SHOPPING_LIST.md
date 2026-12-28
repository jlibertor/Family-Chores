# Tank Sound Shopping List

A generation list for the aquarium's new sound effects. Jeremy generates the clips
(ElevenLabs Sound Effects or similar), drops them in `frontend/public/sounds/fish/`,
and the code gets wired to them. Every clip here replaces a recycled sound or gives an
event a voice it never had.

## How to generate

**Style tag.** Append this to *every* prompt so the whole set sounds like one tank:

> cartoon, kid-friendly, slightly muffled as if heard through aquarium glass, dry ending

(Earlier draft said "bubbly" here — dropped, because the generator latched onto it and
made bubbles instead of the actual sound. Bubbles are now written into only the prompts
that want them.)

**Prompt craft — lessons from the first ElevenLabs session.**
- Negations are ignored or backfire: "no voice, no crying" still puts *voice* and
  *crying* in the model's head. Describe what you want, never what you don't.
- The most concrete noun wins. If a prompt names "bubbles" and the thing you actually
  want is a grumble, you get bubbles. Lead with the main sound source, add secondary
  details after "then".
- For anything with *character* — grumbles, giggles, sighs — name a voice-like source:
  "a wordless 'hrrmph' mutter", "a cartoon creature growl", or an instrument standing in
  for the voice ("a wobbly tuba 'wah-waaah'"). Plain sound-effect nouns come out flat.
- "High", "squeaky", "trill" and "giggle" together = a sped-up human = scary chipmunk.
  For playful, ask for *warm, round, mid-pitched, bouncy, mellow* and name a soft
  instrument (marimba, kalimba, soft slide whistle) rather than a laugh.

**Settings.** Set the duration listed for each row (the tool pads or truncates
otherwise). If there is a "prompt influence" or "literal vs. creative" slider, run it
around 70% — literal enough to stay on brief, loose enough to give you variety between
takes. Generate 4 takes per prompt, keep the best 2–4, and toss the rest.

**Naming.** Use the exact base name, then `-1`, `-2`, … for the keepers, lower-case,
hyphens only, `.mp3`. No spaces, no `#` (the old `small_creature_happy_#1.mp3` names
have to be URL-encoded in code — never again).

**Don't level-match or trim.** Volume gets normalized and silence gets trimmed in one
pass with ffmpeg once the files land, so there is no need to fiddle in an editor.

**Where.** `frontend/public/sounds/fish/`. Leave the `bugs/` folder alone — the mourn
cries stay there, where they belong; they just stop being borrowed by the tank.

## Tier 1 — retire the crying (do this batch first)

Five places in the tank currently play `bug-mourn-cry-*`. Each gets its own sound.

| Base name | Plays when | Prompt | Length | Takes |
|---|---|---|---|---|
| `tank-grumble` | Hungry / very hungry / sad tank, on a 20–90 s timer | A grumpy cartoon fish grumbling to itself: a low, throaty, wordless "hrrmph… mmmrrrm" mutter, like a sulky old man muffled behind aquarium glass, then one small bubble pops at the end. (If it comes out too human: "A sulky cartoon creature's grumble played by a low wobbly tuba, 'wah-waaah' sliding downward, muffled underwater, then one small bubble.") | 2 s | 4 |
| `fish-caught-oops` | The fish hook actually hooks a fish and lifts it out | Slapstick fish-gets-caught moment: a quick surprised "gulp" bubble, a short slide-whistle sliding upward, then one comic splash as it leaves the water. Slapstick and silly. | 2 s | 2 |
| `hook-armed-dun` | A baited hook lowers into the tank and could take a fish | Ominous but silly two-note "dun-dunnn" played on a wobbly underwater tuba, low and muffled, like a cartoon shark theme, ending on a small bubble. | 1.5 s | 2 |
| `boot-splodge` | The tank surprise turns out to be an old boot | A soggy old boot dropped into a fish tank: a wet plop, a muddy thud on gravel, then a few dull mud bubbles. Damp and disappointing. | 1.5 s | 2 |
| `periscope-creak` | The brass periscope rises out of the sand | A rusty brass periscope tube slowly extending: a metallic groaning creak with sand grinding and one clunk as it locks. Submarine, old brass, mechanical. | 2 s | 2 |

## Tier 2 — variety where one clip does five jobs

`small_creature_happy` and `fish-feeding` are everywhere; these split them apart.

| Base name | Plays when | Prompt | Length | Takes |
|---|---|---|---|---|
| `fish-delight` | Happy-mood chirps, every 45–90 s while the tank is happy | A cheerful cartoon fish humming a happy little tune: a warm, round, mid-pitched wordless "boo-dee-boop", bouncy and mellow like a soft marimba, then one small bubble pops. Playful and friendly. (Fallback if it goes shrill: "A friendly cartoon fish's happy hum: two soft, round 'mmm-hmm!' notes bouncing upward, mellow and warm like a contented puppy, medium pitch, then one small bubble.") | 1 s | 4 |
| `fish-content-sigh` | A few seconds after each feeding (replaces the single `fish-happy-now`) | A contented cartoon fish after a big meal: a soft satisfied "mmmmm" hum sliding gently down in pitch, like a cozy cartoon sigh, then one lazy bubble. Calm, cozy. | 2 s | 3 |
| `feeder-shake` | Each tap of the food shaker canister | A small tin fish-food shaker rattled twice, dry flakes and granules rattling against thin metal, then a tiny slot-machine jackpot flourish: three quick bright coin-chime dings as the flakes sprinkle onto the water. Real tin shake first, little prize second. Crisp and lucky. | 1.5 s | 3 |
| `conga-whistle` | The conga line forms | A playful samba party kick-off: one cheeky whistle blast followed by two bars of shaker and light hand drum, quick and bouncy. | 3 s | 2 |
| `pearl-shimmer` | The disco pearl surprise appears | A magical underwater sparkle: a shimmering glissando of tiny glass chimes, pearly and glistening, quick and light. | 2 s | 2 |
| `coin-clink` | The gold doubloon surprise lands | A single gold coin dropped into water: a soft plink through water, then a bright little clink as it settles on gravel. | 1 s | 2 |

## Tier 3 — events that have no voice of their own

| Base name | Plays when | Prompt | Length | Takes |
|---|---|---|---|---|
| `sheldon-scrub` | Sheldon scrubs an algae smudge | A squeaky sponge scrubbing glass underwater: two short rubbery squeaks and a little swish of bubbles. Cute and busy. | 1 s | 3 |
| `sheldon-sparkle` | Sheldon finishes and the glass is clean (replaces the borrowed feed chime) | Squeaky-clean glass reveal: one last quick squeegee squeak, then a single bright "ting" sparkle. Satisfying. | 1.5 s | 2 |
| `mermaid-call` | The mermaid drifts through (layers with her existing shimmer) | A gentle wordless mermaid vocalise: two airy sung notes, "ooo-ahh", warm and soft, blurred by water, a wordless siren song. | 2 s | 2 |
| `egg-arrives` | A new egg settles on the sand | A soft egg plop onto sand underwater followed by a slow settling of bubbles and a faint "bwoop". Gentle, small. | 1 s | 2 |
| `egg-crack` | The hatch ceremony's cracking phase | An eggshell cracking underwater: a sharp crackle, a pause, then a bigger crack with bubbles rushing out. Muffled, close. | 1 s | 3 |
| `hatch-debut` | The newborn rises out of the shell | A tiny newborn sea creature's first happy squeak: a small squeaky "peep-peep" like a newborn chick, rising in pitch, delighted and a little wobbly, then one small bubble. | 1.5 s | 3 |
| `rave-cheer` | The disco ball lights up and the rave kicks off | A small crowd of cartoon fish cheering a party: wordless excited chatter and one big whoop, muffled underwater. | 2 s | 2 |

## Species debuts (stretch goal)

If the generic `hatch-debut` works, the egg reveal can go species-specific later. One
clip each, 1.5 s, same style tag:

| Base name | Prompt |
|---|---|
| `debut-lobster` | A baby lobster's first snap: two small claw clicks and an excited bubbly squeak. |
| `debut-crab` | A baby crab scuttling sideways on gravel: quick tiny clicks and a cheeky chirp. |
| `debut-pufferfish` | A baby pufferfish puffing up for the first time: a quick air-balloon inflate squeak and a proud "poof". |
| `debut-seahorse` | A baby seahorse: a delicate whinny made of tiny bubbles, sweet and high. |
| `debut-clownfish` | A baby clownfish: a bright bubbly giggle with a comedic little "boing". |
| `debut-angelfish` | A baby angelfish: a soft, graceful shimmer-chime with a gentle bubble. |
| `debut-jellyfish` | A baby jellyfish: a slow, wobbly "bloop-bloop" pulse, dreamy and squishy. |
| `debut-danio` | A baby danio zipping around: a rapid flutter of tiny bubbles and a zippy chirp. |
| `debut-starfish` | A baby starfish: a slow, stretchy squelch as it unfurls, then one happy pop. |

## What is already fine (no action)

Tank bubbles (4 clips), Benny's cell-phone buzz, the peckish `hungry-fish` complaints,
the hatch countdown chimes, the rave track, the shrimp blips, the periscope shutter
click and the feed chime are all bespoke and stay as they are.

## Status (2026-09-07)

Tiers 1–3 are **generated and wired** — 64 takes across 18 cues, level-matched and
installed, every `bugs/` reference gone from the tank, sound board live in test mode.
How it all fits together: `TANK_SOUNDS.md`. The species debuts above are still open.

To swap a take that misses: regenerate it, drop the new file into a `TankSounds/<base>/`
folder with the keepers, and re-run `scripts/level-match-tank-sounds.py` (see
`TANK_SOUNDS.md`). To adjust how loud a cue sits in the mix, change its `volume` in
`frontend/src/components/aquarium/tankSounds.ts` — every clip is at the same loudness now,
so the number means what it says.
