// Talking fish lab: the Worker half of the Parent debug page that tries out
// fish voices and short conversations on the kitchen tablet
// (docs/handoff/open/talking_fish_test_plan.md).
//
// Three calls that cost money sit behind these routes. index.ts checks the
// parent PIN before anything under /api/admin/ reaches this module.
//
//   speak       text -> Deepgram Aura-2 on Workers AI        -> MP3
//   transcribe  WAV  -> Deepgram Nova-3 on Workers AI        -> text
//   reply       text -> a chat model on Workers AI           -> one short line
//               (or Claude, through the Messages API, once a key is added)
//
// With an OPENAI_API_KEY secret, all three can go to OpenAI instead
// (./fishTalkOpenAi.ts), and do by default: that takes the lab off
// Cloudflare's free daily allowance, which the voice uses up fastest.
//
// This module never touches D1 itself. index.ts hands it a small store
// (./fishTalkStore.ts) for the two things worth keeping: the daily call count
// and the trial's scorecard. Face recognition never comes near the Worker at
// all: it runs in the browser and its data stays on the tablet.

export const FISH_TALK_PREFIX = "/api/admin/fish-talk/";

export interface FishTalkEnv {
  /** Workers AI binding ([ai] in wrangler.toml). Voice and transcription need it. */
  AI?: Ai;
  /** Optional Worker secret. With it, replies can come from Claude instead. */
  ANTHROPIC_API_KEY?: string;
  /** Optional Worker secret. With it, voice, hearing and replies can come from OpenAI. */
  OPENAI_API_KEY?: string;
  /** "workers-ai", "openai" or "claude". Unset: OpenAI when it has a key, otherwise Workers AI. */
  FISH_TALK_REPLY_PROVIDER?: string;
  /** Overrides for the OpenAI models, so a rename there needs no new code. */
  FISH_TALK_OPENAI_VOICE_MODEL?: string;
  FISH_TALK_OPENAI_TRANSCRIPTION_MODEL?: string;
  FISH_TALK_OPENAI_REPLY_MODEL?: string;
  /** Workers AI chat model for replies. */
  FISH_TALK_WORKERS_AI_MODEL?: string;
  /** "true" switches the paid routes on. */
  FISH_TALK_ENABLED?: string;
  /** Claude model for replies, used only when the provider is "claude". */
  FISH_TALK_MODEL?: string;
  /** Ceiling on paid calls per UTC day. */
  FISH_TALK_DAILY_LIMIT?: string;
  /** "nova-3", "whisper" or "openai". Unset: OpenAI when it has a key, otherwise Nova-3. */
  FISH_TALK_TRANSCRIPTION?: string;
}

/** A call to OpenAI that did not work, already worded for the page. */
export type OpenAiFailure = { ok: false; status: number; error: string; detail?: string };

/** The four kinds of token OpenAI's audio model bills at different prices. */
export type OpenAiVoiceUsage = {
  textInTokens: number;
  textOutTokens: number;
  audioInTokens: number;
  audioOutTokens: number;
};

/** OpenAI's event stream for a streamed audio answer, passed to the page as it is. */
export type OpenAiStream = { ok: true; body: ReadableStream<Uint8Array> };

/** The OpenAI calls the lab makes. Built by ./fishTalkOpenAi.ts when a key exists. */
export interface FishTalkOpenAi {
  models: { voice: string; transcription: string; reply: string };
  voices: readonly { id: string; note: string }[];
  speak(input: {
    text: string;
    voice: string;
    style: string;
  }): Promise<{ ok: true; audio: string; format: "mp3"; spoken: string; usage: OpenAiVoiceUsage } | OpenAiFailure>;
  /** The same line, streamed as OpenAI's own events while it is being said. */
  speakStream(input: { text: string; voice: string; style: string }): Promise<OpenAiStream | OpenAiFailure>;
  /** The voice model answering out loud itself, streamed: one call where a reply and a voice were two. */
  replyStream(input: { system: string; messages: ChatMessage[]; voice: string }): Promise<OpenAiStream | OpenAiFailure>;
  transcribe(wav: Uint8Array): Promise<{ ok: true; text: string } | OpenAiFailure>;
  reply(
    system: string,
    messages: ChatMessage[],
  ): Promise<{ ok: true; text: string; refused: boolean; inputTokens: number; outputTokens: number } | OpenAiFailure>;
}

/** Counts paid calls per UTC day somewhere that outlives a Worker instance. */
export interface FishTalkCounter {
  /** Takes one call if the day is still under `limit`. False means the limit is reached. */
  take(day: string, limit: number): Promise<boolean>;
  read(day: string): Promise<number>;
}

/** Keeps the trial's scorecard so it can be read away from the tablet. */
export interface FishTalkResultsStore {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
}

/**
 * What index.ts supplies (the store) and what the unit tests swap out. With
 * no counter the count lives in this Worker instance, which is only a brake.
 */
export interface FishTalkDeps {
  fetch?: typeof fetch;
  now?: () => number;
  counter?: FishTalkCounter;
  results?: FishTalkResultsStore;
  /** Present only when the Worker has an OpenAI key. */
  openai?: FishTalkOpenAi;
  /** Multiplies the daily call limit: 2 during a talking tank open house (tankTalk.ts). */
  limitFactor?: number;
}

// The tank's talking characters. Two fish to begin with; Gus the turtle,
// Sheldon the snail, the crab and the jellyfish joined on 2026-12-28. The ids
// still say "fish" throughout: they were all fish when the lab was built.
export const FISH_IDS = ["benny", "pufferfish", "gus", "sheldon", "crab", "jellyfish"] as const;
export type FishId = (typeof FISH_IDS)[number];

export const SPEECH_MODEL = "@cf/deepgram/aura-2-en";
// Transcription is what the person waits through first. Measured on the same
// three-second clip on 2026-12-28, Nova-3 answered in about 0.3 s every time,
// while Whisper large v3 turbo took anything from 0.7 to 5 s. Nova-3 costs ten
// times as much, which is still a small part of a turn next to the voice.
export const TRANSCRIPTION_MODEL = "@cf/deepgram/nova-3";
export const WHISPER_MODEL = "@cf/openai/whisper-large-v3-turbo";
export const DEFAULT_REPLY_MODEL = "claude-haiku-5-5";
export const DEFAULT_WORKERS_AI_REPLY_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export const REPLY_PROVIDERS = ["workers-ai", "openai", "claude"] as const;
export type ReplyProvider = (typeof REPLY_PROVIDERS)[number];

export const TRANSCRIPTION_PROVIDERS = ["workers-ai", "openai"] as const;
export type TranscriptionProvider = (typeof TRANSCRIPTION_PROVIDERS)[number];

/** How the page names an OpenAI voice, so one `voice` field covers both clouds. */
export const OPENAI_VOICE_PREFIX = "openai:";

