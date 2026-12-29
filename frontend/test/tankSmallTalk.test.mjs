import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { talkerIds, talkerNames } from '../src/components/aquarium/hungryLines.ts'
import {
  isJustACall,
  smallTalkCaption,
  smallTalkCue,
  smallTalkKind,
  smallTalkKinds,
  smallTalkLine,
  smallTalkLines,
  smallTalkMaxWords,
} from '../src/components/aquarium/tankSmallTalk.ts'
import { eagerTankSources, tankCue, tankCueSources } from '../src/components/aquarium/tankSounds.ts'
import { tankRecordedSmallTalk, tankSmallTalkMaxMs } from '../src/components/fishtalk/tankTalk.ts'

const soundsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sounds', 'fish')

const says = (kind, sentences) => {
  for (const sentence of sentences) assert.equal(smallTalkKind(sentence), kind, sentence)
}

test('a hello on its own is small talk, however it is said and whoever it is said to', () => {
  says('hi', ['Hi', 'Hi!', 'Hello.', 'Hey', 'Hello?', 'Hi Benny!', 'Hey, Pufferfish.', 'Hello there', 'Hi guys!', 'Good morning', 'Good morning, Gus.', 'Hi, hi, hi!', 'Hello, little fish', 'Oh, hello Sheldon', 'Hey there, Mr. Crab'])
})

test('how are you, in its usual forms', () => {
  says('how', ['How are you?', 'How are you doing?', 'How are you doing today?', 'Hi Benny, how are you?', "How's it going?", 'How is it going, Gus?', "What's up?", "Hey, what's up?", 'Are you okay?', 'Are you happy?', 'You okay?', 'How are you feeling?', 'How have you been?', 'Hello, how are you today', 'Are you well?'])
})

test('names, what they are doing, thanks, love and goodbyes', () => {
  says('name', ["What's your name?", 'What is your name?', 'Who are you?', 'Hi, who are you?', "What's your name, little guy?", 'What are you called?'])
  says('doing', ['What are you doing?', 'Whatcha doing?', 'What are you up to?', 'Hi Crab, what are you doing?', 'What are you doing today?', 'What are you guys doing?'])
  says('thanks', ['Thanks!', 'Thank you.', 'Thank you so much!', 'Thanks, Benny', 'Thank you very much', 'Okay, thank you', 'Thanks a lot', 'Thank you for talking to me'])
  says('love', ['I love you', 'I love you, Benny!', 'Love you!', 'I love you so much', 'We love you', 'I love you too'])
  says('bye', ['Bye!', 'Bye bye', 'Goodbye, Gus.', 'Good night', 'Good night, fish!', 'Goodnight Jellyfish', 'See you later', 'See you tomorrow!', 'Okay, bye', 'I have to go now', 'Night night', 'Bye bye, Benny'])
})

test('a hello with something small after it counts as the something', () => {
  assert.equal(smallTalkKind('Hi! How are you?'), 'how')
  assert.equal(smallTalkKind('Hello Benny, what is your name?'), 'name')
  assert.equal(smallTalkKind('Hey, thanks!'), 'thanks')
  assert.equal(smallTalkKind('Good morning, I love you'), 'love')
})

test('anything with a real question or a story in it goes to the AI', () => {
  for (const sentence of [
    'Hi Benny, why is the sky blue?',
    'Hello, can you tell me a joke?',
    'How are you going to eat all that food?',
    'How old are you?',
    'How many fish live in the tank?',
    'What are you doing for Christmas?',
    "What's your favorite food?",
    "What's your favorite fish?",
    'Who are you talking to?',
    'Thanks, but what about the crab?',
    'I love pizza',
    'I love you because you are funny',
    'Bye is a funny word',
    'Good night, what do fish dream about?',
    'Did you see the cat today?',
    'Tell me a story',
    'Are you hungry?',
    'Is it feeding time?',
    'Benny',
    'History is boring',
    'Your tank is big',
    'Hiccups',
    'Gus?',
    'Okay',
    '',
    '   ',
    '12345',
  ]) {
    assert.equal(smallTalkKind(sentence), null, sentence)
  }
})

test('a long sentence is never small talk, even if it is all hellos', () => {
  const long = Array.from({ length: smallTalkMaxWords + 1 }, () => 'hello').join(' ')
  assert.equal(smallTalkKind(long), null)
  assert.equal(smallTalkKind('hi hi hi hi'), 'hi')
})

