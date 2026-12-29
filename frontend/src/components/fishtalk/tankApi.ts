// The talking tank's calls to the Worker (/api/tank-talk/, with this
// tablet's key in place of the parent PIN). It offers the same few calls the
// lab's client does, so the voice player and the turn-taking work unchanged.

import type { Turn } from './conversation'
import type { FishId } from './fishVoices'
import { LabError } from './labApi'
import type { TalkLogReport, TankStatus } from './tankTalk'

export type TankApi = ReturnType<typeof createTankApi>

export function createTankApi(apiBaseUrl: string, key: string) {
  const call = async (route: string, init: RequestInit = {}) => {
    let response: Response
    try {
      response = await fetch(`${apiBaseUrl}/api/tank-talk/${route}`, { ...init, headers: { 'X-Tank-Key': key, ...init.headers } })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new LabError('Could not reach the chores server.', 0)
    }
    if (response.ok) return response
    let message = `The server answered ${response.status}.`
    let detail: string | null = null
    try {
      const body = (await response.json()) as { error?: string; reason?: string }
      if (body.error) message = body.error
      // `hours` or `cap`: the tank closed between the last check and this call.
      detail = body.reason ?? null
    } catch {
      // Not JSON: keep the status line.
    }
    throw new LabError(message, response.status, detail)
  }
  const post = (body: unknown, signal?: AbortSignal): RequestInit => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
  const notHere = (): never => {
    throw new LabError('The talking tank speaks with the OpenAI voices only.', 0)
  }

  return {
    status: async () => (await (await call('status')).json()) as TankStatus & { ok: boolean },

    /**
     * One sentence and how it ended, for the record a parent reads back.
     * Never waited for and never allowed to fail a turn: a record that could
     * not be added is a line missing from a list, not a broken conversation.
     */
    log: (entry: TalkLogReport): void => {
      void call('log', post(entry)).catch(() => {})
    },

    /** A recording as WAV bytes, to words. */
    transcribe: async (wav: Uint8Array, signal?: AbortSignal) =>
      (await (await call('hear', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: wav as BodyInit, signal })).json()) as {
        text: string
      },

    /** A character answering out loud, as OpenAI's event stream. */
    replySpoken: (
      input: {
        fish: FishId
        speaker: string | null
        text: string
        history: readonly Turn[]
        bystanders: boolean
        /** In company: everyone at the glass the camera can name, and whether a face it cannot name is there too. */
        present?: readonly string[]
        strangers?: boolean
        /** A character that was called by name and is not in the tank just now. */
        askedFor?: FishId
        child?: boolean
        spoken: { voice: string; style: string }
      },
      signal?: AbortSignal,
    ) => call('reply', post(input, signal)),

    /** A line read aloud (a greeting by name), as the same kind of stream. */
    speakOpenAiStream: (text: string, voice: string, style: string, signal?: AbortSignal) => call('speak', post({ text, voice, style }, signal)),

    // The voice player can also ask for a Cloudflare voice or a whole clip. The tank never does.
    speak: async (): Promise<ArrayBuffer> => notHere(),
    speakStream: async (): Promise<Response> => notHere(),
    speakOpenAi: async (): Promise<never> => notHere(),
  }
}
