// The talking tank's hello for someone it does not recognise (2026-12-28).
//
// When the tank is switched on for a tablet (see the talking tank in
// docs/handoff/open/talking_fish_test_plan.md), people who are enrolled are
// greeted by name and can talk with the characters. Anyone else, a guest or
// a family member the camera failed to recognise, gets one of these: a short
// recorded hello, with the microphone closed, so nothing they say is heard
// or sent anywhere. Jeremy chose this over ignoring them.
//
// Recorded once in each character's voice by
// scripts/generate-hungry-lines.mjs (--set hello) and played as tank sound
// cues "voice-<character>-hello", where take N is line N. Pure: no DOM.

import { talkerNames, type TalkerId } from './hungryLines.ts'

export const guestHellos: Record<TalkerId, readonly string[]> = {
  benny: ['Oh! Hello! A visitor! Hi, hi, hi!', 'Hello there! Welcome to my kitchen!'],
  pufferfish: ['Hello. I see we have company.', 'Good day. I am the pufferfish. Charmed.'],
  gus: ['Hello there. No rush.', 'Well, hello. Take your time.'],
  sheldon: ['Mm? Oh. Hello there.', "Hello. Don't mind me, I was napping."],
  crab: ['Stop right there! Oh. A guest. Hello.', "Welcome! I'm the crab. I run this tank."],
  jellyfish: ['Ohh, hello! How lovely to see you.', 'Hello, hello. What a lovely face.'],
}

export type HelloCueId = `voice-${TalkerId}-hello`

/** The sound cue, and the clips' base name under /sounds/fish/. */
export const helloCue = (talker: TalkerId): HelloCueId => `voice-${talker}-hello`

/** The caption for one take: who is speaking, and the words. Null for a take that does not exist. */
export function helloCaption(talker: TalkerId, take: number): string | null {
  const line = guestHellos[talker][take]
  return line ? `${talkerNames[talker]}: “${line}”` : null
}
