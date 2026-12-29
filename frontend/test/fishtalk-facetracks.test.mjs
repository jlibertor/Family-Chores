import assert from 'node:assert/strict'
import test from 'node:test'

import { defaultTrackConfig, initialFaceTracks, stepFaceTracks } from '../src/components/fishtalk/faceTracks.ts'
import { defaultThresholds } from '../src/components/fishtalk/recognition.ts'

const people = ['Dad', 'Quinn', 'Lizzy']
const at = (x, y = 0.3) => [x, y, 0.2, 0.3]
const face = (similarities, change = {}) => ({ score: 0.9, size: 0.2, yaw: 0, pitch: 0, box: at(0.4), similarities, ...change })

// What the face library says about Quinn on a good frame, a middling one and a bad one.
const clear = (change) => face({ Dad: 0.3, Quinn: 0.8, Lizzy: 0.45 }, change)
const short = (change) => face({ Dad: 0.3, Quinn: 0.58, Lizzy: 0.4 }, change)
const lost = (change) => face({ Dad: 0.25, Quinn: 0.3, Lizzy: 0.28 }, change)

/** Runs frames through the tracks, 200 ms apart unless a frame says when. Each entry is a list of faces, or [time, faces]. */
function follow(frames, start = initialFaceTracks(), from = 0) {
  let state = start
  let now = from
  const seen = []
  for (const entry of frames) {
    const [when, faces] = typeof entry[0] === 'number' ? entry : [now, entry]
    now = when
    const step = stepFaceTracks(state, faces, people, defaultThresholds, now)
    state = step.state
    seen.push(step.verdicts)
    now += 200
  }
  return { state, seen, names: seen.map((verdicts) => verdicts.map((verdict) => verdict.name)) }
}

test('one clear frame names a face, as it always did', () => {
  const { seen } = follow([[clear()]])
  assert.deepEqual([seen[0][0].name, seen[0][0].state, seen[0][0].held], ['Quinn', 'match', false])
})

test('once named, a face keeps its name through frames that would not have named it', () => {
  // Jeremy, 2026-12-29: for some people "it just doesn't really lock in".
  const { seen, names } = follow([[clear()], [lost()], [lost()], [short()], [lost()], [lost()], [lost()], [lost()]])
  assert.deepEqual(names.flat(), Array(8).fill('Quinn'))
  // Those frames are marked as held: the name came from before, not from them.
  assert.deepEqual(seen.map((verdicts) => verdicts[0].held), [false, true, true, true, true, true, true, true])
  assert.equal(seen[5][0].state, 'match')
})

test('frames that each fall a little short name a face together, but not at once and not if they are far short', () => {
  const steady = follow([[short()], [short()], [short()], [short()], [short()]])
  assert.deepEqual(steady.names.flat(), [null, null, null, 'Quinn', 'Quinn'])
  assert.equal(steady.seen[3][0].held, true)
  assert.equal(steady.state.tracks[0].strong, 0)

  // Well under the line, however long they stand there, is nobody.
  const far = follow(Array.from({ length: 12 }, () => [face({ Dad: 0.3, Quinn: 0.5, Lizzy: 0.3 })]))
  assert.deepEqual(far.names.flat(), Array(12).fill(null))
  assert.ok(defaultThresholds.match - defaultTrackConfig.steadyRelief > 0.5)
})

test('a face that is as much one child as another is not named by standing there', () => {
  const twins = follow(Array.from({ length: 10 }, () => [face({ Dad: 0.3, Quinn: 0.6, Lizzy: 0.58 })]))
  assert.deepEqual(twins.names.flat(), Array(10).fill(null))
})

test('a face that moves is still the same face; one that appears elsewhere is not', () => {
  // Drifting across the picture a little each frame.
  const moving = follow([[clear({ box: at(0.3) })], [lost({ box: at(0.36) })], [lost({ box: at(0.42) })], [lost({ box: at(0.5) })]])
  assert.deepEqual(moving.names.flat(), ['Quinn', 'Quinn', 'Quinn', 'Quinn'])
  assert.equal(moving.state.tracks.length, 1)

  // The far side of the picture is somebody else, who has to earn a name of their own.
  const elsewhere = follow([[clear({ box: at(0.1) })], [lost({ box: at(0.7) })]])
  assert.deepEqual(elsewhere.names.flat(), ['Quinn', null])
})

