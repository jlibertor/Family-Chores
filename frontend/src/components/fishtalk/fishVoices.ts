// Talking fish lab, bet 1: can both adults tell the fish apart by ear?
//
// The fish, their audition lines, the starting voice settings and the
// bookkeeping for a blind listening round. Pure: no DOM, no audio.
// (docs/handoff/open/talking_fish_test_plan.md)

export const fishIds = ['benny', 'pufferfish'] as const
export type FishId = (typeof fishIds)[number]

export const fishNames: Record<FishId, string> = {
  benny: 'Benny',
  pufferfish: 'Pufferfish',
}

export const otherFish = (fish: FishId): FishId => (fish === 'benny' ? 'pufferfish' : 'benny')

/** Both fish say this one, so the only difference is the voice. */
export const auditionLine = 'Judy, did you hear that? I think someone just opened the fish food.'

/**
 * Ten lines each, in character, for the "does it get annoying after ten
 * replies" run. Kept short: the cloud voice is billed by the character.
 */
export const sampleLines: Record<FishId, readonly string[]> = {
  benny: [
    "Oh! Hi! Is it feeding time? It feels like feeding time.",
    "Somebody did the dishes! I saw it! Best day ever.",
    "Wait, what was I saying? Something moved. It was my reflection.",
    "Good morning! Or evening. The light is on, so it's one of those.",
    "I swam a whole lap just now. Did you see? I can do it again.",
    "Is that a snack? For me? No? Okay. Still love you.",
    "The pufferfish says I talk too much. I disagree, and here's why. Ooh, bubbles!",
    "You're back! I counted the seconds. I lost count at four.",
    "Chores make the food happen. I don't know how. I don't ask.",
    "Come closer, I have a secret. I forgot it. Come back later.",
  ],
  pufferfish: [
    "Evening. I see the kitchen is still here.",
    "Someone took out the trash. I noticed. I notice everything.",
    "Benny is doing laps again. I have decided not to have an opinion.",
    "I am not puffed up. This is how I look when the dishwasher starts.",
    "Feeding time. No rush. I have nowhere else to be.",
    "You again. Good. I had grown used to you.",
    "I have been watching the fridge. It has done nothing. Riveting.",
    "If you want enthusiasm, the small one is over there.",
    "The floor was swept. Remarkable. The tank approves, quietly.",
    "I'll be here. Floating. As is tradition.",
  ],
}

/** `cloud` is the Cloudflare voice; `openai` needs an OpenAI key on the Worker. */
export type VoiceEngine = 'tablet' | 'cloud' | 'openai'

export const voiceEngines: readonly VoiceEngine[] = ['tablet', 'cloud', 'openai']

export const engineNames: Record<VoiceEngine, string> = {
  tablet: 'Tablet voice',
  cloud: 'Cloudflare voice',
  openai: 'OpenAI voice',
}

/** Settings for the tablet's own speech synthesis. */
export type TabletVoiceSettings = {
  /** `SpeechSynthesisVoice.voiceURI`, or null for the tablet's default voice. */
  voiceURI: string | null
  rate: number
  pitch: number
  volume: number
}

/** Settings for the cloud voice. Speed and pitch move together, like a tape. */
export type CloudVoiceSettings = {
  voice: string
  rate: number
  volume: number
}

/**
 * Settings for an OpenAI voice. Unlike the others it takes a written
 * direction ("high and squeaky, like a cartoon sidekick"), which is most of
 * what makes it a character. Speed and pitch still move together afterwards.
 */
export type OpenAiVoiceSettings = {
  /** As the Worker lists it: "openai:" then the voice's name. */
  voice: string
  style: string
  rate: number
  volume: number
}

export type FishVoiceSettings = {
  /** The engine kept for this fish, used by the conversation test. */
  engine: VoiceEngine
  tablet: TabletVoiceSettings
  cloud: CloudVoiceSettings
  openai: OpenAiVoiceSettings
}

export type VoiceSettings = Record<FishId, FishVoiceSettings>