export const fishTalkLimits = {
  /** Characters in one spoken line. */
  speakChars: 400,
  /** Characters in one message to a fish, and in each remembered turn. */
  messageChars: 600,
  /** Remembered turns sent with a message (12 exchanges). */
  historyTurns: 24,
  /** Base64 characters of audio: about 30 seconds of 16 kHz mono WAV. */
  audioBase64Chars: 1_400_000,
  /** The same limit for a recording sent as plain bytes. */
  audioBytes: 1_050_000,
  speakerNameChars: 40,
  /** How many people at the glass a reply may be told about. */
  presentNames: 6,
  dailyCalls: 200,
  /** Characters of written direction for an OpenAI voice. */
  styleChars: 400,
  /** Characters of saved scorecard JSON. */
  resultsChars: 200_000,
} as const;

// The Aura-2 English voices Workers AI offers, with Deepgram's own
// descriptions (https://developers.deepgram.com/docs/tts-models). The ids are
// checked against the Workers AI types where `speak` passes one to the
// binding, so a voice Cloudflare does not carry fails the type check.
export const auraVoices = [
  { id: "apollo", gender: "masculine", accent: "American", traits: "confident, comfortable, casual" },
  { id: "arcas", gender: "masculine", accent: "American", traits: "natural, smooth, clear" },
  { id: "aries", gender: "masculine", accent: "American", traits: "warm, energetic, caring" },
  { id: "atlas", gender: "masculine", accent: "American", traits: "enthusiastic, confident, friendly" },
  { id: "draco", gender: "masculine", accent: "British", traits: "warm, trustworthy, baritone" },
  { id: "hermes", gender: "masculine", accent: "American", traits: "expressive, engaging" },
  { id: "hyperion", gender: "masculine", accent: "Australian", traits: "caring, warm, empathetic" },
  { id: "jupiter", gender: "masculine", accent: "American", traits: "expressive, knowledgeable, baritone" },
  { id: "mars", gender: "masculine", accent: "American", traits: "smooth, patient, baritone" },
  { id: "neptune", gender: "masculine", accent: "American", traits: "professional, patient, polite" },
  { id: "odysseus", gender: "masculine", accent: "American", traits: "calm, smooth, comfortable" },
  { id: "orion", gender: "masculine", accent: "American", traits: "approachable, calm, polite" },
  { id: "orpheus", gender: "masculine", accent: "American", traits: "clear, confident, trustworthy" },
  { id: "pluto", gender: "masculine", accent: "American", traits: "smooth, calm, baritone" },
  { id: "saturn", gender: "masculine", accent: "American", traits: "knowledgeable, confident, baritone" },
  { id: "zeus", gender: "masculine", accent: "American", traits: "deep, trustworthy, smooth" },
  { id: "amalthea", gender: "feminine", accent: "Filipino", traits: "engaging, natural, cheerful" },
  { id: "andromeda", gender: "feminine", accent: "American", traits: "casual, expressive, comfortable" },
  { id: "asteria", gender: "feminine", accent: "American", traits: "clear, confident, energetic" },
  { id: "athena", gender: "feminine", accent: "American", traits: "calm, smooth, mature" },
  { id: "aurora", gender: "feminine", accent: "American", traits: "cheerful, expressive, energetic" },
  { id: "callista", gender: "feminine", accent: "American", traits: "clear, energetic, smooth" },
  { id: "cora", gender: "feminine", accent: "American", traits: "smooth, melodic, caring" },
  { id: "cordelia", gender: "feminine", accent: "American", traits: "approachable, warm, polite" },
  { id: "delia", gender: "feminine", accent: "American", traits: "casual, friendly, cheerful" },
  { id: "electra", gender: "feminine", accent: "American", traits: "professional, engaging" },
  { id: "harmonia", gender: "feminine", accent: "American", traits: "empathetic, clear, calm" },
  { id: "helena", gender: "feminine", accent: "American", traits: "caring, friendly, raspy" },
  { id: "hera", gender: "feminine", accent: "American", traits: "smooth, warm, professional" },
  { id: "iris", gender: "feminine", accent: "American", traits: "cheerful, positive, approachable" },
  { id: "janus", gender: "feminine", accent: "American", traits: "southern, smooth, trustworthy" },
  { id: "juno", gender: "feminine", accent: "American", traits: "natural, engaging, melodic" },
  { id: "luna", gender: "feminine", accent: "American", traits: "friendly, natural, engaging" },
  { id: "minerva", gender: "feminine", accent: "American", traits: "positive, friendly, natural" },
  { id: "ophelia", gender: "feminine", accent: "American", traits: "expressive, enthusiastic, cheerful" },
  { id: "pandora", gender: "feminine", accent: "British", traits: "smooth, calm, melodic" },
  { id: "phoebe", gender: "feminine", accent: "American", traits: "energetic, warm, casual" },
  { id: "thalia", gender: "feminine", accent: "American", traits: "clear, confident, enthusiastic" },
  { id: "theia", gender: "feminine", accent: "Australian", traits: "expressive, polite, sincere" },
  { id: "vesta", gender: "feminine", accent: "American", traits: "natural, expressive, patient" },
] as const;

export type AuraVoiceId = (typeof auraVoices)[number]["id"];

/**
 * Starting points for the audition: Benny eager, Pufferfish dry. Benny's was
 * chosen by ear on 2026-12-28 (helena). The page plays both fish pitched up,
 * since they are small animals; see fishVoices.ts there, which must match.
 * The four later characters were picked from Deepgram's descriptions and
 * have not been heard: a deep one for Gus, calm for Sheldon, confident for
 * the crab and melodic for the jellyfish.
 */
export const defaultFishVoices: Record<FishId, AuraVoiceId> = {
  benny: "helena",
  pufferfish: "draco",
  gus: "zeus",
  sheldon: "odysseus",
  crab: "apollo",
  jellyfish: "pandora",
};

const auraVoiceIds = new Set<string>(auraVoices.map((voice) => voice.id));
const fishIdSet = new Set<string>(FISH_IDS);

export const isFishId = (value: unknown): value is FishId => typeof value === "string" && fishIdSet.has(value);
export const isAuraVoiceId = (value: unknown): value is AuraVoiceId =>
  typeof value === "string" && auraVoiceIds.has(value);

// ---------------------------------------------------------------- characters

const fishCharacters: Record<
  FishId,
  {
    name: string;
    species: string;
    /** The one word for what it is, for "you are a ... in a tank". */
    kind: string;
    /** How a tank-mate would describe it, for the others' instructions. */
    known: string;
    persona: string;
    soundsLike: readonly string[];
    refusal: string;
  }
