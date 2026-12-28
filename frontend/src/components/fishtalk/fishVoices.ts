// Talking fish lab, bet 1: can both adults tell the fish apart by ear?
//
// The fish, their audition lines, the starting voice settings and the
// bookkeeping for a blind listening round. Pure: no DOM, no audio.
// (docs/handoff/open/talking_fish_test_plan.md)
//
// "Fish" is the lab's word for a talking character. There were two fish at
// first; Gus the turtle, Sheldon the snail, the crab and the jellyfish joined
// on 2026-12-28. The list must match FISH_IDS in the Worker.

export const fishIds = ['benny', 'pufferfish', 'gus', 'sheldon', 'crab', 'jellyfish'] as const
export type FishId = (typeof fishIds)[number]

export const fishNames: Record<FishId, string> = {
  benny: 'Benny',
  pufferfish: 'Pufferfish',
  gus: 'Gus',
  sheldon: 'Sheldon',
  crab: 'Crab',
  jellyfish: 'Jellyfish',
}

/** A few words on each character, for a label beside its name. */
export const fishKinds: Record<FishId, string> = {
  benny: 'the excitable little fish',
  pufferfish: 'dry and unimpressed',
  gus: 'the very slow turtle',
  sheldon: 'the sleepy snail',
  crab: 'bossy, in charge',
  jellyfish: 'dreamy and happy',
}

export const isFishId = (value: unknown): value is FishId => fishIds.includes(value as FishId)

/** The character after this one, going round the tank. */
export const nextFish = (fish: FishId | null): FishId => fishIds[(fish === null ? 0 : fishIds.indexOf(fish) + 1) % fishIds.length]

