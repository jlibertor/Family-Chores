// Talking fish lab: what the page shell hands to each section.

import type { HostDescription } from './deviceInfo'
import type { VoiceSettings } from './fishVoices'
import type { LabApi, LabStatus } from './labApi'
import type { TrialLog } from './trialLog'
import type { Recognition } from './useRecognition'
import type { Participant, PersonKind } from './participants'
import type { VoicePlayer } from './voicePlayer'

export type LabShared = {
  api: LabApi
  status: LabStatus | null
  refreshStatus: () => void
  /**
   * Everyone who can be enrolled, recognised and spoken to, by the name the
   * lab uses: family members of any age, and people added on this device.
   */
  people: readonly string[]
  /** The adults among them: who stands as a listener in the blind round and gives the ratings. */
  listeners: readonly string[]
  /** The same people with their household names and whether each is a child (participants.ts). */
  participants: readonly Participant[]
  /** Changes what the lab calls a family member. */
  renameMember: (key: string, labName: string) => void
  /** Adds someone who is not on the chore list. Returns a sentence when the name will not do, else null. */
  addPerson: (name: string, kind: PersonKind) => string | null
  /** Removes someone added here, and their face profile with them. */
  removePerson: (name: string) => void
  /** True when this lab name belongs to a child, so the characters can be told. */
  isChild: (name: string | null) => boolean
  host: HostDescription
  player: VoicePlayer
  voices: VoiceSettings
  setVoices: (change: (current: VoiceSettings) => VoiceSettings) => void
  log: TrialLog
  updateLog: (change: (current: TrialLog) => TrialLog) => void
  speaking: boolean
  setMicOn: (on: boolean) => void
  /** Says what is leaving the tablet right now (null when the call is over). */
  noteSent: (what: string | null) => void
  /**
   * Keeps the Parent session open until the given `Date.now()` time even
   * with no touches, for hands-free mode. Null goes back to the usual rule.
   */
  holdSessionUntil: (until: number | null) => void
  /** Sections hand over a way to halt whatever they have running; Stop all calls them. */
  onStopAll: (stop: () => void) => () => void
  recognition: Recognition
}

export const storageKeys = {
  // v2: the 2026-12-28 defaults (both fish pitched high) replace anything saved before them.
  voices: 'fishtalk.voices.v2',
  faces: 'fishtalk.faces.v1',
  trial: 'fishtalk.trial.v1',
  thresholds: 'fishtalk.thresholds.v1',
  names: 'fishtalk.names.v1',
  /** People added on this device who are not on the chore list. */
  extraPeople: 'fishtalk.extra-people.v1',
  /** Set once this device has moved its fish to the OpenAI voices, so it happens only once. */
  openAiAdopted: 'fishtalk.openai-adopted.v1',
} as const

export function readStored(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as unknown) : null
  } catch {
    return null
  }
}

export function writeStored(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the lab still works for this sitting.
  }
}

export const errorText = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.')

export const isAbort = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'
