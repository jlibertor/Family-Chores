import assert from 'node:assert/strict'
import test from 'node:test'

import {
  eveningArtName,
  eveningArtTierForMood,
  eveningEditionLines,
  eveningLineIsEligible,
  eveningLineKey,
  eveningSeriesIds,
  eveningTierForMood,
  eveningTiers,
  eveningTokenValue,
  fillEveningLine,
  isGsm7,
  pickEveningArtVariant,
  pickEveningLine,
  eveningSeriesForDay,
} from '../src/eveningEdition.ts'
import { eveningArtNames, getEveningArtPng, isEveningArtName } from '../src/eveningArt.ts'

const allLines = () =>
  eveningSeriesIds.flatMap((series) =>
    eveningTiers.flatMap((tier) => eveningEditionLines[series][tier].map((line, index) => ({ series, tier, index, line }))),
  )

const noFacts = { hero: null, chore: null, done: 0 }
const fullFacts = { hero: 'Sam', chore: 'Take the dog for a walk', done: 4 }

test('every pool is rich enough', () => {
  for (const series of eveningSeriesIds) {
    assert.ok(eveningEditionLines[series].good.length >= 12, `${series} good`)
    assert.ok(eveningEditionLines[series].mixed.length >= 8, `${series} mixed`)
    assert.ok(eveningEditionLines[series].bad.length >= 12, `${series} bad`)
  }
  assert.ok(allLines().length >= 128)
})

test('every line is GSM-7 and fits one SMS segment before tokens', () => {
  for (const { series, tier, index, line } of allLines()) {
    assert.ok(isGsm7(fillEveningLine(line, fullFacts)), `${series}:${tier}:${index} has a non-GSM-7 character: ${line}`)
    assert.ok(line.length <= 150, `${series}:${tier}:${index} is ${line.length} chars`)
  }
})

test('no line repeats anywhere', () => {
  const lines = allLines().map((entry) => entry.line)
  assert.equal(new Set(lines).size, lines.length)
})

test('only known tokens are used, and filling leaves no braces', () => {
  for (const { line } of allLines()) {
    for (const token of line.match(/\{[^}]*\}/g) ?? []) {
      assert.ok(['{hero}', '{HERO}', '{chore}', '{CHORE}', '{done}'].includes(token), token)
    }
    assert.ok(!/[{}]/.test(fillEveningLine(line, fullFacts)))
  }
})

test('every pool still has lines on a night with no chore data at all', () => {
  for (const series of eveningSeriesIds) {
    for (const tier of eveningTiers) {
      const plain = eveningEditionLines[series][tier].filter((line) => eveningLineIsEligible(line, noFacts))
      assert.ok(plain.length >= 4, `${series}:${tier} has only ${plain.length} token-free lines`)
    }
  }
})

test('good lines never ask for an undone chore; bad lines never name a hero', () => {
  for (const { tier, line } of allLines()) {
    if (tier === 'good') assert.ok(!/\{chore\}/i.test(line), line)
    if (tier === 'bad') assert.ok(!/\{hero\}/i.test(line) && !line.includes('{done}'), line)
  }
})

test('worst-case filled lines stay within two SMS segments', () => {
  const worst = { hero: 'W'.repeat(16), chore: 'W'.repeat(34), done: 99 }
  for (const { line } of allLines()) {
    assert.ok(fillEveningLine(line, worst).length <= 306)
  }
})

test('tiers follow the tank mood', () => {
  assert.equal(eveningTierForMood('happy'), 'good')
  assert.equal(eveningTierForMood('content'), 'good')
  assert.equal(eveningTierForMood('peckish'), 'mixed')
  assert.equal(eveningTierForMood('hungry'), 'bad')
  assert.equal(eveningTierForMood('very_hungry'), 'bad')
  assert.equal(eveningTierForMood('sad'), 'bad')
})

test('art only on the notable nights', () => {
  assert.equal(eveningArtTierForMood('happy'), 'good')
  assert.equal(eveningArtTierForMood('content'), null)
  assert.equal(eveningArtTierForMood('peckish'), null)
  assert.equal(eveningArtTierForMood('hungry'), null)
  assert.equal(eveningArtTierForMood('very_hungry'), 'bad')
  assert.equal(eveningArtTierForMood('sad'), 'bad')
})

test('first pass walks the pool in order, skipping lines whose tokens are missing', () => {
  const used = new Set()
  const seen = []
  for (let night = 0; night < 4; night += 1) {
    const pick = pickEveningLine('tank-times', 'good', used, seen.at(-1) ?? null, noFacts)
    used.add(pick.key)
    seen.push(pick.index)
  }
  // index 1 needs {HERO} and index 2 needs {done}: both skipped without facts.
  assert.deepEqual(seen, [0, 3, 4, 5])
})

