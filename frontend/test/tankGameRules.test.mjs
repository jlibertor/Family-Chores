import assert from 'node:assert/strict'
import test from 'node:test'

import {
  bottleFallbackNotes,
  bottleNoteMs,
  bottleRestMaxMs,
  bottleSinkMs,
  closeBottleNote,
  createBottle,
  createDuck,
  createHideSeek,
  createStakeout,
  currentStakeoutClue,
  duckBoopersByMood,
  duckCapsizeMaxMs,
  duckRescueMinMs,
  duckRescuerId,
  duckTapsToCapsize,
  floorY,
  gameKinds,
  gameSchedules,
  getBottleFishTarget,
  getBottlePhase,
  getBottlePose,
  getDuckFishTarget,
  getDuckPose,
  getGameFishTarget,
  getHideSeekCount,
  getHideSeekFishTarget,
  getHideSeekPhase,
  getStakeoutLobsterTarget,
  getStakeoutPhase,
  hideSeekCountMs,
  hideSeekFinaleMs,
  hideSeekSeekMs,
  hideSloppinessByMood,
  hidersLeft,
  isDuckOver,
  isGameSwimmer,
  openBottle,
  pickFallbackNote,
  pickHideSpots,
  stakeoutInspectMs,
  stakeoutMaxWorkMs,
  stakeoutVerdictByMood,
  stakeoutVerdictMs,
  stepDuck,
  stepStakeout,
  surfaceY,
  tapDuck,
  tapHideSpot,
  tapStakeoutClue,
} from '../src/components/aquarium/tankGameRules.ts'

const W = 1000
const H = 600
const S = 100
const moods = ['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad']
const fish = [
  { id: 1, speciesId: 'benny-fish' },
  { id: 2, speciesId: 'clownfish' },
  { id: 3, speciesId: 'danio' },
  { id: 4, speciesId: 'angelfish' },
  { id: 5, speciesId: 'pufferfish' },
  { id: 6, speciesId: 'seahorse' },
  { id: 7, speciesId: 'crab' },
  { id: 8, speciesId: 'lobster' },
  { id: 9, speciesId: 'clam' },
  { id: 10, speciesId: 'pleco' },
  { id: 11, speciesId: 'happy-jellyfish' },
]
const fixed = (value) => () => value
const inGlass = (target) => target.x >= 0 && target.x <= W && target.y >= 0 && target.y <= H

// ---------------------------------------------------------------- schedule
test('all four games are scheduled, and none more often than the chest', () => {
  assert.deepEqual([...gameKinds].sort(), ['bottle', 'duck', 'hideSeek', 'stakeout'])
  for (const kind of gameKinds) {
    const schedule = gameSchedules[kind]
    assert.ok(schedule.firstMinMs >= 20 * 60_000, `${kind} first`)
    assert.ok(schedule.firstMaxMs > schedule.firstMinMs)
    assert.ok(schedule.repeatMinMs >= 150 * 60_000, `${kind} repeat`)
    assert.ok(schedule.repeatMaxMs > schedule.repeatMinMs)
  }
})

test('floor dwellers, the clam and the pleco never join a game as swimmers', () => {
  assert.equal(isGameSwimmer('clownfish'), true)
  assert.equal(isGameSwimmer('benny-fish'), true)
  for (const species of ['crab', 'lobster', 'clam', 'pleco']) assert.equal(isGameSwimmer(species), false)
})

// ---------------------------------------------------------------- duck
test('the duck crosses the whole glass along the surface', () => {
  const duck = createDuck(1_000, fish, 'happy', fixed(0.2)) // direction +1
  assert.equal(duck.direction, 1)
  const start = getDuckPose(duck, W, H, 1_000)
  const middle = getDuckPose(duck, W, H, 1_000 + duck.crossMs / 2)
  const end = getDuckPose(duck, W, H, 1_000 + duck.crossMs + 1)
  assert.ok(start.x < 0 && start.visible)
  assert.ok(Math.abs(middle.x - W / 2) < 2)
  assert.ok(Math.abs(middle.y - surfaceY(H)) < 30)
  assert.equal(end.visible, false)
  assert.equal(isDuckOver(duck, 1_000 + duck.crossMs + 1), true)
  assert.equal(createDuck(0, fish, 'happy', fixed(0.9)).direction, -1)
})

