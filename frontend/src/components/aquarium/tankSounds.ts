// The tank's sound library: one cue per moment, several takes per cue.
//
// Every clip under /sounds/fish/ is level-matched to -16 LUFS (true peak
// <= -1 dBFS) by scripts in docs/features/TANK_SOUND_SHOPPING_LIST.md, so the
// `volume` on each cue is a real mix decision, not a correction for a loud
// or quiet file. Takes are chosen at random but never repeat back-to-back,
// so a cue with four takes cycles through all of them before anything
// repeats twice in a row.
//
// Pure helpers (`pickTake`, `tankCue`, `tankCueSources`) are DOM-free so the
// registry can be unit-tested with `node --test`; the player at the bottom is
// the only part that touches `Audio`.

import { hungryLineCue, hungryLines, hungryTiers, talkerIds, talkerNames, type HungryLineCueId } from './hungryLines.ts'
import { guestHellos, helloCue, type HelloCueId } from './tankHellos.ts'
import { smallTalkCue, smallTalkKinds, smallTalkLines, type SmallTalkCueId } from './tankSmallTalk.ts'

export type TankCueId =
  | HungryLineCueId
  | HelloCueId
  | SmallTalkCueId
  | 'tank-bubble'
  | 'phone-buzz'
  | 'feed-splash'
  | 'feeder-shake'
  | 'fish-content-sigh'
  | 'fish-delight'
  | 'small-creature-happy'
  | 'hungry-complaint'
  | 'tank-grumble'
  | 'hook-armed-dun'
  | 'fish-caught-oops'
  | 'pearl-shimmer'
  | 'coin-clink'
  | 'boot-splodge'
  | 'conga-whistle'
  | 'mermaid-call'
  | 'sheldon-scrub'
  | 'sheldon-sparkle'
  | 'periscope-creak'
  | 'egg-arrives'
  | 'egg-crack'
  | 'hatch-debut'
  | 'rave-cheer'

export type TankCue = {
  id: TankCueId
  /** Short name for the sound board. */
  label: string
  /** When the tank plays it — shown on the sound board so a take can be judged in context. */
  when: string
  /** File names under /sounds/fish/. */
  files: readonly string[]
  /** Default playback volume (0..1) against the -16 LUFS masters. */
  volume: number
  /**
   * True for a cue whose clips are fetched when they are played, through one
   * shared player, and are left out of the first-touch warm-up. The spoken
   * lines are: there are dozens, and any one is heard a few times a day.
   */
  lazy?: boolean
}