/**
 * Starting points to tune by ear. Both fish are pitched well above a natural
 * voice, because they are small animals and should sound it (Jeremy,
 * 2026-12-28). Benny's cloud voice was picked by ear the same day: "helena"
 * at 1.32, which lifts the pitch by about five semitones.
 *
 * The cloud slider moves speed and pitch together, so a high Pufferfish is
 * also a quicker one; what keeps the two apart there is the voice itself
 * (helena is light and raspy, draco a baritone). The tablet voice sets pitch
 * and speed separately, so Pufferfish stays slow there.
 *
 * The cloud voice names must match defaultFishVoices in the Worker.
 */
/** The Worker's limit on a voice direction. */
export const styleLimit = 400

export const openAiVoicePrefix = 'openai:'

/**
 * Starting directions for the OpenAI voices, written from what the first
 * trial asked for ("must be more cartoonish") and from Jeremy's own Benny
 * recording: most of an octave above a speaking voice, with wide swings.
 */
export const defaultVoiceStyles: Record<FishId, string> = {
  benny:
    'A tiny, excitable cartoon fish. High, bright and squeaky, quick and bouncy, bursting with delight. ' +
    "Big swings in pitch, like a kids' cartoon sidekick who has just seen food.",
  pufferfish:
    'A small, grumpy cartoon pufferfish. High but nasal and flat, slow and deadpan, dry and unimpressed, ' +
    'like a very small butler who has seen everything. Never excited.',
}

export const defaultVoiceSettings: VoiceSettings = {
  benny: {
    engine: 'cloud',
    tablet: { voiceURI: null, rate: 1.15, pitch: 1.6, volume: 1 },
    cloud: { voice: 'helena', rate: 1.32, volume: 1 },
    // The direction does the acting, so only a small lift is added afterwards.
    openai: { voice: 'openai:coral', style: defaultVoiceStyles.benny, rate: 1.1, volume: 1 },
  },
  pufferfish: {
    engine: 'cloud',
    tablet: { voiceURI: null, rate: 0.88, pitch: 1.3, volume: 1 },
    cloud: { voice: 'draco', rate: 1.32, volume: 1 },
    openai: { voice: 'openai:ash', style: defaultVoiceStyles.pufferfish, rate: 1.06, volume: 1 },
  },
}

/**
 * The first time a device sees that OpenAI is set up, the fish that were on
 * the Cloudflare voice move to their OpenAI voice: adding the key is how the
 * household asks for it, and the Cloudflare voice is what uses up the free
 * daily allowance. A fish someone put on the tablet's own voice is left alone.
 */
export function adoptOpenAiVoices(settings: VoiceSettings): VoiceSettings {
  const result = { ...settings }
  for (const fish of fishIds) {
    if (settings[fish].engine === 'cloud') result[fish] = { ...settings[fish], engine: 'openai' }
  }
  return result
}

/** The voice a cloud engine should be asked for, and how it should sound. */
export function cloudVoiceRequest(settings: FishVoiceSettings, engine: VoiceEngine): { voice: string; style: string; rate: number; volume: number } {
  return engine === 'openai'
    ? settings.openai
    : { voice: settings.cloud.voice, style: '', rate: settings.cloud.rate, volume: settings.cloud.volume }
}

/** "OpenAI voice (coral)", for the notes beside a reply. */
export function describeVoice(settings: FishVoiceSettings): string {
  if (settings.engine === 'tablet') return engineNames.tablet
  const voice = settings.engine === 'openai' ? settings.openai.voice.slice(openAiVoicePrefix.length) : settings.cloud.voice
  return `${engineNames[settings.engine]} (${voice})`
}

export const rateRange = { min: 0.7, max: 1.4, step: 0.02 } as const
export const pitchRange = { min: 0.3, max: 2, step: 0.05 } as const

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

const finiteOr = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)