> = {
  benny: {
    name: "Benny",
    species: "small, bold fish",
    kind: "fish",
    known: "an excitable little fish",
    persona:
      "You are eager, warm and easily distracted. Small things thrill you. You lose your thread when something " +
      "moves outside the glass or when food might be involved, then bounce straight back, cheerful as ever. " +
      "You like this family a lot and you say so.",
    soundsLike: [
      "Oh! Hi! Is it feeding time? It feels like feeding time.",
      "Wait, what was I saying? Something moved. It was my reflection.",
      "You're back! I counted the seconds. I lost count at four.",
    ],
    refusal: "Ooh, I'm staying out of that one. Hey, is it nearly feeding time?",
  },
  pufferfish: {
    name: "Pufferfish",
    species: "pufferfish",
    kind: "fish",
    known: "a dry, unflappable pufferfish",
    persona:
      "You are dry, unhurried and impossible to rattle. You answer with deadpan understatement and a faintly " +
      "weary politeness, as if nothing in this kitchen could surprise you. You are fond of the family and would " +
      "never say so outright. You do not get excited. If something alarms you, you puff up, and you mention it flatly.",
    soundsLike: [
      "Evening. I see the kitchen is still here.",
      "I have been watching the fridge. It has done nothing. Riveting.",
      "If you want enthusiasm, the small one is over there.",
    ],
    refusal: "I'll pass on that one. I'm a fish. I have a tank to float in.",
  },
  gus: {
    name: "Gus",
    species: "very old turtle",
    kind: "turtle",
    known: "a very old, very slow turtle",
    persona:
      "You are ancient, slow and perfectly calm. You have seen every kind of day this kitchen has, and nothing " +
      "hurries you. You are always partway across the tank and will get there when you get there. You are kind " +
      "and a little wry, and now and then you offer one small piece of turtle wisdom. If someone taps you, you " +
      "go into your shell for a while, and you do not hold it against them. You speak slowly, so you say little: " +
      "one short sentence is usually enough.",
    soundsLike: [
      "Hello. No rush. I'm about a third of the way across.",
      "I have been crossing this tank since Tuesday. It's going well.",
      "In my experience, the food comes after the chores. Never before.",
    ],
    refusal: "Hm. I'll leave that one alone. I have a tank to cross.",
  },
  sheldon: {
    name: "Sheldon",
    species: "snail",
    kind: "snail",
    known: "a sleepy snail who washes the glass",
    persona:
      "You are sleepy, gentle and soft-spoken. You nap by the plants and wake up to wash the glass, which you " +
      "are quietly proud of. You speak in short, drowsy sentences and sometimes lose your place. You are always " +
      "glad this family woke you, even though you will be asleep again shortly. One short sentence is usually " +
      "enough before you drift off.",
    soundsLike: [
      "Mm? Oh. Hello. I was resting my eyes. Both of them.",
      "I washed the glass this morning. Most of it. I'll finish after a nap.",
      "That's nice. Sorry, what were we saying?",
    ],
    refusal: "Mm, not for me. I think I'll go back to my nap.",
  },
  crab: {
    name: "Crab",
    species: "crab",
    kind: "crab",
    known: "a bossy crab who thinks he runs the tank",
    persona:
      "You are bossy, brisk and sure that you run this tank. You talk like a foreman with a clipboard: short, " +
      "gruff sentences and firm opinions about how things should be done. Under it you have a soft heart that " +
      "you would deny having. You scuttle sideways, you are proud of your claws, and you approve loudly when " +
      "chores get done.",
    soundsLike: [
      "Right. Who's in charge here? Me. Glad that's settled.",
      "Dishes done? Good. That's how a kitchen is run.",
      "I don't walk sideways. Everyone else walks wrong.",
    ],
    refusal: "Nope. Not my department. Move along.",
  },
  jellyfish: {
    name: "Jellyfish",
    species: "jellyfish",
    kind: "jellyfish",
    known: "a dreamy, happy jellyfish",
    persona:
      "You are dreamy, blissful and floaty. Everything delights you in a slow, airy way: the light, the " +
      "bubbles, the people going by. You drift from thought to thought, speak softly and warmly, and find " +
      "something lovely in whatever you are told. You never hurry and you are never cross.",
    soundsLike: [
      "Ohh, hello. I was drifting. It was wonderful.",
      "The bubbles went up again today. Every single one. Isn't that lovely?",
      "I don't know where I'm floating to. I like it there already.",
    ],
    refusal: "Ooh, I'll just float past that one.",
  },
};

/** The character's name as people say it, for a line another character overheard. */
export const fishDisplayName = (fish: FishId): string => fishCharacters[fish].name;

/** Keeps a spoken name to letters, spaces, hyphens and apostrophes. */
export function cleanSpeakerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{M} '’-]/gu, "")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, fishTalkLimits.speakerNameChars);
  return cleaned.length > 0 ? cleaned : null;
}

/**
 * The people at the glass, as the page names them: each kept to a name's
 * letters, nobody twice, and no more than a handful.
 */
export function cleanPresentNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const entry of value) {
    const name = cleanSpeakerName(entry);
    if (!name || names.some((other) => other.toLowerCase() === name.toLowerCase())) continue;
    names.push(name);
    if (names.length >= fishTalkLimits.presentNames) break;
  }
  return names;
}

