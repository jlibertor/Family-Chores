import assert from 'node:assert/strict'
import test from 'node:test'

import { createEventClock, headlineGapMs, pinGraceMs, staleDueMs } from '../src/components/aquarium/eventClock.ts'

const minute = 60_000
const t0 = Date.UTC(2026, 8, 23, 18, 0, 0)

function memoryStorage() {
  const data = new Map()
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)) }
}

test('re-arming (mood change, remount) keeps the same due time instead of a fresh first delay', () => {
  const clock = createEventClock(memoryStorage())
  const due = clock.dueAt('mermaid', t0, () => 20 * minute)
  assert.equal(due, t0 + 20 * minute)
  // ten minutes later the tank remounts after a chore: still the same due time
  assert.equal(clock.dueAt('mermaid', t0 + 10 * minute, () => 5 * minute), due)
})

test('the clock survives a page reload through storage', () => {
  const storage = memoryStorage()
  const due = createEventClock(storage).dueAt('chest', t0, () => 30 * minute)
  assert.equal(createEventClock(storage).dueAt('chest', t0 + minute, () => 1), due)
})

test('firing schedules the repeat and holds every other event for the gap', () => {
  const clock = createEventClock(memoryStorage())
  clock.fired('chest', t0, 90 * minute)
  assert.equal(clock.dueAt('chest', t0 + minute, () => 1), t0 + 90 * minute)
  assert.equal(clock.gapRemaining(t0 + 5 * minute), headlineGapMs - 5 * minute)
  assert.equal(clock.gapRemaining(t0 + headlineGapMs), 0)
})

test('a long-stale due time (tank closed overnight) starts a fresh first delay rather than firing on open', () => {
  const storage = memoryStorage()
  createEventClock(storage).dueAt('conga', t0, () => 10 * minute)
  const later = t0 + 10 * minute + staleDueMs + minute
  assert.equal(createEventClock(storage).dueAt('conga', later, () => 15 * minute), later + 15 * minute)
})

test('broken or missing storage never throws', () => {
  const broken = { getItem: () => { throw new Error('nope') }, setItem: () => { throw new Error('nope') } }
  const clock = createEventClock(broken)
  assert.equal(clock.dueAt('submarine', t0, () => minute), t0 + minute)
  clock.fired('submarine', t0, minute)
  assert.equal(createEventClock(null).gapRemaining(t0), 0)
})

test('a booking replaces the random due time and is honoured once per browser', () => {
  const storage = memoryStorage()
  const clock = createEventClock(storage)
  assert.equal(clock.dueAt('cat', t0, () => 25 * minute), t0 + 25 * minute)
  const booked = t0 + 7 * 60 * minute // 8pm-ish, hours out
  assert.equal(clock.pin('cat', booked, t0), true)
  assert.equal(clock.dueAt('cat', t0, () => 25 * minute), booked)
  assert.equal(clock.pinnedAt('cat'), booked)
  // The poll re-runs the effect every 30 s: same booking, no re-arm.
  assert.equal(clock.pin('cat', booked, t0 + 30_000), false)
  // Survives a reload.
  const reloaded = createEventClock(storage)
  assert.equal(reloaded.dueAt('cat', t0 + minute, () => 25 * minute), booked)
  assert.equal(reloaded.pin('cat', booked, t0 + minute), false)
  // Firing it clears the pin and the repeat delay takes over; the same booking stays honoured.
  reloaded.fired('cat', booked, 150 * minute)
  assert.equal(reloaded.pinnedAt('cat'), undefined)
  assert.equal(reloaded.dueAt('cat', booked + 1, () => 25 * minute), booked + 150 * minute)
  assert.equal(reloaded.pin('cat', booked, booked + minute), false)
  // A new booking is a new pin.
  assert.equal(reloaded.pin('cat', booked + 24 * 60 * minute, booked + 13 * 60 * minute), true)
})

test('bookings too old, too far out, or nonsense are refused', () => {
  const clock = createEventClock(memoryStorage())
  assert.equal(clock.pin('cat', t0 - pinGraceMs - 1, t0), false)
  assert.equal(clock.pin('cat', t0 - pinGraceMs, t0), true) // just inside the grace: fire now
  assert.equal(clock.pin('cat', t0 + 13 * 60 * minute, t0), false)
  assert.equal(clock.pin('cat', Number.NaN, t0), false)
})

test('other events wait out a booking in the gap ahead; the booked event itself does not', () => {
  const clock = createEventClock(memoryStorage())
  const booked = t0 + 10 * minute
  clock.pin('cat', booked, t0)
  assert.equal(clock.gapRemaining(t0, 'mermaid'), 10 * minute)
  assert.equal(clock.gapRemaining(t0 + 9 * minute, 'chest'), minute)
  assert.equal(clock.gapRemaining(t0, 'cat'), 0)
  // Further out than the gap: nobody waits yet.
  assert.equal(clock.gapRemaining(t0 - 10 * minute, 'mermaid'), 0)
  // Once the moment has passed (even unfired), nobody waits on it.
  assert.equal(clock.gapRemaining(booked + 1, 'mermaid'), 0)
  // The no-argument form is an anonymous caller: it waits too.
  assert.equal(clock.gapRemaining(t0), 10 * minute)
})

test('a missed booking is rescheduled without holding the other events', () => {
  const clock = createEventClock(memoryStorage())
  const booked = t0 + 5 * minute
  clock.pin('cat', booked, t0)
  const next = clock.reschedule('cat', booked + pinGraceMs + 1, 150 * minute)
  assert.equal(next, booked + pinGraceMs + 1 + 150 * minute)
  assert.equal(clock.pinnedAt('cat'), undefined)
  assert.equal(clock.dueAt('cat', next - minute, () => 25 * minute), next)
  assert.equal(clock.gapRemaining(next - minute, 'mermaid'), 0)
})
