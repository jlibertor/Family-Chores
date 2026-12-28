import assert from 'node:assert/strict'
import test from 'node:test'

import {
  approachGapMs,
  createTracker,
  decideFrame,
  defaultThresholds,
  dropExpiredProfiles,
  enrollmentProblem,
  enrollmentPrompts,
  finishTracker,
  meanBrightness,
  median,
  parseProfiles,
  profileMaxAgeMs,
  profileSimilarity,
  pushFrame,
  roundDescriptor,
  scoreApproach,
  stableAnswer,
  stepTracker,
  summarizeApproaches,
} from '../src/components/fishtalk/recognition.ts'

const adults = ['Jeremy', 'Judy']
const face = (similarities, extra = {}) => ({ score: 0.95, size: 0.25, similarities, ...extra })

// ---------------------------------------------------------- one frame

test('a clear best match gives the name', () => {
  const decision = decideFrame([face({ Jeremy: 0.78, Judy: 0.31 })], adults)
  assert.deepEqual(decision, { state: 'match', name: 'Jeremy', best: 0.78, runnerUp: 0.31, faceCount: 1 })
})

test('a strong score with the other adult close behind is uncertain, not a name', () => {
  const decision = decideFrame([face({ Jeremy: 0.7, Judy: 0.67 })], adults)
  assert.equal(decision.state, 'uncertain')
  assert.equal(decision.name, null)
})

test('middling similarity is uncertain and low similarity is unknown', () => {
  assert.equal(decideFrame([face({ Jeremy: 0.55, Judy: 0.2 })], adults).state, 'uncertain')
  const stranger = decideFrame([face({ Jeremy: 0.41, Judy: 0.38 })], adults)
  assert.equal(stranger.state, 'unknown')
  assert.equal(stranger.name, null)
})

test('thresholds sit exactly on their boundaries', () => {
  const { match, uncertain } = defaultThresholds
  assert.equal(decideFrame([face({ Jeremy: match })], ['Jeremy']).state, 'match')
  assert.equal(decideFrame([face({ Jeremy: match - 0.001 })], ['Jeremy']).state, 'uncertain')
  assert.equal(decideFrame([face({ Jeremy: uncertain })], ['Jeremy']).state, 'uncertain')
  assert.equal(decideFrame([face({ Jeremy: uncertain - 0.001 })], ['Jeremy']).state, 'unknown')
})

test('no face, a face too small, or a face the detector doubts all read as no face', () => {
  assert.equal(decideFrame([], adults).state, 'no_face')
  assert.equal(decideFrame([face({ Jeremy: 0.9 }, { size: 0.03 })], adults).state, 'no_face')
  assert.equal(decideFrame([face({ Jeremy: 0.9 }, { score: 0.2 })], adults).state, 'no_face')
})

test('two faces never produce a name, however good either match is', () => {
  const decision = decideFrame([face({ Jeremy: 0.9, Judy: 0.2 }), face({ Jeremy: 0.2, Judy: 0.88 })], adults)
  assert.equal(decision.state, 'multiple')
  assert.equal(decision.name, null)
  assert.equal(decision.faceCount, 2)
  assert.equal(decision.best, 0.9)
})

test('a distant passer-by behind the speaker does not turn one person into several', () => {
  const decision = decideFrame([face({ Jeremy: 0.8, Judy: 0.2 }), face({ Jeremy: 0.1 }, { size: 0.02 })], adults)
  assert.equal(decision.state, 'match')
  assert.equal(decision.name, 'Jeremy')
})

test('a withheld profile cannot be matched, so that person reads as unknown', () => {
  const judyOnly = decideFrame([face({ Jeremy: 0.9, Judy: 0.3 })], ['Judy'])
  assert.equal(judyOnly.state, 'unknown')
  assert.equal(judyOnly.best, 0.3)
  const nobodyEnrolled = decideFrame([face({})], [])
  assert.deepEqual(nobodyEnrolled, { state: 'unknown', name: null, best: null, runnerUp: null, faceCount: 1 })
})

test('profile similarity is the mean of the best two captures', () => {
  assert.equal(profileSimilarity([]), 0)
  assert.equal(profileSimilarity([0.7]), 0.7)
  assert.ok(Math.abs(profileSimilarity([0.2, 0.9, 0.7, 0.1]) - 0.8) < 1e-9)
  assert.equal(profileSimilarity([Number.NaN, 0.6]), 0.6)
})