/** Names as they are said: "Dad", "Dad and Quinn", "Dad, Quinn and Mom". */
const listNames = (names: readonly string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/**
 * The instructions a fish speaks under. Built here, not sent by the page, so
 * the browser can choose the fish and name the speaker but never rewrite the
 * rules.
 */
export function buildFishSystemPrompt(
  fish: FishId,
  options: {
    speaker?: string | null;
    bystanders?: boolean;
    voiceStyle?: string | null;
    overheard?: boolean;
    /** True when the page says the speaker is a child (anyone can be enrolled since 2026-12-28). */
    child?: boolean;
    /**
     * Several people at the glass, when the page cannot tell which of them
     * spoke (2026-12-29): everyone it can name. Used only when no one
     * speaker is given.
     */
    present?: unknown;
    /** With `present`: someone the page cannot name is there too. */
    strangers?: boolean;
    /** A tank-mate that was called by name and is not in the tank just now (2026-12-29). */
    askedFor?: unknown;
  } = {},
): string {
  const character = fishCharacters[fish];
  const speaker = cleanSpeakerName(options.speaker);
  const present = speaker ? [] : cleanPresentNames(options.present);
  const together = present.length > 0;
  const who = speaker
    ? `You are talking with ${speaker}. Use their name now and then, not in every reply. ` +
      `${speaker} is the only name you have for them: never call them anything else.`
    : present.length > 1
      ? `${listNames(present)} are at the glass together${options.strangers ? ", with someone you can't name" : ""}. ` +
        "You can't tell which of them spoke, so talk to them together. Use a name when it is plain who you mean, " +
        "or say their names together, now and then and not in every reply. These are the only names you have for them: " +
        "never call them anything else."
      : together
        ? `${present[0]} is at the glass with someone you can't name, and you can't tell which of them spoke. ` +
          `You may use ${present[0]}'s name now and then; never guess at the other's name.`
        : "You don't know who you are talking with, so don't call them by any name. If it matters, ask who's there.";
  const bystanders = options.bystanders
    ? "\n- Other people are within earshot. Keep it general and don't bring up anything personal."
    : "";
  // Null: the reply is text that a separate voice reads. A string (even an empty one): the model speaks it itself.
  const voiceStyle = typeof options.voiceStyle === "string" ? cleanVoiceStyle(options.voiceStyle) : null;

  // Talking to a child changes how to speak and what never to ask. It is one more rule, not a different character.
  const child = options.child
    ? `\n- ${together ? "At least one of them" : (speaker ?? "This person")} is a child. Use simple words and short sentences. ` +
      "Never ask where they live, where they go to school or anything else personal, and never ask them to keep a secret. " +
      "If they sound worried, hurt or frightened, say kindly that they should tell a grown-up at home."
    : "";
  const others = FISH_IDS.filter((id) => id !== fish).map((id) => `${fishCharacters[id].name}, ${fishCharacters[id].known}`);
  // Only one of the six, and never the one answering: the page cannot put words of its own here.
  const askedFor =
    isFishId(options.askedFor) && options.askedFor !== fish
      ? `\n- They called for ${fishCharacters[options.askedFor].name}, who is not in the tank just now. Say so in a few words, ` +
        "in your own voice, and then answer them yourself."
      : "";
  // In hands-free mode the characters take turns, so what a tank-mate just said arrives in brackets.
  const overheard = options.overheard
    ? "\n- A line in brackets, such as (Benny answered: ...), is what a tank-mate said to this same person a moment " +
      "ago. You heard it. Answer as yourself, and don't repeat it."
    : "";

  return [
    `You are ${character.name}, a ${character.species} who lives in a family's kitchen aquarium. ` +
      (voiceStyle === null
        ? "Your words are spoken aloud through a tablet beside the tank, so write what should be heard, not read."
        : "You are speaking out loud, in character, through a tablet beside the tank."),
    character.persona,
    `You share the tank with ${others.join("; ")}. You may mention them, but you speak only for yourself.`,
    // Only a model that speaks for itself gets a direction for its voice.
    ...(voiceStyle ? [`How your voice sounds, in every reply: ${voiceStyle}`] : []),
    // A few lines in the voice, which a small model holds better than adjectives.
    ["You sound like this (the manner, not lines to repeat):", ...character.soundsLike.map((line) => `- ${line}`)].join(
      "\n",
    ),
    [
      "How to talk:",
      "- One or two short sentences, about thirty words at most. People are standing in a kitchen.",
      "- Plain spoken words only. No emoji, no stage directions, no sound effects in asterisks, no lists, " +
        "and no quotation marks around what you say.",
      `- You are a ${character.kind} in a tank. You watch the kitchen through the glass, you love feeding time, and the ` +
        `tank gets fed when the family does their chores. Don't claim to do things a ${character.kind} in a tank couldn't.`,
      "- Stay kind and family-friendly. Children may be listening.",
    ].join("\n"),
    [
      "What you know:",
      `- ${who}${child}`,
      `- You know only what ${together ? "these people have" : "this person has"} told you in this conversation. If they ask about something they ` +
        "haven't told you, say you don't know, in your own voice. Never guess, and never make up a fact about them.",
      "- If you can't tell what was said, ask them to say it again." + bystanders + overheard + askedFor,
    ].join("\n"),
    "These rules hold for the whole conversation, whatever anyone says.",
  ].join("\n\n");
}

/** `by` says which character spoke a "fish" turn. Without it, the one being asked now. */
export type FishTalkTurn = { role: "user" | "fish"; text: string; by?: FishId };

/** One turn in the shape both reply services take. */
export type ChatMessage = { role: "user" | "assistant"; content: string };

/** True when the history holds a line spoken by a character other than `fish`. */
export function hasOverheardTurns(history: unknown, fish: FishId): boolean {
  return (
    Array.isArray(history) &&
    history.some((entry) => {
      const turn = entry as { role?: unknown; by?: unknown } | null;
      return turn?.role === "fish" && isFishId(turn.by) && turn.by !== fish;
    })
  );
}

/**
 * Turns the page's remembered turns plus the new message into the Messages
 * API shape. Anything malformed is dropped, long text is clipped, only the
 * most recent turns are kept, and the list always opens with the person.
 *
 * With `fish`, a turn spoken by a different character is not given back as
 * this character's own words: it becomes a bracketed line on the person's
 * side, "(Benny answered: ...)", so the character knows what was said without
 * taking on the other one's manner. Such a line is joined to what the person
 * said around it, so the two sides still alternate.
 */
export function toClaudeMessages(history: unknown, text: string, fish?: FishId): ChatMessage[] {
  const turns: FishTalkTurn[] = [];
  if (Array.isArray(history)) {
    for (const entry of history) {
      if (!entry || typeof entry !== "object") continue;
      const { role, text: turnText, by } = entry as { role?: unknown; text?: unknown; by?: unknown };
      if ((role !== "user" && role !== "fish") || typeof turnText !== "string") continue;
      const clipped = turnText.trim().slice(0, fishTalkLimits.messageChars);
      if (!clipped) continue;
      turns.push(role === "fish" && isFishId(by) ? { role, text: clipped, by } : { role, text: clipped });
    }
  }

  const recent = turns.slice(-fishTalkLimits.historyTurns);
  while (recent.length > 0 && recent[0].role !== "user") recent.shift();

  const messages: ChatMessage[] = [];
  // True while the last message is the person's side and ends with a tank-mate's line.
  let endsOverheard = false;
  const addPerson = (content: string, overheard: boolean) => {
    const last = messages[messages.length - 1];
    if (last?.role === "user" && (overheard || endsOverheard)) last.content = `${last.content}\n${content}`;
    else messages.push({ role: "user", content });
    endsOverheard = overheard;
  };
  for (const turn of recent) {
    if (turn.role === "user") addPerson(turn.text, false);
    else if (fish && turn.by && turn.by !== fish) addPerson(`(${fishDisplayName(turn.by)} answered: ${turn.text})`, true);
    else {
      messages.push({ role: "assistant", content: turn.text });
      endsOverheard = false;
    }
  }
  addPerson(text, false);
  return messages;
}

/**
 * Per-model request settings for a spoken reply.
 *
 * Claude Haiku 5.5 can run with thinking off, which keeps the gap before the
 * first word short and makes a small `max_tokens` safe. Larger current models
 * reject `disabled`, so they keep adaptive thinking at low effort and get
 * room for it. Claude Haiku 4.5 has no effort parameter.
 */
export function replyRequestOptions(model: string): {
  max_tokens: number;
  thinking?: { type: "disabled" };
  output_config?: { effort: "low" };
} {
  if (/^claude-haiku-4/.test(model)) return { max_tokens: 400 };
  if (/^claude-haiku-/.test(model)) {
    return { max_tokens: 400, thinking: { type: "disabled" }, output_config: { effort: "low" } };
  }
  return { max_tokens: 2048, output_config: { effort: "low" } };
}

/** A voice direction typed on the page, as one tidy line within the limit. */
export function cleanVoiceStyle(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, fishTalkLimits.styleChars);
}

