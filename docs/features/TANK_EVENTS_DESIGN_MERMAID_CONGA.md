# Design Sheet — V1 Mermaid Drive-By & F1 Conga Line

Status: **approved & built** (2026-07-30) — `mermaidVisitor.ts` / `congaLine.ts` + wiring in
`AquariumView.tsx`, tests green, tsc + vite build clean. Awaiting deploy + family verdict.
Parent doc: `TANK_EVENTS.md`.
Both events are client-only (no worker changes, no migrations, no new endpoints).

---

## V1 · Mermaid Drive-By

**One-liner:** When the tank is doing well, a mermaid occasionally swims across it. The fish
escort her; tapping her earns a wave and a shower of hearts. She never visits a hungry tank —
the sighting is the reward for chores.

### Trigger

- Eligible moods: `happy` and `content` only (`getAquariumMood` result already available as
  `mood` prop). This is the whole point: "the mermaid came today" is chore currency.
- Scheduler: same pattern as the existing tank-surprise effect in `AquariumView.tsx` —
  a `useEffect` keyed on `mood` with a self-rescheduling `setTimeout`, firing only when
  `document.visibilityState === 'visible'` and no other headline event is active
  (surprise, hook capture, feeder, phone huddle, active mermaid).
  - `happy`: first chance 60–120 s after the tank is on screen, then every 6–10 min.
  - `content`: every 10–16 min.
  - Rationale: rare enough to feel special during normal viewing, common enough that a kid
    who did their chores and watches the tank will usually get a visit.
- Test hook: `testMermaidHandlerRef`, same as `testSurpriseHandlerRef`, so the parent test
  panel can force a visit for demos.

### Visual

- New `MermaidArt` inline-SVG component in `CreatureArt.tsx` style: teal tail, flowing hair,
  simple friendly face consistent with the existing flat creature art. Two CSS keyframe
  loops: tail sway (~1.6 s) and hair drift (~2.4 s). Faces her direction of travel
  (`scaleX` flip like fish `facing`).
- Size ~1.5× the largest fish sprite; rendered as an absolutely-positioned div in the tank
  layer between plants and fish (she swims among them, in front of decor).

### Motion

- New pure module `frontend/src/components/aquarium/mermaidVisitor.ts` (mirrors
  `fishHook.ts`):
  - `type MermaidVisit = { id, startedAt, durationMs, direction: 1 | -1, laneY }` —
    `laneY` random in 30–55% of tank height.
  - `getMermaidPosition(visit, width, height, animationTime)` → `{ visible, x, y, facing }`:
    linear traverse edge-to-edge over 14–18 s with a gentle sine bob
    (`sin(t/900) * height*0.03`) and smooth-stepped entry/exit so she eases on/off screen.
- State in `mermaidVisitRef` + a small `useState` for mount/unmount, positioned by the
  existing rAF `tick` like the hook.

### Fish reaction

- New target fn `getMermaidEscortTarget(...)` (sibling of `getPhoneHuddleTarget`): each fish
  targets a trailing slot behind her — offset `-direction * spriteSize * (1.1 + slot*0.55)`,
  vertical fan of ±spriteSize*0.4, with per-fish bob. Bottom dwellers stay low but turn to
  face her. Speed: `cruiseSpeed * 2.2 * moodMultiplier` (excited but slower than a frenzy).
- Tick priority (existing chain order, mermaid slots in): hook-capture > feeding frenzy >
  tank taps > **mermaid escort** > phone huddle > surprise gawk > wander.
  Taps still win — kids poking the glass shouldn't be ignored because royalty is passing.

### Tap interaction (the payoff)

- Pointer-down hit test on the mermaid sprite (same pattern as feeder/hook taps).
- First tap during a visit: she pauses ~1.8 s mid-tank, plays a wave keyframe, emits a
  `FloatingHeart` burst (reuse existing hearts) + a gold `BubbleBurst`, then resumes.