// ---------------------------------------------------------- steadying

const match = (name) => ({ state: 'match', name })
const state = (value) => ({ state: value, name: null })

test('an answer is steady once four of the last five frames agree', () => {
  let window = []
  for (const frame of [match('Judy'), match('Judy'), match('Judy')]) window = pushFrame(window, frame)
  assert.equal(stableAnswer(window), null)
  window = pushFrame(window, state('uncertain'))
  assert.equal(stableAnswer(window), null)
  window = pushFrame(window, match('Judy'))
  assert.deepEqual(stableAnswer(window), match('Judy'))
})

test('the same state with a different name is a different answer', () => {
  const window = [match('Judy'), match('Jeremy'), match('Judy'), match('Jeremy'), match('Judy')]
  assert.equal(stableAnswer(window), null)
})

test('the window keeps only the most recent frames', () => {
  let window = []
  for (let index = 0; index < 9; index += 1) window = pushFrame(window, state('unknown'))
  assert.equal(window.length, 5)
})

// ---------------------------------------------------------- approaches

/** Runs a list of [timeMs, answer] frames through the tracker. */
function run(frames, context = { profiles: adults, brightness: 100 }) {
  let tracker = createTracker()
  const finished = []
  for (const [at, answer] of frames) {
    const step = stepTracker(tracker, answer, at, context)
    tracker = step.state
    if (step.finished) finished.push(step.finished)
  }
  return { tracker, finished }
}

const every = (startMs, count, answer, stepMs = 250) =>
  Array.from({ length: count }, (_, index) => [startMs + index * stepMs, answer])

test('a walk-up becomes one approach with the first steady answer and its delay', () => {
  const { finished, tracker } = run([
    ...every(0, 4, state('no_face')),
    ...every(1000, 2, state('uncertain')),
    ...every(1500, 6, match('Jeremy')),
    ...every(3000, 8, state('no_face')),
  ])
  assert.equal(finished.length, 1)
  const [approach] = finished
  assert.equal(approach.id, 1)
  assert.equal(approach.startedAt, 1000)
  assert.equal(approach.endedAt, 2750)
  assert.deepEqual(approach.first, { state: 'match', name: 'Jeremy', atMs: 1250 })
  assert.equal(approach.changes, 0)
  assert.equal(approach.frames, 8)
  assert.equal(approach.brightness, 100)
  assert.deepEqual(approach.profiles, adults)
  assert.equal(approach.actual, null)
  assert.equal(tracker.current, null)
  assert.equal(tracker.nextId, 2)
})

test('frames from before the face arrived do not count toward the first answer', () => {
  // Four "no face" frames then one match: without a fresh window that would
  // look like four agreeing frames. The answer must wait for real agreement.
  const { tracker } = run([...every(0, 4, state('no_face')), [1000, match('Judy')]])
  assert.equal(tracker.current.first, null)
})

test('a brief dropout does not split an approach', () => {
  const { finished, tracker } = run([
    ...every(0, 5, match('Judy')),
    ...every(1250, 3, state('no_face')), // 750 ms, under the gap
    ...every(2000, 5, match('Judy')),
  ])
  assert.equal(finished.length, 0)
  assert.equal(tracker.current.frames, 10)
  assert.equal(tracker.current.changes, 0)
})

test('the gap that ends an approach is measured from the last frame with a face', () => {
  const { finished } = run([...every(0, 5, match('Judy')), [1000 + approachGapMs - 1, state('no_face')]])
  assert.equal(finished.length, 0)
  const ended = run([...every(0, 5, match('Judy')), [1000 + approachGapMs, state('no_face')]])
  assert.equal(ended.finished.length, 1)
  assert.equal(ended.finished[0].endedAt, 1000)
})

test('a change of mind is counted, and the first answer is kept', () => {
  const { tracker } = run([...every(0, 5, match('Judy')), ...every(1250, 6, match('Jeremy'))])
  assert.deepEqual(tracker.current.first, { state: 'match', name: 'Judy', atMs: 750 })
  assert.equal(tracker.current.last.name, 'Jeremy')
  assert.equal(tracker.current.changes, 1)
})

test('an approach that never settles has no answer', () => {
  const flicker = [match('Judy'), state('uncertain'), state('unknown'), match('Jeremy'), state('uncertain'), state('unknown')]
  const { finished } = run([...flicker.map((answer, index) => [index * 250, answer]), ...every(5000, 2, state('no_face'))])
  assert.equal(finished.length, 1)
  assert.equal(finished[0].first, null)
})