/** One fresh value for every character. */
export const forEachFish = <T,>(make: (fish: FishId) => T): Record<FishId, T> =>
  Object.fromEntries(fishIds.map((fish) => [fish, make(fish)])) as Record<FishId, T>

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
  gus: [
    "Hello. No rush. I'm about a third of the way across.",
    "I have been crossing this tank since Tuesday. It's going well.",
    "In my experience, the food comes after the chores. Never before.",
    "Someone tapped my shell. I went in. I have come out again. No hard feelings.",
    "Slow down. Whatever it is will still be there. I always am.",
    "I saw the floor get swept. It took less time than I take to turn around.",
    "Good morning. Or it was, when I started saying it.",
    "Benny has swum past me forty times. I admire the energy. From here.",
    "A turtle never forgets a kindness. Or a snack.",
    "I'll be over there by Thursday. Come and see me then.",
  ],
  sheldon: [
    "Mm? Oh. Hello. I was resting my eyes. Both of them.",
    "I washed the glass this morning. Most of it. I'll finish after a nap.",
    "That's nice. Sorry, what were we saying?",
    "Is it feeding time? Wake me if it is. Gently.",
    "I did one whole pane today. I'm very tired now.",
    "You look clearer than yesterday. That's my work, that is.",
    "I was having a lovely dream about a leaf.",
    "Somebody did the dishes. I heard it. In my sleep.",
    "Don't mind me. I'm just going to close my eyes for a second.",
    "Goodnight. Or good morning. One of those.",
  ],
  crab: [
    "Right. Who's in charge here? Me. Glad that's settled.",
    "Dishes done? Good. That's how a kitchen is run.",
    "I don't walk sideways. Everyone else walks wrong.",
    "You there. Yes, you. Take out the trash. Chop chop.",
    "I've inspected the gravel. It passes. Barely.",
    "Feeding time is at feeding time. Not before. I keep the schedule.",
    "See these claws? Management claws.",
    "The snail missed a spot. I have made a note.",
    "Good work on the floor. Don't let it go to your head.",
    "Meeting's over. Back to work, everyone.",
  ],
  jellyfish: [
    'Ohh, hello. I was drifting. It was wonderful.',
    "The bubbles went up again today. Every single one. Isn't that lovely?",
    "I don't know where I'm floating to. I like it there already.",
    'You did a chore. I felt the whole tank smile.',
    'The light came through the water just now. I nearly cried. Happily.',
    "Is it feeding time? Oh, how lovely. It's always lovely.",
    'I bumped into the glass. It was very smooth. Thank you, Sheldon.',
    "Hello, you. You're my favourite. Everyone is.",
    'I have no plans today. They are going beautifully.',
    'Drift by again soon. I will be here, or near here.',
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
  gus:
    'A tiny, ancient cartoon turtle. Low for his size, creaky and warm, very slow, with long calm pauses, ' +
    'like a very small grandfather who is never in a hurry.',
  sheldon:
    'A small, sleepy cartoon snail. Soft, high and drowsy, a little mumbly, trailing off at the ends, ' +
    'as if he has just woken up and may nod off again. Gentle, but at an easy pace, not dragging.',
  crab:
    'A small, bossy cartoon crab. Gruff, raspy and clipped, fast and loud for his size, ' +
    'like a tiny foreman barking orders, with a soft heart underneath.',
  jellyfish:
    'A small, dreamy cartoon jellyfish. Light, high, airy and sing-song, blissful, with happy little sighs, ' +
    'like someone floating on a cloud. Lilting and unhurried, but it keeps moving.',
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
  // The four later characters have not been tuned by ear. Gus is slow and low,
  // so he is the one voice that is not lifted: slow matters more for a turtle.
  gus: {
    engine: 'cloud',
    tablet: { voiceURI: null, rate: 0.78, pitch: 0.7, volume: 1 },
    cloud: { voice: 'zeus', rate: 0.96, volume: 1 },
    openai: { voice: 'openai:cedar', style: defaultVoiceStyles.gus, rate: 0.96, volume: 1 },
  },
  sheldon: {
    engine: 'cloud',
    tablet: { voiceURI: null, rate: 0.82, pitch: 1.3, volume: 1 },
    cloud: { voice: 'odysseus', rate: 1.14, volume: 1 },
    openai: { voice: 'openai:sage', style: defaultVoiceStyles.sheldon, rate: 1.02, volume: 1 },
  },
  crab: {
    engine: 'cloud',
    tablet: { voiceURI: null, rate: 1.2, pitch: 0.9, volume: 1 },
    cloud: { voice: 'apollo', rate: 1.24, volume: 1 },
    openai: { voice: 'openai:verse', style: defaultVoiceStyles.crab, rate: 1.08, volume: 1 },
  },
  jellyfish: {
    engine: 'cloud',
    tablet: { voiceURI: null, rate: 0.9, pitch: 1.7, volume: 1 },
    cloud: { voice: 'pandora', rate: 1.22, volume: 1 },
    openai: { voice: 'openai:shimmer', style: defaultVoiceStyles.jellyfish, rate: 1.06, volume: 1 },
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
    if (settings[fish]?.engine === 'cloud') result[fish] = { ...settings[fish], engine: 'openai' }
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
  // A character added since these settings were saved starts on the engine Benny was left on. Otherwise a
  // device that has already moved to the OpenAI voices would put the newcomers on the Cloudflare voice.
  const bennyEngine = (source.benny && typeof source.benny === 'object' ? (source.benny as Record<string, unknown>).engine : null) as VoiceEngine
  const inherited = voiceEngines.includes(bennyEngine) ? bennyEngine : null
  for (const fish of fishIds) {
    const known = Boolean(source[fish] && typeof source[fish] === 'object')
    const fallback = known || !inherited ? defaultVoiceSettings[fish] : { ...defaultVoiceSettings[fish], engine: inherited }
    const entry = (known ? source[fish] : {}) as Record<string, unknown>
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

/** Plays in a blind round: two of each character, and never fewer than ten. */
export const blindPlays = Math.max(10, fishIds.length * 2)

/**
 * A shuffled play order for a blind round: each fish the same number of
 * times (one extra for some of them, picked at random, when `plays` does not
 * divide evenly) and never more than three of the same in a row, so a
 * listener cannot lean on a streak and a lucky guesser cannot pass by always
 * answering the same fish.
 */
export function blindOrder(plays: number, random: () => number = Math.random, among: readonly FishId[] = fishIds): FishId[] {
  const count = Math.max(0, Math.floor(plays))
  const each = Math.floor(count / among.length)
  const bag: FishId[] = among.flatMap((fish) => Array.from({ length: each }, () => fish))
  // The plays left over go to different fish, chosen at random.
  const spare = [...among]
  while (bag.length < count && spare.length > 0) bag.push(spare.splice(Math.floor(random() * spare.length), 1)[0])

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
  byFish: forEachFish(() => ({ plays: 0, correct: 0 })),
})

/** Adds one blind play: which fish really spoke, and which the listener named. */
export function recordBlindPlay(tally: BlindTally, actual: FishId, guess: FishId): BlindTally {
  const hit = actual === guess ? 1 : 0
  // A tally saved when there were two fish has no entry for the later ones.
  const before = tally.byFish[actual] ?? { plays: 0, correct: 0 }
  return {
    plays: tally.plays + 1,
    correct: tally.correct + hit,
    byFish: { ...tally.byFish, [actual]: { plays: before.plays + 1, correct: before.correct + hit } },
  }
}

/** "Benny 2/2, Gus 1/2": how each character that was played fared in a blind round. */
export function describeBlindTally(tally: BlindTally): string {
  return fishIds
    .filter((fish) => (tally.byFish[fish]?.plays ?? 0) > 0)
    .map((fish) => `${fishNames[fish]} ${tally.byFish[fish].correct}/${tally.byFish[fish].plays}`)
    .join(', ')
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
