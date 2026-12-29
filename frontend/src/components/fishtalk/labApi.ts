// Talking fish lab: the page's calls to the Worker
// (/api/admin/fish-talk/, behind the parent PIN).

import type { FishId } from './fishVoices'
import type { Turn } from './conversation'

export type ReplyProviderId = 'workers-ai' | 'openai' | 'claude'
export type TranscriptionProviderId = 'workers-ai' | 'openai'

export type CloudVoice = { id: string; gender: string; accent: string; traits: string }

/** `id` is what `speak` takes ("openai:coral"); `name` is the voice's own name. */
export type OpenAiVoice = { id: string; name: string; note: string }

/** The four kinds of token OpenAI's voice model bills at different prices. */
export type OpenAiVoiceUsage = { textInTokens: number; textOutTokens: number; audioInTokens: number; audioOutTokens: number }

export type OpenAiSpeech = {
  /** The clip, in base64. */
  audio: string
  format: string
  /** The words the model actually said, which can stray from the line. */
  spoken: string
  usage: OpenAiVoiceUsage
  model: string
}

export type LabStatus = {
  enabled: boolean
  voice: {
    available: boolean
    provider: string
    model: string
    voices: CloudVoice[]
    defaults: Record<FishId, string>
    /** Missing when the page is newer than the Worker it is talking to. */
    openai?: { available: boolean; model: string; voices: OpenAiVoice[]; styleChars: number }
  }
  transcription: {
    available: boolean
    provider: string
    model: string
    providers?: { id: TranscriptionProviderId; name: string; model: string; available: boolean }[]
  }
  conversation: {
    available: boolean
    provider: ReplyProviderId
    model: string
    providers: { id: ReplyProviderId; name: string; model: string; available: boolean }[]
  }
  limits: { speakChars: number; messageChars: number; dailyCalls: number }
  usage: { day: string; calls: number; durable: boolean }
  resultsStore: boolean
}

export type ReplyResult = {
  reply: string
  refused: boolean
  provider: ReplyProviderId
  model: string
  usage: { inputTokens: number; outputTokens: number }
}

export type SavedResults = { savedAt: string; host: string; summary: string; log: unknown }

export class LabError extends Error {
  status: number
  detail: string | null

  constructor(message: string, status: number, detail: string | null = null) {
    super(message)
    this.name = 'LabError'
    this.status = status
    this.detail = detail
  }
}

export type LabApi = ReturnType<typeof createLabApi>

export function createLabApi(apiBaseUrl: string, pin: string) {
  const call = async (route: string, init: RequestInit = {}) => {
    let response: Response
    try {
      response = await fetch(`${apiBaseUrl}/api/admin/fish-talk/${route}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'X-Parent-Pin': pin, ...init.headers },
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') throw error
      throw new LabError('Could not reach the chores server. Check the Wi-Fi.', 0)
    }
    if (response.ok) return response

    let message = `The server answered ${response.status}.`
    let detail: string | null = null
    try {
      const body = (await response.json()) as { error?: string; detail?: string }
      if (body.error) message = body.error
      detail = body.detail ?? null
    } catch {
      // Not JSON: keep the status line.
    }
    throw new LabError(message, response.status, detail)
  }

  const json = async <T>(route: string, init?: RequestInit) => (await (await call(route, init)).json()) as T
  const post = (body: unknown, signal?: AbortSignal): RequestInit => ({ method: 'POST', body: JSON.stringify(body), signal })

  return {
    status: () => json<LabStatus>('status'),

    /** The line as MP3 bytes. */
    speak: async (text: string, voice: string, signal?: AbortSignal) =>
      (await call('speak', post({ text, voice }, signal))).arrayBuffer(),

    /** The same, as a response whose MP3 body can be played while it is still arriving. */
    speakStream: (text: string, voice: string, signal?: AbortSignal) => call('speak', post({ text, voice }, signal)),

    /** An OpenAI voice: the clip with the words it really said and what it cost. */
    speakOpenAi: (text: string, voice: string, style: string, signal?: AbortSignal) =>
      json<OpenAiSpeech>('speak', post({ text, voice, style }, signal)),

    /**
     * The same line as OpenAI's own event stream, so it can be heard while it
     * is still being said. Read it with ./openAiStream.ts.
     */
    speakOpenAiStream: (text: string, voice: string, style: string, signal?: AbortSignal) =>
      call('speak', post({ text, voice, style, stream: true }, signal)),

    /**
     * A recording as WAV bytes. They are sent as they are, so the Worker does
     * no work on them. With no `provider` the Worker picks.
     */
    transcribe: (wav: Uint8Array, signal?: AbortSignal, provider?: TranscriptionProviderId) =>
      json<{ text: string; model: string; provider?: TranscriptionProviderId }>(`transcribe${provider ? `?provider=${provider}` : ''}`, {
        method: 'POST',
        headers: { 'Content-Type': 'audio/wav' },
        body: wav as BodyInit,
        signal,
      }),

    reply: (
      input: {
        fish: FishId
        speaker: string | null
        text: string
        history: readonly Turn[]
        bystanders: boolean
        /** In company: everyone at the glass the camera can name, and whether a face it cannot name is there too. */
        present?: readonly string[]
        strangers?: boolean
        /** True when the speaker is a child, so the character is told. */
        child?: boolean
        provider?: ReplyProviderId
      },
      signal?: AbortSignal,
    ) => json<ReplyResult>('reply', post(input, signal)),

    /**
     * The OpenAI voice answering out loud itself: one streamed call where a
     * reply model and a voice were two. Answers with the same kind of event
     * stream as `speakOpenAiStream`.
     */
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
        child?: boolean
        spoken: { voice: string; style: string }
      },
      signal?: AbortSignal,
    ) => call('reply', post(input, signal)),

    loadResults: async () => (await json<{ results: SavedResults | null }>('results')).results,

    saveResults: (payload: { log: unknown; summary: string; host: string }) =>
      json<{ savedAt: string }>('results', { method: 'PUT', body: JSON.stringify(payload) }),
  }
}