test('two approaches get consecutive ids and separate brightness', () => {
  let tracker = createTracker()
  const finished = []
  const feed = (frames, brightness) => {
    for (const [at, answer] of frames) {
      const step = stepTracker(tracker, answer, at, { profiles: adults, brightness })
      tracker = step.state
      if (step.finished) finished.push(step.finished)
    }
  }
  feed(every(0, 5, match('Judy')), 40)
  feed(every(4000, 2, state('no_face')), 40)
  feed(every(6000, 5, match('Jeremy')), 180)
  feed(every(10000, 2, state('no_face')), 180)
  assert.deepEqual(
    finished.map((approach) => [approach.id, approach.first.name, approach.brightness]),
    [
      [1, 'Judy', 40],
      [2, 'Jeremy', 180],
    ],
  )
})

test('stopping the camera closes an open approach', () => {
  const { tracker } = run(every(0, 5, match('Judy')))
  const closed = finishTracker(tracker)
  assert.equal(closed.finished.first.name, 'Judy')
  assert.equal(closed.finished.endedAt, 1000)
  assert.equal(closed.state.current, null)
  assert.equal(finishTracker(createTracker()).finished, null)
})

// ---------------------------------------------------------- scoring

const approach = (first, actual, profiles = adults) => ({
  first: first ? { ...first, atMs: 1200 } : null,
  profiles,
  actual,
})
const person = (name) => ({ kind: 'person', name })

test('one enrolled adult: correct, wrong name, or missed', () => {
  assert.equal(scoreApproach(approach(match('Jeremy'), person('Jeremy'))), 'correct')
  assert.equal(scoreApproach(approach(match('Judy'), person('Jeremy'))), 'wrong_name')
  assert.equal(scoreApproach(approach(state('uncertain'), person('Jeremy'))), 'missed')
  assert.equal(scoreApproach(approach(state('unknown'), person('Jeremy'))), 'missed')
  assert.equal(scoreApproach(approach(state('multiple'), person('Jeremy'))), 'missed')
  assert.equal(scoreApproach(approach(null, person('Jeremy'))), 'missed')
})

test('an unknown visitor must not be given a name', () => {
  assert.equal(scoreApproach(approach(match('Judy'), { kind: 'someone_else' })), 'unknown_named')
  assert.equal(scoreApproach(approach(state('unknown'), { kind: 'someone_else' })), 'correct_unknown')
  assert.equal(scoreApproach(approach(state('uncertain'), { kind: 'someone_else' })), 'correct_unknown')
  assert.equal(scoreApproach(approach(null, { kind: 'someone_else' })), 'correct_unknown')
})

test('a withheld adult is scored as an unknown visitor', () => {
  assert.equal(scoreApproach(approach(state('unknown'), person('Jeremy'), ['Judy'])), 'correct_unknown')
  assert.equal(scoreApproach(approach(match('Judy'), person('Jeremy'), ['Judy'])), 'unknown_named')
})

test('several people, nobody, and unmarked approaches', () => {
  assert.equal(scoreApproach(approach(state('multiple'), { kind: 'several' })), 'group_ok')
  assert.equal(scoreApproach(approach(match('Judy'), { kind: 'several' })), 'group_named')
  assert.equal(scoreApproach(approach(state('unknown'), { kind: 'several' })), 'group_missed')
  assert.equal(scoreApproach(approach(match('Judy'), { kind: 'nobody' })), 'false_alarm')
  assert.equal(scoreApproach(approach(match('Judy'), null)), 'unmarked')
})