- Additional taps during the same visit: small heart puff only (no re-pause) — capped so
  mashing doesn't freeze her on screen.
- Feed chime NOT reused; add a soft two-note "shimmer" using the existing WebAudio helper
  (`playFeedChime` pattern) so she sounds distinct.

### Explicitly out of scope (v1)

- No pearl drop / collectible (backlog P2), no server sighting log, no Benny sighting text
  (backlog P1 — the design leaves a natural seam: fire-and-forget POST when a visit starts).

### Tests (`frontend/test/mermaidVisitor.test.mjs`)

- Position math: hidden before start/after end, eased entry, correct facing per direction,
  laneY respected.
- Scheduling guard logic (pure helper): never eligible in peckish/hungry/very_hungry/sad;
  never while another visit is active.

### Effort

~1 evening: SVG art is the long pole; motion/targeting is a straight copy of proven patterns.

---

## F1 · Conga Line

**One-liner:** Every so often a happy tank breaks into follow-the-leader — a wobbling conga
line snaking around the tank for half a minute, ending in a scatter of bubbles. Hungry fish
never conga; they mope in corners. The party IS the mood meter.

### Trigger

- Eligible moods: `happy` (full chance) and `content` (half chance, shorter line — only some
  fish join, which itself reads as "pretty good but not great").
- Scheduler: same mood-gated setTimeout pattern; every 4–8 min of visible tank time,
  suppressed while any headline event is active (mermaid, surprise, hook, frenzy, feeder).
- Duration: 22–30 s, then a per-fish `BubbleBurst` as the line dissolves and fish scatter to
  fresh wander targets.
- Test hook: `testCongaHandlerRef` for the parent panel.

### Behavior

- New pure module `frontend/src/components/aquarium/congaLine.ts`:
  - `startCongaLine(creatureIds, mood, random)` → `{ order: number[], startedAt, durationMs }`.
    Leader = Benny if present, else random. In `content` mood, only ~60% of fish join
    (the rest keep wandering, unbothered).
  - Leader path: `getCongaLeaderTarget(width, height, spriteSize, animationTime)` — a slow
    Lissajous loop (`x: sin(t/2100)`, `y: sin(t/1400 + φ)`) inset from the walls, so the line
    snakes in loops rather than pacing a wall.
  - Followers: breadcrumb trail. The tick pushes the leader's position into a ring buffer
    (~90 samples); follower `i` targets the sample `i * spacing` frames back, giving the
    classic wobbly-snake conga without collision math. `spacing ≈ spriteSize * 0.95` worth
    of trail distance.
  - `getCongaTarget(order, index, trail, ...)` pure, so tests can drive it with a synthetic
    trail.
- Speeds: leader `cruiseSpeed * 2.6`, followers `* 3.0` (they hustle to hold formation) —
  both × mood multiplier from `tankMoodBehaviors`.
- Bottom dwellers: don't join the line; they bob in place facing the parade (their own tiny
  head-bob via `moodBoostUntil`-style flag). Keeps snails/bottom feeders in character.

### Interruptions

- A glass tap cancels the conga immediately and hands control to `tankInteraction` (existing
  priority already puts taps first) — startled conga scatter is a natural, free gag.
- Mood dropping out of eligibility mid-conga ends it early with the dissolve scatter.

### Tests (`frontend/test/congaLine.test.mjs`)

- Leader selection (Benny preferred; deterministic with seeded random), content-mood partial
  participation, trail-following math (follower i lags follower i-1), early-termination on
  mood change, dissolve timing.

### Effort

~1 evening. No art needed — it's pure choreography of existing sprites.

---

## Open questions for Jeremy

1. Mermaid frequency feel right? (happy: ~every 6–10 min watched; content: rarer)
2. Conga leader: Benny always, or rotate so other fish get their day?
3. OK to defer the pearl drop and Benny sighting-text to the payoff-layer items (P1/P2)?
