import assert from 'node:assert/strict'
import test from 'node:test'

import {
  chooseSpeaker,
  exchangeCount,
  forget,
  memoryTurnLimit,
  recognitionStaleMs,
  remember,
  remembered,
} from '../src/components/fishtalk/conversation.ts'

const pickle = { heard: 'My pretend boat is called Pickle.', reply: 'Pickle! Great name.' }

test('the made-up-fact test: a fact told by one adult is never in what another adult sends', () => {
  let memory = {}
  memory = remember(memory, 'Jeremy', 'benny', pickle)

  // Jeremy asks again: Benny is sent the fact.
  assert.deepEqual(remembered(memory, 'Jeremy', 'benny'), [
    { role: 'user', text: 'My pretend boat is called Pickle.' },
    { role: 'fish', text: 'Pickle! Great name.' },
  ])
  // Judy asks: nothing of Jeremy's goes with her question, so Benny cannot know.
  assert.deepEqual(remembered(memory, 'Judy', 'benny'), [])
  assert.ok(!JSON.stringify(remembered(memory, 'Judy', 'benny')).includes('Pickle'))
  // The other fish was not told either.
  assert.deepEqual(remembered(memory, 'Jeremy', 'pufferfish'), [])
})

test('memory is separate for every person-and-fish pair, and names are matched loosely', () => {
  let memory = {}
  memory = remember(memory, 'Jeremy', 'benny', pickle)
  memory = remember(memory, 'Judy', 'benny', { heard: 'My boat is called Gherkin.', reply: 'Noted!' })
  memory = remember(memory, 'Jeremy', 'pufferfish', { heard: 'I have no boat.', reply: 'Sensible.' })

  assert.equal(exchangeCount(memory, 'Jeremy', 'benny'), 1)
  assert.equal(exchangeCount(memory, 'Judy', 'benny'), 1)
  assert.equal(exchangeCount(memory, 'Jeremy', 'pufferfish'), 1)
  assert.equal(exchangeCount(memory, 'Judy', 'pufferfish'), 0)
  assert.ok(!JSON.stringify(remembered(memory, 'Judy', 'benny')).includes('Pickle'))
  assert.ok(!JSON.stringify(remembered(memory, 'Jeremy', 'benny')).includes('Gherkin'))
  // "jeremy " typed or recognised slightly differently is still Jeremy.
  assert.equal(exchangeCount(memory, ' jeremy ', 'benny'), 1)
})

test('someone the tablet cannot name is never remembered', () => {
  let memory = remember({}, null, 'benny', pickle)
  memory = remember(memory, '   ', 'benny', pickle)
  assert.deepEqual(memory, {})
  assert.deepEqual(remembered(memory, null, 'benny'), [])
  assert.equal(exchangeCount(memory, null, 'benny'), 0)
})

test('memory keeps only the most recent turns the Worker will accept', () => {
  let memory = {}
  for (let index = 0; index < 20; index += 1) {
    memory = remember(memory, 'Jeremy', 'benny', { heard: `question ${index}`, reply: `answer ${index}` })
  }
  const turns = remembered(memory, 'Jeremy', 'benny')
  assert.equal(turns.length, memoryTurnLimit)
  assert.equal(turns[0].role, 'user')
  assert.equal(turns.at(-1).text, 'answer 19')
  assert.equal(turns[0].text, 'question 8')
})

test('remember does not change the memory it was given', () => {
  const before = remember({}, 'Jeremy', 'benny', pickle)
  const copy = structuredClone(before)
  remember(before, 'Jeremy', 'benny', { heard: 'More.', reply: 'Okay.' })
  assert.deepEqual(before, copy)
})

test('forget clears one pair, one person, or everything', () => {
  let memory = {}
  memory = remember(memory, 'Jeremy', 'benny', pickle)
  memory = remember(memory, 'Jeremy', 'pufferfish', pickle)
  memory = remember(memory, 'Judy', 'benny', pickle)

  const onePair = forget(memory, 'Jeremy', 'benny')
  assert.equal(exchangeCount(onePair, 'Jeremy', 'benny'), 0)
  assert.equal(exchangeCount(onePair, 'Jeremy', 'pufferfish'), 1)
  assert.equal(exchangeCount(onePair, 'Judy', 'benny'), 1)

  const onePerson = forget(memory, 'Jeremy')
  assert.equal(exchangeCount(onePerson, 'Jeremy', 'pufferfish'), 0)
  assert.equal(exchangeCount(onePerson, 'Judy', 'benny'), 1)

  assert.deepEqual(forget(memory), {})
  assert.deepEqual(forget(memory, null), {})
})

// ------------------------------------------------------------ who is speaking

const now = 1_000_000
const fresh = (state, name = null) => ({ state, name, at: now - 500 })

test('with recognition off the tester chooses, and choosing nobody means the fish does not know', () => {
  const chosen = chooseSpeaker({ useRecognition: false, manual: 'Judy', recognition: fresh('match', 'Jeremy'), now })
  assert.equal(chosen.speaker, 'Judy')
  assert.equal(chosen.source, 'manual')
  assert.equal(chosen.memoryPaused, false)

  const nobody = chooseSpeaker({ useRecognition: false, manual: null, recognition: null, now })
  assert.equal(nobody.speaker, null)
  assert.equal(nobody.source, 'manual')
})

test('one known face names the speaker, over whoever was tapped earlier', () => {
  const choice = chooseSpeaker({ useRecognition: true, manual: 'Judy', recognition: fresh('match', 'Jeremy'), now })
  assert.deepEqual([choice.speaker, choice.source, choice.memoryPaused], ['Jeremy', 'recognized', false])
})

test('no face, an unknown face or an uncertain one asks instead of guessing', () => {
  for (const state of ['no_face', 'unknown', 'uncertain']) {
    const choice = chooseSpeaker({ useRecognition: true, manual: 'Judy', recognition: fresh(state), now })
    assert.equal(choice.source, 'ask', state)
    // The tapped name stands until the tester changes it; recognition adds nothing.
    assert.equal(choice.speaker, 'Judy', state)
    assert.equal(choice.memoryPaused, false, state)
  }
  const noOne = chooseSpeaker({ useRecognition: true, manual: null, recognition: fresh('unknown'), now })
  assert.equal(noOne.speaker, null)
})

test('two faces do not say who spoke: ask, and pause personal memory', () => {
  const choice = chooseSpeaker({ useRecognition: true, manual: 'Jeremy', recognition: fresh('multiple'), now })
  assert.equal(choice.source, 'ask')
  assert.equal(choice.memoryPaused, true)
  assert.match(choice.note, /memory is paused/i)
})

test('a stale or missing recognition answer is not trusted', () => {
  const stale = { state: 'match', name: 'Jeremy', at: now - recognitionStaleMs - 1 }
  assert.equal(chooseSpeaker({ useRecognition: true, manual: null, recognition: stale, now }).source, 'ask')
  assert.equal(chooseSpeaker({ useRecognition: true, manual: null, recognition: null, now }).source, 'ask')
  // A "match" with no name attached is not a match.
  assert.equal(chooseSpeaker({ useRecognition: true, manual: null, recognition: fresh('match', null), now }).source, 'ask')
})
