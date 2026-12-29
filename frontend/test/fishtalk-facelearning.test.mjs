import assert from 'node:assert/strict'
import test from 'node:test'

import { defaultLearningConfig, pickLesson } from '../src/components/fishtalk/faceLearning.ts'
import { initialFaceTracks, stepFaceTracks } from '../src/components/fishtalk/faceTracks.ts'
import { addLearnedSample, defaultThresholds, learnedLimit, parseProfiles, profileDescriptors } from '../src/components/fishtalk/recognition.ts'

const people = ['Dad', 'Quinn', 'Lizzy']

/** Quinn in a new light: plainly him against his enrolment, but not much like any one thing already known. */
const quinn = (change = {}) => ({
  score: 0.9,
  size: 0.2,
  yaw: 4,
  pitch: -6,
  box: [0.4, 0.3, 0.2, 0.3],
  descriptor: [0.1, 0.2, 0.3],
  similarities: { Dad: 0.3, Quinn: 0.66, Lizzy: 0.42 },
  anchor: { Dad: 0.3, Quinn: 0.6, Lizzy: 0.4 },
  closest: { Dad: 0.33, Quinn: 0.7, Lizzy: 0.45 },
  ...change,
})

/** The same face in view for `ms`, a frame every 200 ms; then asks whether the last frame has anything to teach. */
function lessonAfter(ms, faces, lastLearned = {}) {
  let state = initialFaceTracks()
  let verdicts = []
  for (let now = 0; now <= ms; now += 200) {
    const step = stepFaceTracks(state, faces, people, defaultThresholds, now)
    state = step.state
    verdicts = step.verdicts
  }
  return pickLesson({ faces, verdicts, tracks: state.tracks, thresholds: defaultThresholds, now: ms, lastLearned })
}

test('a face the tank is sure of, seen in a new light, is learned from', () => {
  const lesson = lessonAfter(3000, [quinn()])
  assert.deepEqual(lesson, { name: 'Quinn', descriptor: [0.1, 0.2, 0.3] })
})

test('not until it has held its name for a while', () => {
  assert.equal(lessonAfter(defaultLearningConfig.namedForMs - 400, [quinn()]), null)
  assert.ok(lessonAfter(defaultLearningConfig.namedForMs + 400, [quinn()]))
})

test('not from somebody the tank has not named', () => {
  const nobody = quinn({ similarities: { Dad: 0.3, Quinn: 0.45, Lizzy: 0.4 }, anchor: { Dad: 0.3, Quinn: 0.45, Lizzy: 0.4 } })
  assert.equal(lessonAfter(3000, [nobody]), null)
})

test('not with anybody else in view, whether or not they count as a face', () => {
  const other = quinn({ box: [0.05, 0.3, 0.2, 0.3], similarities: { Dad: 0.3, Quinn: 0.3, Lizzy: 0.3 } })
  assert.equal(lessonAfter(3000, [quinn(), other]), null)
  // Too small to be judged, but there: still not alone.
  assert.equal(lessonAfter(3000, [quinn(), { ...other, size: 0.02 }]), null)
})

test('only from a good, roughly straight-on view', () => {
  assert.equal(lessonAfter(3000, [quinn({ score: 0.6 })]), null)
  assert.equal(lessonAfter(3000, [quinn({ size: 0.08 })]), null)
  assert.equal(lessonAfter(3000, [quinn({ yaw: 40 })]), null)
  assert.equal(lessonAfter(3000, [quinn({ pitch: -35 })]), null)
  assert.equal(lessonAfter(3000, [quinn({ descriptor: null })]), null)
  // Angles that could not be measured do not stop it.
  assert.ok(lessonAfter(3000, [quinn({ yaw: null, pitch: null })]))
})