test('the summary counts one result per approach and lists every wrong name', () => {
  const record = (id, first, actual, atMs = 1000, brightness = 120) => ({
    id,
    startedAt: id * 10_000,
    endedAt: id * 10_000 + 5000,
    first: first ? { ...first, atMs } : null,
    last: null,
    changes: 0,
    frames: 12,
    brightness,
    profiles: adults,
    actual,
  })
  const summary = summarizeApproaches([
    record(1, match('Jeremy'), person('Jeremy'), 900),
    record(2, match('Jeremy'), person('Jeremy'), 1100),
    record(3, match('Judy'), person('Jeremy'), 1500, 38),
    record(4, state('uncertain'), person('Judy'), 2100),
    record(5, match('Judy'), { kind: 'someone_else' }, 1300),
    record(6, state('unknown'), { kind: 'someone_else' }, 800),
    record(7, state('multiple'), { kind: 'several' }, 700),
    record(8, null, null),
  ])

  assert.equal(summary.total, 8)
  assert.equal(summary.marked, 7)
  assert.equal(summary.singleKnown, 4)
  assert.equal(summary.correctRate, 0.5)
  assert.equal(summary.confidentWrong, 2)
  assert.equal(summary.counts.missed, 1)
  assert.equal(summary.counts.group_ok, 1)
  assert.equal(summary.counts.unmarked, 1)
  assert.equal(summary.neverStable, 1)
  assert.equal(summary.medianStableMs, 1100)
  assert.equal(summary.worstStableMs, 2100)
  assert.deepEqual(summary.wrongExamples, [
    { id: 3, said: 'Judy', actual: 'Jeremy', atMs: 1500, brightness: 38 },
    { id: 5, said: 'Judy', actual: 'an unknown visitor', atMs: 1300, brightness: 120 },
  ])
})

test('an empty trial summarises without dividing by zero', () => {
  const summary = summarizeApproaches([])
  assert.equal(summary.total, 0)
  assert.equal(summary.correctRate, null)
  assert.equal(summary.medianStableMs, null)
  assert.equal(summary.worstStableMs, null)
  assert.equal(summary.confidentWrong, 0)
})

test('median handles odd, even and empty lists', () => {
  assert.equal(median([]), null)
  assert.equal(median([5]), 5)
  assert.equal(median([9, 1, 5]), 5)
  assert.equal(median([4, 1, 3, 2]), 2.5)
})

// ---------------------------------------------------------- enrollment

test('enrollment needs exactly one clear, close face', () => {
  assert.equal(enrollmentPrompts.length, 6)
  assert.match(enrollmentProblem([]), /No face/)
  assert.match(enrollmentProblem([{ score: 0.9, size: 0.3 }, { score: 0.9, size: 0.3 }]), /More than one/)
  assert.match(enrollmentProblem([{ score: 0.9, size: 0.05 }]), /closer/)
  assert.match(enrollmentProblem([{ score: 0.5, size: 0.3 }]), /not sure/)
  assert.equal(enrollmentProblem([{ score: 0.9, size: 0.3 }]), null)
})

test('profiles expire after thirty days', () => {
  const now = Date.parse('2026-12-27T20:00:00Z')
  const profiles = [
    { name: 'Jeremy', createdAt: '2026-12-20T20:00:00Z', captures: [[0.1]] },
    { name: 'Judy', createdAt: '2026-11-20T20:00:00Z', captures: [[0.2]] },
    { name: 'Broken', createdAt: 'not a date', captures: [[0.3]] },
  ]
  assert.deepEqual(dropExpiredProfiles(profiles, now).map((profile) => profile.name), ['Jeremy'])
  assert.equal(dropExpiredProfiles(profiles, Date.parse('2026-12-20T20:00:00Z') + profileMaxAgeMs).length, 0)
})

test('saved profiles are read back defensively', () => {
  assert.deepEqual(parseProfiles(null), [])
  assert.deepEqual(parseProfiles('not json'), [])
  assert.deepEqual(parseProfiles('{"name":"Jeremy"}'), [])
  const parsed = parseProfiles(
    JSON.stringify([
      { name: 'Jeremy', createdAt: '2026-12-27T00:00:00Z', captures: [[0.1, 0.2], ['x'], [], [0.3, null]] },
      { name: '', createdAt: '2026-12-27T00:00:00Z', captures: [[0.1]] },
      { name: 'Judy', createdAt: '2026-12-27T00:00:00Z', captures: [] },
      'nonsense',
    ]),
  )
  assert.deepEqual(parsed, [{ name: 'Jeremy', createdAt: '2026-12-27T00:00:00Z', captures: [[0.1, 0.2]] }])
})

test('descriptors are rounded to four decimals', () => {
  assert.deepEqual(roundDescriptor([0.123456, -0.00004, 1]), [0.1235, -0, 1])
})

test('brightness is the mean luma of the pixels', () => {
  assert.equal(meanBrightness([]), 0)
  // One white pixel and one black: halfway, give or take floating-point dust.
  assert.ok(Math.abs(meanBrightness([255, 255, 255, 255, 0, 0, 0, 255]) - 127.5) < 0.001)
  assert.equal(Math.round(meanBrightness([0, 255, 0, 255])), 182)
})