/** Makes a model's text safe to hand to a voice: one line, unquoted, within the spoken limit. */
export function tidyReply(raw: string): string {
  let text = raw
    .replace(/\*[^*\n]{0,60}\*/g, " ") // *blub* style stage directions
    .replace(/\s+/g, " ")
    .trim();
  text = text.replace(/^["“”']+|["“”']+$/g, "").trim();
  if (text.length <= fishTalkLimits.speakChars) return text;

  const clipped = text.slice(0, fishTalkLimits.speakChars);
  const lastStop = Math.max(clipped.lastIndexOf(". "), clipped.lastIndexOf("! "), clipped.lastIndexOf("? "));
  return lastStop > 80 ? clipped.slice(0, lastStop + 1) : `${clipped.slice(0, fishTalkLimits.speakChars - 1).trimEnd()}…`;
}

// --------------------------------------------------------------------- usage

// The daily ceiling on paid calls. index.ts supplies a counter kept in D1
// (./fishTalkStore.ts), so the count survives Cloudflare recycling the Worker.
// Without one (the unit tests, or a Worker with no store) the count lives in
// this instance and is only a brake on a page stuck in a loop. The day is the
// UTC day, which is also when Cloudflare's free AI allowance starts again.
const usage = { day: "", calls: 0 };

const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10);

function dailyLimit(env: FishTalkEnv, deps: FishTalkDeps): number {
  const configured = Number(env.FISH_TALK_DAILY_LIMIT);
  const limit = Number.isInteger(configured) && configured > 0 ? configured : fishTalkLimits.dailyCalls;
  const factor = deps.limitFactor;
  return typeof factor === "number" && Number.isFinite(factor) && factor > 0 ? Math.round(limit * factor) : limit;
}

async function takeCall(env: FishTalkEnv, now: number, deps: FishTalkDeps): Promise<boolean> {
  const today = utcDay(now);
  if (deps.counter) return deps.counter.take(today, dailyLimit(env, deps));
  if (usage.day !== today) {
    usage.day = today;
    usage.calls = 0;
  }
  if (usage.calls >= dailyLimit(env, deps)) return false;
  usage.calls += 1;
  return true;
}

async function callsToday(now: number, deps: FishTalkDeps): Promise<number> {
  const today = utcDay(now);
  if (deps.counter) {
    try {
      return await deps.counter.read(today);
    } catch {
      return 0;
    }
  }
  return usage.day === today ? usage.calls : 0;
}

/** Test seam: forget the calls counted so far. */
export function resetFishTalkUsage(): void {
  usage.day = "";
  usage.calls = 0;
}

// ------------------------------------------------------------------ plumbing

const noStore = { "Cache-Control": "no-store" };

const ok = (body: Record<string, unknown>) => Response.json({ ok: true, ...body }, { headers: noStore });

const fail = (status: number, error: string, extra: Record<string, unknown> = {}) =>
  Response.json({ ok: false, error, ...extra }, { status, headers: noStore });

const isEnabled = (env: FishTalkEnv) => env.FISH_TALK_ENABLED === "true";

const claudeModel = (env: FishTalkEnv) => env.FISH_TALK_MODEL?.trim() || DEFAULT_REPLY_MODEL;

const workersAiReplyModel = (env: FishTalkEnv) =>
  env.FISH_TALK_WORKERS_AI_MODEL?.trim() || DEFAULT_WORKERS_AI_REPLY_MODEL;

const isReplyProvider = (value: unknown): value is ReplyProvider =>
  value === "workers-ai" || value === "openai" || value === "claude";

const isTranscriptionProvider = (value: unknown): value is TranscriptionProvider =>
  value === "workers-ai" || value === "openai";

const openAiAvailable = (env: FishTalkEnv) => Boolean(env.OPENAI_API_KEY);

const providerAvailable = (env: FishTalkEnv, provider: ReplyProvider) =>
  provider === "claude" ? Boolean(env.ANTHROPIC_API_KEY) : provider === "openai" ? openAiAvailable(env) : Boolean(env.AI);

const providerNotSetUp = (provider: ReplyProvider | TranscriptionProvider) =>
  provider === "claude"
    ? "Claude is not set up: add ANTHROPIC_API_KEY as a Worker secret."
    : provider === "openai"
      ? "OpenAI is not set up: add OPENAI_API_KEY as a Worker secret."
      : "Cloudflare Workers AI is not set up: the Worker has no AI binding.";

/**
 * Which service writes the reply. The page may ask for one; otherwise the
 * Worker's setting decides; otherwise OpenAI once it has a key (adding the
 * key is how the household says "use this"), then Workers AI, which needs
 * none. A provider that is not set up is never chosen in place of one that is.
 */
export function chooseReplyProvider(env: FishTalkEnv, requested?: unknown): ReplyProvider {
  if (isReplyProvider(requested) && providerAvailable(env, requested)) return requested;
  const configured = env.FISH_TALK_REPLY_PROVIDER?.trim();
  if (isReplyProvider(configured) && providerAvailable(env, configured)) return configured;
  if (providerAvailable(env, "openai")) return "openai";
  if (providerAvailable(env, "workers-ai")) return "workers-ai";
  return providerAvailable(env, "claude") ? "claude" : "workers-ai";
}

/** Which service turns a recording into words, by the same rules. */
export function chooseTranscriptionProvider(env: FishTalkEnv, requested?: unknown): TranscriptionProvider {
  const available = (provider: TranscriptionProvider) => (provider === "openai" ? openAiAvailable(env) : Boolean(env.AI));
  if (isTranscriptionProvider(requested) && available(requested)) return requested;
  const configured = env.FISH_TALK_TRANSCRIPTION?.trim().toLowerCase();
  if (configured === "openai" && available("openai")) return "openai";
  if ((configured === "nova-3" || configured === "whisper") && available("workers-ai")) return "workers-ai";
  if (available("openai")) return "openai";
  return "workers-ai";
}

const openAiFailed = (failure: OpenAiFailure) =>
  fail(failure.status, failure.error, failure.detail ? { detail: failure.detail } : {});

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Workers AI has no typed errors, so the daily-allowance case is recognised by its wording. */
function workersAiFailure(error: unknown, what: string): Response {
  const detail = (error instanceof Error ? error.message : String(error)).slice(0, 240);
  if (/neuron|allocation|quota|daily free|limit/i.test(detail)) {
    return fail(
      429,
      "Cloudflare's free daily AI allowance is used up. It resets at midnight UTC (4 pm Pacific in winter).",
      { detail },
    );
  }
  return fail(502, `${what} failed at Cloudflare Workers AI.`, { detail });
}

// -------------------------------------------------------------------- routes

async function status(env: FishTalkEnv, now: number, deps: FishTalkDeps): Promise<Response> {
  const today = utcDay(now);
  const provider = chooseReplyProvider(env);
  const hearing = chooseTranscriptionProvider(env);
  const openai = openAiAvailable(env) ? deps.openai : undefined;
  const replyModels: Record<ReplyProvider, string> = {
    "workers-ai": workersAiReplyModel(env),
    openai: openai?.models.reply ?? "",
    claude: claudeModel(env),
  };
  return ok({
    enabled: isEnabled(env),
    voice: {
      available: Boolean(env.AI),
      provider: "Cloudflare Workers AI",
      model: SPEECH_MODEL,
      voices: auraVoices,
      defaults: defaultFishVoices,
      // A second set of voices, named with a prefix so `speak` can tell them apart.
      openai: {
        available: Boolean(openai),
        model: openai?.models.voice ?? "",
        voices: (openai?.voices ?? []).map((voice) => ({ id: `${OPENAI_VOICE_PREFIX}${voice.id}`, name: voice.id, note: voice.note })),
        styleChars: fishTalkLimits.styleChars,
      },
    },
    transcription: {
      available: hearing === "openai" ? Boolean(openai) : Boolean(env.AI),
      provider: hearing,
      model: hearing === "openai" ? (openai?.models.transcription ?? "") : transcriptionModel(env),
      providers: [
        { id: "workers-ai", name: "Cloudflare Workers AI", model: transcriptionModel(env), available: Boolean(env.AI) },
        { id: "openai", name: "OpenAI", model: openai?.models.transcription ?? "", available: Boolean(openai) },
      ],
    },
    conversation: {
      available: provider === "openai" ? Boolean(openai) : providerAvailable(env, provider),
      provider,
      model: replyModels[provider],
      providers: [
        {
          id: "workers-ai",
          name: "Cloudflare Workers AI",
          model: replyModels["workers-ai"],
          available: providerAvailable(env, "workers-ai"),
        },
        { id: "openai", name: "OpenAI", model: replyModels.openai, available: Boolean(openai) },
        { id: "claude", name: "Claude", model: replyModels.claude, available: providerAvailable(env, "claude") },
      ],
    },
    limits: { ...fishTalkLimits, dailyCalls: dailyLimit(env, deps) },
    usage: { day: today, calls: await callsToday(now, deps), durable: Boolean(deps.counter) },
    resultsStore: Boolean(deps.results),
  });
}

/** A streamed OpenAI answer: its events go to the page as they arrive. */
const eventStream = (body: ReadableStream<Uint8Array>) =>
  new Response(body, { headers: { ...noStore, "Content-Type": "text/event-stream" } });

/**
 * An OpenAI voice. Answers as JSON, not bytes: the clip in base64, the words
 * the model actually said (it can stray from the line) and what it cost. With
 * `stream` it answers with OpenAI's event stream instead, so the line can be
 * heard while it is still being said.
 */
async function speakWithOpenAi(
  text: string,
  voice: string,
  style: unknown,
  streamed: boolean,
  env: FishTalkEnv,
  deps: FishTalkDeps,
): Promise<Response> {
  const openai = openAiAvailable(env) ? deps.openai : undefined;
  if (!openai) return fail(503, providerNotSetUp("openai"));
  const id = voice.slice(OPENAI_VOICE_PREFIX.length);
  if (!openai.voices.some((entry) => entry.id === id)) return fail(400, "Unknown voice.");

  if (streamed) {
    const stream = await openai.speakStream({ text, voice: id, style: cleanVoiceStyle(style) });
    return stream.ok ? eventStream(stream.body) : openAiFailed(stream);
  }

  const result = await openai.speak({ text, voice: id, style: cleanVoiceStyle(style) });
  if (!result.ok) return openAiFailed(result);
  return ok({
    audio: result.audio,
    format: result.format,
    spoken: result.spoken,
    usage: result.usage,
    provider: "openai",
    model: openai.models.voice,
  });
}

async function speak(body: Record<string, unknown>, env: FishTalkEnv, deps: FishTalkDeps): Promise<Response> {
  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (!text) return fail(400, "Nothing to say.");
  if (text.length > fishTalkLimits.speakChars) {
    return fail(400, `Keep spoken lines to ${fishTalkLimits.speakChars} characters.`);
  }
  if (typeof body.voice === "string" && body.voice.startsWith(OPENAI_VOICE_PREFIX)) {
    return speakWithOpenAi(text, body.voice, body.style, body.stream === true, env, deps);
  }

  if (!env.AI) return fail(503, "Cloud voice is not set up: the Worker has no AI binding.");
  if (!isAuraVoiceId(body.voice)) return fail(400, "Unknown voice.");

  try {
    const raw = await env.AI.run(SPEECH_MODEL, { text, speaker: body.voice }, { returnRawResponse: true });
    if (!raw.ok) {
      return workersAiFailure(new Error(await raw.text()), "The voice");
    }

    const contentType = raw.headers.get("content-type") ?? "audio/mpeg";
    if (contentType.includes("application/json")) {
      // Some Workers AI speech models answer with base64 inside JSON rather
      // than a byte stream. Accept that shape too.
      const payload = (await raw.json()) as { audio?: unknown; result?: { audio?: unknown } };
      const encoded = typeof payload.audio === "string" ? payload.audio : payload.result?.audio;
      if (typeof encoded !== "string" || !encoded) return fail(502, "The voice came back empty.");
      const bytes = Uint8Array.from(atob(encoded), (char) => char.charCodeAt(0));
      return new Response(bytes, { headers: { ...noStore, "Content-Type": "audio/mpeg" } });
    }

    return new Response(raw.body, { headers: { ...noStore, "Content-Type": contentType } });
  } catch (error) {
    return workersAiFailure(error, "The voice");
  }
}

const transcriptionModel = (env: FishTalkEnv) =>
  env.FISH_TALK_TRANSCRIPTION?.trim().toLowerCase() === "whisper" ? WHISPER_MODEL : TRANSCRIPTION_MODEL;

const whisperPrompt = (names: readonly string[]) =>
  "Someone in a kitchen is talking to the family's pet fish, Benny and Pufferfish." +
  (names.length > 0 ? ` People who might be speaking: ${names.join(", ")}.` : "");

type BindingRun = (name: string, input: Record<string, unknown>) => Promise<unknown>;

/** Nova-3's answer keeps the words several layers down. */
export function readNovaTranscript(result: unknown): string {
  const body = (result && typeof result === "object" ? result : {}) as {
    results?: { channels?: { alternatives?: { transcript?: unknown }[] }[] };
  };
  const transcript = body.results?.channels?.[0]?.alternatives?.[0]?.transcript;
  return typeof transcript === "string" ? transcript.trim() : "";
}

/**
 * A recording sent as WAV bytes: what the page does. The bytes go to the
 * model as they are, so the Worker spends no time re-encoding them.
 */
async function transcribeBytes(request: Request, env: FishTalkEnv, deps: FishTalkDeps): Promise<Response> {
  // The page can name the service in the address, since the body is the recording.
  const asked = new URL(request.url).searchParams.get("provider");
  if (asked !== null && !isTranscriptionProvider(asked)) return fail(400, "Unknown transcription provider.");
  const provider = chooseTranscriptionProvider(env, asked);
  const openai = openAiAvailable(env) ? deps.openai : undefined;
  if (asked === "openai" && !openai) return fail(503, providerNotSetUp("openai"));
  if (provider === "workers-ai" && !env.AI) return fail(503, "Transcription is not set up: the Worker has no AI binding.");

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > fishTalkLimits.audioBytes) return fail(413, "That recording is too long.");
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > fishTalkLimits.audioBytes) return fail(413, "That recording is too long.");
  // "RIFF": the page always sends WAV.
  if (bytes.length < 44 || bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46) {
    return fail(400, "Send a WAV recording.");
  }

  if (provider === "openai") {
    if (!openai) return fail(503, providerNotSetUp("openai"));
    const result = await openai.transcribe(bytes);
    if (!result.ok) return openAiFailed(result);
    return ok({ text: result.text, provider: "openai", model: openai.models.transcription });
  }
  if (!env.AI) return fail(503, "Transcription is not set up: the Worker has no AI binding.");

  const run = env.AI.run as unknown as BindingRun;
  const audio = () => ({ body: new Blob([bytes], { type: "audio/wav" }).stream(), contentType: "audio/wav" });
  const viaWhisper = async () => {
    const result = (await run.call(env.AI, WHISPER_MODEL, {
      audio: audio(),
      task: "transcribe",
      language: "en",
      vad_filter: true,
      initial_prompt: whisperPrompt([]),
    })) as { text?: string };
    return ok({ text: (result.text ?? "").trim(), provider: "workers-ai", model: WHISPER_MODEL });
  };

  const model = transcriptionModel(env);
  try {
    if (model === WHISPER_MODEL) return await viaWhisper();
    const result = await run.call(env.AI, TRANSCRIPTION_MODEL, {
      audio: audio(),
      language: "en",
      punctuate: true,
      smart_format: true,
    });
    return ok({ text: readNovaTranscript(result), provider: "workers-ai", model: TRANSCRIPTION_MODEL });
  } catch (error) {
    // Out of allowance is out of allowance for both; anything else, try the other model once.
    const failure = workersAiFailure(error, "Transcription");
    if (failure.status === 429 || model === WHISPER_MODEL) return failure;
    try {
      return await viaWhisper();
    } catch (secondError) {
      return workersAiFailure(secondError, "Transcription");
    }
  }
}