test('only while it still looks like what was enrolled, whatever has been learned since', () => {
  // Learned descriptors have carried the match; the enrolment itself no longer agrees. Nothing more is learned.
  const drifted = quinn({ similarities: { Dad: 0.3, Quinn: 0.7, Lizzy: 0.4 }, anchor: { Dad: 0.3, Quinn: 0.46, Lizzy: 0.38 } })
  assert.equal(lessonAfter(3000, [drifted]), null)
  // An engine that does not say how like the enrolment a face is teaches nothing.
  assert.equal(lessonAfter(3000, [quinn({ anchor: undefined })]), null)
  assert.equal(lessonAfter(3000, [quinn({ closest: undefined })]), null)
})

test('not when it looks nearly as much like somebody else', () => {
  // Held as Quinn from an earlier clear frame, but this frame is nearly as much Lizzy.
  let state = initialFaceTracks()
  let verdicts = []
  const close = quinn({ similarities: { Dad: 0.3, Quinn: 0.6, Lizzy: 0.57 }, anchor: { Dad: 0.3, Quinn: 0.58, Lizzy: 0.55 } })
  for (let now = 0; now <= 3000; now += 200) {
    const step = stepFaceTracks(state, [now === 0 ? quinn({ similarities: { Dad: 0.3, Quinn: 0.8, Lizzy: 0.4 } }) : close], people, defaultThresholds, now)
    state = step.state
    verdicts = step.verdicts
  }
  assert.equal(verdicts[0].name, 'Quinn')
  assert.equal(pickLesson({ faces: [close], verdicts, tracks: state.tracks, thresholds: defaultThresholds, now: 3000, lastLearned: {} }), null)

  // By the enrolment alone it is nearly as much Lizzy: also nothing.
  const anchorClose = quinn({ anchor: { Dad: 0.3, Quinn: 0.56, Lizzy: 0.53 } })
  assert.equal(lessonAfter(3000, [anchorClose]), null)
})

test('not when it has nothing new to teach, and not too often', () => {
  assert.equal(lessonAfter(3000, [quinn({ closest: { Dad: 0.3, Quinn: 0.9, Lizzy: 0.4 } })]), null)
  assert.equal(lessonAfter(3000, [quinn()], { Quinn: 3000 - defaultLearningConfig.everyMs + 1000 }), null)
  assert.ok(lessonAfter(3000, [quinn()], { Quinn: 3000 - defaultLearningConfig.everyMs - 1000 }))
  // Somebody else having been learned from just now does not hold Quinn back.
  assert.ok(lessonAfter(3000, [quinn()], { Dad: 2900 }))
})

test('what is learned is kept with the profile, a handful at most, and read back', () => {
  let profile = { name: 'Quinn', createdAt: '2026-12-29T18:00:00.000Z', captures: [[0.1, 0.2], [0.3, 0.4]] }
  for (let index = 0; index < learnedLimit + 3; index += 1) profile = addLearnedSample(profile, [index, 0.123456789], `2026-12-29T19:${String(index).padStart(2, '0')}:00.000Z`)
  assert.equal(profile.learned.length, learnedLimit)
  // The oldest went; what is kept is rounded like a capture.
  assert.deepEqual(profile.learned[0].values, [3, 0.1235])
  assert.equal(profile.createdAt, '2026-12-29T18:00:00.000Z')
  assert.equal(profileDescriptors(profile).length, 2 + learnedLimit)

  const back = parseProfiles(JSON.stringify([profile, { name: 'Dad', createdAt: '2026-12-29T18:00:00.000Z', captures: [[0.5]] }]))
  assert.deepEqual(back[0], profile)
  assert.equal('learned' in back[1], false)
  // Anything odd among the learned ones is dropped, and the profile survives.
  const odd = parseProfiles(JSON.stringify([{ ...profile, learned: [{ at: 'x', values: [] }, { values: [1] }, 'no', { at: 'y', values: [0.5] }] }]))
  assert.deepEqual(odd[0].learned, [{ at: 'y', values: [0.5] }])
})