test('mood decides how many fish come up to boop it; the danio always races', () => {
  for (const mood of moods) {
    const duck = createDuck(0, fish, mood)
    assert.equal(duck.boopers.length, duckBoopersByMood[mood], mood)
    assert.equal(duck.racerId, 3)
    assert.ok(!duck.boopers.includes(3) && !duck.boopers.includes(7) && !duck.boopers.includes(11))
  }
  assert.ok(duckBoopersByMood.happy > duckBoopersByMood.sad)
  assert.equal(createDuck(0, fish.filter((entry) => entry.speciesId !== 'danio'), 'happy').racerId, null)
})

test('taps squeak; the fifth flips it; tapping cannot right it', () => {
  let duck = createDuck(0, fish, 'happy', fixed(0.2))
  for (let tap = 1; tap < duckTapsToCapsize; tap += 1) {
    const result = tapDuck(duck, 5_000 + tap)
    assert.equal(result.effect, 'squeak')
    duck = result.state
  }
  assert.equal(getDuckPose(duck, W, H, 5_010).squeaking, true)
  const flipped = tapDuck(duck, 6_000)
  assert.equal(flipped.effect, 'capsize')
  assert.equal(getDuckPose(flipped.state, W, H, 6_100).capsized, true)
  const again = tapDuck(flipped.state, 6_200)
  assert.equal(again.effect, 'glug')
  assert.equal(again.state, flipped.state)
})

test('an upside-down duck stops, waits for a fish, and the crossing resumes where it left off', () => {
  let duck = createDuck(0, fish, 'happy', fixed(0.2))
  for (let tap = 0; tap < duckTapsToCapsize; tap += 1) duck = tapDuck(duck, 10_000).state
  const xAtFlip = getDuckPose(duck, W, H, 10_000).x
  assert.equal(getDuckPose(duck, W, H, 12_000).x, xAtFlip)
  assert.equal(isDuckOver(duck, 10_000 + duck.crossMs * 2), false)

  assert.equal(stepDuck(duck, 10_500, true).righted, false) // rescuer arrived too soon to count
  assert.equal(stepDuck(duck, 10_000 + duckRescueMinMs + 1, false).righted, false) // nobody there
  const rescued = stepDuck(duck, 10_000 + duckRescueMinMs + 1, true)
  assert.equal(rescued.righted, true)
  assert.equal(getDuckPose(rescued.state, W, H, 10_000 + duckRescueMinMs + 1).capsized, false)
  assert.ok(Math.abs(getDuckPose(rescued.state, W, H, 10_000 + duckRescueMinMs + 1).x - xAtFlip) < 0.001)

  const alone = stepDuck(duck, 10_000 + duckCapsizeMaxMs, false)
  assert.equal(alone.righted, true) // it bobs back up by itself in the end
})

test('boopers gather under the duck, the rescuer goes to it when it flips', () => {
  let duck = createDuck(0, fish, 'happy', fixed(0.2))
  const now = duck.crossMs / 2
  const pose = getDuckPose(duck, W, H, now)
  for (const id of duck.boopers) {
    const target = getDuckFishTarget(duck, pose, id, S, W, now)
    assert.ok(target && inGlass(target) && target.y > pose.y && Math.abs(target.x - pose.x) < S * 2)
  }
  const racer = getDuckFishTarget(duck, pose, 3, S, W, now)
  assert.ok(racer.x > pose.x) // a nose ahead, in the direction of travel
  assert.equal(getDuckFishTarget(duck, pose, 6, S, W, now), null) // not picked: left alone
  for (let tap = 0; tap < duckTapsToCapsize; tap += 1) duck = tapDuck(duck, now).state
  const flippedPose = getDuckPose(duck, W, H, now + 500)
  const rescuer = getDuckFishTarget(duck, flippedPose, duckRescuerId(duck), S, W, now + 500)
  assert.ok(Math.abs(rescuer.x - flippedPose.x) < 1 && rescuer.y - flippedPose.y < S * 0.5)
})

// ---------------------------------------------------------------- bottle
test('the bottle sinks, rests, opens on a tap, shows its note, then goes', () => {
  const bottle = createBottle(0, W, fixed(0.5))
  assert.equal(getBottlePhase(bottle, 100), 'sinking')
  assert.equal(openBottle(bottle, 100), bottle) // cannot be opened on the way down
  const landed = bottleSinkMs + 50
  assert.equal(getBottlePhase(bottle, landed), 'resting')
  assert.ok(getBottlePose(bottle, W, H, 100).y < getBottlePose(bottle, W, H, landed).y)
  assert.ok(Math.abs(getBottlePose(bottle, W, H, landed).y - floorY(H)) < 20)

  const opened = openBottle(bottle, landed + 2_000)
  assert.equal(getBottlePhase(opened, landed + 2_500), 'open')
  assert.equal(openBottle(opened, landed + 3_000), opened) // already open
  assert.equal(getBottlePhase(opened, landed + 2_000 + bottleNoteMs + 10), 'leaving')
  assert.equal(getBottlePhase(opened, landed + 2_000 + bottleNoteMs + 60_000), 'done')

  const closedEarly = closeBottleNote(opened, landed + 4_000)
  assert.equal(getBottlePhase(closedEarly, landed + 4_100), 'leaving')
})