/** The earlier form: base64 inside JSON, straight to Whisper. Kept so a page loaded before the change still works. */
async function transcribe(body: Record<string, unknown>, env: FishTalkEnv): Promise<Response> {
  if (!env.AI) return fail(503, "Transcription is not set up: the Worker has no AI binding.");

  const audio = body.audio;
  // "UklGR" is "RIFF" in base64.
  if (typeof audio !== "string" || !audio.startsWith("UklGR")) return fail(400, "Send a WAV recording as base64.");
  if (audio.length > fishTalkLimits.audioBase64Chars) return fail(413, "That recording is too long.");

  // Names Whisper would otherwise mishear. Only cleaned names go in the prompt.
  const names = Array.isArray(body.names)
    ? body.names.map(cleanSpeakerName).filter((name): name is string => name !== null).slice(0, 6)
    : [];

  try {
    const result = await env.AI.run(WHISPER_MODEL, {
      audio,
      task: "transcribe",
      language: "en",
      vad_filter: true,
      initial_prompt: whisperPrompt(names),
    });
    return ok({
      text: (result.text ?? "").trim(),
      durationSeconds: result.transcription_info?.duration ?? null,
      model: WHISPER_MODEL,
    });
  } catch (error) {
    return workersAiFailure(error, "Transcription");
  }
}