/** Rebuilds saved settings, falling back field by field so an old or damaged save cannot break the lab. */
export function sanitizeVoiceSettings(saved: unknown): VoiceSettings {
  const source = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {}
  const result = {} as VoiceSettings
  for (const fish of fishIds) {
    const fallback = defaultVoiceSettings[fish]
    const entry = (source[fish] && typeof source[fish] === 'object' ? source[fish] : {}) as Record<string, unknown>
    const tablet = (entry.tablet && typeof entry.tablet === 'object' ? entry.tablet : {}) as Record<string, unknown>
    const cloud = (entry.cloud && typeof entry.cloud === 'object' ? entry.cloud : {}) as Record<string, unknown>
    const openai = (entry.openai && typeof entry.openai === 'object' ? entry.openai : {}) as Record<string, unknown>
    result[fish] = {
      engine: voiceEngines.includes(entry.engine as VoiceEngine) ? (entry.engine as VoiceEngine) : fallback.engine,
      tablet: {
        voiceURI: typeof tablet.voiceURI === 'string' ? tablet.voiceURI : null,
        rate: clamp(finiteOr(tablet.rate, fallback.tablet.rate), rateRange.min, rateRange.max),
        pitch: clamp(finiteOr(tablet.pitch, fallback.tablet.pitch), pitchRange.min, pitchRange.max),
        volume: clamp(finiteOr(tablet.volume, 1), 0, 1),
      },
      cloud: {
        voice: typeof cloud.voice === 'string' && cloud.voice ? cloud.voice : fallback.cloud.voice,
        rate: clamp(finiteOr(cloud.rate, fallback.cloud.rate), rateRange.min, rateRange.max),
        volume: clamp(finiteOr(cloud.volume, 1), 0, 1),
      },
      openai: {
        voice:
          typeof openai.voice === 'string' && openai.voice.startsWith(openAiVoicePrefix) && openai.voice.length > openAiVoicePrefix.length
            ? openai.voice
            : fallback.openai.voice,
        // An emptied box is kept empty: the Worker then uses a plain cartoon direction.
        style: typeof openai.style === 'string' ? openai.style.slice(0, styleLimit) : fallback.openai.style,
        rate: clamp(finiteOr(openai.rate, fallback.openai.rate), rateRange.min, rateRange.max),
        volume: clamp(finiteOr(openai.volume, 1), 0, 1),
      },
    }
  }
  return result
}

// ------------------------------------------------------------- blind round

/** Longest run of the same fish in a play order. */
export function longestRun(order: readonly FishId[]): number {
  let longest = 0
  let run = 0
  for (let index = 0; index < order.length; index += 1) {
    run = index > 0 && order[index] === order[index - 1] ? run + 1 : 1
    longest = Math.max(longest, run)
  }
  return longest
}

/**
 * A shuffled play order for a blind round: each fish the same number of
 * times (one extra for one of them when `plays` is odd) and never more than
 * three of the same in a row, so a listener cannot lean on a streak and a
 * lucky guesser cannot pass by always answering the same fish.
 */
export function blindOrder(plays: number, random: () => number = Math.random): FishId[] {
  const count = Math.max(0, Math.floor(plays))
  const half = Math.floor(count / 2)
  const bag: FishId[] = [
    ...Array.from({ length: half }, () => 'benny' as const),
    ...Array.from({ length: half }, () => 'pufferfish' as const),
  ]
  if (count % 2 === 1) bag.push(random() < 0.5 ? 'benny' : 'pufferfish')

  let order = bag
  for (let attempt = 0; attempt < 40; attempt += 1) {
    order = [...bag]
    for (let index = order.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1))
      ;[order[index], order[swap]] = [order[swap], order[index]]
    }
    if (longestRun(order) <= 3) break
  }
  return order
}

export type BlindTally = {
  plays: number
  correct: number
  byFish: Record<FishId, { plays: number; correct: number }>
}

export const emptyBlindTally = (): BlindTally => ({
  plays: 0,
  correct: 0,
  byFish: { benny: { plays: 0, correct: 0 }, pufferfish: { plays: 0, correct: 0 } },
})

/** Adds one blind play: which fish really spoke, and which the listener named. */
export function recordBlindPlay(tally: BlindTally, actual: FishId, guess: FishId): BlindTally {
  const hit = actual === guess ? 1 : 0
  return {
    plays: tally.plays + 1,
    correct: tally.correct + hit,
    byFish: {
      ...tally.byFish,
      [actual]: { plays: tally.byFish[actual].plays + 1, correct: tally.byFish[actual].correct + hit },
    },
  }
}

// ----------------------------------------------------------------- ratings

export const ratingScales = ['clarity', 'naturalness', 'personality'] as const
export type RatingScale = (typeof ratingScales)[number]

export type VoiceRating = Record<RatingScale, number | null> & {
  /** Did it get annoying after ten replies? */
  annoying: boolean | null
}

export const emptyVoiceRating = (): VoiceRating => ({
  clarity: null,
  naturalness: null,
  personality: null,
  annoying: null,
})