function takes(base: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${base}-${index + 1}.mp3`)
}

/**
 * A hungry tank's spoken lines (hungryLines.ts): one cue for each character
 * and tier, one take for each line, so take N of a cue is line N.
 */
const hungryLineCues: TankCue[] = talkerIds.flatMap((talker) =>
  hungryTiers.map((tier) => ({
    id: hungryLineCue(talker, tier),
    label: `${talkerNames[talker]}: ${tier === 'hungry' ? 'hungry' : 'very hungry'}`,
    when: tier === 'hungry' ? 'Hungry tank, in the window set in Parent setup' : 'Very hungry or starving tank, in the same window',
    files: takes(hungryLineCue(talker, tier), hungryLines[talker][tier].length),
    volume: 0.42,
    lazy: true,
  })),
)

/** The talking tank's recorded hello for someone it does not recognise (tankHellos.ts): a cue for each character. */
const helloCues: TankCue[] = talkerIds.map((talker) => ({
  id: helloCue(talker),
  label: `${talkerNames[talker]}: hello`,
  when: 'Talking tank: a guest it does not recognise lingers',
  files: takes(helloCue(talker), guestHellos[talker].length),
  volume: 0.42,
  lazy: true,
}))

/**
 * The talking tank's recorded answers to small talk (tankSmallTalk.ts): a cue
 * for each character and kind, one take for each line.
 */
const smallTalkCues: TankCue[] = talkerIds.flatMap((talker) =>
  smallTalkKinds.map((kind) => ({
    id: smallTalkCue(talker, kind),
    label: `${talkerNames[talker]}: small talk (${kind})`,
    when: 'Talking tank: someone says only a hello, how are you, thanks, goodbye or the like',
    files: takes(smallTalkCue(talker, kind), smallTalkLines[talker][kind].length),
    // For the sound board only. The talking tank plays these through its own
    // voice player (`takeTankCue`), which matches them to the live voice.
    volume: 0.62,
    lazy: true,
  })),
)

export const tankCues: readonly TankCue[] = [
  { id: 'tank-bubble', label: 'Tank bubbles', when: 'Ambient, every few minutes', files: takes('aquarium-tank-bubble', 4), volume: 0.11 },
  { id: 'phone-buzz', label: 'Phone buzz', when: 'A text from Benny arrives', files: ['cell-phone-buzzing.mp3'], volume: 0.34 },
  { id: 'feed-splash', label: 'Feeding splash', when: 'A chore feeds the fish', files: takes('fish-feeding', 4), volume: 0.3 },
  { id: 'feeder-shake', label: 'Food shaker', when: 'Each tap of the celebration feeder', files: takes('feeder-shake', 4), volume: 0.34 },
  { id: 'fish-content-sigh', label: 'Content sigh', when: 'A few seconds after a feed', files: [...takes('fish-content-sigh', 4), 'fish-happy-now-1.mp3'], volume: 0.3 },
  { id: 'fish-delight', label: 'Happy hum', when: 'Happy tank, every minute or so', files: takes('fish-delight', 4), volume: 0.34 },
  { id: 'small-creature-happy', label: 'Little cheer', when: 'Happy tank (alternate), pearl, conga', files: takes('small-creature-happy', 4), volume: 0.4 },
  { id: 'hungry-complaint', label: 'Hungry complaint', when: 'Peckish or hungry tank', files: takes('hungry-fish', 4), volume: 0.28 },
  { id: 'tank-grumble', label: 'Grumble', when: 'Hungry, very hungry or starving tank', files: takes('tank-grumble', 4), volume: 0.31 },
  { id: 'hook-armed-dun', label: 'Hook: dun-dunnn', when: 'A baited hook that could take a fish', files: takes('hook-armed-dun', 4), volume: 0.38 },
  { id: 'fish-caught-oops', label: 'Hook: fish caught', when: 'The hook lifts a fish out', files: takes('fish-caught-oops', 4), volume: 0.45 },
  { id: 'pearl-shimmer', label: 'Disco pearl', when: 'Tank surprise: pearl', files: takes('pearl-shimmer', 4), volume: 0.42 },
  { id: 'coin-clink', label: 'Gold coin', when: 'Tank surprise: doubloon', files: takes('coin-clink', 4), volume: 0.5 },
  { id: 'boot-splodge', label: 'Old boot', when: 'Tank surprise: boot', files: takes('boot-splodge', 4), volume: 0.4 },
  { id: 'conga-whistle', label: 'Conga whistle', when: 'The conga line forms', files: takes('conga-whistle', 1), volume: 0.4 },
  { id: 'mermaid-call', label: 'Mermaid call', when: 'The mermaid drifts in', files: takes('mermaid-call', 4), volume: 0.32 },
  { id: 'sheldon-scrub', label: 'Sheldon scrubs', when: 'Sheldon starts on a smudge; a kid taps one', files: takes('sheldon-scrub', 2), volume: 0.26 },
  { id: 'sheldon-sparkle', label: 'Sheldon: clean glass', when: 'Sheldon finishes the glass', files: takes('sheldon-sparkle', 1), volume: 0.38 },
  { id: 'periscope-creak', label: 'Sub surfaces', when: 'The submarine grinds up out of the sand', files: takes('periscope-creak', 4), volume: 0.3 },
  { id: 'egg-arrives', label: 'Egg arrives', when: 'A new egg settles on the sand', files: takes('egg-arrives', 4), volume: 0.36 },
  { id: 'egg-crack', label: 'Egg cracks', when: 'Hatch ceremony: the shell splits', files: takes('egg-crack', 4), volume: 0.45 },
  { id: 'hatch-debut', label: 'Newborn peep', when: 'Hatch ceremony: the newborn rises', files: takes('hatch-debut', 4), volume: 0.5 },
  { id: 'rave-cheer', label: 'Rave cheer', when: 'The disco ball lights up', files: takes('rave-cheer', 4), volume: 0.45 },
  ...hungryLineCues,
  ...helloCues,
  ...smallTalkCues,
]

const cuesById = new Map<TankCueId, TankCue>(tankCues.map((cue) => [cue.id, cue]))

export function tankCue(id: TankCueId): TankCue {
  const cue = cuesById.get(id)
  if (!cue) throw new Error(`Unknown tank cue: ${id}`)
  return cue
}

export function tankCueSources(cue: TankCue): string[] {
  return cue.files.map((file) => `/sounds/fish/${file}`)
}

export function allTankSources(): string[] {
  return tankCues.flatMap(tankCueSources)
}

/** The clips warmed up on the first touch: everything except the lazy cues. */
export function eagerTankSources(): string[] {
  return tankCues.filter((cue) => !cue.lazy).flatMap(tankCueSources)
}

/**
 * Choose the next take: uniform over the takes, except that the take played
 * last time is skipped whenever there is more than one. `random` is injected
 * so tests can pin it.
 */
export function pickTake(count: number, previous: number | null, random: () => number = Math.random): number {
  if (count <= 1) return 0
  if (previous === null || previous < 0 || previous >= count) {
    return Math.min(count - 1, Math.floor(random() * count))
  }
  // Draw from the other count-1 takes, then map past the previous index.
  const draw = Math.min(count - 2, Math.floor(random() * (count - 1)))
  return draw >= previous ? draw + 1 : draw
}

// ---- Player ---------------------------------------------------------------

const audioCache = new Map<string, HTMLAudioElement>()
const lastTakeByCue = new Map<TankCueId, number>()
let unlocked = false
let unlockInFlight = false
/** The one player every lazy cue uses. Started once from a touch, so it may play by itself later. */
let sharedAudio: HTMLAudioElement | null = null
/** Whether the shared player has been started from a touch. Until it has, some browsers will not let it play by itself. */
let sharedPrimed = false

/** A twentieth of a second of silence as a WAV, for starting the shared player from a touch. */
function silentClipUrl(): string {
  const samples = 400
  const bytes = new DataView(new ArrayBuffer(44 + samples * 2))
  const text = (offset: number, value: string) => [...value].forEach((char, index) => bytes.setUint8(offset + index, char.charCodeAt(0)))
  text(0, 'RIFF')
  bytes.setUint32(4, 36 + samples * 2, true)
  text(8, 'WAVEfmt ')
  bytes.setUint32(16, 16, true)
  bytes.setUint16(20, 1, true)
  bytes.setUint16(22, 1, true)
  bytes.setUint32(24, 8000, true)
  bytes.setUint32(28, 16000, true)
  bytes.setUint16(32, 2, true)
  bytes.setUint16(34, 16, true)
  text(36, 'data')
  bytes.setUint32(40, samples * 2, true)
  return URL.createObjectURL(new Blob([bytes.buffer], { type: 'audio/wav' }))
}

function getAudio(source: string) {
  let audio = audioCache.get(source)
  if (!audio) {
    audio = new Audio(source)
    audio.preload = 'auto'
    audioCache.set(source, audio)
  }
  return audio
}

/**
 * Browsers block audio until the page has been touched once. On the first
 * pointer event every clip gets a silent play/pause so later, untouched
 * moments (a hook at 3 pm, a grumble at bedtime) can still make a sound.
 */
/**
 * Starts the shared player from a touch, with silence, so a spoken line can
 * start unprompted later. Tried on every touch until it has worked once: a
 * line that was asked for before the first touch must not leave the player
 * locked for good.
 */
function primeSharedAudio() {
  if (sharedPrimed) return
  try {
    if (!sharedAudio) sharedAudio = new Audio()
    const shared = sharedAudio
    // A line is playing through it right now, so it is plainly allowed to.
    if (!shared.paused && !shared.ended && shared.currentTime > 0) {
      sharedPrimed = true
      return
    }
    shared.src = silentClipUrl()
    shared.volume = 0
    void shared
      .play()
      .then(() => {
        sharedPrimed = true
      })
      .catch(() => {
        // Stays locked until a later touch; a spoken line is then simply not heard.
      })
  } catch {
    // No Blob URLs here: the spoken lines stay silent, the rest of the tank is unaffected.
  }
}

export function unlockTankAudio() {
  if (typeof Audio === 'undefined') return
  primeSharedAudio()
  if (unlocked || unlockInFlight) return
  unlockInFlight = true
  const sources = eagerTankSources()
  let unlockedCount = 0
  let settledCount = 0

  for (const source of sources) {
    const audio = getAudio(source)
    const originalMuted = audio.muted
    const originalVolume = audio.volume
    audio.muted = true
    audio.volume = 0
    void audio
      .play()
      .then(() => {
        unlockedCount += 1
        audio.pause()
        audio.currentTime = 0
        audio.muted = originalMuted
        audio.volume = originalVolume
      })
      .catch(() => {
        audio.muted = originalMuted
        audio.volume = originalVolume
      })
      .finally(() => {
        settledCount += 1
        if (settledCount !== sources.length) return
        unlocked = unlockedCount > 0
        unlockInFlight = false
      })
  }
}

export type PlayTankCueOptions = {
  /** Absolute volume (0..1); replaces the cue's default. */
  volume?: number
  /** Multiplier on the cue's default volume; ignored when `volume` is set. */
  scale?: number
}

/**
 * Picks the next take of a cue without playing it: which one (0-based) and
 * where its file is. For a caller that plays the file itself. The talking
 * tank does, through its voice player, because that is the one way of making
 * sound it knows is working: it is what the open microphone runs on, and it
 * can tell whether the line really started.
 */
export function takeTankCue(id: TankCueId, random: () => number = Math.random): { take: number; source: string } {
  const sources = tankCueSources(tankCue(id))
  const take = pickTake(sources.length, lastTakeByCue.get(id) ?? null, random)
  lastTakeByCue.set(id, take)
  return { take, source: sources[take] }
}

/** Cuts off the spoken line now playing, if there is one. */
export function stopLazyCue() {
  try {
    sharedAudio?.pause()
  } catch {
    // Nothing was playing.
  }
}

/**
 * Play one take of a cue. Never throws; a blocked or missing file is silent.
 * Returns which take was asked for (0-based), or null where there is no audio.
 * It cannot tell whether the sound was really made.
 */
export function playTankCue(id: TankCueId, options: PlayTankCueOptions = {}): number | null {
  if (typeof Audio === 'undefined') return null
  const cue = tankCue(id)
  const { take, source } = takeTankCue(id)
  const requested = options.volume ?? cue.volume * (options.scale ?? 1)
  const volume = Math.min(1, Math.max(0, requested))

  try {
    let audio: HTMLAudioElement
    if (cue.lazy) {
      // Fetched now, into the one player that was started from a touch.
      if (!sharedAudio) sharedAudio = new Audio()
      audio = sharedAudio
      audio.pause()
      audio.src = source
    } else {
      audio = getAudio(source)
      audio.pause()
      audio.currentTime = 0
    }
    audio.volume = volume
    audio.muted = false
    void audio.play().catch(() => {
      // Autoplay may still be blocked before the first touch; stay silent.
    })
  } catch {
    // Audio is garnish. Never let it take the tank down with it.
  }
  return take
}