test('an unopened bottle floats away after its wait', () => {
  const bottle = createBottle(0, W, fixed(0.5))
  const gone = bottleSinkMs + bottleRestMaxMs
  assert.equal(getBottlePhase(bottle, gone - 100), 'resting')
  assert.equal(getBottlePhase(bottle, gone + 100), 'floating-away')
  assert.ok(getBottlePose(bottle, W, H, gone + 3_000).y < floorY(H) - 40)
  assert.equal(getBottlePhase(bottle, gone + 60_000), 'done')
  assert.equal(openBottle(bottle, gone + 100), bottle)
})

test('the school gathers in an arc above the bottle, inside the glass', () => {
  const bottle = createBottle(0, W, fixed(0.99)) // lands far right
  const pose = getBottlePose(bottle, W, H, bottleSinkMs + 1_000)
  for (let slot = 0; slot < 7; slot += 1) {
    const target = getBottleFishTarget(pose, slot, 7, S, W, H, 9_000)
    assert.ok(target && inGlass(target), `slot ${slot}`)
    assert.ok(target.y < pose.y + 12, 'above the sand, not under it')
  }
  assert.equal(getBottleFishTarget({ ...pose, phase: 'leaving' }, 0, 7, S, W, H, 9_000), null)
})

test('fallback notes exist for when the server cannot be reached', () => {
  assert.ok(bottleFallbackNotes.length >= 3)
  assert.equal(pickFallbackNote(fixed(0)), bottleFallbackNotes[0])
  assert.ok(bottleFallbackNotes.includes(pickFallbackNote(fixed(0.999))))
})

// ---------------------------------------------------------------- hide and seek
test('hiding spots: one per lane, on a plant when one grows near the middle of the lane', () => {
  // five lanes of 160px from x=100: centres 180, 340, 500, 660, 820
  const spots = pickHideSpots([150, 190, 345, 590, 905], W, H, 5)
  assert.deepEqual(spots.map((spot) => spot.x), [190, 345, 500, 660, 820])
  for (let i = 1; i < spots.length; i += 1) assert.ok(spots[i].x - spots[i - 1].x >= 160 * 0.6 - 0.001)
  for (const spot of spots) assert.equal(spot.y, floorY(H))
  assert.equal(pickHideSpots([], W, H, 4).length, 4)
  assert.equal(pickHideSpots([], W, H).length, 5)
  assert.deepEqual(pickHideSpots([], 0, H), [])
})

test('Benny seeks, everyone else who swims hides, one fish per bush', () => {
  const spots = pickHideSpots([], W, H, 4)
  const game = createHideSeek(0, fish, spots, fixed(0.3))
  assert.equal(game.seekerId, 1)
  assert.equal(game.hiders.length, 4) // only as many as there are bushes
  assert.equal(new Set(game.hiders.map((hider) => hider.spotId)).size, 4)
  for (const hider of game.hiders) assert.ok(![1, 7, 8, 9, 10].includes(hider.fishId))
  assert.equal(createHideSeek(0, [{ id: 1, speciesId: 'benny-fish' }], spots), null) // nobody to hide
  const noBenny = createHideSeek(0, fish.filter((entry) => entry.id !== 1), spots)
  assert.equal(noBenny.seekerId, 2)
})

test('counting, then seeking, then the finale', () => {
  const game = createHideSeek(0, fish, pickHideSpots([], W, H, 4), fixed(0.3))
  assert.equal(getHideSeekPhase(game, 10), 'counting')
  assert.equal(getHideSeekCount(game, 10), 1)
  assert.equal(getHideSeekCount(game, hideSeekCountMs - 10), 5)
  assert.equal(getHideSeekCount(game, hideSeekCountMs + 10), null)
  assert.equal(getHideSeekPhase(game, hideSeekCountMs + 10), 'seeking')
  assert.equal(getHideSeekPhase(game, hideSeekCountMs + hideSeekSeekMs + 10), 'finale')
  assert.equal(getHideSeekPhase(game, hideSeekCountMs + hideSeekSeekMs + hideSeekFinaleMs + 10), 'done')
})

