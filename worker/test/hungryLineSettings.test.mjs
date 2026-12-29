import assert from 'node:assert/strict'
import test from 'node:test'

import {
  applyHungryLineChange,
  clockMinutes,
  defaultHungryLineSettings,
  hungryLineKeyList,
  hungryLineKeys,
  hungryLineLimits,
  hungryLineRows,
  parseClock,
  readHungryLineSettings,
} from '../src/hungryLineSettings.ts'

test('the starting rule is six lines a day, half an hour apart, from 6 pm to 9 pm', () => {
  assert.deepEqual(defaultHungryLineSettings, { max: 6, from: '18:00', until: '21:00', gap_minutes: 30 })
  // Which is exactly room for the six: 6:00, 6:30, 7:00, 7:30, 8:00, 8:30.
  const window = clockMinutes(defaultHungryLineSettings.until) - clockMinutes(defaultHungryLineSettings.from)
  assert.equal(window / defaultHungryLineSettings.gap_minutes, defaultHungryLineSettings.max)
  assert.deepEqual(readHungryLineSettings(new Map()), defaultHungryLineSettings)
})

test('a time of day is read in either form and anything else is refused', () => {
  assert.equal(parseClock('18:00'), '18:00')
  assert.equal(parseClock('6:05'), '06:05')
  assert.equal(parseClock(' 07:30 '), '07:30')
  assert.equal(parseClock('00:00'), '00:00')
  assert.equal(parseClock('23:59'), '23:59')
  for (const bad of ['24:00', '12:60', '6pm', '18', '18:0', '', null, undefined, 1800, '18:00:00', '-1:00']) {
    assert.equal(parseClock(bad), null, String(bad))
  }
  assert.equal(clockMinutes('18:30'), 18 * 60 + 30)
  assert.equal(clockMinutes('00:00'), 0)
})

test('stored values are read back, and a bad one falls back without taking the others with it', () => {
  const stored = new Map(hungryLineRows({ max: 4, from: '16:30', until: '19:00', gap_minutes: 45 }))
  assert.deepEqual([...stored.keys()].sort(), [...hungryLineKeyList].sort())
  assert.deepEqual(readHungryLineSettings(stored), { max: 4, from: '16:30', until: '19:00', gap_minutes: 45 })

  const messy = new Map([
    [hungryLineKeys.max, 'lots'],
    [hungryLineKeys.from, '16:30'],
    [hungryLineKeys.until, '19:00'],
    [hungryLineKeys.gap_minutes, '2'],
  ])
  assert.deepEqual(readHungryLineSettings(messy), { max: 6, from: '16:30', until: '19:00', gap_minutes: 30 })
  assert.equal(readHungryLineSettings(new Map([[hungryLineKeys.max, '0']])).max, 0, 'zero is a real setting: off')
  assert.equal(readHungryLineSettings(new Map([[hungryLineKeys.max, '25']])).max, 6)
  assert.equal(readHungryLineSettings(new Map([[hungryLineKeys.max, '2.5']])).max, 6)
})

test('a stored window that does not run forwards falls back as a pair', () => {
  for (const [from, until] of [['21:00', '18:00'], ['18:00', '18:00'], ['18:00', 'late'], ['soon', '21:00']]) {
    const read = readHungryLineSettings(new Map([[hungryLineKeys.from, from], [hungryLineKeys.until, until]]))
    assert.equal(read.from, '18:00', `${from} to ${until}`)
    assert.equal(read.until, '21:00', `${from} to ${until}`)
  }
  // Half a window stored: there is nothing to pair it with.
  assert.equal(readHungryLineSettings(new Map([[hungryLineKeys.from, '16:00']])).from, '18:00')
})

test('a change from Parent setup alters only what it names', () => {
  const window = applyHungryLineChange(defaultHungryLineSettings, { from: '16:00', until: '19:30' })
  assert.deepEqual(window, { ok: true, settings: { max: 6, from: '16:00', until: '19:30', gap_minutes: 30 } })

  const count = applyHungryLineChange(window.settings, { max: '3' })
  assert.deepEqual(count.settings, { max: 3, from: '16:00', until: '19:30', gap_minutes: 30 })

  assert.deepEqual(applyHungryLineChange(defaultHungryLineSettings, {}).settings, defaultHungryLineSettings)
  assert.equal(applyHungryLineChange(defaultHungryLineSettings, { max: 0 }).settings.max, 0)
  assert.equal(applyHungryLineChange(defaultHungryLineSettings, { until: '9:15' }).ok, false, '9:15 in the morning is before 6 pm')
  assert.equal(applyHungryLineChange(defaultHungryLineSettings, { until: '21:15' }).settings.until, '21:15')
  // The current settings are never altered in place.
  assert.deepEqual(defaultHungryLineSettings, { max: 6, from: '18:00', until: '21:00', gap_minutes: 30 })
})

test('anything out of range is refused with a sentence, and nothing changes', () => {
  const refuse = (change, pattern) => {
    const result = applyHungryLineChange(defaultHungryLineSettings, change)
    assert.equal(result.ok, false, JSON.stringify(change))
    assert.match(result.error, pattern)
  }
  refuse({ max: 25 }, /whole number from 0 to 24/)
  refuse({ max: -1 }, /whole number/)
  refuse({ max: 2.5 }, /whole number/)
  refuse({ max: 'six' }, /whole number/)
  refuse({ gap_minutes: 4 }, /5 to 240 minutes/)
  refuse({ gap_minutes: 241 }, /5 to 240 minutes/)
  refuse({ from: '6pm' }, /start of the hungry window must be a time/)
  refuse({ until: 'late' }, /end of the hungry window must be a time/)
  refuse({ from: '21:00' }, /end later in the day than it starts/)
  refuse({ from: '20:00', until: '19:00' }, /end later in the day/)
  refuse('18:00', /must be an object/)
  refuse(null, /must be an object/)
  refuse([6], /must be an object/)
  assert.equal(hungryLineLimits.maxPerDay, 24)
})
