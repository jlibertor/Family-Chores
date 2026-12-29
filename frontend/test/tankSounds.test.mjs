import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import { allTankSources, pickTake, takeTankCue, tankCue, tankCueSources, tankCues } from '../src/components/aquarium/tankSounds.ts'

const soundsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sounds', 'fish')

test('every cue has a unique id, at least one take, and a sane volume', () => {
  const ids = new Set()
  for (const cue of tankCues) {
    assert.ok(!ids.has(cue.id), `duplicate cue id ${cue.id}`)
    ids.add(cue.id)
    assert.ok(cue.files.length >= 1, `${cue.id} has no takes`)
    assert.ok(cue.volume > 0 && cue.volume <= 1, `${cue.id} volume out of range`)
    assert.ok(cue.label && cue.when, `${cue.id} needs a label and a when`)
  }
})

test('every referenced clip exists under public/sounds/fish (no URL-hostile names)', () => {
  for (const cue of tankCues) {
    for (const file of cue.files) {
      assert.match(file, /^[a-z0-9-]+\.mp3$/, `${cue.id}: ${file} must be lower-case, hyphens only`)
      assert.ok(fs.existsSync(path.join(soundsDir, file)), `${cue.id}: missing ${file}`)
    }
  }
})

test('the tank no longer borrows the bug game mourn cries', () => {
  for (const source of allTankSources()) {
    assert.ok(source.startsWith('/sounds/fish/'), source)
    assert.ok(!source.includes('bug-mourn'), source)
  }
})

test('tankCue resolves ids and sources carry the folder', () => {
  const cue = tankCue('tank-grumble')
  assert.equal(cue.files.length, 4)
  assert.deepEqual(tankCueSources(cue), [1, 2, 3, 4].map((n) => `/sounds/fish/tank-grumble-${n}.mp3`))
  assert.throws(() => tankCue('not-a-cue'))
})

test('pickTake never repeats the previous take when there is a choice', () => {
  for (let previous = 0; previous < 4; previous += 1) {
    for (let step = 0; step < 100; step += 1) {
      const draw = pickTake(4, previous, () => step / 100)
      assert.notEqual(draw, previous, `previous=${previous} step=${step}`)
      assert.ok(draw >= 0 && draw < 4)
    }
  }
})

test('pickTake covers every other take uniformly and handles edge cases', () => {
  const seen = new Set()
  for (let step = 0; step < 300; step += 1) seen.add(pickTake(4, 1, () => step / 300))
  assert.deepEqual([...seen].sort(), [0, 2, 3])

  assert.equal(pickTake(1, 0), 0)
  assert.equal(pickTake(1, null), 0)
  assert.equal(pickTake(3, null, () => 0.999), 2)
  assert.equal(pickTake(3, 7, () => 0), 0) // stale previous index is ignored
  assert.equal(pickTake(2, 0, () => 0.5), 1)
  assert.equal(pickTake(2, 1, () => 0.5), 0)
})

test('a take can be picked without being played: the file to play, and not the same one twice running', () => {
  const cue = 'voice-benny-talk-hi'
  const sources = tankCueSources(tankCue(cue))
  assert.ok(sources.length > 1)
  const first = takeTankCue(cue, () => 0)
  assert.equal(first.source, sources[first.take])
  assert.match(first.source, /^\/sounds\/fish\/voice-benny-talk-hi-\d+\.mp3$/)
  // The same roll again lands on a different take, because the last one is skipped.
  const second = takeTankCue(cue, () => 0)
  assert.notEqual(second.take, first.take)
  assert.equal(second.source, sources[second.take])
  // A cue with one take is always that take.
  assert.deepEqual(takeTankCue('phone-buzz'), { take: 0, source: tankCueSources(tankCue('phone-buzz'))[0] })
})