test('tapping a bush flushes out its fish; finding everyone ends the game early', () => {
  let game = createHideSeek(0, fish, pickHideSpots([], W, H, 3), fixed(0.3))
  assert.equal(tapHideSpot(game, game.hiders[0].spotId, 100).foundFishId, null) // still counting
  let now = hideSeekCountMs + 1_000
  const first = tapHideSpot(game, game.hiders[0].spotId, now)
  assert.equal(first.foundFishId, game.hiders[0].fishId)
  game = first.state
  assert.equal(hidersLeft(game), 2)
  assert.equal(tapHideSpot(game, game.hiders[0].spotId, now + 10).foundFishId, null) // already empty
  game = tapHideSpot(game, game.hiders[1].spotId, now + 500).state
  game = tapHideSpot(game, game.hiders[2].spotId, now + 900).state
  assert.equal(hidersLeft(game), 0)
  assert.equal(getHideSeekPhase(game, now + 2_000), 'finale')
  assert.equal(getHideSeekPhase(game, now + 2_000 + hideSeekFinaleMs), 'done')
})

test('a happy tank hides in the bush; a hungry one leaves a tail sticking out', () => {
  assert.equal(hideSloppinessByMood.happy, 0)
  for (let i = 1; i < moods.length; i += 1) assert.ok(hideSloppinessByMood[moods[i]] > hideSloppinessByMood[moods[i - 1]])
  const game = createHideSeek(0, fish, pickHideSpots([], W, H, 4), fixed(0.3))
  const hider = game.hiders[0]
  const spot = game.spots.find((entry) => entry.id === hider.spotId)
  const now = hideSeekCountMs + 5_000
  const neat = getHideSeekFishTarget(game, hider.fishId, S, W, H, now, 'happy')
  const sloppy = getHideSeekFishTarget(game, hider.fishId, S, W, H, now, 'sad')
  assert.equal(neat.x, spot.x)
  assert.ok(Math.abs(sloppy.x - spot.x) > S * 0.5)
  assert.equal(sloppy.facing, sloppy.x > spot.x ? -1 : 1) // head towards the bush
  assert.ok(neat.y > sloppy.y) // tucked lower
})

test('the seeker turns his back to count, patrols, and never leaves the glass', () => {
  const game = createHideSeek(0, fish, pickHideSpots([], W, H, 4), fixed(0.3))
  const counting = getHideSeekFishTarget(game, 1, S, W, H, 1_000, 'happy')
  assert.equal(counting.facing, -1)
  for (let t = hideSeekCountMs; t < hideSeekCountMs + hideSeekSeekMs; t += 1_500) {
    assert.ok(inGlass(getHideSeekFishTarget(game, 1, S, W, H, t, 'happy')))
  }
  assert.equal(getHideSeekFishTarget(game, 7, S, W, H, 9_000, 'happy'), null) // the crab is not playing
})

test('a found fish pops up out of its bush, then is left alone', () => {
  let game = createHideSeek(0, fish, pickHideSpots([], W, H, 4), fixed(0.3))
  const hider = game.hiders[0]
  const spot = game.spots.find((entry) => entry.id === hider.spotId)
  const now = hideSeekCountMs + 3_000
  game = tapHideSpot(game, hider.spotId, now).state
  const popping = getHideSeekFishTarget(game, hider.fishId, S, W, H, now + 300, 'happy')
  assert.ok(popping.excited && popping.y < spot.y - S)
  assert.equal(getHideSeekFishTarget(game, hider.fishId, S, W, H, now + 3_000, 'happy'), null)
})

// ---------------------------------------------------------------- stakeout
const arriveAt = (state) => currentStakeoutClue(state).x - 34

test('the detective starts with the nearest clue and works through all three', () => {
  let state = createStakeout(0, 8, 100, W, fixed(0.5))
  assert.equal(state.clues.length, 3)
  assert.equal(state.queue[0], 0) // nearest to x=100
  let now = 0
  const inspected = []
  while (getStakeoutPhase(state, now) !== 'verdict') {
    assert.equal(getStakeoutPhase(state, now), 'walking')
    const clue = currentStakeoutClue(state)
    state = stepStakeout(state, clue.x - 400, now) // still far away
    assert.equal(getStakeoutPhase(state, now), 'walking')
    state = stepStakeout(state, arriveAt(state), now)
    assert.equal(getStakeoutPhase(state, now), 'inspecting')
    state = stepStakeout(state, arriveAt(state), now + stakeoutInspectMs - 1)
    assert.equal(getStakeoutPhase(state, now), 'inspecting')
    now += stakeoutInspectMs
    state = stepStakeout(state, 0, now)
    inspected.push(clue.id)
    assert.ok(state.clues.find((entry) => entry.id === clue.id).inspectedAt !== null)
  }
  assert.deepEqual(inspected, [0, 1, 2])
  assert.equal(getStakeoutPhase(state, now + stakeoutVerdictMs - 1), 'verdict')
  assert.equal(getStakeoutPhase(state, now + stakeoutVerdictMs + 1), 'done')
})

