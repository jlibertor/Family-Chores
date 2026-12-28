// Talking fish lab: what the page shell hands to each section.

import type { HostDescription } from './deviceInfo'
import type { VoiceSettings } from './fishVoices'
import type { LabApi, LabStatus } from './labApi'
import type { TrialLog } from './trialLog'
import type { Recognition } from './useRecognition'
import type { VoicePlayer } from './voicePlayer'

export type LabShared = {
  api: LabApi
  status: LabStatus | null
  refreshStatus: () => void
  /** The adults who can listen, enroll and speak, by the name the lab uses. Children are never offered. */
  people: readonly string[]
  /** The same adults with their household names, for the "what should the fish call you" boxes. */
  adults: readonly { id: number; householdName: string; labName: string }[]
  renameAdult: (id: number, labName: string) => void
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
