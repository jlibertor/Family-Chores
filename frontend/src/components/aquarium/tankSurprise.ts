// Scheduling for the mystery chest ("tank surprise"). Two rules, both from
// Jeremy on 2026-08-17: the gap between chests is 15–45 minutes (was 2–3
// hours, then 30–90, and still nobody saw one — halved again 2026-08-18),
// and a chest always opens on a ten-minute
// wall-clock slot — :00, :10, :20, :30, :40, :50 — so the kids can learn to
// watch for it. The randomized gap picks *which* slot; the slot picks the
// exact second.

const minuteMs = 60_000

// What the chest holds. Three tiers since 2026-09-04: the family had only
// ever seen the boot, because the pearl needed "content"/"happy" and the
// participation cap kept the tank at "peckish" for weeks. Mood still picks
// the prize — a well-fed tank gets the pearl — but a middling day now finds
// something worth watching for instead of a boot every single time.
export type TankSurpriseMood = 'happy' | 'content' | 'peckish' | 'hungry' | 'very_hungry' | 'sad'
export type TankSurpriseKind = 'disco-pearl' | 'gold-coin' | 'old-boot'

export const tankSurpriseKindByMood: Readonly<Record<TankSurpriseMood, TankSurpriseKind>> = {
  happy: 'disco-pearl',
  content: 'disco-pearl',
  peckish: 'gold-coin',
  hungry: 'gold-coin',
  very_hungry: 'old-boot',
  sad: 'old-boot',
}

export function pickTankSurpriseKind(mood: TankSurpriseMood): TankSurpriseKind {
  return tankSurpriseKindByMood[mood] ?? 'old-boot'
}

export const tankSurpriseCopy: Readonly<Record<TankSurpriseKind, string>> = {
  'disco-pearl': 'A disco pearl! The whole tank is celebrating. ✨',
  'gold-coin': 'A gold doubloon! The fish are impressed. 🪙',
  'old-boot': 'Oh no. The mystery chest had an old boot in it.',
}

export const tankSurpriseSlotMs = 10 * minuteMs

export const tankSurpriseSchedule = {
  // 2026-09-23: tripled (Jeremy: events "way too quickly"). The live clock is
  // shared and survives remounts / mood changes — see eventClock.ts.
  firstMinMinutes: 25,
  firstMaxMinutes: 45,
  gapMinMinutes: 45,
  gapMaxMinutes: 135,
} as const

// Round `nowMs + delayMs` UP to the next ten-minute slot and return the delay
// to reach it (always > 0, so a chest can never fire on the slot that just
// passed). Slots are computed in epoch-ms, so they land on :00/:10/... local
// time for every whole-hour or half-hour timezone.
export function alignDelayToTankSurpriseSlot(nowMs: number, delayMs: number, slotMs = tankSurpriseSlotMs) {
  const target = nowMs + Math.max(0, delayMs)
  let aligned = Math.ceil(target / slotMs) * slotMs
  if (aligned <= nowMs) aligned += slotMs
  return aligned - nowMs
}

// Delay until the next slot boundary strictly after `nowMs` (used when a chest
// was due but another headline event was on screen: try again next slot).
export function delayToNextTankSurpriseSlot(nowMs: number, slotMs = tankSurpriseSlotMs) {
  const next = (Math.floor(nowMs / slotMs) + 1) * slotMs
  return next - nowMs
}

export function pickTankSurpriseDelay(
  nowMs: number,
  firstEvent: boolean,
  random: () => number = Math.random,
) {
  const range = firstEvent
    ? [tankSurpriseSchedule.firstMinMinutes, tankSurpriseSchedule.firstMaxMinutes]
    : [tankSurpriseSchedule.gapMinMinutes, tankSurpriseSchedule.gapMaxMinutes]
  const minutes = range[0] + random() * (range[1] - range[0])
  return alignDelayToTankSurpriseSlot(nowMs, minutes * minuteMs)
}