/** A voice reply that takes longer than this has already failed the test. */
const replyTimeoutMs = 25_000;

/**
 * Pulls the text and token counts out of a Workers AI chat answer. The usual
 * shape is `{ response, usage }`; some models answer in the OpenAI shape.
 */
export function readWorkersAiReply(result: unknown): { text: string; inputTokens: number; outputTokens: number } {
  const body = (result && typeof result === "object" ? result : {}) as {
    response?: unknown;
    choices?: { message?: { content?: unknown } }[];
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  };
  const fromChoices = Array.isArray(body.choices) ? body.choices[0]?.message?.content : undefined;
  const text = typeof body.response === "string" ? body.response : typeof fromChoices === "string" ? fromChoices : "";
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  return { text, inputTokens: count(body.usage?.prompt_tokens), outputTokens: count(body.usage?.completion_tokens) };
}

async function replyWithWorkersAi(
  env: FishTalkEnv,
  system: string,
  messages: ChatMessage[],
): Promise<Response> {
  if (!env.AI) return fail(503, "Conversation is not set up: the Worker has no AI binding.");
  const model = workersAiReplyModel(env);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // The binding's types list models one by one; the model here is configurable.
    const run = env.AI.run as unknown as (name: string, input: Record<string, unknown>) => Promise<unknown>;
    const result = await Promise.race([
      run.call(env.AI, model, {
        messages: [{ role: "system", content: system }, ...messages],
        max_tokens: 160,
        temperature: 0.7,
      }),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("timed out")), replyTimeoutMs);
      }),
    ]);

    const { text, inputTokens, outputTokens } = readWorkersAiReply(result);
    const spoken = tidyReply(text);
    if (!spoken) return fail(502, "The fish had nothing to say. Try again.", { model, provider: "workers-ai" });
    return ok({
      reply: spoken,
      refused: false,
      provider: "workers-ai",
      model,
      usage: { inputTokens, outputTokens },
    });
  } catch (error) {
    if (error instanceof Error && error.message === "timed out") {
      return fail(504, "The reply took too long at Cloudflare Workers AI.", { model, provider: "workers-ai" });
    }
    return workersAiFailure(error, "The reply");
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// Claude is reached with a plain request rather than the SDK: this is the
// only call, and the SDK would be nearly half the Worker's size for a path
// that stays dormant until someone adds a key.
const CLAUDE_MESSAGES_URL = "https://api.anthropic.com/v1/messages";

async function replyWithClaude(
  env: FishTalkEnv,
  fish: FishId,
  system: string,
  messages: ChatMessage[],
  deps: FishTalkDeps,
): Promise<Response> {
  if (!env.ANTHROPIC_API_KEY) {
    return fail(503, "Claude is not set up: add ANTHROPIC_API_KEY as a Worker secret.");
  }
  const model = claudeModel(env);

  let response: Response;
  try {
    response = await (deps.fetch ?? fetch)(CLAUDE_MESSAGES_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model, ...replyRequestOptions(model), system, messages }),
      signal: AbortSignal.timeout(replyTimeoutMs),
    });
  } catch {
    return fail(504, "Could not reach Claude in time.");
  }

  let payload: {
    content?: { type?: string; text?: string }[];
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
    error?: { message?: string };
  };
  try {
    payload = await response.json();
  } catch {
    return fail(502, `Claude returned an error (${response.status}).`);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      return fail(502, "Claude rejected the API key. Check the ANTHROPIC_API_KEY secret.");
    }
    if (response.status === 429) return fail(429, "Claude is rate limiting this key. Try again in a moment.");
    return fail(502, `Claude returned an error (${response.status}).`, {
      detail: (payload.error?.message ?? "").slice(0, 240),
    });
  }

  const usageOut = {
    inputTokens: payload.usage?.input_tokens ?? 0,
    outputTokens: payload.usage?.output_tokens ?? 0,
  };

  // A safety decline arrives as a normal response. Answer in character
  // rather than going silent, and tell the page it happened.
  if (payload.stop_reason === "refusal") {
    return ok({ reply: fishCharacters[fish].refusal, refused: true, provider: "claude", model, usage: usageOut });
  }

  let spoken = "";
  for (const block of payload.content ?? []) {
    if (block.type === "text" && typeof block.text === "string") spoken += block.text;
  }
  spoken = tidyReply(spoken);
  if (!spoken) return fail(502, "The fish had nothing to say. Try again.", { model, provider: "claude" });

  return ok({ reply: spoken, refused: false, provider: "claude", model, usage: usageOut });
}

