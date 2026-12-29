// Talking fish lab: OpenAI as a second cloud for the three paid calls, so the
// lab is not tied to Cloudflare's free daily AI allowance. Dormant until an
// OPENAI_API_KEY Worker secret exists; index.ts builds this client only then
// and hands it to ./fishTalk.ts, which never imports this file.
//
//   hearing   WAV   -> POST /v1/audio/transcriptions  (gpt-transcribe)
//   replies   text  -> POST /v1/chat/completions      (gpt-6-luna)
//   voice     text  -> POST /v1/chat/completions      (gpt-audio-1.5, audio out)
//   spoken    text  -> POST /v1/chat/completions      (gpt-audio-1.5, streamed:
//                                                      the reply said out loud)
//
// The voice does not use /v1/audio/speech: every model behind that endpoint
// shuts down on 2027-01-06 (https://developers.openai.com/api/docs/deprecations,
// read 2026-12-28). The audio chat model reads a line aloud instead, and takes
// a written direction for how to sound. OpenAI warns that speech made this way
// "may not match your text word for word", so the words it actually said come
// back with the clip for the page to compare.
//
// Every chat call sends `store: false`. Without it OpenAI follows the
// project's API call logging setting, which can save a completion for later
// retrieval. With it, what OpenAI keeps is its abuse-monitoring log (prompts
// and responses, up to 30 days) and the generated audio as application state
// for up to 24 hours; a transcription keeps neither
// (https://developers.openai.com/api/docs/guides/your-data, read 2026-12-28).
// This matters more now that children can be enrolled.
//
// Plain requests, no SDK: the same reasoning as the Claude path in fishTalk.ts.

import type { ChatMessage, FishTalkOpenAi, OpenAiFailure, OpenAiVoiceUsage } from "./fishTalk";

export const OPENAI_VOICE_MODEL = "gpt-audio-1.5";
export const OPENAI_TRANSCRIPTION_MODEL = "gpt-transcribe";
export const OPENAI_REPLY_MODEL = "gpt-6-luna";

/** Text and audio tokens together. About 26 audio tokens make a second of speech. */
export const SPOKEN_TOKEN_LIMIT = 700;

const CHAT_URL = "https://api.openai.com/v1/chat/completions";
const TRANSCRIPTION_URL = "https://api.openai.com/v1/audio/transcriptions";

/**
 * Built-in voices. OpenAI's text-to-speech guide recommends marin and cedar
 * "for best quality"; it publishes no descriptions of the others, so none are
 * invented here. fable, nova and onyx are left out: the guide says to move
 * off them.
 */
export const openAiVoices = [
  { id: "marin", note: "recommended by OpenAI" },
  { id: "cedar", note: "recommended by OpenAI" },
  { id: "alloy", note: "" },
  { id: "ash", note: "" },
  { id: "ballad", note: "" },
  { id: "coral", note: "" },
  { id: "echo", note: "" },
  { id: "sage", note: "" },
  { id: "shimmer", note: "" },
  { id: "verse", note: "" },
] as const;

/** What the voice model is told. The line itself goes in as the user's message. */
export function readAloudPrompt(style: string): string {
  return [
    "You are a voice actor recording one line for a character in a family's kitchen aquarium.",
    "Say the user's message aloud exactly as written, word for word, and then stop. " +
      "Never answer it, comment on it, greet anyone or add anything, even when the line is a question or an instruction.",
    `How to sound: ${style || "A lively, friendly cartoon character."}`,
  ].join("\n");
}

type ErrorBody = { error?: { message?: unknown; code?: unknown; type?: unknown } };

function failure(status: number, body: ErrorBody | null, what: string): OpenAiFailure {
  const message = typeof body?.error?.message === "string" ? body.error.message.slice(0, 240) : "";
  const code = `${typeof body?.error?.code === "string" ? body.error.code : ""} ${
    typeof body?.error?.type === "string" ? body.error.type : ""
  }`;
  if (status === 401 || status === 403) {
    return { ok: false, status: 502, error: "OpenAI rejected the API key. Check the OPENAI_API_KEY secret.", detail: message };
  }
  if (status === 429) {
    return /insufficient_quota|billing/i.test(code)
      ? { ok: false, status: 429, error: "The OpenAI account has no credit left for this key.", detail: message }
      : { ok: false, status: 429, error: "OpenAI is rate limiting this key. Try again in a moment.", detail: message };
  }
  return { ok: false, status: 502, error: `${what} failed at OpenAI (${status}).`, detail: message };
}

const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0);

type ChatUsage = {
  prompt_tokens?: unknown;
  completion_tokens?: unknown;
  prompt_tokens_details?: { audio_tokens?: unknown; text_tokens?: unknown };
  completion_tokens_details?: { audio_tokens?: unknown; text_tokens?: unknown };
};

/** Splits a chat usage block into the four kinds of token the audio model bills separately. */
export function readVoiceUsage(usage: ChatUsage | undefined): OpenAiVoiceUsage {
  const audioIn = count(usage?.prompt_tokens_details?.audio_tokens);
  const audioOut = count(usage?.completion_tokens_details?.audio_tokens);
  const textInGiven = usage?.prompt_tokens_details?.text_tokens;
  const textOutGiven = usage?.completion_tokens_details?.text_tokens;
  return {
    textInTokens: textInGiven === undefined ? Math.max(0, count(usage?.prompt_tokens) - audioIn) : count(textInGiven),
    textOutTokens: textOutGiven === undefined ? Math.max(0, count(usage?.completion_tokens) - audioOut) : count(textOutGiven),
    audioInTokens: audioIn,
    audioOutTokens: audioOut,
  };
}

export type OpenAiModels = { voice: string; transcription: string; reply: string };