test('how a sentence is written does not matter: curly apostrophes, capitals, punctuation', () => {
  assert.equal(smallTalkKind('WHAT’S YOUR NAME?!'), 'name')
  assert.equal(smallTalkKind('  how’s it going...  '), 'how')
  assert.equal(smallTalkKind('Thank you!!!'), 'thanks')
})

test('every character has lines for every kind, short and in its own words', () => {
  assert.deepEqual(smallTalkKinds, ['hi', 'how', 'name', 'doing', 'thanks', 'love', 'bye'])
  const all = []
  for (const talker of talkerIds) {
    for (const kind of smallTalkKinds) {
      const lines = smallTalkLines[talker][kind]
      assert.ok(lines.length >= 2, `${talker} ${kind} needs at least two lines, so it does not repeat itself at once`)
      for (const line of lines) {
        assert.ok(line.split(/\s+/).length <= 14, `too long to wait through: ${line}`)
        // Nothing a recorded line can get wrong: no names of people, no time of day stated as fact, nothing about food being owed.
        assert.doesNotMatch(line, /\b(dad|mom|mum|lizzy|tonight|this morning|this evening|chore|chores)\b/i, line)
        all.push(line)
      }
    }
    // Each says its own name when asked.
    assert.ok(smallTalkLines[talker].name.every((line) => line.toLowerCase().includes(talkerNames[talker].toLowerCase())), talker)
  }
  assert.equal(all.length, 96)
  assert.equal(new Set(all).size, all.length, 'no two lines are the same')
})

test('the cue, the line and the caption for a take line up', () => {
  assert.equal(smallTalkCue('gus', 'how'), 'voice-gus-talk-how')
  assert.equal(smallTalkLine('gus', 'how', 0), smallTalkLines.gus.how[0])
  assert.equal(smallTalkLine('gus', 'how', 99), null)
  assert.equal(smallTalkCaption('crab', 'bye', 1), `Crab: “${smallTalkLines.crab.bye[1]}”`)
  assert.equal(smallTalkCaption('crab', 'bye', 7), null)
})

test('every line has its recording, fetched only when it is played', () => {
  const eager = eagerTankSources()
  for (const talker of talkerIds) {
    for (const kind of smallTalkKinds) {
      const cue = tankCue(smallTalkCue(talker, kind))
      assert.equal(cue.lazy, true)
      const sources = tankCueSources(cue)
      assert.equal(sources.length, smallTalkLines[talker][kind].length)
      sources.forEach((source, index) => {
        assert.equal(source, `/sounds/fish/voice-${talker}-talk-${kind}-${index + 1}.mp3`)
        assert.ok(!eager.includes(source))
        const file = path.join(soundsDir, path.basename(source))
        assert.ok(fs.existsSync(file), `missing ${path.basename(source)}`)
        assert.ok(fs.statSync(file).size > 4_000, `${path.basename(source)} is too small to be a spoken line`)
      })
    }
  }
})

test('recorded small talk is switched on, and a recorded answer is not waited for forever', () => {
  assert.equal(tankRecordedSmallTalk, true)
  assert.ok(tankSmallTalkMaxMs >= 8_000 && tankSmallTalkMaxMs <= 20_000)
})

test('a name and nothing else is a call to come over', () => {
  // Jeremy, 2026-12-29: "the ability to call fish to the forefront".
  for (const said of ['Pufferfish!', 'Puffer fish?', 'Um, Benny?', 'Mister Crab', 'Jelly!', 'Gus.', 'Oh, Sheldon']) {
    assert.equal(isJustACall(said), true, said)
    // It is not small talk of any other kind: nothing but the name was said.
    assert.equal(smallTalkKind(said), null, said)
  }
  // A hello with a name is a hello already; a question is a question.
  assert.equal(isJustACall('Hi Benny'), false)
  assert.equal(smallTalkKind('Hi Benny'), 'hi')
  assert.equal(isJustACall('Benny, why is the sky blue?'), false)
  // Padding alone, or nothing, calls nobody.
  for (const said of ['', 'um', 'okay', 'little guy', 'the fish', 'bye']) assert.equal(isJustACall(said), false, said)
})