test('tapping a clue sends him there next, unless he is mid-squint', () => {
  let state = createStakeout(0, 8, 100, W, fixed(0.5))
  state = tapStakeoutClue(state, 2)
  assert.deepEqual(state.queue, [2, 0, 1])
  assert.equal(tapStakeoutClue(state, 2), state) // already heading there
  state = stepStakeout(state, arriveAt(state), 1_000)
  assert.equal(tapStakeoutClue(state, 1), state) // do not interrupt a detective
  state = stepStakeout(state, 0, 1_000 + stakeoutInspectMs)
  assert.equal(tapStakeoutClue(state, 2), state) // already inspected
  assert.deepEqual(tapStakeoutClue(state, 1).queue, [1, 0])
})

test('he calls it anyway if he cannot get round in time', () => {
  const state = createStakeout(0, 8, 100, W, fixed(0.5))
  const late = stepStakeout(state, -999, stakeoutMaxWorkMs)
  assert.equal(getStakeoutPhase(late, stakeoutMaxWorkMs + 1), 'verdict')
})

test('the verdict follows the mood', () => {
  assert.equal(stakeoutVerdictByMood.happy, 'closed')
  assert.equal(stakeoutVerdictByMood.content, 'closed')
  assert.equal(stakeoutVerdictByMood.peckish, 'open')
  assert.equal(stakeoutVerdictByMood.hungry, 'open')
  assert.equal(stakeoutVerdictByMood.very_hungry, 'wanted')
  assert.equal(stakeoutVerdictByMood.sad, 'wanted')
})

test('the lobster walks the floor to the clue, then takes centre stage for the verdict', () => {
  let state = createStakeout(0, 8, 100, W, fixed(0.5))
  const walking = getStakeoutLobsterTarget(state, W, H, 10)
  assert.equal(walking.x, arriveAt(state))
  assert.ok(walking.y > H * 0.75)
  state = { ...state, verdictAt: 5_000 }
  assert.equal(getStakeoutLobsterTarget(state, W, H, 5_100).x, W / 2)
  assert.equal(getStakeoutLobsterTarget(state, W, H, 5_000 + stakeoutVerdictMs + 1), null)
})

// ---------------------------------------------------------------- dispatcher
test('one entry point steers the right fish for whichever game is on', () => {
  const context = { width: W, height: H, mood: 'happy', fish, lobsterX: 300 }
  assert.equal(getGameFishTarget(null, fish[1], S, context, 0), null)

  const stakeout = createStakeout(0, 8, 300, W, fixed(0.5))
  assert.ok(getGameFishTarget(stakeout, fish[7], S, context, 100)) // the lobster himself
  assert.equal(getGameFishTarget(stakeout, fish[6], S, context, 100), null) // the crab stays out of it
  const watcher = getGameFishTarget(stakeout, fish[1], S, context, 100)
  assert.ok(watcher && inGlass(watcher) && watcher.y < H * 0.7)

  const duck = createDuck(0, fish, 'happy', fixed(0.2))
  assert.equal(getGameFishTarget(duck, fish[7], S, context, duck.crossMs / 2), null) // lobster ignores the duck
  assert.ok(getGameFishTarget(duck, fish[2], S, context, duck.crossMs / 2)) // the danio races

  const bottle = createBottle(0, W, fixed(0.5))
  for (const entry of fish) {
    const target = getGameFishTarget(bottle, entry, S, context, bottleSinkMs + 500)
    assert.equal(target !== null, isGameSwimmer(entry.speciesId), entry.speciesId)
  }

  const game = createHideSeek(0, fish, pickHideSpots([], W, H, 5), fixed(0.3))
  assert.ok(getGameFishTarget(game, fish[0], S, context, 100)) // the seeker
  assert.equal(getGameFishTarget(game, fish[8], S, context, 100), null) // the clam
})