test('tokens are filled from the facts', () => {
  const used = new Set([eveningLineKey('tank-times', 'good', 0)])
  const pick = pickEveningLine('tank-times', 'good', used, null, fullFacts)
  assert.equal(pick.index, 1)
  assert.match(pick.message, /SAM HAILED AS HERO/)
  assert.equal(fillEveningLine("'{CHORE}' and {chore}, {done}", fullFacts), "'TAKE THE DOG FOR A WALK' and Take the dog for a walk, 4")
})

test('{done} lines wait for at least two chores', () => {
  assert.equal(eveningLineIsEligible('{done} chores', { hero: 'Sam', chore: null, done: 1 }), false)
  assert.equal(eveningLineIsEligible('{done} chores', { hero: 'Sam', chore: null, done: 2 }), true)
})

test('once every line has been heard it picks at random but never repeats the last one', () => {
  const pool = eveningEditionLines.reviews.mixed
  const used = new Set(pool.map((_, index) => eveningLineKey('reviews', 'mixed', index)))
  const lastKey = eveningLineKey('reviews', 'mixed', 2)
  for (let roll = 0; roll < pool.length * 3; roll += 1) {
    const pick = pickEveningLine('reviews', 'mixed', used, lastKey, fullFacts, (max) => roll % max)
    assert.notEqual(pick.key, lastKey)
  }
})

test('one series per week, cycling through all four', () => {
  const first = '2026-11-28' // a Saturday: the week starts whenever the first edition goes out
  assert.equal(eveningSeriesForDay(null, '2026-11-28'), 'tank-times')
  assert.equal(eveningSeriesForDay(first, '2026-11-28'), 'tank-times')
  assert.equal(eveningSeriesForDay(first, '2026-12-04'), 'tank-times') // day 7
  assert.equal(eveningSeriesForDay(first, '2026-12-05'), 'postcards') // day 8
  assert.equal(eveningSeriesForDay(first, '2026-12-11'), 'postcards')
  assert.equal(eveningSeriesForDay(first, '2026-12-12'), 'reviews')
  assert.equal(eveningSeriesForDay(first, '2026-12-19'), 'detective')
  assert.equal(eveningSeriesForDay(first, '2026-12-25'), 'detective')
  assert.equal(eveningSeriesForDay(first, '2026-12-26'), 'tank-times') // full cycle, across no DST/year edge
  assert.equal(eveningSeriesForDay(first, '2027-01-02'), 'postcards') // across New Year
  assert.equal(eveningSeriesForDay(first, '2026-11-01'), 'tank-times') // clock oddity: never negative
})

test('every day of a 28-day cycle has exactly one series, seven days each', () => {
  const counts = {}
  let previous = null
  let switches = 0
  for (let offset = 0; offset < 28; offset += 1) {
    const date = new Date(Date.UTC(2026, 10, 28 + offset)).toISOString().slice(0, 10)
    const series = eveningSeriesForDay('2026-11-28', date)
    counts[series] = (counts[series] ?? 0) + 1
    if (previous && previous !== series) switches += 1
    previous = series
  }
  assert.deepEqual(counts, { 'tank-times': 7, postcards: 7, reviews: 7, detective: 7 })
  assert.equal(switches, 3)
})

test('names only become tokens when short and SMS-safe', () => {
  assert.equal(eveningTokenValue('  Take out   the trash. ', 34), 'Take out the trash')
  assert.equal(eveningTokenValue('Zoë', 16), null) // not GSM-7
  assert.equal(eveningTokenValue('Feed the cat 🐱', 34), null)
  assert.equal(eveningTokenValue("Clean Sam's room", 34), null) // would break the quoted headline
  assert.equal(eveningTokenValue('x'.repeat(35), 34), null)
  assert.equal(eveningTokenValue('', 34), null)
  assert.equal(eveningTokenValue(null, 34), null)
})

test('the two pictures for a tier alternate', () => {
  assert.equal(pickEveningArtVariant(null, 'reviews', 'bad'), 1)
  assert.equal(pickEveningArtVariant(eveningArtName('reviews', 'bad', 1), 'reviews', 'bad'), 2)
  assert.equal(pickEveningArtVariant(eveningArtName('reviews', 'bad', 2), 'reviews', 'bad'), 1)
  assert.equal(pickEveningArtVariant(eveningArtName('reviews', 'good', 2), 'reviews', 'bad'), 1)
})

test('every series has both pictures for both art tiers, and they are real PNGs', () => {
  for (const series of eveningSeriesIds) {
    for (const tier of ['good', 'bad']) {
      for (const variant of [1, 2]) {
        const name = eveningArtName(series, tier, variant)
        assert.ok(isEveningArtName(name), name)
        const png = getEveningArtPng(name)
        assert.deepEqual([...png.slice(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], name)
        assert.ok(png.length > 10_000 && png.length < 80_000, `${name} is ${png.length} bytes`)
      }
    }
  }
  assert.equal(eveningArtNames.length, 16)
  assert.equal(isEveningArtName('evening-reviews-mixed-1'), false)
})