test('a face that has been out of view for a while starts from nothing', () => {
  const gap = defaultTrackConfig.gapMs
  const blink = follow([[0, [clear()]], [gap - 100, [lost()]]])
  assert.deepEqual(blink.names.flat(), ['Quinn', 'Quinn'])

  const gone = follow([[0, [clear()]], [gap + 100, [lost()]]])
  assert.deepEqual(gone.names.flat(), ['Quinn', null])
  assert.equal(gone.state.tracks.length, 1)
})

test('a name is taken back when frame after frame looks clearly like somebody else', () => {
  // Lizzy pushes in where Quinn was standing.
  const lizzyish = () => face({ Dad: 0.3, Quinn: 0.35, Lizzy: 0.56 })
  const frames = [[clear()], ...Array.from({ length: defaultTrackConfig.doubtFrames }, () => [lizzyish()])]
  const { names } = follow(frames)
  assert.deepEqual(names.flat().slice(0, defaultTrackConfig.doubtFrames), Array(defaultTrackConfig.doubtFrames).fill('Quinn'))
  assert.equal(names.flat().at(-1), null)

  // One odd frame is forgotten.
  const fluke = follow([[clear()], [lizzyish()], [lost()], [lizzyish()], [lost()], [lizzyish()], [lost()], [lizzyish()], [lost()], [lizzyish()]])
  assert.deepEqual(fluke.names.flat(), Array(10).fill('Quinn'))
})

test('a clear look at somebody else changes the name sooner', () => {
  const lizzy = () => face({ Dad: 0.3, Quinn: 0.4, Lizzy: 0.85 })
  const { names } = follow([[clear()], [lizzy()], [lizzy()], [lizzy()], [lizzy()], [lizzy()]])
  const changed = names.flat().indexOf('Lizzy')
  assert.ok(changed >= 1 && changed < defaultTrackConfig.doubtFrames, `changed at frame ${changed}`)
  assert.equal(names.flat().at(-1), 'Lizzy')
})

test('two faces are followed apart, and one name is never held by both', () => {
  const dad = (change) => face({ Dad: 0.85, Quinn: 0.3, Lizzy: 0.3 }, { box: at(0.1), ...change })
  const quinn = (change) => clear({ box: at(0.6), ...change })
  const both = follow([[dad(), quinn()], [lost({ box: at(0.1) }), lost({ box: at(0.6) })], [lost({ box: at(0.62) }), lost({ box: at(0.12) })]])
  assert.deepEqual(both.names, [['Dad', 'Quinn'], ['Dad', 'Quinn'], ['Quinn', 'Dad']])
  // Verdicts come back in the order of the frame's faces, each saying which face it is.
  assert.deepEqual(both.seen[2].map((verdict) => verdict.index), [0, 1])

  // Two faces that both look like Quinn: the likelier one keeps the name.
  const twice = follow([[clear({ box: at(0.1) }), face({ Dad: 0.3, Quinn: 0.7, Lizzy: 0.4 }, { box: at(0.6) })]])
  assert.deepEqual(twice.names, [['Quinn', null]])
})

test('faces too small or too doubtful to count are not followed', () => {
  const { seen, state } = follow([[clear({ size: 0.02 }), clear({ score: 0.2 }), clear({ box: at(0.7) })]])
  assert.equal(seen[0].length, 1)
  assert.equal(seen[0][0].index, 2)
  assert.equal(state.tracks.length, 1)
})

test('someone who is no longer enrolled loses their name at once', () => {
  const named = follow([[clear()]])
  const step = stepFaceTracks(named.state, [lost()], ['Dad', 'Lizzy'], defaultThresholds, 200)
  assert.equal(step.verdicts[0].name, null)
  // And nobody enrolled at all is nobody.
  assert.equal(stepFaceTracks(initialFaceTracks(), [clear()], [], defaultThresholds, 0).verdicts[0].name, null)
})