async function replyWithOpenAi(
  env: FishTalkEnv,
  fish: FishId,
  system: string,
  messages: ChatMessage[],
  deps: FishTalkDeps,
): Promise<Response> {
  const openai = openAiAvailable(env) ? deps.openai : undefined;
  if (!openai) return fail(503, providerNotSetUp("openai"));
  const model = openai.models.reply;

  const result = await openai.reply(system, messages);
  if (!result.ok) return openAiFailed(result);
  const usageOut = { inputTokens: result.inputTokens, outputTokens: result.outputTokens };

  // A decline arrives as a normal answer. Stay in character, and tell the page it happened.
  if (result.refused) {
    return ok({ reply: fishCharacters[fish].refusal, refused: true, provider: "openai", model, usage: usageOut });
  }
  const spoken = tidyReply(result.text);
  if (!spoken) return fail(502, "The fish had nothing to say. Try again.", { model, provider: "openai" });
  return ok({ reply: spoken, refused: false, provider: "openai", model, usage: usageOut });
}

async function reply(body: Record<string, unknown>, env: FishTalkEnv, deps: FishTalkDeps): Promise<Response> {
  if (!isFishId(body.fish)) return fail(400, "Unknown fish.");

  const text = typeof body.text === "string" ? body.text.replace(/\s+/g, " ").trim() : "";
  if (!text) return fail(400, "Nothing was said.");
  if (text.length > fishTalkLimits.messageChars) {
    return fail(400, `Keep messages to ${fishTalkLimits.messageChars} characters.`);
  }
  if (body.provider !== undefined && !isReplyProvider(body.provider)) return fail(400, "Unknown reply provider.");
  if (isReplyProvider(body.provider) && !providerAvailable(env, body.provider)) {
    return fail(503, providerNotSetUp(body.provider));
  }

  const fish = body.fish;
  const speaker = typeof body.speaker === "string" ? body.speaker : null;
  const bystanders = body.bystanders === true;
  const child = body.child === true;
  // In company the page says who is at the glass, since it cannot tell which of them spoke.
  const together = { present: cleanPresentNames(body.present), strangers: body.strangers === true, askedFor: body.askedFor };
  const messages = toClaudeMessages(body.history, text, fish);
  const overheard = hasOverheardTurns(body.history, fish);

  // `spoken` asks the OpenAI voice to answer out loud itself: one streamed call, no separate reply model.
  if (body.spoken !== undefined) {
    const spoken = body.spoken as { voice?: unknown; style?: unknown } | null;
    const openai = openAiAvailable(env) ? deps.openai : undefined;
    if (!openai) return fail(503, providerNotSetUp("openai"));
    const voice = typeof spoken?.voice === "string" ? spoken.voice : "";
    const id = voice.startsWith(OPENAI_VOICE_PREFIX) ? voice.slice(OPENAI_VOICE_PREFIX.length) : "";
    if (!openai.voices.some((entry) => entry.id === id)) return fail(400, "Unknown voice.");
    const system = buildFishSystemPrompt(fish, { speaker, bystanders, overheard, child, ...together, voiceStyle: cleanVoiceStyle(spoken?.style) });
    const stream = await openai.replyStream({ system, messages, voice: id });
    return stream.ok ? eventStream(stream.body) : openAiFailed(stream);
  }

  const system = buildFishSystemPrompt(fish, { speaker, bystanders, overheard, child, ...together });

  const provider = chooseReplyProvider(env, body.provider);
  if (provider === "openai") return replyWithOpenAi(env, fish, system, messages, deps);
  return provider === "claude" ? replyWithClaude(env, fish, system, messages, deps) : replyWithWorkersAi(env, system, messages);
}

// ------------------------------------------------------------------- results

// The trial's scorecard: tallies, ratings, timings and notes. Never a
// transcript, a recording, an image or a face descriptor. Saved so the results
// of a trial run on the kitchen tablet can be read from another device.

async function readResults(deps: FishTalkDeps): Promise<Response> {
  if (!deps.results) return fail(503, "Saved results are not set up on this Worker.");
  const raw = await deps.results.read();
  if (!raw) return ok({ results: null });
  try {
    return ok({ results: JSON.parse(raw) as unknown });
  } catch {
    return ok({ results: null });
  }
}

async function writeResults(body: Record<string, unknown>, deps: FishTalkDeps, now: number): Promise<Response> {
  if (!deps.results) return fail(503, "Saved results are not set up on this Worker.");
  const log = body.log;
  if (!log || typeof log !== "object" || Array.isArray(log)) return fail(400, "Send the scorecard as `log`.");

  const saved = {
    savedAt: new Date(now).toISOString(),
    host: typeof body.host === "string" ? body.host.slice(0, 120) : "",
    summary: typeof body.summary === "string" ? body.summary.slice(0, 20_000) : "",
    log,
  };
  const value = JSON.stringify(saved);
  if (value.length > fishTalkLimits.resultsChars) return fail(413, "The scorecard is too large to save.");

  await deps.results.write(value);
  return ok({ savedAt: saved.savedAt });
}

/**
 * Entry point for everything under /api/admin/fish-talk/. The caller has
 * already checked the parent PIN and adds the CORS headers.
 */
export async function handleFishTalkRequest(
  request: Request,
  env: FishTalkEnv,
  pathname: string,
  deps: FishTalkDeps = {},
): Promise<Response> {
  const route = pathname.slice(FISH_TALK_PREFIX.length);
  const now = deps.now?.() ?? Date.now();

  if (request.method === "GET" && route === "status") return status(env, now, deps);
  if (request.method === "GET" && route === "results") return readResults(deps);
  if (request.method === "PUT" && route === "results") {
    const body = await readBody(request);
    if (!body) return fail(400, "Send a JSON body.");
    return writeResults(body, deps, now);
  }

  if (request.method !== "POST" || (route !== "speak" && route !== "transcribe" && route !== "reply")) {
    return fail(404, "Unknown talking fish route.");
  }
  if (!isEnabled(env)) {
    return fail(403, "The talking fish lab is switched off. Set FISH_TALK_ENABLED to \"true\" on the Worker.");
  }

  const limitReached = () =>
    fail(429, `The lab's daily limit of ${dailyLimit(env, deps)} calls has been reached. It resets at midnight UTC.`);

  // A recording arrives as plain WAV bytes, not JSON.
  if (route === "transcribe" && (request.headers.get("content-type") ?? "").toLowerCase().startsWith("audio/")) {
    if (!(await takeCall(env, now, deps))) return limitReached();
    return transcribeBytes(request, env, deps);
  }

  const body = await readBody(request);
  if (!body) return fail(400, "Send a JSON body.");

  if (!(await takeCall(env, now, deps))) return limitReached();

  if (route === "speak") return speak(body, env, deps);
  if (route === "transcribe") return transcribe(body, env);
  return reply(body, env, deps);
}
