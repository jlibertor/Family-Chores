// Talking fish lab, bet 3: is a short chat fun, fast, and correctly
// remembered?
//
// What each fish remembers about each person, and who the tablet should take
// the speaker to be. Pure: the page holds this in memory for the open lab
// session only, and nothing here is ever saved.
// (docs/handoff/open/talking_fish_test_plan.md)

import type { FishId } from './fishVoices'
import type { FrameState } from './recognition'

/** `by` names the character that spoke a "fish" turn, where several share one thread. */
export type Turn = { role: 'user' | 'fish'; text: string; by?: FishId }

/**
 * Remembered turns, separate for every person-and-fish pair. Hands-free mode
 * also keeps one thread per person for the whole tank (see `rememberInTank`).
 */
export type Memory = Record<string, Turn[]>

/** Twelve exchanges: what the Worker accepts with one message. */
export const memoryTurnLimit = 24

const pairKey = (speaker: string, fish: FishId) => `${speaker.trim().toLowerCase()}|${fish}`

/** What this fish remembers of this person. A nameless speaker has no memory. */
export function remembered(memory: Memory, speaker: string | null, fish: FishId): Turn[] {
  if (!speaker?.trim()) return []
  return memory[pairKey(speaker, fish)] ?? []
}

/**
 * Adds one exchange to the memory this person shares with this fish, and
 * with nobody else: the other fish and the other people never see it. A
 * nameless speaker is not remembered at all.
 */
export function remember(
  memory: Memory,
  speaker: string | null,
  fish: FishId,
  exchange: { heard: string; reply: string },
  limit = memoryTurnLimit,
): Memory {
  if (!speaker?.trim()) return memory
  const key = pairKey(speaker, fish)
  const turns: Turn[] = [
    ...(memory[key] ?? []),
    { role: 'user', text: exchange.heard },
    { role: 'fish', text: exchange.reply },
  ]
  return { ...memory, [key]: turns.slice(-limit) }
}

// ---------------------------------------------------------------- the tank

// Hands-free, the characters take turns, so a follow-up ("why?") is often
// answered by a different one from whoever spoke last. What one person has
// said to the tank in a sitting is therefore kept as a single thread that
// every character can read, each reply marked with who gave it. It is still
// one thread per person: nobody else's talk is in it.

const tankKey = (speaker: string) => `${speaker.trim().toLowerCase()}|*`

/** Fewer exchanges than a pair keeps: this is for following a conversation, not for remembering facts. */
export const tankTurnLimit = 12

/** What this person has said to the tank hands-free, and which character answered each time. */
export function rememberedByTank(memory: Memory, speaker: string | null): Turn[] {
  if (!speaker?.trim()) return []
  return memory[tankKey(speaker)] ?? []
}

/** Adds one hands-free exchange to this person's thread with the whole tank. */
export function rememberInTank(
  memory: Memory,
  speaker: string | null,
  fish: FishId,
  exchange: { heard: string; reply: string },
  limit = tankTurnLimit,
): Memory {
  if (!speaker?.trim()) return memory
  const key = tankKey(speaker)
  const turns: Turn[] = [
    ...(memory[key] ?? []),
    { role: 'user', text: exchange.heard },
    { role: 'fish', text: exchange.reply, by: fish },
  ]
  return { ...memory, [key]: turns.slice(-limit) }
}

/** Exchanges in this person's thread with the whole tank. */
export const tankExchangeCount = (memory: Memory, speaker: string | null) => Math.floor(rememberedByTank(memory, speaker).length / 2)

/**
 * Forgets one pair, everything about one person, or (with no speaker)
 * everything. Forgetting a pair also drops that person's thread with the
 * tank, since the fish's replies are in it.
 */
export function forget(memory: Memory, speaker?: string | null, fish?: FishId): Memory {
  if (!speaker?.trim()) return {}
  const prefix = `${speaker.trim().toLowerCase()}|`
  return Object.fromEntries(
    Object.entries(memory).filter(([key]) =>
      fish ? key !== pairKey(speaker, fish) && key !== tankKey(speaker) : !key.startsWith(prefix),
    ),
  )
}

/** Exchanges this fish remembers with this person. */
export const exchangeCount = (memory: Memory, speaker: string | null, fish: FishId) =>
  Math.floor(remembered(memory, speaker, fish).length / 2)

// ------------------------------------------------------------- who is speaking

/** The recognition test's latest steady answer, if it is running. */
export type RecognitionSnapshot = { state: FrameState; name: string | null; at: number } | null

export type SpeakerChoice = {
  /** Who the fish is told it is talking to. Null means it does not know. */
  speaker: string | null
  /** `ask` means the tablet cannot tell and the tester should tap a name. */
  source: 'manual' | 'recognized' | 'ask'
  /** True when other people are in view, so personal memory is neither used nor added to. */
  memoryPaused: boolean
  note: string
}

/** A recognition answer older than this is not trusted for a new turn. */
export const recognitionStaleMs = 3000

/**
 * Decides who is speaking for the next turn.
 *
 * Recognition is only ever a hint. One known face names the speaker. No
 * face, an unknown face or an uncertain one means the tester is asked. Two
 * faces do not say who spoke, so the tester is asked and personal memory is
 * paused while bystanders are there.
 */
export function chooseSpeaker(input: {
  useRecognition: boolean
  manual: string | null
  recognition: RecognitionSnapshot
  now: number
  staleMs?: number
}): SpeakerChoice {
  const manual = input.manual?.trim() || null
  if (!input.useRecognition) {
    return {
      speaker: manual,
      source: 'manual',
      memoryPaused: false,
      note: manual ? `${manual}, chosen by hand.` : 'Nobody chosen, so the fish will not know who it is talking to.',
    }
  }

  const ask = (note: string, memoryPaused = false): SpeakerChoice => ({ speaker: manual, source: 'ask', memoryPaused, note })
  const recognition = input.recognition
  if (!recognition || input.now - recognition.at > (input.staleMs ?? recognitionStaleMs)) {
    return ask('Recognition has no fresh answer. Tap who is speaking.')
  }

  switch (recognition.state) {
    case 'match':
      return recognition.name
        ? { speaker: recognition.name, source: 'recognized', memoryPaused: false, note: `Recognized ${recognition.name}.` }
        : ask('Recognition has no fresh answer. Tap who is speaking.')
    case 'multiple':
      return ask('More than one person is in view. Tap who is speaking. Personal memory is paused.', true)
    case 'uncertain':
      return ask('The tablet is not sure who this is. Tap who is speaking.')
    case 'unknown':
      return ask('The tablet does not know this face. Tap who is speaking.')
    default:
      return ask('The tablet cannot see a face. Tap who is speaking.')
  }
}

// --------------------------------------------------------------------- phases

export type ConversationPhase = 'idle' | 'recording' | 'transcribing' | 'thinking' | 'speaking'

export const phaseLabels: Record<ConversationPhase, string> = {
  idle: 'Ready',
  recording: 'Listening',
  transcribing: 'Working out what was said',
  thinking: 'Thinking of a reply',
  speaking: 'Speaking',
}