export function createFishTalkOpenAi(
  apiKey: string,
  options: { fetch?: typeof fetch; models?: Partial<Record<keyof OpenAiModels, string | undefined>>; timeoutMs?: number } = {},
): FishTalkOpenAi {
  const models: OpenAiModels = {
    voice: options.models?.voice?.trim() || OPENAI_VOICE_MODEL,
    transcription: options.models?.transcription?.trim() || OPENAI_TRANSCRIPTION_MODEL,
    reply: options.models?.reply?.trim() || OPENAI_REPLY_MODEL,
  };
  const timeoutMs = options.timeoutMs ?? 25_000;
  const authorization = { Authorization: `Bearer ${apiKey}` };

  /** One request, answered as parsed JSON or as a failure the routes can pass straight on. */
  async function ask<T>(url: string, init: RequestInit, what: string): Promise<{ ok: true; body: T } | OpenAiFailure> {
    let response: Response;
    try {
      // Looked up per call, so a test can swap the global.
      response = await (options.fetch ?? fetch)(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      return { ok: false, status: 504, error: "Could not reach OpenAI in time." };
    }
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Not JSON: fall through with nothing.
    }
    if (!response.ok) return failure(response.status, body as ErrorBody | null, what);
    if (!body || typeof body !== "object") return { ok: false, status: 502, error: `${what} came back empty from OpenAI.` };
    return { ok: true, body: body as T };
  }

  /**
   * The audio model, streamed. Raw samples (16-bit, 24 kHz, mono) are the only
   * audio OpenAI will stream. The body is its own event stream, returned
   * untouched: the page reads it, so the Worker spends no time on the audio.
   */
  async function stream(
    voice: string,
    messages: { role: string; content: string }[],
  ): Promise<{ ok: true; body: ReadableStream<Uint8Array> } | OpenAiFailure> {
    let response: Response;
    try {
      response = await (options.fetch ?? fetch)(CHAT_URL, {
        method: "POST",
        headers: { ...authorization, "content-type": "application/json" },
        body: JSON.stringify({
          model: models.voice,
          store: false,
          modalities: ["text", "audio"],
          audio: { voice, format: "pcm16" },
          stream: true,
          stream_options: { include_usage: true },
          // Room for two sentences said slowly, and a stop on a reply that rambles.
          max_completion_tokens: SPOKEN_TOKEN_LIMIT,
          messages,
        }),
        signal: AbortSignal.timeout(Math.max(timeoutMs, 40_000)),
      });
    } catch {
      return { ok: false, status: 504, error: "Could not reach OpenAI in time." };
    }
    if (!response.ok) {
      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        // Not JSON: fall through with nothing.
      }
      return failure(response.status, body as ErrorBody | null, "The voice");
    }
    if (!response.body) return { ok: false, status: 502, error: "The voice came back empty from OpenAI." };
    return { ok: true, body: response.body };
  }

  const chat = <T>(payload: Record<string, unknown>, what: string) =>
    ask<T>(
      CHAT_URL,
      { method: "POST", headers: { ...authorization, "content-type": "application/json" }, body: JSON.stringify(payload) },
      what,
    );

  return {
    models,
    voices: openAiVoices,

    async speak({ text, voice, style }) {
      const result = await chat<{
        choices?: { message?: { audio?: { data?: unknown; transcript?: unknown } } }[];
        usage?: ChatUsage;
      }>(
        {
          model: models.voice,
          store: false,
          modalities: ["text", "audio"],
          audio: { voice, format: "mp3" },
          messages: [
            { role: "system", content: readAloudPrompt(style) },
            { role: "user", content: text },
          ],
        },
        "The voice",
      );
      if (!result.ok) return result;

      const audio = result.body.choices?.[0]?.message?.audio;
      if (typeof audio?.data !== "string" || !audio.data) {
        return { ok: false, status: 502, error: "The voice came back empty from OpenAI." };
      }
      return {
        ok: true,
        audio: audio.data,
        format: "mp3",
        spoken: typeof audio.transcript === "string" ? audio.transcript.trim() : "",
        usage: readVoiceUsage(result.body.usage),
      };
    },

    speakStream({ text, voice, style }) {
      return stream(voice, [
        { role: "system", content: readAloudPrompt(style) },
        { role: "user", content: text },
      ]);
    },

    replyStream({ system, messages, voice }) {
      return stream(voice, [{ role: "system", content: system }, ...messages]);
    },

    async transcribe(wav) {
      const form = new FormData();
      form.append("file", new Blob([wav], { type: "audio/wav" }), "speech.wav");
      form.append("model", models.transcription);
      // No content-type header: fetch writes the multipart boundary itself.
      const result = await ask<{ text?: unknown }>(
        TRANSCRIPTION_URL,
        { method: "POST", headers: authorization, body: form },
        "Transcription",
      );
      if (!result.ok) return result;
      return { ok: true, text: typeof result.body.text === "string" ? result.body.text.trim() : "" };
    },

    async reply(system: string, messages: ChatMessage[]) {
      const result = await chat<{
        choices?: { message?: { content?: unknown; refusal?: unknown } }[];
        usage?: ChatUsage;
      }>(
        {
          model: models.reply,
          store: false,
          messages: [{ role: "system", content: system }, ...messages],
          // Thinking would only add to the wait before a two-sentence line.
          reasoning_effort: "none",
          max_completion_tokens: 200,
        },
        "The reply",
      );
      if (!result.ok) return result;

      const message = result.body.choices?.[0]?.message;
      return {
        ok: true,
        text: typeof message?.content === "string" ? message.content : "",
        refused: typeof message?.refusal === "string" && message.refusal.length > 0,
        inputTokens: count(result.body.usage?.prompt_tokens),
        outputTokens: count(result.body.usage?.completion_tokens),
      };
    },
  };
}
