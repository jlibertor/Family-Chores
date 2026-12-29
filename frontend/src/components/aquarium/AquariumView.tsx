import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react'
import {
  CreatureArt,
  aquariumSpeciesIds,
  aquariumSpeciesLabels,
  isAquariumSpecies,
  type AquariumMood,
} from './CreatureArt'
import {
  fishHookActiveMs,
  getAutomaticFishHookCycle,
  getFishHookPosition,
  type AutomaticFishHookCycle,
  type ManualFishHookDrop,
} from './fishHook'
import {
  getTankReactionSpeed,
  getTankReactionTarget,
  registerTankTap,
  type TankInteraction,
} from './tankInteraction'
import {
  householdClock,
  hungryLineCaption,
  hungryLineCheckMs,
  hungryLineCue,
  hungryLineDue,
  hungryLineLogKey,
  hungryTier,
  nextHungryTalker,
  noteHungryLine,
  parseHungryLineLog,
  presentTalkers,
  readHungryLineSchedule,
  talkerSpeciesId,
  type HungryLineLog,
  type HungryLineSchedule,
  type TalkerId,
} from './hungryLines'
import { getTankMoodBehavior, hungryTankCries, moodHasVocal, moodVocalCue } from './tankMood'
import { alignDelayToTankSurpriseSlot, delayToNextTankSurpriseSlot, pickTankSurpriseDelay, pickTankSurpriseKind, tankSurpriseCopy, type TankSurpriseKind } from './tankSurprise'
import {
  createMermaidVisit,
  getMermaidEscortTarget,
  getMermaidPosition,
  getMermaidScheduleProfile,
  getMermaidSize,
  mermaidRetryMaxMs,
  mermaidRetryMinMs,
  registerMermaidWave,
  type MermaidVisit,
} from './mermaidVisitor'
import {
  getCongaFollowerTarget,
  getCongaLeaderTarget,
  getCongaScheduleProfile,
  congaRetryMaxMs,
  congaRetryMinMs,
  isCongaActive,
  pushCongaTrailSample,
  startCongaLine,
  type CongaLine,
  type CongaTrailSample,
} from './congaLine'
import {
  algaeFadeMs,
  createWindowWasherResident,
  getAlgaeCleanedStorageKey,
  getAlgaeDateKey,
  getAlgaeSmudges,
  getMinuteOfDay,
  getWindowWasherFinishNotice,
  getWindowWasherLineupTarget,
  getWindowWasherSize,
  getWindowWasherState,
  getWindowWasherWorkingNotice,
  isWindowWasherBusy,
  registerWindowWasherHelp,
  shouldCelebrateWindowWasherFinish,
  wakeWindowWasher,
  windowWasherCopy,
  windowWasherFinishWiggleMs,
  type AlgaeSmudge,
  type WindowWasherState,
  type WindowWasherVisit,
} from './windowWasher'
import {
  drawShrimpReaction,
  getShrimpBehaviorTarget,
  getShrimpCountForMood,
  getShrimpEntryPoint,
  getShrimpHoldMs,
  getShrimpMorphsForCount,
  getShrimpSize,
  getShrimpTravelMs,
  pickShrimpBehavior,
  shrimpArrivalDebounceMs,
  shrimpCopy,
  shrimpHomeSides,
  shrimpLeaveMs,
  shrimpMorphLabels,
  shrimpReactionDurationsMs,
  shrimpReactionKinds,
  shrimpTestVisitMs,
  type ShrimpBehavior,
  type ShrimpMorph,
  type ShrimpReactionKind,
} from './shrimpCrew'
import {
  createSubmarineVisit,
  diverAspect,
  diverHeightRatio,
  getDiverCameraPoint,
  getSubmarineAmbientFlashes,
  getSubmarineClientKey,
  getSubmarinePoseTarget,
  getSubmarineSize,
  getSubmarineSnapAt,
  submarineHeadroom,
  submarineDeckY,
  getSubmarineState,
  pickSubmarineDelay,
  pickSubmarineRetryDelay,
  snapSubmarine,
  submarineCopy,
  submarineDiverCount,
  submarinePoseIncludes,
  submarinePoseParticipation,
  type SubmarinePhase,
  type SubmarineState,
  type SubmarineVisit,
} from './submarine'
import {
  catPawFirstDelayMaxMs,
  catPawFirstDelayMinMs,
  catPawRepeatDelayMaxMs,
  catPawRepeatDelayMinMs,
  catPawRetryMaxMs,
  catPawRetryMinMs,
  catPawScatterSpeedByMood,
  catPawDipMs,
  catPawWarningMs,
  createCatPawHunt,
  createCatPawVisit,
  getCatPawFishMode,
  getCatPawFleeTarget,
  getCatPawOutcome,
  getCatPawPhase,
  getCatPawPose,
  getCatPawSize,
  getCatPawThanksTarget,
  getCatPawWarningSecondsLeft,
  getCatPawWarySpeech,
  getCatPawWaryTarget,
  describeCatPawWarning,
  hurryCatPaw,
  isCatPawOver,
  shooCatPaw,
  stepCatPawHunt,
  isCatPawLunging,
  type CatPawHunt,
  type CatPawPhase,
  type CatPawSpeech,
  type CatPawVisit,
} from './catPaw'
import {
  describeCreatureMove,
  findTappedCreature,
  getCreatureMoveTarget,
  getScootBounce,
  getSpeciesReactionMode,
  getSpeciesReactionSpeedScale,
  getTapTemperament,
  isCreatureMoveActive,
  registerCreatureTap,
  type CreatureMoveKind,
  type CreatureTapState,
} from './creatureTaps'
import {
  describeTurtle,
  getTurtlePearlChaseTarget,
  getTurtlePearlPosition,
  getTurtlePose,
  getTurtleSize,
  registerTurtleTap,
  turtleCountWords,
  type AquariumTurtle,
  type TurtleTap,
} from './turtleCrossing'
import { DiverArt, SubmarineArt } from './SubmarineArt'
import { EggWatchCard } from './EggWatchCard'
import { pickRoamX, tankOverhang, visibleRange } from './wideTank'
import { castPlace, createCast, floorCast, stepCast, swimmerCast, wingRange, type CastMember, type CastPlace } from './tankCast.ts'
import { createSchool, schoolSlot, slotChaseSpeed, stepSchool, type School, type SchoolWater } from './danioSchool.ts'
import {
  backAwayTarget,
  crowdsStage,
  stageApproachSpeed,
  stageClearance,
  stageGrow,
  stagePresence,
  stageRetreatSpeed,
  stageSpot,
  tankStage,
  type Point,
} from './tankStage.ts'
import { advancePleco, createPlecoState, getPlecoPose, loadPlecoState, savePlecoState, type PlecoState } from './pleco.ts'
import { TankPlants, type TankPlantsHandle } from './TankPlants.tsx'
import { eventClock, pinGraceMs } from './eventClock.ts'
import { bedSpot, drowsyMinY, getNightPhase, isNightImmune, isNightPhase, sleepLevel, wakeMaxMs, wakeMinMs, type NightPhase, type SleepLevel } from './nightMode.ts'
import { HatchStage } from './HatchCeremony'
import { useHatchDirector, type HatchDirector, type HatchEgg } from './useHatchDirector'
import { captureTankPhoto } from './tankPhoto'
import './submarine.css'
import { TankGames, type TankGamesHandle } from './TankGames'
import type { BottleNote, GameKind } from './tankGameRules'
import {
  danceDelayMs,
  danceFloorSpots,
  idleRaveState,
  msUntilNextRaveChange,
  raveChargeLevel,
  raveLightColors,
  raveTapsToStart,
  reduceRave,
  shouldOfferDiscoBall,
  spinTimesMs,
  type RaveEvent,
  type RaveState,
} from './discoRave'
import { playDiscoBallDrop, playRaveChargeBlip, startRaveTrack, type RaveTrack } from './raveMusic'
import { playTankCue, unlockTankAudio } from './tankSounds'
import { TankSoundBoard, type SynthCue } from './TankSoundBoard'
import { playHatchCue, primeHatchAudio } from './hatchSounds'
import './discoRave.css'

export { CreatureArt } from './CreatureArt'
export type { AquariumMood } from './CreatureArt'
export type AquariumGrowthStage = 'baby' | 'adult'
export type AquariumLeaderboardRange = 'today' | 'yesterday' | 'allTime'

// The Periscope's photo hand-off (POST /api/aquarium/periscope-photos).
export type AquariumPeriscopePhotoRequest = {
  imageDataUrl: string | null
  tapped: boolean
  clientKey: string
}

export type AquariumPeriscopePhotoResult = {
  ok: boolean
  photoId: number | null
  texted: boolean
  reason: string
  sender: string | null
}

export type AquariumCreature = {
  id: number
  species_id: string
  growth_stage: AquariumGrowthStage
  created_at: string
  updated_at: string
}

export type AquariumEgg = {
  id: number
  species_id: string
  laid_at: string
  hatch_after: string
  hatched_at: string | null
  creature_id: number | null
  completion_id: number | null
  created_at: string
  updated_at: string
}

export type AquariumEvent = {
  id: number
  event_type: 'fed' | 'hatched' | 'mood_reset'
  message: string
  member_name: string | null
  completion_id: number | null
  creature_id: number | null
  created_at: string
}

export type AquariumLeaderboardRow = {
  member_id: number
  member_name: string
  member_avatar_id: string | null
  member_type: string
  completed_count: number
}

export type AquariumYesterdayCompletion = {
  id: number
  member_name: string
  chore_name: string
  completed_at: string
}

export type AquariumMoodDebugCompletion = {
  id: number
  member_id: number
  member_name: string
  member_type: 'adult' | 'child'
  chore_name: string
  feeds_aquarium: number
  completed_at: string
}

export type AquariumMoodDebug = {
  generated_at: string
  time_zone: string
  today: {
    date: string
    start: string
    end: string
  }
  mood: {
    final: AquariumMood
    base: AquariumMood
    uncapped: AquariumMood
    participation_ceiling: AquariumMood | null
  }
  participation: {
    todayChildCount: number
    todayDistinctChildCount: number
    activeChildCount: number
  }
  counted_completions: AquariumMoodDebugCompletion[]
  ignored_completions: AquariumMoodDebugCompletion[]
  rules: {
    chore_count: Array<{ min?: number; count?: number; mood: AquariumMood | 'time_decay' }>
    time_decay_hours: {
      peckish: number
      hungry: number
      very_hungry: number
    }
    mood_rank: Record<AquariumMood, number>
    participation_cap_enabled: boolean
  }
  overrides: {
    everything_good_active: boolean
    everything_good_until: string | null
    panic_active: boolean
    panic_chores_needed: number
    panic_expires_at: string | null
  }
  last_fed_at: string | null
  hours_since_fed: number
}

export type AquariumData = {
  state: {
    food_reserve: number
    starting_food_reserve: number
    max_food_reserve: number
    daily_food_consumption: number
    last_consumed_on: string
    total_chore_completions: number
    creature_unlock_interval: number
    egg_incubation_minutes: number
    growth_days: number
    mood: AquariumMood
    mood_message: string
    last_fed_at: string | null
    hours_since_fed: number
    panic_mode: number
    panic_chores_needed: number
    panic_expires_at: string | null
    everything_good_until: string | null
    fish_text_active_until: string | null
  }
  creatures: AquariumCreature[]
  eggs: AquariumEgg[]
  events: AquariumEvent[]
  /** Gus the Turtle's crossing (turtleCrossing.ts); absent on older Workers. */
  turtle?: AquariumTurtle | null
  /** The Cat Paw a parent booked for a moment (ISO instant), or null; absent on older Workers. */
  cat_paw_scheduled_at?: string | null
  /** When the tank may say it is hungry (hungryLines.ts); absent on older Workers. */
  hungry_lines?: { max: number; from: string; until: string; gap_minutes: number } | null
  // Only today's board rides along with the poll. Yesterday and all-time are
  // fetched when someone actually opens that panel — counting the family's
  // whole history every 30 seconds was the most expensive thing the app did.
  leaderboard: {
    today: AquariumLeaderboardRow[]
    yesterday?: AquariumLeaderboardRow[]
    allTime?: AquariumLeaderboardRow[]
  }
  // Diagnostics, only present with ?debug=1.
  yesterdayCompletions?: AquariumYesterdayCompletion[]
  moodDebug?: AquariumMoodDebug
}

type Swimmer = {
  id: number
  x: number
  y: number
  targetX: number
  targetY: number
  speed: number
  facing: 1 | -1
  pauseUntil: number
  moodBoostUntil: number
  bobOffset: number
  /** Where the cast last sent it (tankCast.ts), so a change of place is noticed. */
  cast: CastPlace | null
  /** 0 to 1: how far "at the front" it is drawn while it has the stage (tankStage.ts). Eased, so it never snaps. */
  stage: number
}

type FeedingFrenzy = {
  startedAt: number
  until: number
  centerX: number
  surfaceY: number
}

type BubbleBurst = {
  id: number
  x: number
  y: number
  size: number
  tone?: 'gold' | 'murk'
}

type FallingFood = {
  id: number
  x: number
  y: number
  targetY: number
  size: number
  delayMs: number
  driftX: number
}

type AmbientBubble = {
  id: number
  x: number
  size: number
  durationMs: number
}

type FloatingHeart = {
  id: number
  x: number
  y: number
  size: number
  delayMs: number
}


type TankSurprise = {
  id: number
  kind: TankSurpriseKind
  startedAt: number
  until: number
}

export type AquariumHookCapture = {
  creature: AquariumCreature
  message: string
}

type TankPointerStart = {
  pointerId: number
  clientX: number
  clientY: number
  localY: number
}

// Post-chore celebration feeder: a fish-food canister that drops in after a
// chore is saved. Each tap shakes out food and whips up a feeding frenzy;
// after the last shake the empty canister floats away.
const celebrationFeederTaps = 5
const celebrationFeederIdleMs = 60_000

type CelebrationFeeder = {
  token: number
  tapsLeft: number
  shakeSeq: number
  exiting: boolean
}

let sharedAudioContext: AudioContext | null = null

function getAudioContext() {
  if (typeof window === 'undefined') return null
  if (!sharedAudioContext) {
    try {
      sharedAudioContext = new AudioContext()
    } catch {
      return null
    }
  }
  if (sharedAudioContext.state === 'suspended') {
    void sharedAudioContext.resume().catch(() => undefined)
  }
  return sharedAudioContext
}

function playFeedChime() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return

  const now = context.currentTime
  const notes = [523.25, 659.25, 783.99, 1046.5]

  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startAt = now + index * 0.09

    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, startAt)
    gain.gain.setValueAtTime(0, startAt)
    gain.gain.linearRampToValueAtTime(0.16, startAt + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.6)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + 0.65)
  })
}

// A camera shutter: two very short square-wave clicks (high then low)
// straight from the audio context — no asset needed.
function playShutterClick() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return

  const now = context.currentTime
  const clicks: Array<[number, number]> = [[1_900, 0], [760, 0.055]]

  clicks.forEach(([frequency, offset]) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startAt = now + offset

    oscillator.type = 'square'
    oscillator.frequency.setValueAtTime(frequency, startAt)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(0.14, startAt + 0.004)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.045)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + 0.06)
  })
}

// A submarine hatch: a dull metal clank (low triangle thud) with a short
// bright ring on top, straight from the audio context.
function playHatchClank() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return

  const now = context.currentTime
  const parts: Array<[OscillatorType, number, number, number, number]> = [
    ['triangle', 140, 0, 0.16, 0.22],
    ['square', 1_240, 0.012, 0.05, 0.09],
    ['sine', 620, 0.02, 0.04, 0.3],
  ]

  parts.forEach(([type, frequency, offset, peak, duration]) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startAt = now + offset

    oscillator.type = type
    oscillator.frequency.setValueAtTime(frequency, startAt)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * 0.6), startAt + duration)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + duration + 0.05)
  })
}

// The cat paw hitting the water: a short filtered-noise splash with a soft
// low thump underneath.
function playCatPawSplash() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return
  const now = context.currentTime
  const length = Math.floor(context.sampleRate * 0.32)
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2
  const noise = context.createBufferSource()
  noise.buffer = buffer
  const filter = context.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(1_800, now)
  filter.frequency.exponentialRampToValueAtTime(600, now + 0.3)
  filter.Q.value = 0.9
  const gain = context.createGain()
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.22, now + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32)
  noise.connect(filter)
  filter.connect(gain)
  gain.connect(context.destination)
  noise.start(now)
  noise.stop(now + 0.34)

  const thump = context.createOscillator()
  const thumpGain = context.createGain()
  thump.type = 'sine'
  thump.frequency.setValueAtTime(140, now)
  thump.frequency.exponentialRampToValueAtTime(60, now + 0.18)
  thumpGain.gain.setValueAtTime(0.0001, now)
  thumpGain.gain.exponentialRampToValueAtTime(0.16, now + 0.01)
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2)
  thump.connect(thumpGain)
  thumpGain.connect(context.destination)
  thump.start(now)
  thump.stop(now + 0.22)
}

// An offended "mrrp": a quick two-step up-down slide on a reedy voice.
function playCatPawMrrp() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return
  const now = context.currentTime
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sawtooth'
  oscillator.frequency.setValueAtTime(420, now)
  oscillator.frequency.exponentialRampToValueAtTime(760, now + 0.09)
  oscillator.frequency.exponentialRampToValueAtTime(520, now + 0.22)
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1_600
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(0.09, now + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26)
  oscillator.connect(filter)
  filter.connect(gain)
  gain.connect(context.destination)
  oscillator.start(now)
  oscillator.stop(now + 0.28)
}

// Gus pulling his head in: a soft woody "tuk", then a muffled count.
function playTurtleTuck() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return
  const now = context.currentTime
  const parts: Array<[number, number, number]> = [[0, 220, 0.12], [1.1, 180, 0.05], [2.2, 180, 0.05], [3.3, 180, 0.05]]
  parts.forEach(([offset, frequency, peak]) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startAt = now + offset
    oscillator.type = 'triangle'
    oscillator.frequency.setValueAtTime(frequency, startAt)
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 0.7, startAt + 0.08)
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.12)
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + 0.14)
  })
}

// The mermaid gets her own airy three-note shimmer so she sounds distinct
// from the feed chime: same WebAudio pattern, softer sine voicing.
function playMermaidShimmer() {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return

  const now = context.currentTime
  const notes = [659.25, 987.77, 1318.51]

  notes.forEach((frequency, index) => {
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const startAt = now + index * 0.13

    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(frequency, startAt)
    gain.gain.setValueAtTime(0, startAt)
    gain.gain.linearRampToValueAtTime(0.11, startAt + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.85)

    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start(startAt)
    oscillator.stop(startAt + 0.9)
  })
}

// --- Shrimp crew plumbing --------------------------------------------------

type ShrimpPresence = { morph: ShrimpMorph; leaving: boolean }

type ShrimpRuntime = {
  morph: ShrimpMorph
  behavior: ShrimpBehavior
  from: { x: number; y: number }
  to: { x: number; y: number }
  legStartedAt: number
  travelMs: number
  holdMs: number
  facing: 1 | -1
  reaction: ShrimpReactionKind | null
  reactionUntil: number
}

// Smooth-stepped position along the current ambient leg (fractions of tank).
function getShrimpPositionAt(runtime: ShrimpRuntime, now: number) {
  if (runtime.travelMs <= 0) return { ...runtime.to }
  const progress = Math.min(Math.max((now - runtime.legStartedAt) / runtime.travelMs, 0), 1)
  const eased = progress * progress * (3 - 2 * progress)
  return {
    x: runtime.from.x + (runtime.to.x - runtime.from.x) * eased,
    y: runtime.from.y + (runtime.to.y - runtime.from.y) * eased,
  }
}

// One oscillator blip — the same WebAudio pattern as the feed chime and the
// mermaid shimmer, sized down to shrimp scale.
function playShrimpTone(
  frequencyFrom: number,
  frequencyTo: number,
  offsetS: number,
  durationS: number,
  type: OscillatorType,
  peak: number,
) {
  const context = getAudioContext()
  if (!context || context.state !== 'running') return
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  const startAt = context.currentTime + offsetS
  oscillator.type = type
  oscillator.frequency.setValueAtTime(frequencyFrom, startAt)
  if (frequencyTo !== frequencyFrom) {
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(40, frequencyTo), startAt + durationS * 0.85)
  }
  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.exponentialRampToValueAtTime(peak, startAt + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationS)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(startAt)
  oscillator.stop(startAt + durationS + 0.05)
}

// Every reaction has its own little noise. Kept subtle — this plays on a
// kiosk in the kitchen.
function playShrimpSound(kind: ShrimpReactionKind) {
  if (kind === 'backflip') {
    playShrimpTone(620, 180, 0, 0.28, 'sine', 0.16)
    playShrimpTone(1_500, 1_500, 0.26, 0.05, 'square', 0.06)
  } else if (kind === 'pirouette') {
    const notes = [523.25, 659.25, 783.99, 1_046.5]
    notes.forEach((frequency, index) => playShrimpTone(frequency, frequency, index * 0.11, 0.18, 'sine', 0.11))
  } else if (kind === 'look') {
    playShrimpTone(520, 520, 0, 0.12, 'sine', 0.13)
    playShrimpTone(680, 680, 0.22, 0.12, 'sine', 0.13)
  } else if (kind === 'dance') {
    const hits = [220, 330, 220, 330, 261.63, 392]
    hits.forEach((frequency, index) => playShrimpTone(frequency, frequency * 0.92, index * 0.16, 0.11, 'triangle', 0.13))
  } else if (kind === 'squeak') {
    playShrimpTone(900, 1_500, 0, 0.16, 'sine', 0.13)
    playShrimpTone(1_500, 1_050, 0.15, 0.2, 'sine', 0.11)
  } else if (kind === 'zoomies') {
    playShrimpTone(280, 1_250, 0, 0.5, 'sawtooth', 0.05)
    playShrimpTone(560, 2_500, 0.05, 0.5, 'sine', 0.07)
  } else {
    // peek: meep … (hide) … pop-out boop
    playShrimpTone(700, 760, 0, 0.1, 'sine', 0.09)
    playShrimpTone(500, 500, 0.55, 0.05, 'square', 0.05)
    playShrimpTone(880, 990, 0.9, 0.12, 'sine', 0.12)
  }
}

// Synthesized cues for the test-mode sound board. Everything the tank makes
// without an MP3, in one list, so a take can be compared against its
// neighbours. The rave track is cut to four seconds here.
const soundBoardSynths: readonly SynthCue[] = [
  { id: 'synth-feed-chime', label: 'Feed chime', when: 'Mood reset, gold coin', play: playFeedChime },
  { id: 'synth-mermaid-shimmer', label: 'Mermaid shimmer', when: 'Mermaid arrives and waves', play: playMermaidShimmer },
  { id: 'synth-shutter', label: 'Camera shutter', when: 'Each diver photo', play: playShutterClick },
  { id: 'synth-cat-splash', label: 'Cat paw splash', when: 'The paw dips in', play: playCatPawSplash },
  { id: 'synth-cat-mrrp', label: 'Cat: mrrp', when: 'The paw is shooed', play: playCatPawMrrp },
  { id: 'synth-turtle-tuck', label: 'Gus tucks in', when: 'Tap Gus the turtle', play: playTurtleTuck },
  { id: 'synth-hatch', label: 'Hatch clank', when: 'A submarine hatch opens or closes', play: playHatchClank },
  { id: 'synth-hatch-soon', label: 'Hatch: 5-minute bells', when: 'Five minutes before a hatch', play: () => { primeHatchAudio(); playHatchCue({ kind: 'soon' }) } },
  { id: 'synth-hatch-imminent', label: 'Hatch: 1-minute bells', when: 'One minute before a hatch', play: () => { primeHatchAudio(); playHatchCue({ kind: 'imminent' }) } },
  { id: 'synth-hatch-tick', label: 'Hatch: countdown tick', when: 'The last ten seconds', play: () => { primeHatchAudio(); playHatchCue({ kind: 'tick', second: 3 }) } },
  { id: 'synth-hatch-chord', label: 'Hatch: shell-opens chord', when: 'With the egg-crack clip', play: () => { primeHatchAudio(); playHatchCue({ kind: 'hatch' }) } },
  { id: 'synth-disco-drop', label: 'Disco ball drop', when: 'The disco ball lowers in', play: playDiscoBallDrop },
  { id: 'synth-rave-blip', label: 'Disco ball tap blip', when: 'Each tap while charging', play: () => playRaveChargeBlip(0.6) },
  {
    id: 'synth-rave-track',
    label: 'Rave track (4 s)',
    when: 'Under the rave, with the cheer',
    play: () => {
      const track = startRaveTrack()
      if (track) window.setTimeout(() => track.stop(), 4_000)
    },
  },
  ...(['backflip', 'pirouette', 'look', 'dance', 'squeak', 'zoomies', 'peek'] as const).map((kind) => ({
    id: `synth-shrimp-${kind}`,
    label: `Shrimp: ${kind}`,
    when: 'Tap a shrimp',
    play: () => playShrimpSound(kind),
  })),
]

const aquariumSpecies = aquariumSpeciesIds

const moodLabels: Record<AquariumMood, string> = {
  happy: '😄 HAPPY',
  content: '🙂 CONTENT',
  peckish: '😐 PECKISH',
  hungry: '😟 HUNGRY',
  very_hungry: '😫 VERY HUNGRY',
  sad: '🚨 STARVING',
}

const subtleMoodLabels: Record<AquariumMood, string> = {
  happy: 'Happy',
  content: 'Content',
  peckish: 'Peckish',
  hungry: 'Hungry',
  very_hungry: 'Very hungry',
  sad: 'Needs care',
}

const aquariumMoodValues = new Set<AquariumMood>(['happy', 'content', 'peckish', 'hungry', 'very_hungry', 'sad'])

function isAquariumMood(value: string | null): value is AquariumMood {
  return value !== null && aquariumMoodValues.has(value as AquariumMood)
}

const sparkleField = Array.from({ length: 26 }, (_, index) => ({
  id: index,
  x: 4 + ((index * 37) % 92),
  y: 5 + ((index * 53) % 82),
  size: 7 + ((index * 11) % 15),
  delayMs: -((index * 317) % 3200),
  durationMs: 1500 + ((index * 191) % 1700),
}))

const murkField = Array.from({ length: 14 }, (_, index) => ({
  id: index,
  x: 3 + ((index * 29) % 94),
  y: 12 + ((index * 47) % 74),
  size: 16 + ((index * 17) % 38),
  delayMs: -((index * 431) % 5600),
}))

/** An ISO instant from the Worker as epoch ms, or null when absent or unparseable. */
function parseInstant(value: string | null | undefined): number | null {
  if (!value) return null
  const ms = Date.parse(value)
  return Number.isFinite(ms) ? ms : null
}

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min)
}

function getCreatureSize(creature: AquariumCreature, tankWidth: number) {
  const baseSize = creature.growth_stage === 'adult' ? 110 : 74
  const responsiveSize = tankWidth > 0 ? tankWidth * (creature.growth_stage === 'adult' ? 0.12 : 0.085) : baseSize
  const size = Math.round(Math.min(Math.max(responsiveSize, baseSize * 0.82), baseSize * 1.22))
  // The clam is a chunky bottom-dweller — a touch bigger than the fish.
  if (creature.species_id === 'clam') return Math.round(size * 1.14)
  if (creature.species_id === 'happy-jellyfish') return Math.round(size * 1.08)
  if (creature.species_id === 'benny-fish') return Math.round(size * 1.05)
  if (creature.species_id === 'lobster') return Math.round(size * 1.12)
  if (creature.species_id === 'danio') return Math.round(size * 0.92)
  // The pleco is the big lad on the glass.
  if (creature.species_id === 'pleco') return Math.round(size * 1.3)
  return size
}

/** localStorage when the browser allows it (private mode can throw on access). */
const plecoStorage: Pick<Storage, 'getItem' | 'setItem'> | null = (() => {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
})()

// Bottom dwellers walk the sandy floor instead of swimming the open water.
function isBottomDweller(speciesId: string) {
  return speciesId === 'crab' || speciesId === 'lobster'
}

// The open-water swimmers that take turns in view (tankCast.ts). The danios
// are not among them: they move as a school (danioSchool.ts).
function isCastSwimmer(speciesId: string) {
  return !isBottomDweller(speciesId) && speciesId !== 'clam' && speciesId !== 'pleco' && speciesId !== 'danio'
}

function getCreatureCruiseSpeed(speciesId: string) {
  if (speciesId === 'happy-jellyfish') return randomBetween(0.012, 0.026)
  // Danios are the tank's little speedsters.
  if (speciesId === 'danio') return randomBetween(0.03, 0.058)
  return randomBetween(0.018, 0.042)
}

type TargetOptions = {
  /** Keep the target inside the glass — for spawns, so a newborn is never revealed off-screen. */
  visibleOnly?: boolean
}

// Free swimmers roam a stretch half a tank wider than the glass on each side
// (see wideTank.ts): they can leave on the left and come back on the right.
function pickTarget(width: number, height: number, spriteSize: number, options: TargetOptions = {}) {
  const top = spriteSize * 0.9
  const bottom = Math.max(top, height - spriteSize * 1.35)
  const seen = visibleRange(width, spriteSize)

  return {
    x: options.visibleOnly ? randomBetween(seen.left, seen.right) : pickRoamX(width, spriteSize),
    y: randomBetween(top, bottom),
  }
}

// A pretend egg for rehearsing the hatch. Negative ids never collide with real
// eggs and tell the ceremony to clean up after itself. 75 seconds is enough to
// hear the one-minute chime and see the whole finale; ?hatchTest=310 in test
// mode gets the five-minute chime too.
let testEggSequence = 0
function makeTestEgg(secondsFromNow: number, speciesId = 'danio'): AquariumEgg {
  testEggSequence += 1
  const now = new Date()
  const hatchAt = new Date(now.getTime() + secondsFromNow * 1000)
  const sql = (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ')
  return {
    id: -testEggSequence,
    species_id: speciesId,
    laid_at: sql(now),
    hatch_after: sql(hatchAt),
    hatched_at: null,
    creature_id: null,
    completion_id: null,
    created_at: sql(now),
    updated_at: sql(now),
  }
}

function displaySpecies(speciesId: string) {
  return isAquariumSpecies(speciesId) ? aquariumSpeciesLabels[speciesId] : 'Aquarium friend'
}

function formatPercent(value: number, max: number) {
  if (max <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((value / max) * 100)))
}

function formatDiscoveryDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(`${value}Z`))
}

export function AquariumView({
  aquarium,
  immersive,
  onRecord,
  onEnterImmersive,
  onExitImmersive,
  onHookTake,
  onHookCaptureFinished,
  onPeriscopePhoto,
  onTurtlePearlCatch,
  onBottleNote,
  onLoadLeaderboard,
  onEggHatched,
  fishTextActiveUntil,
  celebrationFeedToken,
  onCelebrationFeedDone,
  testMode,
}: {
  aquarium: AquariumData | null
  /** First tap on Gus's pearl. Resolves true when this tap took it. */
  onTurtlePearlCatch: () => Promise<boolean>
  /** This week's note for the message in a bottle (tankGameRules.ts). */
  onBottleNote: () => Promise<BottleNote | null>
  immersive: boolean
  fishTextActiveUntil: string | null
  onRecord: () => void
  onEnterImmersive: () => void
  onExitImmersive: () => void
  onHookTake: (cycleKey: string) => Promise<AquariumHookCapture | null>
  onHookCaptureFinished: (capture: AquariumHookCapture) => void
  onPeriscopePhoto: (request: AquariumPeriscopePhotoRequest) => Promise<AquariumPeriscopePhotoResult | null>
  onLoadLeaderboard: (range: AquariumLeaderboardRange) => Promise<AquariumLeaderboardRow[]>
  /** The shell just opened — ask the server for the newborn right away. */
  onEggHatched?: () => void
  celebrationFeedToken: number | null
  onCelebrationFeedDone: () => void
  testMode: boolean
}) {
  const [leaderboardRange, setLeaderboardRange] = useState<AquariumLeaderboardRange>('today')
  const [loadedBoards, setLoadedBoards] = useState<Partial<Record<AquariumLeaderboardRange, AquariumLeaderboardRow[]>>>({})
  const onLoadLeaderboardRef = useRef(onLoadLeaderboard)

  useEffect(() => {
    onLoadLeaderboardRef.current = onLoadLeaderboard
  }, [onLoadLeaderboard])

  // Today's board arrives with every poll. The other two cost a walk through
  // the family's whole chore history, so they are worth a round trip only when
  // someone taps that tab — which also means they are always freshly counted.
  useEffect(() => {
    if (leaderboardRange === 'today') return
    let cancelled = false
    void onLoadLeaderboardRef.current(leaderboardRange)
      .then((rows) => {
        if (!cancelled) setLoadedBoards((current) => ({ ...current, [leaderboardRange]: rows }))
      })
      .catch(() => {
        // An unreachable board just shows empty; never break the tank over it.
      })
    return () => {
      cancelled = true
    }
  }, [leaderboardRange])
  const testFeedHandlerRef = useRef<() => void>(() => undefined)
  const testHookHandlerRef = useRef<() => void>(() => undefined)
  const testSurpriseHandlerRef = useRef<() => void>(() => undefined)
  const testFeederHandlerRef = useRef<() => void>(() => undefined)
  const testMermaidHandlerRef = useRef<() => void>(() => undefined)
  const testCongaHandlerRef = useRef<() => void>(() => undefined)
  const testSheldonHandlerRef = useRef<() => void>(() => undefined)
  const testShrimpHandlerRef = useRef<() => void>(() => undefined)
  const testRaveHandlerRef = useRef<() => void>(() => undefined)
  const testPeriscopeHandlerRef = useRef<() => void>(() => undefined)
  const testCatPawHandlerRef = useRef<() => void>(() => undefined)
  const testTurtleHandlerRef = useRef<() => void>(() => undefined)
  const testGameHandlerRef = useRef<(kind: GameKind) => void>(() => undefined)
  const setTestGameHandler = useCallback((handler: (kind: GameKind) => void) => {
    testGameHandlerRef.current = handler
  }, [])
  const turtleHint = describeTurtle(aquarium?.turtle ?? null)
  const setTestFeedHandler = useCallback((handler: () => void) => {
    testFeedHandlerRef.current = handler
  }, [])
  const setTestHookHandler = useCallback((handler: () => void) => {
    testHookHandlerRef.current = handler
  }, [])
  const setTestSurpriseHandler = useCallback((handler: () => void) => {
    testSurpriseHandlerRef.current = handler
  }, [])
  const setTestFeederHandler = useCallback((handler: () => void) => {
    testFeederHandlerRef.current = handler
  }, [])
  const setTestMermaidHandler = useCallback((handler: () => void) => {
    testMermaidHandlerRef.current = handler
  }, [])
  const setTestCongaHandler = useCallback((handler: () => void) => {
    testCongaHandlerRef.current = handler
  }, [])
  const setTestSheldonHandler = useCallback((handler: () => void) => {
    testSheldonHandlerRef.current = handler
  }, [])

  const setTestRaveHandler = useCallback((handler: () => void) => {
    testRaveHandlerRef.current = handler
  }, [])
  const setTestShrimpHandler = useCallback((handler: () => void) => {
    testShrimpHandlerRef.current = handler
  }, [])
  const setTestPeriscopeHandler = useCallback((handler: () => void) => {
    testPeriscopeHandlerRef.current = handler
  }, [])
  const setTestCatPawHandler = useCallback((handler: () => void) => {
    testCatPawHandlerRef.current = handler
  }, [])
  const setTestTurtleHandler = useCallback((handler: () => void) => {
    testTurtleHandlerRef.current = handler
  }, [])

  useEffect(() => {
    if (!immersive) return undefined
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [immersive])

  // The hatch as an event. A test egg (test mode only) lets the whole thing be
  // rehearsed in under two minutes instead of waiting three days.
  // The URL egg is created at mount so its clock starts with the page load,
  // but AquariumView mounts before /api/settings has said whether test mode is
  // on — so test mode gates its USE below, never its creation.
  const [testEgg, setTestEgg] = useState<AquariumEgg | null>(() => {
    const seconds = Number(new URLSearchParams(window.location.search).get('hatchTest'))
    return Number.isFinite(seconds) && seconds > 0 ? makeTestEgg(seconds) : null
  })
  // Night-mode preview for test mode: ?night=drowsy|asleep|day, or the button.
  // Read at mount, but only USED when testMode is on (testMode arrives after
  // /api/settings, so gating at mount would silently drop the param).
  const [nightTest, setNightTest] = useState<NightPhase | null>(() => {
    const param = new URLSearchParams(window.location.search).get('night')
    return isNightPhase(param) ? param : null
  })
  // Who was in the tank when the shell opened; the newborn stays hidden behind
  // the ceremony until it has finished rising.
  const [knownCreatureIds, setKnownCreatureIds] = useState<Set<number> | null>(null)
  const creaturesRef = useRef<AquariumCreature[]>([])

  useEffect(() => {
    creaturesRef.current = aquarium?.creatures ?? []
  }, [aquarium?.creatures])


  const serverEggs = aquarium?.eggs
  const activeTestEgg = testMode ? testEgg : null
  const pendingEggs = useMemo<AquariumEgg[]>(
    () => [...(serverEggs ?? []), ...(activeTestEgg ? [activeTestEgg] : [])],
    [serverEggs, activeTestEgg],
  )

  // A soft plop when a new egg lands on the sand. Eggs already there when the
  // tank opens stay quiet — only arrivals during this visit get the sound.
  const seenEggIdsRef = useRef<Set<number> | null>(null)
  useEffect(() => {
    const seen = seenEggIdsRef.current
    if (!seen) {
      seenEggIdsRef.current = new Set(pendingEggs.map((egg) => egg.id))
      return
    }
    let arrived = false
    for (const egg of pendingEggs) {
      if (seen.has(egg.id)) continue
      seen.add(egg.id)
      arrived = true
    }
    if (arrived) playTankCue('egg-arrives')
  }, [pendingEggs])

  const hatch = useHatchDirector(pendingEggs, {
    onHatch: () => {
      setKnownCreatureIds(new Set(creaturesRef.current.map((creature) => creature.id)))
      onEggHatched?.()
    },
    onCeremonyEnd: (egg: HatchEgg) => {
      setKnownCreatureIds(null)
      if (egg.id < 0) setTestEgg(null)
    },
  })

  if (!aquarium) {
    return (
      <section className={`screen aquarium-screen${immersive ? ' aquarium-immersive' : ''}`}>
        {immersive && (
          <button type="button" className="aquarium-immersive-exit" onClick={onExitImmersive} aria-label="Exit full-screen aquarium">
            <span aria-hidden="true">⌃</span>
            Exit tank
          </button>
        )}
        <section className="aquarium-loading-panel">
          <h1>Family Aquarium</h1>
          <p>Filling the tank...</p>
        </section>
      </section>
    )
  }

  const foodPercent = formatPercent(aquarium.state.food_reserve, aquarium.state.max_food_reserve)
  const requestedTestMood = testMode ? new URLSearchParams(window.location.search).get('tankMood') : null
  const tankMood = isAquariumMood(requestedTestMood) ? requestedTestMood : aquarium.state.mood
  const leaderboard = leaderboardRange === 'today'
    ? aquarium.leaderboard.today ?? []
    : loadedBoards[leaderboardRange] ?? []
  const milestoneRemainder = aquarium.state.total_chore_completions % aquarium.state.creature_unlock_interval
  const nextMilestoneRemaining =
    milestoneRemainder === 0
      ? aquarium.state.creature_unlock_interval
      : aquarium.state.creature_unlock_interval - milestoneRemainder
  const hiddenNewborns = hatch.ceremony ? knownCreatureIds : null
  const visibleCreatures = hiddenNewborns
    ? aquarium.creatures.filter((creature) => hiddenNewborns.has(creature.id))
    : aquarium.creatures
  const displayCreatures = visibleCreatures.length > 0 ? visibleCreatures : [starterClownfish]

  return (
    <section className={`screen aquarium-screen aquarium-mood-${tankMood}${immersive ? ' aquarium-immersive' : ''}`}>
      <section className="aquarium-stage">
        <AquariumScene
          creatures={displayCreatures}
          eggs={pendingEggs}
          mood={tankMood}
          events={aquarium.events}
          fishTextActiveUntil={fishTextActiveUntil}
          immersive={immersive}
          onExitImmersive={onExitImmersive}
          onHookTake={onHookTake}
          onHookCaptureFinished={onHookCaptureFinished}
          onPeriscopePhoto={onPeriscopePhoto}
          onTurtlePearlCatch={onTurtlePearlCatch}
          onBottleNote={onBottleNote}
          onTestGameReady={setTestGameHandler}
          turtle={aquarium?.turtle ?? null}
          catPawScheduledAt={parseInstant(aquarium?.cat_paw_scheduled_at)}
          hungryLines={aquarium?.hungry_lines ?? null}
          testMode={testMode}
          celebrationFeedToken={celebrationFeedToken}
          onCelebrationFeedDone={onCelebrationFeedDone}
          onTestFeedReady={setTestFeedHandler}
          onTestHookReady={setTestHookHandler}
          onTestSurpriseReady={setTestSurpriseHandler}
          onTestFeederReady={setTestFeederHandler}
          onTestMermaidReady={setTestMermaidHandler}
          onTestCongaReady={setTestCongaHandler}
          onTestSheldonReady={setTestSheldonHandler}
          onTestShrimpReady={setTestShrimpHandler}
          onTestRaveReady={setTestRaveHandler}
          onTestPeriscopeReady={setTestPeriscopeHandler}
          onTestCatPawReady={setTestCatPawHandler}
          onTestTurtleReady={setTestTurtleHandler}
          hatch={hatch}
          nightOverride={testMode ? nightTest : null}
        />
        <div className="aquarium-mood-chip" aria-live="polite" aria-label={`Aquarium mood: ${moodLabels[tankMood]}`}>
          <span aria-hidden="true" />
          <strong>{subtleMoodLabels[tankMood]}</strong>
        </div>
        {turtleHint && !immersive && (
          <div className="aquarium-turtle-hint" aria-live="polite">🐢 {turtleHint}</div>
        )}
        {immersive && (
          <>
            <button type="button" className="aquarium-immersive-exit" onClick={onExitImmersive} aria-label="Exit full-screen aquarium">
              <span aria-hidden="true">⌃</span>
              Exit tank
            </button>
            <div className="aquarium-immersive-hint" aria-hidden="true">
              Tap the water to play · tap the top edge or swipe up to leave
            </div>
          </>
        )}
        {testMode && !immersive && (
          <div className="aquarium-test-actions">
            <button type="button" className="secondary-action" onClick={() => testFeedHandlerRef.current()}>
              Test feed fish
            </button>
            <button type="button" className="secondary-action" onClick={() => testHookHandlerRef.current()}>
              Test fish hook
            </button>
            <button type="button" className="secondary-action" onClick={() => testSurpriseHandlerRef.current()}>
              Test tank surprise
            </button>
            <button type="button" className="secondary-action" onClick={() => testFeederHandlerRef.current()}>
              Test food shaker
            </button>
            <button type="button" className="secondary-action" onClick={() => testMermaidHandlerRef.current()}>
              Test mermaid
            </button>
            <button type="button" className="secondary-action" onClick={() => testCongaHandlerRef.current()}>
              Test conga line
            </button>
            <button type="button" className="secondary-action" onClick={() => testSheldonHandlerRef.current()}>
              Test Sheldon
            </button>
            <button type="button" className="secondary-action" onClick={() => testShrimpHandlerRef.current()}>
              Test shrimp
            </button>
            <button type="button" className="secondary-action" onClick={() => testRaveHandlerRef.current()}>
              Test rave
            </button>
            <button type="button" className="secondary-action" onClick={() => testPeriscopeHandlerRef.current()}>
              Test submarine
            </button>
            <button type="button" className="secondary-action" onClick={() => testGameHandlerRef.current('hideSeek')}>
              Test hide and seek
            </button>
            <button type="button" className="secondary-action" onClick={() => testGameHandlerRef.current('bottle')}>
              Test message in a bottle
            </button>
            <button type="button" className="secondary-action" onClick={() => testGameHandlerRef.current('stakeout')}>
              Test Detective Lobster
            </button>
            <button type="button" className="secondary-action" onClick={() => testGameHandlerRef.current('duck')}>
              Test rubber duck
            </button>
            <button type="button" className="secondary-action" onClick={() => testCatPawHandlerRef.current()}>
              Test cat paw (5 min warning · tap again to hurry · 30 s hunt)
            </button>
            <button type="button" className="secondary-action" onClick={() => testTurtleHandlerRef.current()}>
              Test Gus
            </button>
            <button
              type="button"
              className="secondary-action"
              onClick={() => setNightTest((current) => (current === null ? 'drowsy' : current === 'drowsy' ? 'asleep' : current === 'asleep' ? 'day' : null))}
            >
              Night: {nightTest ?? 'auto'}
            </button>
            <button type="button" className="secondary-action" onClick={() => setTestEgg(makeTestEgg(75))}>
              Test hatch (75s)
            </button>
            <TankSoundBoard synths={soundBoardSynths} />
          </div>
        )}

        <div className="aquarium-status-strip" aria-live="polite">
          <div>
            <span>Nursery</span>
            <strong>{foodPercent}%</strong>
          </div>
          <div>
            <span>Friends</span>
            <strong>{aquarium.creatures.length + pendingEggs.length}</strong>
          </div>
        </div>
      </section>

      <aside className="aquarium-side-panel">
        <section className="aquarium-food-card">
          <div className="aquarium-card-heading">
            <h2>🐠 Nursery</h2>
            <strong>{foodPercent}% Full</strong>
          </div>
          <div className="aquarium-food-meter" aria-label={`Nursery ${foodPercent}% full`}>
            <span style={{ width: `${foodPercent}%` }} />
          </div>
          <p>
            {nextMilestoneRemaining} chore{nextMilestoneRemaining === 1 ? '' : 's'} until the next friend arrives.
          </p>
        </section>

        <EggWatchCard eggs={pendingEggs} mood={tankMood} hatch={hatch} incubationMinutes={aquarium.state.egg_incubation_minutes} />

        <div className="aquarium-action-grid">
          <button type="button" className="secondary-action aquarium-enter-immersive" onClick={onEnterImmersive}>
            Full tank
          </button>
          <button type="button" className="primary-action" onClick={onRecord}>
            Record a chore
          </button>
        </div>

        <details className="aquarium-side-details">
          <summary>Family helpers</summary>
          <div className="aquarium-details-content">
            <div className="segmented-control compact-segmented" aria-label="Leaderboard range">
              <button
                type="button"
                className={leaderboardRange === 'today' ? 'selected' : ''}
                onClick={() => setLeaderboardRange('today')}
              >
                Today
              </button>
              <button
                type="button"
                className={leaderboardRange === 'yesterday' ? 'selected' : ''}
                onClick={() => setLeaderboardRange('yesterday')}
              >
                Yesterday
              </button>
              <button
                type="button"
                className={leaderboardRange === 'allTime' ? 'selected' : ''}
                onClick={() => setLeaderboardRange('allTime')}
              >
                All Time
              </button>
            </div>
            <div className="aquarium-helper-list">
              {leaderboard.map((helper, index) => (
                <span key={helper.member_id} className="aquarium-helper-row">
                  <strong>{index + 1}. {helper.member_name}</strong>
                  <span>{helper.completed_count}</span>
                </span>
              ))}
            </div>
          </div>
        </details>

        <details className="aquarium-side-details">
          <summary>Latest activity</summary>
          <div className="aquarium-details-content aquarium-event-list">
            {aquarium.events.length === 0 && <p>Quiet water.</p>}
            {aquarium.events.slice(0, 3).map((event) => <span key={event.id}>{event.message}</span>)}
          </div>
        </details>

      </aside>
    </section>
  )
}

export function AquariumFriendsView({
  aquarium,
}: {
  aquarium: AquariumData | null
}) {
  const discoveredSpecies = new Set(aquarium?.creatures.map((creature) => creature.species_id) ?? [])
  const creaturesBySpecies = new Map<string, AquariumCreature[]>()

  for (const creature of aquarium?.creatures ?? []) {
    creaturesBySpecies.set(creature.species_id, [...(creaturesBySpecies.get(creature.species_id) ?? []), creature])
  }

  return (
    <section className="screen aquarium-friends-screen">
      <div className="screen-heading">
        <p className="eyebrow">Family Aquarium</p>
        <h1>Aquarium friends</h1>
      </div>

      <div className="aquarium-friends-grid">
        {aquariumSpecies.map((speciesId) => {
          const discovered = discoveredSpecies.has(speciesId)
          const creatures = creaturesBySpecies.get(speciesId) ?? []
          const newestCreature = creatures[creatures.length - 1]

          return (
            <article key={speciesId} className={`aquarium-friend-card${discovered ? '' : ' locked'}`}>
              <div className="aquarium-friend-art">
                {discovered ? <CreatureArt speciesId={speciesId} mood="content" /> : <span>?</span>}
              </div>
              <div>
                <h2>{discovered ? displaySpecies(speciesId) : 'Undiscovered friend'}</h2>
                {discovered ? (
                  <p>
                    {creatures.length} discovered · newest is {newestCreature?.growth_stage ?? 'baby'} ·{' '}
                    {newestCreature ? formatDiscoveryDate(newestCreature.created_at) : 'recently found'}
                  </p>
                ) : (
                  <p>Keep feeding the aquarium to discover this friend.</p>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}

const starterClownfish: AquariumCreature = {
  id: 1,
  species_id: 'clownfish',
  growth_stage: 'baby',
  created_at: '',
  updated_at: '',
}

function AquariumScene({
  creatures,
  eggs,
  mood,
  events,
  fishTextActiveUntil,
  immersive,
  onExitImmersive,
  onHookTake,
  onHookCaptureFinished,
  onPeriscopePhoto,
  onTurtlePearlCatch,
  onBottleNote,
  turtle,
  catPawScheduledAt,
  hungryLines,
  testMode,
  celebrationFeedToken,
  onCelebrationFeedDone,
  onTestFeedReady,
  onTestHookReady,
  onTestSurpriseReady,
  onTestFeederReady,
  onTestMermaidReady,
  onTestCongaReady,
  onTestSheldonReady,
  onTestShrimpReady,
  onTestPeriscopeReady,
  onTestRaveReady,
  onTestCatPawReady,
  onTestTurtleReady,
  onTestGameReady,
  hatch,
  nightOverride = null,
}: {
  creatures: AquariumCreature[]
  eggs: AquariumEgg[]
  mood: AquariumMood
  events: AquariumEvent[]
  fishTextActiveUntil: string | null
  immersive: boolean
  onExitImmersive: () => void
  onHookTake: (cycleKey: string) => Promise<AquariumHookCapture | null>
  onHookCaptureFinished: (capture: AquariumHookCapture) => void
  onPeriscopePhoto: (request: AquariumPeriscopePhotoRequest) => Promise<AquariumPeriscopePhotoResult | null>
  onTurtlePearlCatch: () => Promise<boolean>
  /** This week's note for the message in a bottle (tankGameRules.ts). */
  onBottleNote: () => Promise<BottleNote | null>
  turtle: AquariumTurtle | null
  /** Epoch ms the paw should dip (the warning goes out catPawWarningMs earlier), or null. */
  catPawScheduledAt: number | null
  hungryLines: AquariumData['hungry_lines']
  testMode: boolean
  celebrationFeedToken: number | null
  onCelebrationFeedDone: () => void
  onTestFeedReady: (handler: () => void) => void
  onTestHookReady: (handler: () => void) => void
  onTestSurpriseReady: (handler: () => void) => void
  onTestFeederReady: (handler: () => void) => void
  onTestMermaidReady: (handler: () => void) => void
  onTestCongaReady: (handler: () => void) => void
  onTestSheldonReady: (handler: () => void) => void
  onTestShrimpReady: (handler: () => void) => void
  onTestPeriscopeReady: (handler: () => void) => void
  onTestRaveReady: (handler: () => void) => void
  onTestCatPawReady: (handler: () => void) => void
  onTestTurtleReady: (handler: () => void) => void
  onTestGameReady: (handler: (kind: GameKind) => void) => void
  hatch: HatchDirector
  /** Test mode only: force a night phase instead of reading the sky. */
  nightOverride?: NightPhase | null
}) {
  const tankRef = useRef<HTMLDivElement | null>(null)
  const phoneRef = useRef<HTMLDivElement | null>(null)
  const hookRef = useRef<HTMLDivElement | null>(null)
  const spriteRefs = useRef(new Map<number, HTMLDivElement>())
  const swimmersRef = useRef(new Map<number, Swimmer>())
  const tankInteractionRef = useRef<TankInteraction | null>(null)
  // Tap personalities (creatureTaps.ts): per-creature tap memory + the move
  // in flight, the `move-*` class currently on each sprite, and the creature
  // list for hit-testing a tap without re-creating the handler.
  const creatureTapsRef = useRef(new Map<number, CreatureTapState>())
  const creatureMoveClassRef = useRef(new Map<number, CreatureMoveKind>())
  const creaturesListRef = useRef<AquariumCreature[]>(creatures)
  creaturesListRef.current = creatures
  const plantsRef = useRef<TankPlantsHandle | null>(null)
  // Night mode (nightMode.ts): the sky decides the phase, re-checked every
  // 30 s; test mode can force one. Each fish's tap-to-wake lives in wakeUntilRef.
  const [skyPhase, setSkyPhase] = useState<NightPhase>(() => getNightPhase(Date.now()))
  const nightPhase: NightPhase = nightOverride ?? skyPhase
  const nightPhaseRef = useRef<NightPhase>(nightPhase)
  const wakeUntilRef = useRef(new Map<number, number>())
  // Who is in view and who is in the wings (tankCast.ts), and the danio
  // school's roaming point (danioSchool.ts).
  const swimmerCastRef = useRef(createCast())
  const floorCastRef = useRef(createCast())
  const schoolRef = useRef<School | null>(null)
  const tankInteractionWasActiveRef = useRef(false)
  const tankPointerStartRef = useRef<TankPointerStart | null>(null)
  const frameRef = useRef<number | null>(null)
  const lastTimeRef = useRef(0)
  const latestEventIdRef = useRef<number | null>(null)
  const fishTextActiveUntilRef = useRef<number | null>(null)
  const fishTextWasActiveRef = useRef(false)
  const feedingFrenzyRef = useRef<FeedingFrenzy | null>(null)
  const tankSurpriseRef = useRef<TankSurprise | null>(null)
  // The four tank games (TankGames.tsx): hide and seek, the bottle, the
  // stakeout and the duck. `busy()` counts as a headline event everywhere below.
  const tankGamesRef = useRef<TankGamesHandle | null>(null)
  const mermaidVisitRef = useRef<MermaidVisit | null>(null)
  const mermaidNodeRef = useRef<HTMLDivElement | null>(null)
  // The Cat Paw (catPaw.ts): the visit, its DOM node, where the saving tap
  // landed, and which phase the node was last styled for.
  const catPawRef = useRef<CatPawVisit | null>(null)
  /** Where the paw is and what it is lunging at while it hunts (created when the dip ends). */
  const catPawHuntRef = useRef<CatPawHunt | null>(null)
  const catPawNodeRef = useRef<HTMLDivElement | null>(null)
  const catPawTapRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const catPawLastPhaseRef = useRef<CatPawPhase | 'hidden'>('hidden')
  const catPawReportedRef = useRef(false)
  /** Set once the paw has broken the surface (splash + "tap it!" notice). */
  const catPawDippedRef = useRef(false)
  // Gus the Turtle (turtleCrossing.ts): server state via ref so the tick never
  // re-arms on a poll; a test-mode override; his tap; the pearl.
  const turtleRef = useRef<AquariumTurtle | null>(turtle)
  const turtleFetchedAtRef = useRef(performance.now())
  const turtleTestRef = useRef<AquariumTurtle | null>(null)
  const turtleTestStartedAtRef = useRef(0)
  const turtleNodeRef = useRef<HTMLDivElement | null>(null)
  const turtleTapRef = useRef<TurtleTap | null>(null)
  // Who spoke the last hungry line (hungryLines.ts), so the characters take turns;
  // when lines are allowed, from the poll; and today's count where there is no storage.
  const lastHungryTalkerRef = useRef<TalkerId | null>(null)
  const hungryLineScheduleRef = useRef<HungryLineSchedule>(readHungryLineSchedule(hungryLines))
  const hungryLineLogRef = useRef<HungryLineLog>(parseHungryLineLog(null))
  useEffect(() => {
    hungryLineScheduleRef.current = readHungryLineSchedule(hungryLines)
  }, [hungryLines])
  const turtlePearlNodeRef = useRef<HTMLButtonElement | null>(null)
  const turtlePearlClaimedRef = useRef(false)
  // The plecostomus (pleco.ts): his own clock, kept across remounts and reloads.
  const plecoStatesRef = useRef(new Map<number, PlecoState>())
  const turtleLastHidingRef = useRef(false)
  /** Which fish is worrying out loud about the cat right now (class on its sprite). */
  const catPawSpeechRef = useRef<CatPawSpeech | null>(null)
  const congaRef = useRef<CongaLine | null>(null)
  const congaTrailRef = useRef<CongaTrailSample[]>([])
  const windowWasherRef = useRef<WindowWasherVisit | null>(null)
  const sheldonNodeRef = useRef<HTMLDivElement | null>(null)
  const sheldonFinishUntilRef = useRef(0)
  const sheldonScrubbingRef = useRef(false)
  const sheldonNoticeTimeoutRef = useRef(0)
  const algaeSmudgesRef = useRef<AlgaeSmudge[]>([])
  const algaeCleanedRef = useRef<Map<string, number>>(new Map())
  const algaeDateKeyRef = useRef('')
  const algaeNodeRefs = useRef(new Map<string, HTMLElement>())
  const shrimpRuntimesRef = useRef(new Map<ShrimpMorph, ShrimpRuntime>())
  const shrimpNodeRefs = useRef(new Map<ShrimpMorph, HTMLDivElement>())
  const shrimpBagRef = useRef<ShrimpReactionKind[]>([])
  const shrimpLastReactionRef = useRef<ShrimpReactionKind | null>(null)
  const shrimpLeaveTimeoutsRef = useRef(new Map<ShrimpMorph, number>())
  const submarineRef = useRef<SubmarineVisit | null>(null)
  const submarineNodeRef = useRef<HTMLDivElement | null>(null)
  const submarineHullRef = useRef<HTMLDivElement | null>(null)
  const submarineFlashRef = useRef<HTMLDivElement | null>(null)
  const diverNodeRefs = useRef<Array<HTMLDivElement | null>>([])
  const submarinePhaseRef = useRef<SubmarinePhase | null>(null)
  const submarineFlashesSeenRef = useRef(0)
  const submarineSnapHandledRef = useRef(false)
  const submarineNoticeTimeoutRef = useRef(0)
  const onPeriscopePhotoRef = useRef(onPeriscopePhoto)
  const testModeRef = useRef(testMode)
  const feederActiveRef = useRef(false)
  const manualFishHookRef = useRef<ManualFishHookDrop | null>(null)
  const automaticFishHookRef = useRef<AutomaticFishHookCycle | null>(null)
  const hookSoundPlayedRef = useRef(false)
  const hookTakeRequestedCyclesRef = useRef(new Set<string>())
  const hookCaptureRef = useRef<AquariumHookCapture | null>(null)
  const sceneMountedRef = useRef(true)
  const onHookTakeRef = useRef(onHookTake)
  const onHookCaptureFinishedRef = useRef(onHookCaptureFinished)
  const bubbleTimeoutsRef = useRef(new Set<number>())
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [bursts, setBursts] = useState<BubbleBurst[]>([])
  const [food, setFood] = useState<FallingFood[]>([])
  const [ambientBubbles, setAmbientBubbles] = useState<AmbientBubble[]>([])
  const [hearts, setHearts] = useState<FloatingHeart[]>([])
  const [feedNotice, setFeedNotice] = useState('')
  const [tankSurprise, setTankSurprise] = useState<TankSurprise | null>(null)
  const [feeder, setFeeder] = useState<CelebrationFeeder | null>(null)

  // The Fish Tank Rave (discoRave.ts). State drives the render; the refs let
  // the tick loop and the event schedulers read it without re-subscribing.
  const [rave, setRave] = useState<RaveState>(idleRaveState)
  const raveRef = useRef<RaveState>(idleRaveState)
  const ravePreviousPhaseRef = useRef<RaveState['phase']>('hidden')
  const raveMoodRef = useRef(mood)
  const lastFeedEndedAtRef = useRef<number | null>(null)
  const raveTrackRef = useRef<RaveTrack | null>(null)
  const danceSpotsRef = useRef(new Map<number, { x: number; y: number }>())
  const dispatchRave = useCallback((event: RaveEvent) => {
    setRave((current) => reduceRave(current, event, performance.now()))
  }, [])
  const maybeOfferDiscoBall = useCallback(() => {
    const now = performance.now()
    if (shouldOfferDiscoBall({ mood: raveMoodRef.current, lastFeedEndedAt: lastFeedEndedAtRef.current, now, phase: raveRef.current.phase })) {
      lastFeedEndedAtRef.current = null
      dispatchRave({ kind: 'offer' })
    }
  }, [dispatchRave])
  const [algaeSmudges, setAlgaeSmudges] = useState<AlgaeSmudge[]>([])
  const [algaeFading, setAlgaeFading] = useState<AlgaeSmudge[]>([])
  const [shrimpCrew, setShrimpCrew] = useState<ShrimpPresence[]>([])
  const [shrimpForcedUntil, setShrimpForcedUntil] = useState(0)
  const onCelebrationFeedDoneRef = useRef(onCelebrationFeedDone)

  useEffect(() => {
    onHookTakeRef.current = onHookTake
    onHookCaptureFinishedRef.current = onHookCaptureFinished
    onCelebrationFeedDoneRef.current = onCelebrationFeedDone
    onPeriscopePhotoRef.current = onPeriscopePhoto
    testModeRef.current = testMode
  }, [onCelebrationFeedDone, onHookCaptureFinished, onHookTake, onPeriscopePhoto, testMode])

  useEffect(() => {
    sceneMountedRef.current = true
    return () => {
      sceneMountedRef.current = false
      if (hookCaptureRef.current) {
        const capture = hookCaptureRef.current
        hookCaptureRef.current = null
        onHookCaptureFinishedRef.current(capture)
      }
    }
  }, [])

  // Browsers block audio until the page is touched once; warming the audio
  // context and MP3 elements on first interaction makes delayed sounds work.
  useEffect(() => {
    const unlock = () => {
      getAudioContext()
      unlockTankAudio()
    }
    window.addEventListener('pointerdown', unlock, { passive: true })
    return () => window.removeEventListener('pointerdown', unlock)
  }, [])

  useEffect(() => {
    const activeUntil = fishTextActiveUntil ? parseUtcLikeTimestamp(fishTextActiveUntil) : null
    const isActive = activeUntil !== null && Date.now() < activeUntil
    fishTextActiveUntilRef.current = activeUntil
    if (isActive && !fishTextWasActiveRef.current) {
      playTankCue('phone-buzz')
    }
    fishTextWasActiveRef.current = isActive
  }, [fishTextActiveUntil])

  useEffect(() => {
    let timeoutId = 0
    const schedule = () => {
      const delay = mood === 'happy' ? randomBetween(2, 4) * 60_000 : randomBetween(5, 9) * 60_000
      timeoutId = window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          playTankCue('tank-bubble', { scale: mood === 'happy' ? 1.2 : 0.8 })
        }
        schedule()
      }, delay)
    }
    schedule()
    return () => window.clearTimeout(timeoutId)
  }, [mood])

  // A happy tank has a voice: hums and the odd little cheer. The hungry end of
  // the scale used to complain and grumble here too; that is switched off in
  // tankMood.ts (hungryTankCries), and the effect below this one has the
  // characters say a line instead. The mood table sets how loud and how often.
  useEffect(() => {
    const behavior = getTankMoodBehavior(mood)
    if (!moodHasVocal(behavior.vocalStyle)) return undefined

    let timeoutId = 0
    let firstCall = true
    const schedule = () => {
      const normalDelay = randomBetween(behavior.vocalIntervalMinMs, behavior.vocalIntervalMaxMs)
      const delay = firstCall
        ? Math.min(normalDelay, mood === 'sad' ? randomBetween(8_000, 18_000) : mood === 'happy' ? randomBetween(16_000, 32_000) : normalDelay)
        : normalDelay
      firstCall = false
      timeoutId = window.setTimeout(() => {
        if (document.visibilityState === 'visible') {
          const cue = moodVocalCue(behavior.vocalStyle, Math.random())
          if (cue) playTankCue(cue, { volume: behavior.vocalVolume })
        }
        schedule()
      }, delay)
    }
    schedule()
    return () => window.clearTimeout(timeoutId)
  }, [mood])

  // A hungry tank asks for food in words (hungryLines.ts): inside the window
  // set in Parent setup, at most so many times a day and so far apart, one of
  // the characters that is in the tank says a short recorded line, taking
  // turns, with the words shown while it plays.
  useEffect(() => {
    const tier = hungryTier(mood)
    if (!tier) return undefined

    let captionTimeout = 0
    const check = () => {
      if (document.visibilityState !== 'visible') return
      const now = Date.now()
      const clock = householdClock(now)
      let log: HungryLineLog
      try {
        log = parseHungryLineLog(window.localStorage.getItem(hungryLineLogKey))
      } catch {
        // No storage here: the count lasts only as long as the page.
        log = hungryLineLogRef.current
      }
      if (!hungryLineDue(hungryLineScheduleRef.current, log, clock, now)) return

      const present = presentTalkers({
        speciesIds: creaturesListRef.current.map((creature) => creature.species_id),
        turtlePhase: (turtleTestRef.current ?? turtleRef.current)?.phase,
      })
      const talker = nextHungryTalker(present, lastHungryTalkerRef.current, Math.random())
      if (!talker) return
      lastHungryTalkerRef.current = talker
      const take = playTankCue(hungryLineCue(talker, tier))
      if (take === null) return
      // Whoever says it comes to the middle to say it (tankStage.ts).
      tankStage.take(talker, { speakMs: 5_000, holdMs: 2_500 }, now)

      const said = noteHungryLine(log, clock, now)
      hungryLineLogRef.current = said
      try {
        window.localStorage.setItem(hungryLineLogKey, JSON.stringify(said))
      } catch {
        // Kept in memory above.
      }
      const caption = hungryLineCaption(talker, tier, take)
      if (caption) {
        // Shown only where no other notice is up, and taken down only if it is still this one.
        setFeedNotice((current) => current || caption)
        window.clearTimeout(captionTimeout)
        captionTimeout = window.setTimeout(() => setFeedNotice((current) => (current === caption ? '' : current)), 6_000)
      }
    }
    const intervalId = window.setInterval(check, hungryLineCheckMs)
    return () => {
      window.clearInterval(intervalId)
      window.clearTimeout(captionTimeout)
    }
  }, [mood])

  useEffect(() => {
    if (!tankRef.current) return undefined

    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width)
      const height = Math.floor(entry.contentRect.height)
      setSize((current) => (current.width === width && current.height === height ? current : { width, height }))
    })

    observer.observe(tankRef.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => setSkyPhase(getNightPhase(Date.now())), 30_000)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    nightPhaseRef.current = nightPhase
    if (nightPhase === 'day') wakeUntilRef.current.clear()
  }, [nightPhase])

  const triggerTankTap = useCallback((x: number, y: number) => {
    // A knock on the glass startles the conga apart: the tap reaction takes
    // over and the line simply never re-forms. Free comedy.
    congaRef.current = null
    congaTrailRef.current = []
    plantsRef.current?.poke(x, y)
    if (nightPhaseRef.current !== 'day') {
      // A knock wakes the fish near it for a little while (nightMode.ts).
      const now = Date.now()
      const reach = Math.max(170, tankRef.current ? tankRef.current.clientWidth * 0.28 : 0)
      for (const [id, swimmer] of swimmersRef.current) {
        if (Math.hypot(swimmer.x - x, swimmer.y - y) > reach) continue
        const until = now + randomBetween(wakeMinMs, wakeMaxMs)
        wakeUntilRef.current.set(id, Math.max(wakeUntilRef.current.get(id) ?? 0, until))
      }
    }
    // A tap ON a creature is personal (creatureTaps.ts): that one makes its
    // own move; the knock still reaches the rest of the glass below.
    const width = tankRef.current?.clientWidth ?? 0
    const targets: { id: number; species: string; x: number; y: number; size: number }[] = []
    for (const creature of creaturesListRef.current) {
      const swimmer = swimmersRef.current.get(creature.id)
      if (!swimmer) continue
      targets.push({ id: creature.id, species: creature.species_id, x: swimmer.x, y: swimmer.y, size: getCreatureSize(creature, width) })
    }
    const tapped = findTappedCreature(targets, x, y)
    if (tapped) {
      const state = registerCreatureTap(creatureTapsRef.current.get(tapped.id) ?? null, tapped.species, { x, y }, tapped, performance.now())
      creatureTapsRef.current.set(tapped.id, state)
      const notice = state.move ? describeCreatureMove(tapped.species, state.move.kind) : null
      if (notice) {
        setFeedNotice(notice)
        const noticeTimeout = window.setTimeout(() => {
          setFeedNotice('')
          bubbleTimeoutsRef.current.delete(noticeTimeout)
        }, 2_800)
        bubbleTimeoutsRef.current.add(noticeTimeout)
      }
    }
    tankInteractionRef.current = registerTankTap(tankInteractionRef.current, x, y, performance.now())
  }, [])

  const handleTankPointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return
    const target = event.target
    if (target instanceof Element && target.closest('[data-aquarium-control]')) return

    const rect = event.currentTarget.getBoundingClientRect()
    tankPointerStartRef.current = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      localY: event.clientY - rect.top,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }, [])

  const handleTankPointerUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const start = tankPointerStartRef.current
    if (!start || start.pointerId !== event.pointerId) return
    tankPointerStartRef.current = null

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    const rect = event.currentTarget.getBoundingClientRect()
    const deltaX = event.clientX - start.clientX
    const deltaY = event.clientY - start.clientY
    const travel = Math.hypot(deltaX, deltaY)
    const topExitDepth = Math.max(54, rect.height * 0.07)
    const bottomExitDepth = Math.max(84, rect.height * 0.16)

    if (immersive && start.localY <= topExitDepth && travel <= 24) {
      onExitImmersive()
      return
    }

    if (
      immersive
      && start.localY >= rect.height - bottomExitDepth
      && deltaY <= -72
      && Math.abs(deltaY) > Math.abs(deltaX) * 1.15
    ) {
      onExitImmersive()
      return
    }

    if (travel > 24) return
    const x = Math.min(Math.max(event.clientX - rect.left, 0), rect.width)
    const y = Math.min(Math.max(event.clientY - rect.top, 0), rect.height)
    triggerTankTap(x, y)
  }, [immersive, onExitImmersive, triggerTankTap])

  const handleTankPointerCancel = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (tankPointerStartRef.current?.pointerId === event.pointerId) {
      tankPointerStartRef.current = null
    }
  }, [])

  const handleTankKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && immersive) {
      event.preventDefault()
      onExitImmersive()
      return
    }
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    triggerTankTap(size.width / 2, size.height / 2)
  }, [immersive, onExitImmersive, size.height, size.width, triggerTankTap])

  const startFeedingAnimation = useCallback((message: string, seedId: number) => {
    if (size.width <= 0 || size.height <= 0) return

    const centerX = randomBetween(size.width * 0.38, size.width * 0.62)
    const surfaceY = Math.max(34, size.height * 0.12)
    const now = performance.now()
    feedingFrenzyRef.current = {
      startedAt: now,
      until: now + 5600,
      centerX,
      surfaceY,
    }

    setFeedNotice(message)
    playTankCue('feed-splash')
    const noticeTimeout = window.setTimeout(() => setFeedNotice(''), 3600)
    bubbleTimeoutsRef.current.add(noticeTimeout)
    const happySoundTimeout = window.setTimeout(() => {
      playTankCue('fish-content-sigh')
    }, 9000)
    bubbleTimeoutsRef.current.add(happySoundTimeout)

    const foodDrops = Array.from({ length: 34 }, (_, index) => ({
      id: seedId * 1000 + index,
      x: centerX + randomBetween(-size.width * 0.24, size.width * 0.24),
      y: randomBetween(-26, 24),
      targetY: randomBetween(size.height * 0.14, size.height * 0.38),
      size: randomBetween(5, 10),
      delayMs: index * 34 + randomBetween(0, 110),
      driftX: randomBetween(-34, 34),
    }))
    setFood((current) => [...current, ...foodDrops].slice(-70))

    for (const swimmer of swimmersRef.current.values()) {
      swimmer.targetX = centerX + randomBetween(-size.width * 0.18, size.width * 0.18)
      swimmer.targetY = surfaceY + randomBetween(0, size.height * 0.16)
      swimmer.pauseUntil = 0
      swimmer.moodBoostUntil = now + 5800
      swimmer.speed = randomBetween(0.12, 0.18)
    }

    const foodTimeout = window.setTimeout(() => {
      setFood((current) => current.filter((item) => !foodDrops.some((drop) => drop.id === item.id)))
    }, 5200)
    bubbleTimeoutsRef.current.add(foodTimeout)
  }, [size.height, size.width])

  useEffect(() => {
    onTestFeedReady(() => startFeedingAnimation('Test feeding time!', Date.now()))
    return () => onTestFeedReady(() => undefined)
  }, [onTestFeedReady, startFeedingAnimation])

  // A fresh chore completion drops the celebration feeder into the tank.
  useEffect(() => {
    if (!celebrationFeedToken) return
    setFeeder({ token: celebrationFeedToken, tapsLeft: celebrationFeederTaps, shakeSeq: 0, exiting: false })
  }, [celebrationFeedToken])

  // Ref mirror so long-lived schedulers can check the feeder without
  // restarting their timers every time it mounts or leaves.
  useEffect(() => {
    feederActiveRef.current = feeder !== null
  }, [feeder])

  const retireFeeder = useCallback((token: number) => {
    setFeeder((current) =>
      current && current.token === token && !current.exiting ? { ...current, exiting: true } : current,
    )
    const removeTimeout = window.setTimeout(() => {
      setFeeder((current) => (current && current.token === token ? null : current))
      onCelebrationFeedDoneRef.current()
      bubbleTimeoutsRef.current.delete(removeTimeout)
    }, 2_100)
    bubbleTimeoutsRef.current.add(removeTimeout)
  }, [])

  // The empty canister floats away shortly after the last shake, and an
  // untouched canister quietly retires so it never lingers on the kiosk.
  useEffect(() => {
    if (!feeder || feeder.exiting) return undefined
    const idleTimeout = window.setTimeout(
      () => retireFeeder(feeder.token),
      feeder.tapsLeft === 0 ? 1_600 : celebrationFeederIdleMs,
    )
    return () => window.clearTimeout(idleTimeout)
  }, [feeder, retireFeeder])

  const handleFeederTap = useCallback(() => {
    if (!feeder || feeder.exiting || feeder.tapsLeft <= 0) return
    if (size.width <= 0 || size.height <= 0) return

    const tapsLeft = feeder.tapsLeft - 1
    setFeeder({ ...feeder, tapsLeft, shakeSeq: feeder.shakeSeq + 1 })

    const now = performance.now()
    const centerX = size.width / 2 + randomBetween(-size.width * 0.05, size.width * 0.05)
    const mouthY = Math.min(size.height * 0.26, 172)
    feedingFrenzyRef.current = {
      startedAt: now,
      until: now + 4_600,
      centerX,
      surfaceY: Math.min(size.height * 0.4, mouthY + 145),
    }

    const seedId = Date.now()
    const foodDrops: FallingFood[] = Array.from({ length: 15 }, (_, index) => ({
      id: seedId * 100 + index,
      x: centerX + randomBetween(-size.width * 0.1, size.width * 0.1),
      y: mouthY + randomBetween(-18, 14),
      targetY: randomBetween(size.height * 0.24, size.height * 0.54),
      size: randomBetween(5, 10),
      delayMs: index * 26 + randomBetween(0, 90),
      driftX: randomBetween(-30, 30),
    }))
    setFood((current) => [...current, ...foodDrops].slice(-70))

    for (const swimmer of swimmersRef.current.values()) {
      swimmer.targetX = centerX + randomBetween(-size.width * 0.16, size.width * 0.16)
      swimmer.targetY = feedingFrenzyRef.current.surfaceY + randomBetween(0, size.height * 0.16)
      swimmer.pauseUntil = 0
      swimmer.moodBoostUntil = now + 4_800
      swimmer.speed = randomBetween(0.12, 0.18)
    }

    // The shaker has its own tin-rattle-and-jackpot clip; the chime and the
    // big feeding splash stay with the chore-driven feed so the two moments
    // sound different.
    playTankCue('feeder-shake')

    if (tapsLeft === 0) {
      // The feeder's own hint says goodbye; just queue the happy chorus.
      const happyTimeout = window.setTimeout(() => playTankCue('fish-content-sigh'), 5_200)
      bubbleTimeoutsRef.current.add(happyTimeout)
    }

    const foodTimeout = window.setTimeout(() => {
      setFood((current) => current.filter((item) => !foodDrops.some((drop) => drop.id === item.id)))
      bubbleTimeoutsRef.current.delete(foodTimeout)
    }, 5_200)
    bubbleTimeoutsRef.current.add(foodTimeout)
  }, [feeder, size.height, size.width])

  useEffect(() => {
    onTestFeederReady(() => setFeeder({ token: Date.now(), tapsLeft: celebrationFeederTaps, shakeSeq: 0, exiting: false }))
    return () => onTestFeederReady(() => undefined)
  }, [onTestFeederReady])

  const startTankSurprise = useCallback((forcedKind?: TankSurpriseKind) => {
    if (size.width <= 0 || size.height <= 0) return
    const kind = forcedKind ?? pickTankSurpriseKind(mood)
    const now = performance.now()
    const surprise: TankSurprise = {
      id: Date.now(),
      kind,
      startedAt: now,
      until: now + 9_500,
    }
    tankSurpriseRef.current = surprise
    setTankSurprise(surprise)

    const isTreasure = kind === 'disco-pearl'
    const isCoin = kind === 'gold-coin'
    setFeedNotice(tankSurpriseCopy[kind])
    if (isTreasure) {
      playTankCue('pearl-shimmer')
      const cheerTimeout = window.setTimeout(() => playTankCue('small-creature-happy'), 900)
      bubbleTimeoutsRef.current.add(cheerTimeout)
    } else if (isCoin) {
      playTankCue('coin-clink')
    } else {
      playTankCue('boot-splodge')
    }

    // Pearl: a gold bubble storm. Doubloon: a modest gold fizz. Boot: murk.
    const surpriseBursts: BubbleBurst[] = Array.from({ length: isTreasure ? 30 : isCoin ? 14 : 18 }, (_, index) => ({
      id: surprise.id * 100 + index,
      x: randomBetween(size.width * 0.24, size.width * 0.76),
      y: randomBetween(size.height * 0.36, size.height * 0.82),
      size: randomBetween(isTreasure || isCoin ? 10 : 16, isTreasure ? 28 : isCoin ? 22 : 46),
      tone: isTreasure || isCoin ? 'gold' : 'murk',
    }))
    setBursts((current) => [...current, ...surpriseBursts].slice(-44))

    const surpriseHearts: FloatingHeart[] = isTreasure || isCoin
      ? Array.from({ length: isTreasure ? 12 : 4 }, (_, index) => ({
        id: surprise.id * 1000 + index,
        x: randomBetween(size.width * 0.16, size.width * 0.84),
        y: randomBetween(size.height * 0.25, size.height * 0.72),
        size: randomBetween(17, 31),
        delayMs: index * 120,
      }))
      : []
    if (surpriseHearts.length > 0) {
      setHearts((current) => [...current, ...surpriseHearts].slice(-24))
    }

    for (const swimmer of swimmersRef.current.values()) {
      swimmer.pauseUntil = 0
      if (isTreasure) {
        swimmer.moodBoostUntil = now + 9_200
        swimmer.speed = randomBetween(0.09, 0.16)
      } else if (isCoin) {
        swimmer.moodBoostUntil = now + 4_000
      }
    }

    const clearTimeoutId = window.setTimeout(() => {
      if (tankSurpriseRef.current?.id === surprise.id) {
        tankSurpriseRef.current = null
        setTankSurprise(null)
        setFeedNotice('')
      }
      setBursts((current) => current.filter((burst) => !surpriseBursts.some((item) => item.id === burst.id)))
      if (surpriseHearts.length > 0) {
        setHearts((current) => current.filter((heart) => !surpriseHearts.some((item) => item.id === heart.id)))
      }
      bubbleTimeoutsRef.current.delete(clearTimeoutId)
    }, 9_500)
    bubbleTimeoutsRef.current.add(clearTimeoutId)
  }, [mood, size.height, size.width])

  useEffect(() => {
    onTestSurpriseReady(() => startTankSurprise(pickTankSurpriseKind(mood)))
    return () => onTestSurpriseReady(() => undefined)
  }, [mood, onTestSurpriseReady, startTankSurprise])

  // Tank surprises fire at every mood on the same schedule (every 45–135 min,
  // first one 25–45 min after the tank is first opened) and always open on a ten-minute wall-clock
  // slot (:00, :10, :20, ...) — see tankSurprise.ts. A well-fed tank finds
  // treasure, a middling day turns up a doubloon, a miserable tank dredges up
  // the boot (pickTankSurpriseKind). Mood picks the prop, never whether it
  // happens. If another headline event is on screen at the slot, the chest
  // waits for the next slot rather than popping up at :13.
  useEffect(() => {
    // Due times live on the shared event clock (eventClock.ts), so a mood
    // change or remount re-arms to the SAME due time instead of a fresh short
    // first delay. Mood still picks the prize at the moment the chest opens.
    let timeoutId = 0
    const arm = (at: number) => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(fire, Math.max(0, at - Date.now()))
    }
    const fire = () => {
      const now = Date.now()
      const blocked = tankSurpriseRef.current !== null
        || mermaidVisitRef.current !== null
        || catPawRef.current !== null
        || congaRef.current !== null
        || hookCaptureRef.current !== null
        || feedingFrenzyRef.current !== null
        || feederActiveRef.current
        || isWindowWasherBusy(windowWasherRef.current)
        || submarineRef.current !== null
        || raveRef.current.phase !== 'hidden'
        || tankGamesRef.current?.busy() === true
      if (document.visibilityState !== 'visible' || blocked) {
        arm(now + delayToNextTankSurpriseSlot(now))
        return
      }
      const gap = eventClock.gapRemaining(now, 'chest')
      if (gap > 0) {
        arm(now + alignDelayToTankSurpriseSlot(now, gap))
        return
      }
      startTankSurprise(pickTankSurpriseKind(mood))
      eventClock.fired('chest', now, pickTankSurpriseDelay(now, false))
      arm(eventClock.dueAt('chest', Date.now(), () => pickTankSurpriseDelay(Date.now(), false)))
    }
    arm(eventClock.dueAt('chest', Date.now(), () => pickTankSurpriseDelay(Date.now(), true)))
    return () => window.clearTimeout(timeoutId)
  }, [mood, startTankSurprise])

  const startMermaidVisit = useCallback(() => {
    if (size.width <= 0 || size.height <= 0) return
    const now = performance.now()
    if (getMermaidPosition(mermaidVisitRef.current, size.width, size.height, now).visible) return

    mermaidVisitRef.current = createMermaidVisit(now)
    playMermaidShimmer()
    playTankCue('mermaid-call')
    setFeedNotice('A mermaid is passing through! 🧜‍♀️')
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice('')
      bubbleTimeoutsRef.current.delete(noticeTimeout)
    }, 4_200)
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [size.height, size.width])

  // Tapping the mermaid earns a wave: she pauses, waves, and showers hearts.
  // Extra taps mid-wave (or past her wave budget) get a single heart puff so
  // canister-style mashing can't pin her to the glass.
  const handleMermaidTap = useCallback(() => {
    const visit = mermaidVisitRef.current
    if (!visit || size.width <= 0 || size.height <= 0) return
    const now = performance.now()
    const position = getMermaidPosition(visit, size.width, size.height, now)
    if (!position.visible) return

    const waved = registerMermaidWave(visit, now)
    const gotFullWave = waved !== visit
    mermaidVisitRef.current = waved

    const heartSeed = Math.floor(now) * 100 + 70_000
    const tapHearts: FloatingHeart[] = Array.from({ length: gotFullWave ? 6 : 1 }, (_, index) => ({
      id: heartSeed + index,
      x: position.x + randomBetween(-44, 44),
      y: position.y + randomBetween(-36, 18),
      size: randomBetween(16, 28),
      delayMs: index * 90,
    }))
    setHearts((current) => [...current, ...tapHearts].slice(-24))
    const heartsTimeout = window.setTimeout(() => {
      setHearts((current) => current.filter((heart) => !tapHearts.some((item) => item.id === heart.id)))
      bubbleTimeoutsRef.current.delete(heartsTimeout)
    }, 3_600)
    bubbleTimeoutsRef.current.add(heartsTimeout)

    if (gotFullWave) {
      playMermaidShimmer()
      const waveBursts: BubbleBurst[] = Array.from({ length: 8 }, (_, index) => ({
        id: heartSeed + 500 + index,
        x: position.x + randomBetween(-56, 56),
        y: position.y + randomBetween(-16, 48),
        size: randomBetween(10, 22),
        tone: 'gold',
      }))
      setBursts((current) => [...current, ...waveBursts].slice(-44))
      const burstsTimeout = window.setTimeout(() => {
        setBursts((current) => current.filter((burst) => !waveBursts.some((item) => item.id === burst.id)))
        bubbleTimeoutsRef.current.delete(burstsTimeout)
      }, 2_600)
      bubbleTimeoutsRef.current.add(burstsTimeout)
    }
  }, [size.height, size.width])

  useEffect(() => {
    onTestMermaidReady(startMermaidVisit)
    return () => onTestMermaidReady(() => undefined)
  }, [onTestMermaidReady, startMermaidVisit])

  // The mermaid schedules herself at every mood on the same clock. If another
  // headline event has the floor when she is due she
  // retries shortly rather than skipping a whole repeat window. A mood change
  // mid-visit lets her finish — only unmount clears her.
  useEffect(() => {
    // Shared event clock (eventClock.ts): re-running this effect keeps the same due time.
    const profile = getMermaidScheduleProfile(mood)
    let timeoutId = 0
    const arm = (at: number) => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(fire, Math.max(0, at - Date.now()))
    }
    const fire = () => {
      const now = Date.now()
      const blocked = tankSurpriseRef.current !== null
        || congaRef.current !== null
        || hookCaptureRef.current !== null
        || feedingFrenzyRef.current !== null
        || feederActiveRef.current
        || mermaidVisitRef.current !== null
        || catPawRef.current !== null
        || isWindowWasherBusy(windowWasherRef.current)
        || submarineRef.current !== null
        || raveRef.current.phase !== 'hidden'
        || tankGamesRef.current?.busy() === true
      if (document.visibilityState !== 'visible' || blocked) {
        arm(now + randomBetween(mermaidRetryMinMs, mermaidRetryMaxMs))
        return
      }
      const gap = eventClock.gapRemaining(now, 'mermaid')
      if (gap > 0) {
        arm(now + gap + randomBetween(mermaidRetryMinMs, mermaidRetryMaxMs))
        return
      }
      startMermaidVisit()
      eventClock.fired('mermaid', now, randomBetween(profile.repeatDelayMinMs, profile.repeatDelayMaxMs))
      arm(eventClock.dueAt('mermaid', Date.now(), () => randomBetween(profile.repeatDelayMinMs, profile.repeatDelayMaxMs)))
    }
    arm(eventClock.dueAt('mermaid', Date.now(), () => randomBetween(profile.firstDelayMinMs, profile.firstDelayMaxMs)))
    return () => window.clearTimeout(timeoutId)
  }, [mood, startMermaidVisit])

  useEffect(() => () => {
    mermaidVisitRef.current = null
  }, [])

  // ---- The Cat Paw (V4) ------------------------------------------------
  // The visit opens with a five-minute warning: the fish go wary, one of them
  // texts the family ("HELP HELP THE CAT IS COMING"), and only then does the
  // paw dip (splash + notice fire from the frame loop when the phase flips).
  // Starting it again during the warning hurries the paw in (test panel).
  const startCatPaw = useCallback(() => {
    if (size.width <= 0 || size.height <= 0) return
    const now = performance.now()
    const current = catPawRef.current
    if (current && !isCatPawOver(current, now)) {
      const hurried = hurryCatPaw(current, now)
      if (hurried !== current) catPawRef.current = hurried
      return
    }
    const visit = createCatPawVisit(now, mood)
    catPawRef.current = visit
    catPawHuntRef.current = null
    catPawReportedRef.current = false
    catPawDippedRef.current = false
    catPawLastPhaseRef.current = 'hidden'
    setFeedNotice(`The fish look nervous… something's coming in ${describeCatPawWarning(getCatPawWarningSecondsLeft(visit, now))} 🐾`)
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice('')
      bubbleTimeoutsRef.current.delete(noticeTimeout)
    }, 6_000)
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [mood, size.height, size.width])

  const handleCatPawTap = useCallback((clientX: number, clientY: number) => {
    const visit = catPawRef.current
    const tank = tankRef.current
    if (!visit || !tank) return
    const now = performance.now()
    const shooed = shooCatPaw(visit, now)
    if (shooed === visit) return
    const rect = tank.getBoundingClientRect()
    catPawTapRef.current = { x: clientX - rect.left, y: clientY - rect.top }
    catPawRef.current = shooed
    playCatPawMrrp()
    setFeedNotice('Shoo! The fish are safe. 🐟')
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice('')
      bubbleTimeoutsRef.current.delete(noticeTimeout)
    }, 3_600)
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [])

  useEffect(() => {
    onTestCatPawReady(startCatPaw)
    return () => onTestCatPawReady(() => undefined)
  }, [onTestCatPawReady, startCatPaw])

  // Same shape as the mermaid's scheduler: shared event clock, retries while
  // another headline event has the floor, finishes if the mood flips mid-visit.
  // A parent can also book the paw for a moment (Settings panel → app setting
  // → tank poll): the clock is pinned so the warning goes out catPawWarningMs
  // before it and the paw dips on the dot. A booking missed by more than the
  // grace (tab hidden, tank asleep) is let go, not served at breakfast.
  useEffect(() => {
    if (catPawScheduledAt !== null) eventClock.pin('cat', catPawScheduledAt - catPawWarningMs, Date.now())
    let timeoutId = 0
    const arm = (at: number) => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(fire, Math.max(0, at - Date.now()))
    }
    const fire = () => {
      const now = Date.now()
      const pinnedAt = eventClock.pinnedAt('cat')
      if (pinnedAt !== undefined && now > pinnedAt + pinGraceMs) {
        arm(eventClock.reschedule('cat', now, randomBetween(catPawRepeatDelayMinMs, catPawRepeatDelayMaxMs)))
        return
      }
      const blocked = tankSurpriseRef.current !== null
        || congaRef.current !== null
        || hookCaptureRef.current !== null
        || feedingFrenzyRef.current !== null
        || feederActiveRef.current
        || mermaidVisitRef.current !== null
        || catPawRef.current !== null
        || isWindowWasherBusy(windowWasherRef.current)
        || submarineRef.current !== null
        || raveRef.current.phase !== 'hidden'
        || tankGamesRef.current?.busy() === true
        || nightPhaseRef.current === 'asleep'
      if (document.visibilityState !== 'visible' || blocked) {
        arm(now + randomBetween(catPawRetryMinMs, catPawRetryMaxMs))
        return
      }
      // A booked paw does not wait out the gap after the last event: it was promised.
      const gap = pinnedAt !== undefined && now >= pinnedAt ? 0 : eventClock.gapRemaining(now, 'cat')
      if (gap > 0) {
        arm(now + gap + randomBetween(catPawRetryMinMs, catPawRetryMaxMs))
        return
      }
      startCatPaw()
      eventClock.fired('cat', now, randomBetween(catPawRepeatDelayMinMs, catPawRepeatDelayMaxMs))
      arm(eventClock.dueAt('cat', Date.now(), () => randomBetween(catPawRepeatDelayMinMs, catPawRepeatDelayMaxMs)))
    }
    arm(eventClock.dueAt('cat', Date.now(), () => randomBetween(catPawFirstDelayMinMs, catPawFirstDelayMaxMs)))
    return () => window.clearTimeout(timeoutId)
  }, [catPawScheduledAt, mood, startCatPaw])

  useEffect(() => () => {
    catPawRef.current = null
    catPawHuntRef.current = null
  }, [])

  // ---- Gus the Turtle (V5) ---------------------------------------------
  useEffect(() => {
    turtleRef.current = turtle
    turtleFetchedAtRef.current = performance.now()
    // A fresh poll says whether the pearl is still there; drop the local claim
    // once the server agrees it is gone.
    if (turtle && !turtle.pearl_waiting) turtlePearlClaimedRef.current = false
  }, [turtle])

  const handleTurtleTap = useCallback(() => {
    const now = performance.now()
    const next = registerTurtleTap(turtleTapRef.current, now)
    if (next === turtleTapRef.current) return
    turtleTapRef.current = next
    playTurtleTuck()
  }, [])

  const handleTurtlePearlTap = useCallback(() => {
    if (turtlePearlClaimedRef.current) return
    turtlePearlClaimedRef.current = true
    const pearl = getTurtlePearlPosition(size.width, size.height, performance.now())
    playTankCue('pearl-shimmer')
    const seed = Math.floor(performance.now()) * 100 + 90_000
    const bursts: BubbleBurst[] = Array.from({ length: 10 }, (_, index) => ({
      id: seed + index,
      x: pearl.x + randomBetween(-40, 40),
      y: pearl.y + randomBetween(-30, 10),
      size: randomBetween(10, 22),
      tone: 'gold',
    }))
    setBursts((current) => [...current, ...bursts].slice(-44))
    const burstsTimeout = window.setTimeout(() => {
      setBursts((current) => current.filter((burst) => !bursts.some((item) => item.id === burst.id)))
      bubbleTimeoutsRef.current.delete(burstsTimeout)
    }, 2_600)
    bubbleTimeoutsRef.current.add(burstsTimeout)
    if (turtleTestRef.current) {
      turtleTestRef.current = { ...turtleTestRef.current, pearl_waiting: false }
      setFeedNotice('You caught Gus\u2019s pearl! ✨')
    } else {
      void onTurtlePearlCatch().then((caught) => {
        setFeedNotice(caught ? 'You caught Gus\u2019s pearl! ✨' : 'Somebody else got the pearl first.')
        const noticeTimeout = window.setTimeout(() => {
          setFeedNotice('')
          bubbleTimeoutsRef.current.delete(noticeTimeout)
        }, 4_000)
        bubbleTimeoutsRef.current.add(noticeTimeout)
      })
    }
  }, [onTurtlePearlCatch, size.height, size.width])

  // Test mode: cycle a local Gus — crossing (and visibly walking: a full
  // crossing in 40 s) → arrived with the pearl → gone.
  const cycleTurtleTest = useCallback(() => {
    const current = turtleTestRef.current
    const now = performance.now()
    if (!current) {
      turtleTestRef.current = { phase: 'crossing', progress: 0.25, progress_at: null, phase_since: null, next_start_at: null, pearl_waiting: false, crossings: 0, eta_hours: 40 / 3_600 }
      turtleTestStartedAtRef.current = now
      turtlePearlClaimedRef.current = false
      setFeedNotice('Test Gus: crossing (40 s). Tap him!')
    } else if (current.phase === 'crossing') {
      turtleTestRef.current = { ...current, phase: 'arrived', progress: 1, pearl_waiting: true, eta_hours: null, crossings: 1 }
      turtlePearlClaimedRef.current = false
      setFeedNotice('Test Gus: arrived — tap the pearl.')
    } else {
      turtleTestRef.current = null
      setFeedNotice('Test Gus: gone.')
    }
    turtleFetchedAtRef.current = now
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice('')
      bubbleTimeoutsRef.current.delete(noticeTimeout)
    }, 3_000)
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [])

  useEffect(() => {
    onTestTurtleReady(cycleTurtleTest)
    return () => onTestTurtleReady(() => undefined)
  }, [onTestTurtleReady, cycleTurtleTest])

  useEffect(() => () => {
    turtleTestRef.current = null
  }, [])

  const endCongaLine = useCallback((lineId: number, withDissolve: boolean) => {
    const line = congaRef.current
    if (!line || line.id !== lineId) return
    congaRef.current = null
    congaTrailRef.current = []
    if (!withDissolve || size.width <= 0 || size.height <= 0) return

    // The line dissolves in a scatter of bubbles and everyone picks a fresh
    // wander target so the party visibly breaks up instead of freezing.
    const dissolveBursts: BubbleBurst[] = []
    for (const [index, creature] of creatures.entries()) {
      if (!line.order.includes(creature.id)) continue
      const swimmer = swimmersRef.current.get(creature.id)
      if (!swimmer) continue
      const spriteSize = getCreatureSize(creature, size.width)
      dissolveBursts.push({
        id: line.id * 100 + index,
        x: swimmer.x,
        y: swimmer.y,
        size: randomBetween(10, 20),
      })
      const next = pickCreatureTarget(creature, size.width, size.height, spriteSize)
      swimmer.targetX = next.x
      swimmer.targetY = next.y
      swimmer.speed = getCreatureCruiseSpeed(creature.species_id)
      swimmer.pauseUntil = 0
    }
    if (dissolveBursts.length === 0) return
    setBursts((current) => [...current, ...dissolveBursts].slice(-44))
    const burstsTimeout = window.setTimeout(() => {
      setBursts((current) => current.filter((burst) => !dissolveBursts.some((item) => item.id === burst.id)))
      bubbleTimeoutsRef.current.delete(burstsTimeout)
    }, 2_600)
    bubbleTimeoutsRef.current.add(burstsTimeout)
  }, [creatures, size.height, size.width])

  // creatures/mood are read through refs so startCongaParty stays referentially
  // stable. The household poll replaces the creatures array every 20s; when this
  // callback depended on it directly, the conga scheduler effect below was torn
  // down and re-armed every 20s with a 45s+ first delay — the line could never
  // form (and any in-progress line was killed within 20s). Weeks in production,
  // zero sightings.
  const congaCreaturesRef = useRef(creatures)
  congaCreaturesRef.current = creatures
  const congaMoodRef = useRef(mood)
  congaMoodRef.current = mood
  const congaSizeRef = useRef(size)
  congaSizeRef.current = size

  const startCongaParty = useCallback(() => {
    const currentSize = congaSizeRef.current
    if (currentSize.width <= 0 || currentSize.height <= 0) return
    if (congaRef.current) return
    const line = startCongaLine(congaCreaturesRef.current, congaMoodRef.current, performance.now())
    if (!line) return

    congaRef.current = line
    congaTrailRef.current = []
    playTankCue('conga-whistle')
    const endTimeout = window.setTimeout(() => {
      endCongaLine(line.id, true)
      bubbleTimeoutsRef.current.delete(endTimeout)
    }, line.durationMs)
    bubbleTimeoutsRef.current.add(endTimeout)
  }, [endCongaLine])

  useEffect(() => {
    onTestCongaReady(startCongaParty)
    return () => onTestCongaReady(() => undefined)
  }, [onTestCongaReady, startCongaParty])

  // Every mood breaks into follow-the-leader about once an hour; the mood shows
  // in how many join and how briskly they move (happy: the whole school at
  // full tilt; hungry: a half-hearted shuffle). If another headline event has
  // the floor when a party is due, retry shortly. A mood change never cuts a
  // line in progress, and no longer restarts the clock (eventClock.ts).
  useEffect(() => {
    // Shared event clock (eventClock.ts): a mood change re-runs this but keeps the same due time.
    const profile = getCongaScheduleProfile(mood)
    let timeoutId = 0
    const arm = (at: number) => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(fire, Math.max(0, at - Date.now()))
    }
    const fire = () => {
      const now = Date.now()
      const blocked = congaRef.current !== null
        || nightPhaseRef.current === 'asleep'
        || tankSurpriseRef.current !== null
        || hookCaptureRef.current !== null
        || feedingFrenzyRef.current !== null
        || feederActiveRef.current
        || mermaidVisitRef.current !== null
        || catPawRef.current !== null
        || isWindowWasherBusy(windowWasherRef.current)
        || submarineRef.current !== null
        || raveRef.current.phase !== 'hidden'
        || tankGamesRef.current?.busy() === true
      if (document.visibilityState !== 'visible' || blocked) {
        arm(now + randomBetween(congaRetryMinMs, congaRetryMaxMs))
        return
      }
      const gap = eventClock.gapRemaining(now, 'conga')
      if (gap > 0) {
        arm(now + gap + randomBetween(congaRetryMinMs, congaRetryMaxMs))
        return
      }
      startCongaParty()
      eventClock.fired('conga', now, randomBetween(profile.repeatDelayMinMs, profile.repeatDelayMaxMs))
      arm(eventClock.dueAt('conga', Date.now(), () => randomBetween(profile.repeatDelayMinMs, profile.repeatDelayMaxMs)))
    }
    arm(eventClock.dueAt('conga', Date.now(), () => randomBetween(profile.firstDelayMinMs, profile.firstDelayMaxMs)))
    return () => window.clearTimeout(timeoutId)
  }, [mood, startCongaParty])

  useEffect(() => () => {
    congaRef.current = null
    congaTrailRef.current = []
  }, [])

  // --- Sheldon the Window Washer -------------------------------------------
  // Algae smudges grow on the inside of the glass through the day (see
  // windowWasher.ts); Sheldon crawls in on the event clock and scrubs them,
  // and kids can tap a smudge to scrub it themselves. Everything the tick loop
  // and scheduler need is read through refs so the timers are only re-armed on
  // mood change (the household poll replaces `creatures` every 20s).
  const sheldonMoodRef = useRef(mood)
  sheldonMoodRef.current = mood
  const sheldonSizeRef = useRef(size)
  sheldonSizeRef.current = size

  // The algae layer refreshes twice a minute so smudges appear on schedule,
  // and rolls over to a fresh (empty) glass at midnight.
  useEffect(() => {
    const refresh = () => {
      const now = new Date()
      const dateKey = getAlgaeDateKey(now)
      if (dateKey !== algaeDateKeyRef.current) {
        algaeDateKeyRef.current = dateKey
        algaeCleanedRef.current = loadAlgaeCleaned(dateKey)
      }
      const next = getAlgaeSmudges(dateKey, mood, getMinuteOfDay(now), algaeCleanedRef.current)
      algaeSmudgesRef.current = next
      setAlgaeSmudges((current) => (
        current.length === next.length && current.every((smudge, index) => smudge.id === next[index].id)
          ? current
          : next
      ))
    }
    refresh()
    const intervalId = window.setInterval(refresh, 30_000)
    return () => window.clearInterval(intervalId)
  }, [mood])

  // A smudge is gone for the day: remember it (kiosk reloads must not regrow
  // it), drop it from the live layer, and — for kid taps — leave a fading
  // ghost for the 400ms wipe. Sheldon's own scrubs fade the live element in
  // place before this is called, so they skip the ghost.
  const markAlgaeCleaned = useCallback((id: string, withGhost: boolean) => {
    // Record WHEN it was scrubbed so the smudge can regrow in place later
    // (algaeRegrowMinutes in windowWasher.ts). Re-cleaning a regrown smudge
    // simply refreshes the timestamp.
    algaeCleanedRef.current.set(id, getMinuteOfDay(new Date()))
    saveAlgaeCleaned(algaeDateKeyRef.current, algaeCleanedRef.current)
    const smudge = algaeSmudgesRef.current.find((item) => item.id === id) ?? null
    algaeSmudgesRef.current = algaeSmudgesRef.current.filter((item) => item.id !== id)
    setAlgaeSmudges((current) => current.filter((item) => item.id !== id))
    if (!withGhost || !smudge) return
    setAlgaeFading((current) => [...current, smudge])
    const ghostTimeout = window.setTimeout(() => {
      setAlgaeFading((current) => current.filter((item) => item.id !== id))
      bubbleTimeoutsRef.current.delete(ghostTimeout)
    }, algaeFadeMs + 80)
    bubbleTimeoutsRef.current.add(ghostTimeout)
  }, [])

  const showSheldonNotice = useCallback((message: string) => {
    if (sheldonNoticeTimeoutRef.current) {
      window.clearTimeout(sheldonNoticeTimeoutRef.current)
      bubbleTimeoutsRef.current.delete(sheldonNoticeTimeoutRef.current)
    }
    setFeedNotice(message)
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice('')
      bubbleTimeoutsRef.current.delete(noticeTimeout)
      sheldonNoticeTimeoutRef.current = 0
    }, 4_200)
    sheldonNoticeTimeoutRef.current = noticeTimeout
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [])

  // Clean glass: the fish press up to the front and wiggle, a soft chime,
  // and (well-fed tanks only) a few small hearts.
  const celebrateSheldonFinish = useCallback((now: number) => {
    const currentSize = sheldonSizeRef.current
    const currentMood = sheldonMoodRef.current
    sheldonFinishUntilRef.current = now + windowWasherFinishWiggleMs
    showSheldonNotice(getWindowWasherFinishNotice(true))
    playTankCue('sheldon-sparkle')
    for (const swimmer of swimmersRef.current.values()) {
      swimmer.pauseUntil = 0
      swimmer.moodBoostUntil = now + windowWasherFinishWiggleMs
    }
    if ((currentMood !== 'happy' && currentMood !== 'content') || currentSize.width <= 0) return
    const heartSeed = Math.floor(now) * 100 + 90_000
    const finishHearts: FloatingHeart[] = Array.from({ length: 6 }, (_, index) => ({
      id: heartSeed + index,
      x: currentSize.width * (0.2 + 0.6 * ((index + 0.5) / 6)) + randomBetween(-18, 18),
      y: currentSize.height * randomBetween(0.3, 0.5),
      size: randomBetween(13, 20),
      delayMs: index * 110,
    }))
    setHearts((current) => [...current, ...finishHearts].slice(-24))
    const heartsTimeout = window.setTimeout(() => {
      setHearts((current) => current.filter((heart) => !finishHearts.some((item) => item.id === heart.id)))
      bubbleTimeoutsRef.current.delete(heartsTimeout)
    }, 3_600)
    bubbleTimeoutsRef.current.add(heartsTimeout)
  }, [showSheldonNotice])

  // Poke Sheldon: asleep or lounging he gets up and checks the glass (the
  // tick announces the work if there is any); mid-job he just says "oh!".
  // Also what the "Test Sheldon" button does.
  const wakeSheldon = useCallback(() => {
    if (!windowWasherRef.current) return
    windowWasherRef.current = wakeWindowWasher(windowWasherRef.current, performance.now())
  }, [])

  // Kids help: tapping a smudge scrubs it instantly, Sheldon goes "oh!" and
  // re-targets, and the fish treat it as a knock on the glass.
  const handleAlgaeTap = useCallback((smudge: AlgaeSmudge) => {
    markAlgaeCleaned(smudge.id, true)
    playTankCue('sheldon-scrub', { scale: 0.8 })
    if (windowWasherRef.current) {
      windowWasherRef.current = registerWindowWasherHelp(windowWasherRef.current, performance.now())
    }
    const currentSize = sheldonSizeRef.current
    if (currentSize.width > 0 && currentSize.height > 0) {
      triggerTankTap(smudge.x * currentSize.width, smudge.y * currentSize.height)
    }
  }, [markAlgaeCleaned, triggerTankTap])

  useEffect(() => {
    onTestSheldonReady(wakeSheldon)
    return () => onTestSheldonReady(() => undefined)
  }, [onTestSheldonReady, wakeSheldon])

  // Sheldon is a resident (2026-09-04): he moves in when the tank opens and
  // stays until it closes. No scheduler — his naps are the clock (see
  // windowWasher.ts). Mood only sets how much algae there is and how long
  // each scrub takes; the tick reads it through a ref, so a poll never
  // restarts him.
  useEffect(() => {
    windowWasherRef.current = createWindowWasherResident(performance.now(), sheldonMoodRef.current)
    sheldonFinishUntilRef.current = 0
    return () => {
      windowWasherRef.current = null
      sheldonFinishUntilRef.current = 0
    }
  }, [])

  // --- The Shrimp Crew -----------------------------------------------------
  // Freshwater shrimp move in while the tank is happy or content (see
  // shrimpCrew.ts) — a living reward, and the one event that is mood-gated on
  // purpose. Ambient wandering runs on the shared tick loop; tapping a shrimp
  // draws a reaction from the shuffle-bag of seven.
  const applyShrimpPresence = useCallback((count: number, announce: boolean) => {
    const morphs = getShrimpMorphsForCount(count)
    setShrimpCrew((current) => {
      const present = current.filter((item) => !item.leaving).map((item) => item.morph)
      const arriving = morphs.filter((morph) => !present.includes(morph))
      const departing = present.filter((morph) => !morphs.includes(morph))
      if (arriving.length === 0 && departing.length === 0) return current
      const now = performance.now()
      for (const morph of arriving) {
        const leaveTimeout = shrimpLeaveTimeoutsRef.current.get(morph)
        if (leaveTimeout !== undefined) {
          window.clearTimeout(leaveTimeout)
          bubbleTimeoutsRef.current.delete(leaveTimeout)
          shrimpLeaveTimeoutsRef.current.delete(morph)
        }
        const side = shrimpHomeSides[morph]
        const entry = getShrimpEntryPoint(side)
        const target = getShrimpBehaviorTarget('hover', side, entry)
        shrimpRuntimesRef.current.set(morph, {
          morph,
          behavior: 'hover',
          from: entry,
          to: target,
          legStartedAt: now,
          travelMs: getShrimpTravelMs(entry, target, 'hover'),
          holdMs: getShrimpHoldMs('hover'),
          facing: target.x >= entry.x ? -1 : 1,
          reaction: null,
          reactionUntil: 0,
        })
      }
      for (const morph of departing) {
        const leaveTimeout = window.setTimeout(() => {
          shrimpRuntimesRef.current.delete(morph)
          setShrimpCrew((crew) => crew.filter((item) => !(item.morph === morph && item.leaving)))
          bubbleTimeoutsRef.current.delete(leaveTimeout)
          shrimpLeaveTimeoutsRef.current.delete(morph)
        }, shrimpLeaveMs)
        bubbleTimeoutsRef.current.add(leaveTimeout)
        shrimpLeaveTimeoutsRef.current.set(morph, leaveTimeout)
      }
      if (announce && arriving.length > 0 && present.length === 0) showSheldonNotice(shrimpCopy.arrive)
      if (announce && morphs.length === 0 && departing.length > 0) showSheldonNotice(shrimpCopy.leave)
      return [
        ...morphs.map((morph) => ({ morph, leaving: false })),
        ...current.filter((item) => item.leaving && !morphs.includes(item.morph)).map((item) => item.morph)
          .concat(departing)
          .map((morph) => ({ morph, leaving: true })),
      ]
    })
  }, [showSheldonNotice])

  // Arrival is debounced so a tank bouncing on the content/peckish line does
  // not strobe shrimp; count changes while they are already in (happy ↔
  // content) apply silently, and any dip below content sends them off.
  useEffect(() => {
    const desired = getShrimpCountForMood(mood)
    if (Date.now() < shrimpForcedUntil) {
      applyShrimpPresence(Math.max(desired, 3), false)
      const endTimeout = window.setTimeout(() => setShrimpForcedUntil(0), shrimpForcedUntil - Date.now() + 50)
      return () => window.clearTimeout(endTimeout)
    }
    if (desired === 0) {
      applyShrimpPresence(0, true)
      return
    }
    if (shrimpRuntimesRef.current.size > 0) {
      applyShrimpPresence(desired, false)
      return
    }
    const debounceTimeout = window.setTimeout(() => applyShrimpPresence(desired, true), shrimpArrivalDebounceMs)
    return () => window.clearTimeout(debounceTimeout)
  }, [applyShrimpPresence, mood, shrimpForcedUntil])

  // Kids tap a shrimp: draw the next trick from the shuffle-bag, make the
  // matching noise, and (for the squeak) float a little heart up.
  const handleShrimpTap = useCallback((morph: ShrimpMorph) => {
    const runtime = shrimpRuntimesRef.current.get(morph)
    if (!runtime) return
    const now = performance.now()
    if (now < runtime.reactionUntil) return
    const drawn = drawShrimpReaction(shrimpBagRef.current, Math.random, shrimpLastReactionRef.current)
    shrimpBagRef.current = drawn.bag
    shrimpLastReactionRef.current = drawn.kind
    const here = getShrimpPositionAt(runtime, now)
    runtime.reaction = drawn.kind
    runtime.reactionUntil = now + shrimpReactionDurationsMs[drawn.kind]
    runtime.from = here
    runtime.to = { ...here }
    runtime.legStartedAt = now
    runtime.travelMs = 0
    runtime.holdMs = shrimpReactionDurationsMs[drawn.kind] + 400
    playShrimpSound(drawn.kind)
    const currentSize = sheldonSizeRef.current
    if (drawn.kind === 'squeak' && currentSize.width > 0) {
      const heartSeed = Math.floor(now) * 100 + 95_000
      const squeakHearts: FloatingHeart[] = Array.from({ length: 3 }, (_, index) => ({
        id: heartSeed + index,
        x: here.x * currentSize.width + randomBetween(-14, 14),
        y: here.y * currentSize.height - randomBetween(4, 18),
        size: randomBetween(11, 16),
        delayMs: index * 120,
      }))
      setHearts((current) => [...current, ...squeakHearts].slice(-24))
      const heartsTimeout = window.setTimeout(() => {
        setHearts((current) => current.filter((heart) => !squeakHearts.some((item) => item.id === heart.id)))
        bubbleTimeoutsRef.current.delete(heartsTimeout)
      }, 3_600)
      bubbleTimeoutsRef.current.add(heartsTimeout)
    }
  }, [])

  const startShrimpTestVisit = useCallback(() => {
    setShrimpForcedUntil(Date.now() + shrimpTestVisitMs)
  }, [])

  useEffect(() => {
    onTestShrimpReady(startShrimpTestVisit)
    return () => onTestShrimpReady(() => undefined)
  }, [onTestShrimpReady, startShrimpTestVisit])

  // ---- Fish Tank Rave ------------------------------------------------------
  useEffect(() => {
    raveMoodRef.current = mood
    // A feed a moment ago plus a poll that now says "happy": that is the cue.
    maybeOfferDiscoBall()
  }, [mood, maybeOfferDiscoBall])

  useEffect(() => {
    onTestRaveReady(() => {
      // Rehearsal: skip the mood + feed requirement and just lower the ball.
      lastFeedEndedAtRef.current = null
      dispatchRave({ kind: 'offer' })
    })
    return () => onTestRaveReady(() => undefined)
  }, [onTestRaveReady, dispatchRave])

  // Phase transitions: sounds, music, and where the fish go.
  useEffect(() => {
    raveRef.current = rave
    const previous = ravePreviousPhaseRef.current
    ravePreviousPhaseRef.current = rave.phase
    if (previous === rave.phase) return

    if (rave.phase === 'arriving') playDiscoBallDrop()

    if (rave.phase === 'raving') {
      raveTrackRef.current?.stop()
      raveTrackRef.current = startRaveTrack()
      playTankCue('rave-cheer')
      setFeedNotice('🪩 Fish tank rave!')
      const noticeTimeout = window.setTimeout(() => setFeedNotice(''), 4_000)
      bubbleTimeoutsRef.current.add(noticeTimeout)
      // Everyone who swims takes a spot on the floor, left to right by id.
      const dancers = [...swimmersRef.current.keys()].sort((a, b) => a - b)
      const spots = danceFloorSpots(dancers.length, size.width, size.height, Math.round(Math.min(96, Math.max(60, size.width * 0.085))))
      danceSpotsRef.current = new Map(dancers.map((id, index) => [id, spots[index]]))
    }

    if (previous === 'raving') {
      raveTrackRef.current?.stop()
      raveTrackRef.current = null
      danceSpotsRef.current.clear()
      // Back to roaming: fresh targets so nobody stands frozen on the dance floor.
      for (const swimmer of swimmersRef.current.values()) swimmer.pauseUntil = 0
    }
  }, [rave, size.width, size.height])

  // Sleep until the next scheduled phase change instead of polling.
  useEffect(() => {
    const wait = msUntilNextRaveChange(rave, performance.now())
    if (wait === null) return
    const timeout = window.setTimeout(() => dispatchRave({ kind: 'tick' }), wait + 5)
    return () => window.clearTimeout(timeout)
  }, [rave, dispatchRave])

  useEffect(() => () => raveTrackRef.current?.stop(), [])

  const handleDiscoBallTap = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    event.stopPropagation()
    const current = raveRef.current
    if (current.phase !== 'idle' && current.phase !== 'charging') return
    playRaveChargeBlip(raveChargeLevel(current.taps + 1))
    dispatchRave({ kind: 'tap' })
  }, [dispatchRave])

  useEffect(() => () => {
    shrimpRuntimesRef.current.clear()
    shrimpLeaveTimeoutsRef.current.clear()
  }, [])

  // --- The Submarine --------------------------------------------------------
  // A yellow sub surfaces part-way out of the sand on the event clock
  // (submarine.ts); two divers climb out of the fore hatch, photograph the
  // fish, and go back in through the aft hatch. Tap the sub while they shoot
  // and one turns to snap the glass — that photo is captured client-side
  // (tankPhoto.ts) and handed to the Worker, which texts it out from
  // whichever fish is up in the round-robin. Everything the tick loop and
  // scheduler need is read through refs so the timer is armed once per mount.
  const submarineMoodRef = useRef(mood)
  const submarineSizeRef = useRef(size)
  useEffect(() => {
    submarineMoodRef.current = mood
    submarineSizeRef.current = size
  }, [mood, size])

  const showSubmarineNotice = useCallback((message: string, durationMs = 4_200) => {
    if (submarineNoticeTimeoutRef.current) {
      window.clearTimeout(submarineNoticeTimeoutRef.current)
      bubbleTimeoutsRef.current.delete(submarineNoticeTimeoutRef.current)
    }
    setFeedNotice(message)
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice('')
      bubbleTimeoutsRef.current.delete(noticeTimeout)
      submarineNoticeTimeoutRef.current = 0
    }, durationMs)
    submarineNoticeTimeoutRef.current = noticeTimeout
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [])

  // The capture shutter: click, notice, capture the tank as it stands right
  // now, and hand the photo to the Worker. Runs exactly once per visit (tap
  // or auto). A failed capture still reports the snap — the Worker sends its
  // fallback poster — and a failed upload never disturbs the tank.
  const fireSubmarineShutter = useCallback((visit: SubmarineVisit) => {
    if (submarineSnapHandledRef.current) return
    submarineSnapHandledRef.current = true
    playShutterClick()
    showSubmarineNotice(submarineCopy.snapped)
    const tank = tankRef.current
    const capture: Promise<string | null> = tank
      ? captureTankPhoto(tank, { mood: submarineMoodRef.current, tapped: visit.tapped })
      : Promise.resolve(null)
    void capture
      .catch(() => null)
      .then((imageDataUrl) => onPeriscopePhotoRef.current({
        imageDataUrl,
        tapped: visit.tapped,
        clientKey: getSubmarineClientKey(visit),
      }))
      .then((result) => {
        if (!sceneMountedRef.current || !testModeRef.current || !result || result.texted) return
        const detail = result.reason === 'cooldown'
          ? submarineCopy.savedCooldown
          : result.reason === 'quiet_hours'
            ? submarineCopy.savedQuietHours
            : submarineCopy.savedNoText
        showSubmarineNotice(`${submarineCopy.snapped} ${detail}`, 5_600)
      })
      .catch(() => undefined)
  }, [showSubmarineNotice])

  const startSubmarineVisit = useCallback(() => {
    const currentSize = submarineSizeRef.current
    if (currentSize.width <= 0 || currentSize.height <= 0) return
    if (submarineRef.current) return
    submarineRef.current = createSubmarineVisit(performance.now())
    submarineSnapHandledRef.current = false
    submarinePhaseRef.current = null
    submarineFlashesSeenRef.current = 0
    // Old metal grinding up through the sand.
    playTankCue('periscope-creak')
    showSubmarineNotice('🤿 A submarine is surfacing!')
  }, [showSubmarineNotice])

  // Tap the sub while the crew is shooting: a diver turns and snaps the glass.
  const handleSubmarineTap = useCallback(() => {
    const visit = submarineRef.current
    if (!visit) return
    const now = performance.now()
    const snapped = snapSubmarine(visit, now, true)
    if (snapped === visit) return
    submarineRef.current = snapped
    fireSubmarineShutter(snapped)
  }, [fireSubmarineShutter])

  useEffect(() => {
    onTestPeriscopeReady(startSubmarineVisit)
    return () => onTestPeriscopeReady(() => undefined)
  }, [onTestPeriscopeReady, startSubmarineVisit])

  // One shared clock (first visit 50–100 min after the tank is first opened,
  // then every 250–400 min) at every mood; mood only decides how many fish pose. If
  // another headline event has the floor when it is due it retries shortly.
  // Deliberately NOT re-armed on mood change — the periscope's timer was, and
  // every feed quietly restarted its short first-visit delay.
  useEffect(() => {
    // Shared event clock (eventClock.ts): survives remounts, so its first visit is not restarted by every chore.
    let timeoutId = 0
    const arm = (at: number) => {
      window.clearTimeout(timeoutId)
      timeoutId = window.setTimeout(fire, Math.max(0, at - Date.now()))
    }
    const fire = () => {
      const now = Date.now()
      const blocked = submarineRef.current !== null
        || tankSurpriseRef.current !== null
        || mermaidVisitRef.current !== null
        || catPawRef.current !== null
        || congaRef.current !== null
        || hookCaptureRef.current !== null
        || feedingFrenzyRef.current !== null
        || feederActiveRef.current
        || isWindowWasherBusy(windowWasherRef.current)
        || raveRef.current.phase !== 'hidden'
        || tankGamesRef.current?.busy() === true
      if (document.visibilityState !== 'visible' || blocked) {
        arm(now + pickSubmarineRetryDelay())
        return
      }
      const gap = eventClock.gapRemaining(now, 'submarine')
      if (gap > 0) {
        arm(now + gap + pickSubmarineRetryDelay())
        return
      }
      startSubmarineVisit()
      eventClock.fired('submarine', now, pickSubmarineDelay(false))
      arm(eventClock.dueAt('submarine', Date.now(), () => pickSubmarineDelay(false)))
    }
    arm(eventClock.dueAt('submarine', Date.now(), () => pickSubmarineDelay(true)))
    return () => window.clearTimeout(timeoutId)
  }, [startSubmarineVisit])

  useEffect(() => () => {
    submarineRef.current = null
    submarineSnapHandledRef.current = false
    submarinePhaseRef.current = null
  }, [])

  const startFishHookTest = useCallback(() => {
    manualFishHookRef.current = {
      startedAt: performance.now(),
      hasWorm: mood === 'peckish' ? false : mood === 'happy' || mood === 'content' ? Math.random() < 0.2 : true,
      canTakeFish: false,
    }
  }, [mood])

  useEffect(() => {
    onTestHookReady(startFishHookTest)
    return () => onTestHookReady(() => undefined)
  }, [onTestHookReady, startFishHookTest])

  useEffect(() => {
    const eventIds = events.map((event) => event.id)
    if (eventIds.length === 0 || size.width <= 0 || size.height <= 0) return

    const newestId = Math.max(...eventIds)
    if (latestEventIdRef.current === null) {
      latestEventIdRef.current = newestId
      return
    }

    const newEvents = events.filter((event) => event.id > (latestEventIdRef.current ?? 0))
    latestEventIdRef.current = newestId

    if (newEvents.length === 0) return

    const newBursts = newEvents.filter((event) => event.event_type !== 'fed').flatMap((event) =>
      Array.from({ length: event.event_type === 'hatched' ? 18 : 10 }, (_, index) => ({
        id: event.id * 100 + index,
        x: randomBetween(size.width * 0.18, size.width * 0.82),
        y: randomBetween(size.height * 0.35, size.height * 0.84),
        size: randomBetween(10, event.event_type === 'hatched' ? 26 : 20),
      })),
    )

    const latestFedEvent = newEvents.find((event) => event.event_type === 'fed')
    if (latestFedEvent) {
      startFeedingAnimation(latestFedEvent.message, latestFedEvent.id)
    }

    const latestResetEvent = newEvents.find((event) => event.event_type === 'mood_reset')
    if (latestResetEvent) {
      setFeedNotice('The fish are happy again! 🎉')
      playFeedChime()
      const noticeTimeout = window.setTimeout(() => setFeedNotice(''), 4200)
      bubbleTimeoutsRef.current.add(noticeTimeout)

      const celebrationHearts = Array.from({ length: 16 }, (_, index) => ({
        id: latestResetEvent.id * 10_000 + index + 50_000,
        x: randomBetween(size.width * 0.08, size.width * 0.92),
        y: randomBetween(size.height * 0.18, size.height * 0.82),
        size: randomBetween(18, 38),
        delayMs: index * 110,
      }))
      setHearts((current) => [...current, ...celebrationHearts].slice(-24))
      const heartsTimeout = window.setTimeout(() => {
        setHearts((current) => current.filter((heart) => !celebrationHearts.some((ch) => ch.id === heart.id)))
      }, 4500)
      bubbleTimeoutsRef.current.add(heartsTimeout)

      for (const swimmer of swimmersRef.current.values()) {
        swimmer.moodBoostUntil = performance.now() + 6000
      }
    }

    if (newBursts.length > 0) {
      setBursts((current) => [...current, ...newBursts].slice(-36))
      const timeoutId = window.setTimeout(() => {
        setBursts((current) => current.filter((burst) => !newBursts.some((newBurst) => newBurst.id === burst.id)))
      }, 2600)
      bubbleTimeoutsRef.current.add(timeoutId)
    }
  }, [events, size.height, size.width, startFeedingAnimation])

  useEffect(() => {
    if (size.width <= 0 || size.height <= 0) return undefined
    const moodBehavior = getTankMoodBehavior(mood)

    const activeIds = new Set(creatures.map((creature) => creature.id))
    for (const id of swimmersRef.current.keys()) {
      if (!activeIds.has(id)) swimmersRef.current.delete(id)
    }

    // Who is in view and who waits in the wings (tankCast.ts). Placed before
    // anyone is drawn, so a fresh tank opens with a few fish and not a crowd.
    const swimmerCastIds = creatures.filter((creature) => isCastSwimmer(creature.species_id)).map((creature) => creature.id)
    const floorCastIds = creatures.filter((creature) => isBottomDweller(creature.species_id)).map((creature) => creature.id)
    const castStartedAt = performance.now()
    stepCast(swimmerCastRef.current, swimmerCastIds, castStartedAt, swimmerCast)
    stepCast(floorCastRef.current, floorCastIds, castStartedAt, floorCast)
    const castMember = (id: number) => castPlace(swimmerCastRef.current, id) ?? castPlace(floorCastRef.current, id)

    // The danios share one roaming point and keep a slot each (danioSchool.ts).
    const danios = creatures.filter((creature) => creature.species_id === 'danio')
    const danioSlots = new Map(danios.map((creature, index) => [creature.id, index]))
    const danioSize = danios.length > 0 ? getCreatureSize(danios[0], size.width) : 0
    const schoolWater: SchoolWater = { width: size.width, height: size.height, spriteSize: danioSize, overhang: tankOverhang }
    const schoolIsNew = danios.length > 0 && schoolRef.current === null
    if (schoolIsNew) schoolRef.current = createSchool(schoolWater)
    if (danios.length === 0) schoolRef.current = null

    for (const creature of creatures) {
      if (swimmersRef.current.has(creature.id)) continue

      const spriteSize = getCreatureSize(creature, size.width)
      const member = castMember(creature.id)
      const danioSlot = danioSlots.get(creature.id)
      // Spawn inside the glass (a newborn must be seen arriving). The ones the
      // cast starts in the wings are already out there, and a new school
      // starts together.
      const start = schoolIsNew && schoolRef.current && danioSlot !== undefined
        ? schoolSlot(schoolRef.current, danioSlot, danios.length, castStartedAt, spriteSize)
        : member?.place === 'out'
          ? pickCastTarget(creature, member, size.width, size.height, spriteSize)
          : pickCreatureTarget(creature, size.width, size.height, spriteSize, { visibleOnly: true })
      const target = member
        ? pickCastTarget(creature, member, size.width, size.height, spriteSize)
        : pickCreatureTarget(creature, size.width, size.height, spriteSize, { visibleOnly: true })
      swimmersRef.current.set(creature.id, {
        id: creature.id,
        x: start.x,
        y: start.y,
        targetX: target.x,
        targetY: target.y,
        speed: getCreatureCruiseSpeed(creature.species_id),
        facing: target.x >= start.x ? 1 : -1,
        pauseUntil: 0,
        moodBoostUntil: 0,
        bobOffset: randomBetween(0, Math.PI * 2),
        cast: member?.place ?? null,
        stage: 0,
      })
    }

    const tick = (time: number) => {
      const lastTime = lastTimeRef.current || time
      const delta = Math.min(time - lastTime, 48)
      lastTimeRef.current = time

      const phone = phoneRef.current
      const phoneUntilMs = fishTextActiveUntilRef.current
      const fishTextActive = phoneUntilMs !== null && Date.now() < phoneUntilMs
      const phoneSize = getPhoneBubbleSize(size.width)
      const phonePosition = fishTextActive
        ? getPhoneTextPosition(size.width, size.height, phoneSize, phoneUntilMs, time)
        : null
      if (manualFishHookRef.current && time - manualFishHookRef.current.startedAt >= fishHookActiveMs) {
        manualFishHookRef.current = null
      }
      const wallClockTime = Date.now()
      automaticFishHookRef.current = getAutomaticFishHookCycle(wallClockTime, mood, automaticFishHookRef.current)
      const hookPosition = getFishHookPosition(
        size.width,
        size.height,
        time,
        wallClockTime,
        automaticFishHookRef.current,
        manualFishHookRef.current,
      )
      const hook = hookRef.current
      const feedingFrenzy = feedingFrenzyRef.current && time < feedingFrenzyRef.current.until ? feedingFrenzyRef.current : null
      const activeSurprise = tankSurpriseRef.current && time < tankSurpriseRef.current.until ? tankSurpriseRef.current : null
      const mermaidVisit = mermaidVisitRef.current
      const mermaidPosition = getMermaidPosition(mermaidVisit, size.width, size.height, time)
      if (mermaidVisit && !mermaidPosition.visible && time > mermaidVisit.startedAt) {
        mermaidVisitRef.current = null
      }

      // The cat paw: drive its node straight from the pose; splash once when
      // the warning minute is up and the paw actually dips; play out the
      // swipe once; drop the visit when the school is done reacting. (The
      // fish text went out at the start of the warning, not here.)
      const catPawVisit = catPawRef.current
      if (catPawVisit && catPawHuntRef.current === null && getCatPawPhase(catPawVisit, time) === 'hunt') {
        // The dip is over: the hunt starts from where the paw came down.
        const landed = getCatPawPose(catPawVisit, size.width, size.height, catPawVisit.dipAt + catPawDipMs - 1)
        catPawHuntRef.current = createCatPawHunt(landed.x, landed.y, time)
      }
      if (catPawVisit && catPawHuntRef.current && getCatPawPhase(catPawVisit, time) === 'hunt') {
        // Pick on the nearest fish in the glass (bottom dwellers are safe on
        // the gravel) and step the paw after it.
        const hunt = catPawHuntRef.current
        let prey: { x: number; y: number } | null = null
        let preyDistance = Number.POSITIVE_INFINITY
        let preySprite = 0
        for (const creature of creatures) {
          if (isBottomDweller(creature.species_id)) continue
          const swimmer = swimmersRef.current.get(creature.id)
          if (!swimmer || swimmer.x < 0 || swimmer.x > size.width) continue
          if (hookCaptureRef.current?.creature.id === creature.id) continue
          const distance = Math.hypot(swimmer.x - hunt.x, swimmer.y - hunt.y)
          if (distance < preyDistance) {
            preyDistance = distance
            prey = swimmer
            preySprite = getCreatureSize(creature, size.width)
          }
        }
        catPawHuntRef.current = stepCatPawHunt(
          hunt,
          prey,
          { width: size.width, height: size.height, spriteSize: preySprite || getCatPawSize(size.width) * 0.6 },
          time,
          delta,
        )
      }
      const catPawHunt = catPawHuntRef.current
      const catPawPose = getCatPawPose(catPawVisit, size.width, size.height, time, catPawHunt)
      const catPawFishMode = getCatPawFishMode(catPawVisit, time)
      // The warning, in the tank: every few seconds one fish in the huddle
      // pops a speech bubble with a cat face or a paw print (no texts).
      const catPawSpeech = getCatPawWarySpeech(catPawVisit, time, creatures.length)
      const lastSpeech = catPawSpeechRef.current
      if ((catPawSpeech?.index ?? -1) !== (lastSpeech?.index ?? -1) || catPawSpeech?.icon !== lastSpeech?.icon) {
        if (lastSpeech) {
          const previous = creatures[lastSpeech.index]
          const node = previous ? spriteRefs.current.get(previous.id) : undefined
          node?.classList.remove('speaking', 'speech-cat', 'speech-paw')
        }
        if (catPawSpeech) {
          const speaker = creatures[catPawSpeech.index]
          const node = speaker ? spriteRefs.current.get(speaker.id) : undefined
          if (node && speaker && !isBottomDweller(speaker.species_id) && speaker.species_id !== 'clam' && speaker.species_id !== 'pleco') {
            node.classList.add('speaking', `speech-${catPawSpeech.icon}`)
          }
        }
        catPawSpeechRef.current = catPawSpeech
      }
      if (catPawVisit) {
        if (catPawPose.visible && !catPawDippedRef.current) {
          catPawDippedRef.current = true
          playCatPawSplash()
          setFeedNotice('A paw! It\'s after the fish — tap it! 🐾')
          const noticeTimeout = window.setTimeout(() => {
            setFeedNotice('')
            bubbleTimeoutsRef.current.delete(noticeTimeout)
          }, 4_000)
          bubbleTimeoutsRef.current.add(noticeTimeout)
        }
        const outcome = getCatPawOutcome(catPawVisit, time)
        if (outcome && !catPawReportedRef.current) {
          catPawReportedRef.current = true
          if (outcome === 'swiped') {
            // The swipe: a plant wobbles and the gravel puffs where the paw went.
            plantsRef.current?.poke(catPawPose.x, size.height * 0.75)
            const seed = Math.floor(time) * 100 + 80_000
            const puff: BubbleBurst[] = Array.from({ length: 9 }, (_, index) => ({
              id: seed + index,
              x: catPawPose.x + randomBetween(-70, 70),
              y: size.height * 0.86 + randomBetween(-10, 10),
              size: randomBetween(8, 18),
              tone: 'murk',
            }))
            setBursts((current) => [...current, ...puff].slice(-44))
            const puffTimeout = window.setTimeout(() => {
              setBursts((current) => current.filter((burst) => !puff.some((item) => item.id === burst.id)))
              bubbleTimeoutsRef.current.delete(puffTimeout)
            }, 2_400)
            bubbleTimeoutsRef.current.add(puffTimeout)
          }
        }
        if (isCatPawOver(catPawVisit, time)) {
          catPawRef.current = null
          catPawHuntRef.current = null
        }
      }
      const catPawNode = catPawNodeRef.current
      if (catPawNode) {
        if (catPawPose.visible) {
          const pawSize = getCatPawSize(size.width)
          catPawNode.classList.add('visiting')
          if (catPawLastPhaseRef.current !== catPawPose.phase) {
            catPawNode.classList.remove('phase-dip', 'phase-hunt', 'phase-shooed', 'phase-swipe', 'phase-retreat')
            catPawNode.classList.add(`phase-${catPawPose.phase}`)
            catPawNode.classList.toggle('swiped-algae', catPawPose.phase === 'retreat' && catPawVisit?.shooedAt === 0)
            catPawLastPhaseRef.current = catPawPose.phase
          }
          catPawNode.classList.toggle('lunging', catPawPose.phase === 'hunt' && catPawHunt !== null && isCatPawLunging(catPawHunt, time))
          catPawNode.style.width = `${pawSize}px`
          // The paw hangs from the top edge: the node runs from above the glass
          // down to the toes at pose.y, and the leg art stretches up out of it
          // (svg overflow) so it always reaches the top however deep it goes.
          const legHeight = Math.max(pawSize * 1.1, catPawPose.y + pawSize * 0.1)
          catPawNode.style.height = `${legHeight}px`
          const tilt = catPawPose.swipe * 18
          catPawNode.style.transform = `translate3d(${catPawPose.x - pawSize / 2}px, ${catPawPose.y - legHeight}px, 0) rotate(${tilt}deg)`
        } else if (catPawLastPhaseRef.current !== 'hidden') {
          catPawNode.classList.remove('visiting', 'lunging', 'phase-dip', 'phase-hunt', 'phase-shooed', 'phase-swipe', 'phase-retreat', 'swiped-algae')
          catPawNode.style.removeProperty('transform')
          catPawLastPhaseRef.current = 'hidden'
        }
      }

      // Gus: server state (or the test override) → pose → node. The pearl is
      // a tappable button that only shows while the server says it is there.
      const turtleSource = turtleTestRef.current ?? turtleRef.current
      const turtlePose = getTurtlePose(turtleSource, turtleTapRef.current, turtleFetchedAtRef.current, size.width, size.height, time)
      const turtleNode = turtleNodeRef.current
      if (turtleNode) {
        if (turtlePose.visible) {
          const turtleSize = getTurtleSize(size.width)
          turtleNode.classList.add('present')
          turtleNode.classList.toggle('walking', turtlePose.walking)
          turtleNode.classList.toggle('hiding', turtlePose.hiding)
          turtleNode.classList.toggle('napping', turtlePose.napping)
          turtleNode.style.width = `${turtleSize}px`
          turtleNode.style.height = `${Math.round(turtleSize * 0.62)}px`
          turtleNode.style.transform = `translate3d(${turtlePose.x - turtleSize / 2}px, ${turtlePose.y - turtleSize * 0.62}px, 0)`
          const count = turtleNode.querySelector('.aquarium-turtle-count')
          if (count instanceof HTMLElement) {
            const word = turtlePose.countBeat > 0 ? turtleCountWords[turtlePose.countBeat - 1] : ''
            if (count.textContent !== word) count.textContent = word
          }
          if (turtlePose.hiding !== turtleLastHidingRef.current) turtleLastHidingRef.current = turtlePose.hiding
        } else if (turtleNode.classList.contains('present')) {
          turtleNode.classList.remove('present', 'walking', 'hiding', 'napping')
          turtleNode.style.removeProperty('transform')
        }
      }
      const pearlWaiting = Boolean(turtleSource?.pearl_waiting) && !turtlePearlClaimedRef.current
      const pearlNode = turtlePearlNodeRef.current
      const pearlPosition = pearlWaiting ? getTurtlePearlPosition(size.width, size.height, time) : null
      if (pearlNode) {
        if (pearlPosition) {
          const pearlSize = Math.round(Math.min(Math.max(size.width * 0.05, 32), 52))
          pearlNode.classList.add('present')
          pearlNode.style.width = `${pearlSize}px`
          pearlNode.style.height = `${pearlSize}px`
          pearlNode.style.transform = `translate3d(${pearlPosition.x - pearlSize / 2}px, ${pearlPosition.y - pearlSize / 2}px, 0)`
        } else if (pearlNode.classList.contains('present')) {
          pearlNode.classList.remove('present')
          pearlNode.style.removeProperty('transform')
        }
      }
      let washerState: WindowWasherState | null = null
      if (windowWasherRef.current) {
        // He only gets up to work when nobody else has the floor.
        const floorTaken = (tankSurpriseRef.current !== null && time < tankSurpriseRef.current.until)
          || mermaidVisitRef.current !== null
          || catPawRef.current !== null
          || congaRef.current !== null
          || hookCaptureRef.current !== null
          || feedingFrenzyRef.current !== null
          || feederActiveRef.current
          || submarineRef.current !== null
          || raveRef.current.phase !== 'hidden'
          || tankGamesRef.current?.busy() === true
        washerState = getWindowWasherState(windowWasherRef.current, time, algaeSmudgesRef.current, {
          mood: sheldonMoodRef.current,
          canWork: !floorTaken && document.visibilityState === 'visible',
        })
        windowWasherRef.current = washerState.visit
        for (const cleanedId of washerState.justCleanedIds) markAlgaeCleaned(cleanedId, false)
        if (washerState.woke) {
          showSheldonNotice(getWindowWasherWorkingNotice(washerState.visit.mood))
        }
        for (const enteredPhase of washerState.entered) {
          if (enteredPhase === 'finish-wiggle') {
            if (shouldCelebrateWindowWasherFinish(washerState.visit)) {
              celebrateSheldonFinish(time)
            } else {
              showSheldonNotice(windowWasherCopy.finishedOne)
            }
          } else if (enteredPhase === 'look-around') {
            showSheldonNotice(windowWasherCopy.spotless)
          }
        }
      }
      const sheldonLineup = time < sheldonFinishUntilRef.current
      let submarineState: SubmarineState | null = null
      const submarineVisit = submarineRef.current
      if (submarineVisit) {
        submarineState = getSubmarineState(submarineVisit, time)
        if (submarineState.phase === 'done') {
          submarineRef.current = null
          submarineState = null
          submarinePhaseRef.current = null
        } else {
          // Phase transitions own the sounds: hatch clanks, and the auto
          // capture when nobody tapped in time.
          const previousPhase = submarinePhaseRef.current
          if (previousPhase !== submarineState.phase) {
            submarinePhaseRef.current = submarineState.phase
            if (submarineState.phase === 'hatch-open' || submarineState.phase === 'return' || submarineState.phase === 'hatch-close') {
              playHatchClank()
            }
          }
          const ambientFlashes = getSubmarineAmbientFlashes(submarineVisit, time).length
          if (ambientFlashes > submarineFlashesSeenRef.current) {
            submarineFlashesSeenRef.current = ambientFlashes
            playShutterClick()
          }
          if (submarineVisit.snappedAt === null && time >= getSubmarineSnapAt(submarineVisit) && !submarineSnapHandledRef.current) {
            // Nobody tapped in time: the crew fired the capture on their own.
            fireSubmarineShutter(submarineVisit)
          }
        }
      }
      const submarineSprite = getSubmarineSize(size.width, size.height)
      // Each diver on deck with a camera up gets a cluster of fish in front of
      // the lens. Hungry tanks skip this entirely (participation 0).
      const cameraDivers = submarineState && (submarineState.phase === 'emerge' || submarineState.phase === 'shoot')
        ? submarineState.divers.filter((diver) => diver.visible && diver.pose !== 'hidden')
        : []
      const cameraPoints = cameraDivers.map((diver) => ({
        point: getDiverCameraPoint(size.width, size.height * 0.87, submarineSprite, submarineState ? submarineState.extension : 0, diver),
        facing: diver.facing,
      }))
      const submarineParticipation = cameraPoints.length > 0 ? submarinePoseParticipation(mood) : 0
      const conga = isCongaActive(congaRef.current, time) ? congaRef.current : null
      if (conga) {
        // Breadcrumb the leader's path so followers can trail it. Sampling
        // last frame's position keeps the trail one step behind the head,
        // which is exactly what a conga line wants.
        const leaderSwimmer = swimmersRef.current.get(conga.order[0])
        if (leaderSwimmer) {
          pushCongaTrailSample(congaTrailRef.current, leaderSwimmer.x, leaderSwimmer.y, time)
        }
      }
      if (feedingFrenzyRef.current && time >= feedingFrenzyRef.current.until) {
        feedingFrenzyRef.current = null
        // A feed just finished. If the tank is happy (now, or once the next
        // poll says so) the disco ball comes down.
        lastFeedEndedAtRef.current = time
        maybeOfferDiscoBall()
      }
      let rememberedTankInteraction = tankInteractionRef.current
      if (rememberedTankInteraction && time >= rememberedTankInteraction.memoryUntil) {
        tankInteractionRef.current = null
        rememberedTankInteraction = null
      }
      const tankInteraction = rememberedTankInteraction && time < rememberedTankInteraction.activeUntil
        ? rememberedTankInteraction
        : null
      if (!tankInteraction && tankInteractionWasActiveRef.current) {
        for (const creature of creatures) {
          const swimmer = swimmersRef.current.get(creature.id)
          if (!swimmer || creature.species_id === 'clam' || creature.species_id === 'pleco') continue
          const next = pickCreatureTarget(creature, size.width, size.height, getCreatureSize(creature, size.width))
          swimmer.targetX = next.x
          swimmer.targetY = next.y
          swimmer.speed = getCreatureCruiseSpeed(creature.species_id)
          swimmer.pauseUntil = 0
        }
      }
      tankInteractionWasActiveRef.current = tankInteraction !== null

      const automaticHookCycle = automaticFishHookRef.current
      if (
        hookPosition.takeReady
        && automaticHookCycle
        && !hookTakeRequestedCyclesRef.current.has(automaticHookCycle.cycleKey)
      ) {
        const requestedCycle = automaticHookCycle
        hookTakeRequestedCyclesRef.current.add(requestedCycle.cycleKey)
        if (hookTakeRequestedCyclesRef.current.size > 48) {
          hookTakeRequestedCyclesRef.current = new Set([requestedCycle.cycleKey])
        }
        void onHookTakeRef.current(requestedCycle.cycleKey)
          .then((capture) => {
            if (!capture) return
            if (!sceneMountedRef.current) {
              onHookCaptureFinishedRef.current(capture)
              return
            }
            const cycleIsStillVisible = automaticFishHookRef.current?.cycleKey === requestedCycle.cycleKey
              && Date.now() % requestedCycle.cycleMs < fishHookActiveMs
            if (!cycleIsStillVisible) {
              onHookCaptureFinishedRef.current(capture)
              return
            }
            hookCaptureRef.current = capture
            setFeedNotice(capture.message)
            playTankCue('fish-caught-oops')
          })
          .catch(() => {
            // A surprise event should never interrupt the shared aquarium.
          })
      }

      if (!hookPosition.visible && hookCaptureRef.current) {
        const capture = hookCaptureRef.current
        hookCaptureRef.current = null
        onHookCaptureFinishedRef.current(capture)
        const noticeTimeout = window.setTimeout(() => setFeedNotice(''), 4_200)
        bubbleTimeoutsRef.current.add(noticeTimeout)
      }

      if (hookPosition.visible && hookPosition.hasWorm) {
        if (!hookSoundPlayedRef.current) {
          // A hook that can actually take a fish gets the cartoon-shark
          // "dun-dunnn". A harmless worm used to get the fish muttering at it,
          // with the same cry as a hungry tank; that is off with the cries.
          if (hookPosition.canTakeFish) playTankCue('hook-armed-dun')
          else if (hungryTankCries) playTankCue('hungry-complaint', { volume: 0.2 })
          hookSoundPlayedRef.current = true
        }
      } else {
        hookSoundPlayedRef.current = false
      }

      if (phone && phonePosition) {
        const jitterX = Math.sin(time / 22) * 3.2
        const jitterRotation = Math.sin(time / 18) * 5
        phone.classList.add('texting')
        phone.style.width = `${phoneSize}px`
        phone.style.height = `${phoneSize}px`
        phone.style.transform = `translate3d(${phonePosition.x - phoneSize / 2 + jitterX}px, ${phonePosition.y - phoneSize / 2}px, 0) rotate(${jitterRotation}deg)`
      } else if (phone) {
        phone.classList.remove('texting')
        phone.style.removeProperty('width')
        phone.style.removeProperty('height')
        phone.style.removeProperty('transform')
      }

      if (hook && hookPosition.visible) {
        hook.classList.add('lowered')
        hook.classList.toggle('baited', hookPosition.hasWorm)
        hook.classList.toggle('dangerous', hookPosition.canTakeFish)
        hook.classList.toggle('catching', hookCaptureRef.current !== null)
        hook.style.height = `${Math.max(0, hookPosition.y)}px`
        hook.style.transform = `translate3d(${hookPosition.x - 22}px, 0, 0)`
      } else if (hook) {
        hook.classList.remove('lowered')
        hook.classList.remove('baited')
        hook.classList.remove('dangerous')
        hook.classList.remove('catching')
        hook.style.removeProperty('height')
        hook.style.removeProperty('transform')
      }

      const mermaidNode = mermaidNodeRef.current
      if (mermaidNode && mermaidPosition.visible) {
        const mermaidSpriteSize = getMermaidSize(size.width)
        mermaidNode.classList.add('visiting')
        mermaidNode.classList.toggle('waving', mermaidPosition.waving)
        mermaidNode.style.width = `${mermaidSpriteSize}px`
        mermaidNode.style.height = `${mermaidSpriteSize}px`
        mermaidNode.style.transform = `translate3d(${mermaidPosition.x - mermaidSpriteSize / 2}px, ${mermaidPosition.y - mermaidSpriteSize / 2}px, 0)`
        const mermaidArt = mermaidNode.firstElementChild
        if (mermaidArt instanceof SVGSVGElement) {
          mermaidArt.style.transform = `scaleX(${mermaidPosition.facing})`
        }
      } else if (mermaidNode) {
        mermaidNode.classList.remove('visiting')
        mermaidNode.classList.remove('waving')
        mermaidNode.style.removeProperty('width')
        mermaidNode.style.removeProperty('height')
        mermaidNode.style.removeProperty('transform')
      }

      const sheldonNode = sheldonNodeRef.current
      if (sheldonNode && washerState && washerState.visible) {
        const sheldonSize = getWindowWasherSize(size.width)
        sheldonNode.classList.add('visiting')
        const scrubbingNow = washerState.phase === 'scrub'
        if (scrubbingNow && !sheldonScrubbingRef.current) playTankCue('sheldon-scrub')
        sheldonScrubbingRef.current = scrubbingNow
        sheldonNode.classList.toggle('scrubbing', scrubbingNow)
        sheldonNode.classList.toggle('inspecting', washerState.phase === 'inspect')
        sheldonNode.classList.toggle('tipping', washerState.phase === 'finish-wiggle')
        sheldonNode.classList.toggle('resting', washerState.phase === 'loiter' || washerState.phase === 'look-around' || washerState.napping)
        sheldonNode.classList.toggle('napping', washerState.napping)
        sheldonNode.classList.toggle('talking', washerState.speech !== null)
        sheldonNode.style.width = `${sheldonSize}px`
        sheldonNode.style.height = `${sheldonSize}px`
        // The squeegee blade sits at ~(0.56, 0.11) of the sprite (mirrored when
        // he faces left); place it on the smudge so the wipe lands on the algae.
        const bladeX = washerState.x * size.width - sheldonSize * (washerState.facing === 1 ? 0.56 : 0.44)
        const bladeY = washerState.y * size.height - sheldonSize * 0.11
        sheldonNode.style.transform = `translate3d(${bladeX}px, ${bladeY}px, 0)`
        const sheldonArt = sheldonNode.firstElementChild
        if (sheldonArt instanceof SVGSVGElement) {
          sheldonArt.style.transform = `scaleX(${washerState.facing})`
        }
      } else if (sheldonNode && sheldonNode.classList.contains('visiting')) {
        sheldonScrubbingRef.current = false
        sheldonNode.classList.remove('visiting')
        sheldonNode.classList.remove('scrubbing')
        sheldonNode.classList.remove('inspecting')
        sheldonNode.classList.remove('tipping')
        sheldonNode.classList.remove('resting')
        sheldonNode.classList.remove('napping')
        sheldonNode.classList.remove('talking')
        sheldonNode.style.removeProperty('width')
        sheldonNode.style.removeProperty('height')
        sheldonNode.style.removeProperty('transform')
      }

      // Shrimp crew: advance each shrimp's ambient leg and place the sprite.
      // Reactions freeze the wander (the CSS animation owns the moment).
      for (const [shrimpMorph, runtime] of shrimpRuntimesRef.current) {
        const shrimpNode = shrimpNodeRefs.current.get(shrimpMorph)
        if (!shrimpNode) continue
        const reacting = time < runtime.reactionUntil
        if (!reacting && runtime.reaction !== null) runtime.reaction = null
        if (!reacting && time > runtime.legStartedAt + runtime.travelMs + runtime.holdMs) {
          const here = getShrimpPositionAt(runtime, time)
          const behavior = pickShrimpBehavior()
          const target = getShrimpBehaviorTarget(behavior, shrimpHomeSides[shrimpMorph], here)
          runtime.behavior = behavior
          runtime.from = here
          runtime.to = target
          runtime.legStartedAt = time
          runtime.travelMs = getShrimpTravelMs(here, target, behavior)
          runtime.holdMs = getShrimpHoldMs(behavior)
          runtime.facing = target.x >= here.x - 1e-6 ? -1 : 1
        }
        const shrimpPosition = getShrimpPositionAt(runtime, time)
        const shrimpSprite = getShrimpSize(size.width)
        shrimpNode.style.width = `${shrimpSprite}px`
        shrimpNode.style.height = `${Math.round(shrimpSprite * 0.75)}px`
        shrimpNode.style.transform = `translate3d(${shrimpPosition.x * size.width - shrimpSprite / 2}px, ${shrimpPosition.y * size.height - shrimpSprite * 0.375}px, 0)`
        const shrimpArtWrap = shrimpNode.firstElementChild
        const shrimpSvg = shrimpArtWrap?.firstElementChild
        if (shrimpSvg instanceof SVGSVGElement) {
          shrimpSvg.style.transform = `scaleX(${runtime.facing})`
        }
        shrimpNode.classList.toggle('grazing', !reacting && runtime.behavior === 'graze' && time > runtime.legStartedAt + runtime.travelMs)
        for (const kind of shrimpReactionKinds) {
          shrimpNode.classList.toggle(`react-${kind}`, reacting && runtime.reaction === kind)
        }
      }

      const submarineNode = submarineNodeRef.current
      if (submarineNode && submarineState && submarineState.visible) {
        submarineNode.classList.add('visiting')
        submarineNode.classList.toggle('surfacing', submarineState.phase === 'surface')
        submarineNode.classList.toggle('sinking', submarineState.phase === 'sink')
        submarineNode.classList.toggle('armed', submarineState.canSnap)
        submarineNode.classList.toggle('fore-open', submarineState.foreHatchOpen)
        submarineNode.classList.toggle('aft-open', submarineState.aftHatchOpen)
        submarineNode.style.width = `${submarineSprite.width}px`
        submarineNode.style.height = `${Math.round(submarineSprite.height * (1 + submarineHeadroom))}px`
        if (submarineNode.getAttribute('aria-hidden') !== 'false') submarineNode.setAttribute('aria-hidden', 'false')
        const nextTabIndex = submarineState.canSnap ? 0 : -1
        if (submarineNode.tabIndex !== nextTabIndex) submarineNode.tabIndex = nextTabIndex
        const hull = submarineHullRef.current
        if (hull) {
          hull.style.height = `${submarineSprite.height}px`
          hull.style.transform = `translate3d(0, ${((1 - submarineState.extension) * 100).toFixed(2)}%, 0)`
        }
        const deckBottom = submarineSprite.height * (1 - submarineDeckY)
        const diverHeight = submarineSprite.height * diverHeightRatio
        const diverWidth = diverHeight * diverAspect
        submarineState.divers.forEach((diver, index) => {
          const diverNode = diverNodeRefs.current[index]
          if (!diverNode) return
          diverNode.classList.toggle('visible', diver.visible)
          diverNode.classList.toggle('walking', diver.pose === 'walking')
          diverNode.classList.toggle('shooting', diver.pose === 'shooting' || diver.pose === 'front')
          diverNode.classList.toggle('front', diver.pose === 'front')
          diverNode.classList.toggle('climbing', diver.pose === 'climbing-out' || diver.pose === 'climbing-in')
          diverNode.style.width = `${diverWidth.toFixed(1)}px`
          diverNode.style.bottom = `${deckBottom.toFixed(1)}px`
          diverNode.style.height = `${(diverHeight * diver.reveal).toFixed(1)}px`
          diverNode.style.setProperty('--diver-height', `${diverHeight.toFixed(1)}px`)
          diverNode.style.setProperty('--diver-flash', diver.flash > 0 ? diver.flash.toFixed(3) : '0')
          // The hull box rises with the extension; divers ride on it, so their
          // deck line is the hull's. Flip with scaleX for facing.
          const facing = diver.pose === 'front' ? 1 : diver.facing
          const x = diver.x * submarineSprite.width - diverWidth / 2
          const lift = (1 - submarineState.extension) * submarineSprite.height
          diverNode.style.transform = `translate3d(${x.toFixed(1)}px, ${lift.toFixed(1)}px, 0) scaleX(${facing})`
        })
      } else if (submarineNode && submarineNode.classList.contains('visiting')) {
        submarineNode.classList.remove('visiting')
        submarineNode.classList.remove('surfacing')
        submarineNode.classList.remove('sinking')
        submarineNode.classList.remove('armed')
        submarineNode.classList.remove('fore-open')
        submarineNode.classList.remove('aft-open')
        submarineNode.setAttribute('aria-hidden', 'true')
        submarineNode.tabIndex = -1
        const hull = submarineHullRef.current
        if (hull) hull.style.transform = 'translate3d(0, 100%, 0)'
        for (const diverNode of diverNodeRefs.current) {
          if (!diverNode) continue
          diverNode.classList.remove('visible')
          diverNode.classList.remove('walking')
          diverNode.classList.remove('shooting')
          diverNode.classList.remove('front')
          diverNode.classList.remove('climbing')
          diverNode.style.height = '0px'
        }
      }
      const flashNode = submarineFlashRef.current
      if (flashNode) {
        const flash = submarineState ? submarineState.flash : 0
        const nextOpacity = flash > 0 ? flash.toFixed(3) : '0'
        if (flashNode.style.opacity !== nextOpacity) flashNode.style.opacity = nextOpacity
      }
      for (const [smudgeId, smudgeNode] of algaeNodeRefs.current) {
        smudgeNode.classList.toggle('scrubbing', washerState !== null && washerState.phase === 'scrub' && washerState.targetId === smudgeId)
        smudgeNode.classList.toggle('fading', washerState !== null && washerState.fadingSmudgeId === smudgeId)
      }

      // The cast (tankCast.ts): every so often one fish swims off and another
      // swims in. Nobody comes or goes while the tank is asleep.
      const tankAsleep = nightPhaseRef.current === 'asleep'
      const nearerWing = (id: number): -1 | 1 => ((swimmersRef.current.get(id)?.x ?? 0) < size.width / 2 ? -1 : 1)
      stepCast(swimmerCastRef.current, swimmerCastIds, time, swimmerCast, Math.random, { paused: tankAsleep, sideOf: nearerWing })
      stepCast(floorCastRef.current, floorCastIds, time, floorCast, Math.random, { paused: tankAsleep, sideOf: nearerWing })

      // The danio school's roaming point (danioSchool.ts). It rests at night.
      const school = schoolRef.current
      if (school && !tankAsleep) {
        const drowsySchool = nightPhaseRef.current === 'drowsy'
        stepSchool(school, delta, time, schoolWater, Math.random, {
          speed: moodBehavior.cruiseSpeedMultiplier * (drowsySchool ? 0.4 : 1),
          pause: drowsySchool ? 2.5 : 1,
        })
      }

      // The stage (tankStage.ts): whoever is talking comes to the middle and
      // the rest give them room. Gus and Sheldon do not swim, so they talk
      // from where they are.
      const stageCall = tankStage.current(wallClockTime)
      const stageSpeaking = stageCall !== null && wallClockTime < stageCall.speakingUntil
      let stageSpeakerId: number | null = null
      let stagePoint: Point | null = null
      if (stageCall) {
        const species = talkerSpeciesId(stageCall.talker)
        if (species) {
          const speaker = creatures.find((creature) => creature.species_id === species && creature.growth_stage === 'adult')
            ?? creatures.find((creature) => creature.species_id === species)
          if (speaker) {
            stageSpeakerId = speaker.id
            stagePoint = stageSpot(size.width, size.height, getCreatureSize(speaker, size.width), isBottomDweller(species))
            // A sleeping fish wakes to talk, and dozes off again afterwards.
            if (nightPhaseRef.current !== 'day') {
              wakeUntilRef.current.set(speaker.id, Math.max(wakeUntilRef.current.get(speaker.id) ?? 0, stageCall.until))
            }
          }
        } else if (stageCall.talker === 'gus' && turtlePose.visible) {
          stagePoint = { x: turtlePose.x, y: turtlePose.y - getTurtleSize(size.width) * 0.3 }
        } else if (stageCall.talker === 'sheldon' && washerState && washerState.visible) {
          stagePoint = { x: washerState.x * size.width, y: washerState.y * size.height }
        }
      }
      turtleNode?.classList.toggle('voicing', stageSpeaking && stageCall?.talker === 'gus')
      sheldonNode?.classList.toggle('voicing', stageSpeaking && stageCall?.talker === 'sheldon')

      for (const [index, creature] of creatures.entries()) {
        const swimmer = swimmersRef.current.get(creature.id)
        const sprite = spriteRefs.current.get(creature.id)
        if (!swimmer || !sprite) continue
        const creatureArt = sprite.firstElementChild instanceof HTMLElement ? sprite.firstElementChild : null

        // Tap personalities: the move this creature is making because someone
        // tapped it (creatureTaps.ts). The CSS half is a `move-<kind>` class on
        // the sprite, swapped only when it changes; the motion half is below.
        const tapState = creatureTapsRef.current.get(creature.id)
        const activeMove = tapState && isCreatureMoveActive(tapState.move, time) ? tapState.move : null
        const lastMoveClass = creatureMoveClassRef.current.get(creature.id)
        if ((activeMove?.kind ?? null) !== (lastMoveClass ?? null)) {
          if (lastMoveClass) sprite.classList.remove(`move-${lastMoveClass}`)
          if (activeMove) {
            sprite.classList.add(`move-${activeMove.kind}`)
            creatureMoveClassRef.current.set(creature.id, activeMove.kind)
          } else {
            creatureMoveClassRef.current.delete(creature.id)
          }
        }

        if (creature.species_id === 'pleco') {
          // The plecostomus lives on the glass and answers to nobody (pleco.ts):
          // no feeds, taps, events or night mode. He is handled here, before
          // the behaviour chain, so none of it can reach him.
          const plecoSize = getCreatureSize(creature, size.width)
          let plecoState = plecoStatesRef.current.get(creature.id)
          if (!plecoState) {
            plecoState = loadPlecoState(plecoStorage, creature.id)
              ?? createPlecoState(wallClockTime, Math.random, { x: swimmer.x / Math.max(1, size.width), y: swimmer.y / Math.max(1, size.height) })
            plecoStatesRef.current.set(creature.id, plecoState)
            savePlecoState(plecoStorage, creature.id, plecoState)
          }
          const advanced = advancePleco(plecoState, wallClockTime)
          if (advanced !== plecoState) {
            plecoState = advanced
            plecoStatesRef.current.set(creature.id, plecoState)
            savePlecoState(plecoStorage, creature.id, plecoState)
          }
          const pose = getPlecoPose(plecoState, wallClockTime)
          swimmer.x = pose.x * size.width
          swimmer.y = pose.y * size.height
          swimmer.targetX = swimmer.x
          swimmer.targetY = swimmer.y
          sprite.classList.toggle('is-swimming', pose.swimming)
          sprite.classList.toggle('is-creeping', pose.creeping)
          sprite.style.width = `${plecoSize}px`
          sprite.style.height = `${plecoSize}px`
          sprite.style.transform = `translate3d(${swimmer.x - plecoSize / 2}px, ${swimmer.y - plecoSize / 2}px, 0)`
          if (creatureArt) creatureArt.style.transform = pose.swimming ? `rotate(${pose.heading}deg)` : 'none'
          continue
        }

        if (creature.species_id === 'clam') {
          // The clam is rooted to the sea floor: no swimming, no flipping, no
          // wiggling. It just sits where it settled and runs its own open/close
          // and googly-eye animation internally — unless someone keeps tapping
          // it, in which case it scoots off in a huff (three hops, lid shut).
          const clamSize = getCreatureSize(creature, size.width)
          let bounce = 0
          if (activeMove && activeMove.kind === 'scoot') {
            const target = getCreatureMoveTarget(activeMove, swimmer, clamSize, size.width, size.height, time)
            if (target) {
              const dx = target.x - swimmer.x
              const step = Math.min(Math.abs(dx), target.speed * delta)
              swimmer.x += Math.sign(dx) * step
              swimmer.targetX = swimmer.x
            }
            bounce = getScootBounce(activeMove, clamSize, time)
          }
          sprite.style.width = `${clamSize}px`
          sprite.style.height = `${clamSize}px`
          sprite.style.transform = `translate3d(${swimmer.x - clamSize / 2}px, ${swimmer.y - clamSize / 2 - bounce}px, 0)`
          if (creatureArt) creatureArt.style.transform = 'none'
          continue
        }

        const spriteSize = getCreatureSize(creature, size.width)
        const canJoinFeeding = !isBottomDweller(creature.species_id)
        const gameTarget = tankGamesRef.current?.fishTarget(creature.id, creature.species_id, spriteSize, time) ?? null
        const sleep: SleepLevel = isNightImmune(creature.species_id)
          ? 'awake'
          : sleepLevel(nightPhaseRef.current, wallClockTime, wakeUntilRef.current.get(creature.id) ?? 0)
        let settledAsleep = false

        // Sent in or out by the cast: set off at once, not after the current pause.
        const member = castMember(creature.id)
        if (member && swimmer.cast !== member.place) {
          swimmer.cast = member.place
          const next = pickCastTarget(creature, member, size.width, size.height, spriteSize)
          swimmer.targetX = next.x
          swimmer.targetY = next.y
          swimmer.pauseUntil = 0
        }
        const danioSlot = school ? danioSlots.get(creature.id) : undefined
        const onStage = stageSpeakerId === creature.id && stagePoint !== null
        const clearance = stagePoint ? stageClearance(size.width, spriteSize) : 0
        const swimHeights = { top: spriteSize * 0.9, bottom: Math.max(spriteSize * 0.9, size.height - spriteSize * 1.35) }
        const stageBounds = { left: -size.width * tankOverhang, right: size.width * (1 + tankOverhang), ...swimHeights }
        // A swimmer in the speaker's space drifts back out of it. (The danios
        // flow round instead: their slots are moved, below.)
        const stageRetreat = stagePoint && !onStage && canJoinFeeding && danioSlot === undefined && sleep !== 'asleep'
          ? backAwayTarget(swimmer, stagePoint, clearance, stageBounds, swimmer.facing)
          : null
        let stageTarget = 0
        const isHookCaught = hookCaptureRef.current?.creature.id === creature.id && hookPosition.visible
        sprite.classList.toggle('hook-caught', isHookCaught)

        if (isHookCaught) {
          swimmer.targetX = hookPosition.x + 4
          swimmer.targetY = Math.min(size.height - spriteSize * 0.62, hookPosition.y + spriteSize * 0.32)
          swimmer.pauseUntil = 0
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(distance, Math.max(0.2, swimmer.speed * 6) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 220
        } else if (raveRef.current.phase === 'raving' && !isBottomDweller(creature.species_id) && creature.species_id !== 'clam') {
          // Rave: take your spot on the floor and hold it. The bopping and the
          // 360s are CSS on the art (discoRave.css); this just parks the body.
          const spot = danceSpotsRef.current.get(creature.id)
          if (spot) {
            swimmer.targetX = spot.x
            swimmer.targetY = spot.y
            swimmer.pauseUntil = time + 1_000
            const dx = spot.x - swimmer.x
            const dy = spot.y - swimmer.y
            const distance = Math.hypot(dx, dy)
            if (distance > 2) {
              const step = Math.min(distance, Math.max(0.12, swimmer.speed * 3.2) * delta)
              swimmer.x += (dx / distance) * step
              swimmer.y += (dy / distance) * step
              if (Math.abs(dx) > 6) swimmer.facing = dx >= 0 ? 1 : -1
            }
          }
        } else if (activeMove && getCreatureMoveTarget(activeMove, swimmer, spriteSize, size.width, size.height, time)) {
          // Tapped: this one's own move (a lap, a hop back, a charge, a sulk…)
          // outranks the school's reaction to the knock.
          const target = getCreatureMoveTarget(activeMove, swimmer, spriteSize, size.width, size.height, time)!
          swimmer.targetX = target.x
          swimmer.targetY = target.y
          swimmer.pauseUntil = 0
          const dx = target.x - swimmer.x
          const dy = target.y - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(distance, target.speed * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            if (Math.abs(dx) > 2) swimmer.facing = dx >= 0 ? 1 : -1
          }
          if (target.facing) swimmer.facing = target.facing
          swimmer.moodBoostUntil = time + 200
        } else if (tankInteraction && getTapTemperament(creature.species_id) !== 'aloof') {
          // A knock on the glass, read through this species' temperament:
          // the bold come over, the shy bolt and then keep a standoff, the
          // calm barely notice (creatureTaps.ts).
          const temperament = getTapTemperament(creature.species_id)
          const speciesMode = getSpeciesReactionMode(temperament, tankInteraction.mode)
          const reactionTarget = getTankReactionTarget(
            speciesMode === tankInteraction.mode ? tankInteraction : { ...tankInteraction, mode: speciesMode },
            swimmer,
            index,
            creatures.length,
            spriteSize,
            size.width,
            size.height,
            time,
            isBottomDweller(creature.species_id),
          )
          swimmer.targetX = reactionTarget.x
          swimmer.targetY = reactionTarget.y
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              getTankReactionSpeed(speciesMode, swimmer.speed, moodBehavior.reactionSpeedMultiplier)
                * getSpeciesReactionSpeedScale(temperament)
                * delta,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 220
        } else if (catPawFishMode === 'scatter' && canJoinFeeding) {
          // A paw in the water, hunting: anything within reach bolts straight
          // away from it flat out; the rest dart about on the far side, never
          // settling. As fast as the tank's mood allows (a hungry school is
          // sluggish about it, and the near misses get very near).
          const flee = getCatPawFleeTarget(catPawPose, swimmer, index, creatures.length, spriteSize, size.width, size.height, time)
          swimmer.targetX = flee.x
          swimmer.targetY = flee.y
          swimmer.pauseUntil = 0
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const panic = flee.panic ? 1.45 : 1
            const step = Math.min(distance, Math.max(0.1, swimmer.speed * 7) * catPawScatterSpeedByMood[mood] * panic * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 260
        } else if (catPawFishMode === 'thanks' && canJoinFeeding) {
          // Shooed: everyone drifts back and presses up to the glass around
          // whoever knocked.
          const thanks = getCatPawThanksTarget(catPawTapRef.current, index, creatures.length, spriteSize, size.width, size.height, time)
          swimmer.targetX = thanks.x
          swimmer.targetY = thanks.y
          swimmer.pauseUntil = 0
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(distance, Math.max(0.09, swimmer.speed * 3.4) * catPawScatterSpeedByMood[mood] * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 240
        } else if (catPawFishMode === 'rattled' && canJoinFeeding) {
          // Swiped: stay put in the corners and shiver for a few seconds.
          swimmer.pauseUntil = time + 400
          swimmer.moodBoostUntil = time + 200
        } else if (catPawFishMode === 'wary' && canJoinFeeding) {
          // The warning minute: the school sinks low, spreads into a line
          // and fidgets, glancing about. Brisk, but not the scatter yet.
          const wary = getCatPawWaryTarget(swimmer, index, creatures.length, spriteSize, size.width, size.height, time)
          swimmer.targetX = wary.x
          swimmer.targetY = wary.y
          swimmer.pauseUntil = 0
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(distance, Math.max(0.08, swimmer.speed * 2.6) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            // Nervous glances: face the way they are drifting, but flip
            // every couple of seconds to look over the other shoulder.
            const glance = Math.floor((time + index * 700) / 2_300) % 2 === 0
            const heading: 1 | -1 = dx >= 0 ? 1 : -1
            swimmer.facing = glance ? heading : heading === 1 ? -1 : 1
          }
        } else if (feedingFrenzy && canJoinFeeding) {
          const feedingTarget = getFeedingFrenzyTarget(feedingFrenzy, index, creatures.length, spriteSize, size.width, size.height, time)
          swimmer.targetX = feedingTarget.x
          swimmer.targetY = feedingTarget.y
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              Math.max(0.72, swimmer.speed * 7.4) * moodBehavior.reactionSpeedMultiplier * delta,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 280
        } else if (gameTarget) {
          // One of the tank games (TankGames.tsx) wants this fish somewhere:
          // under the duck, round the bottle, behind a bush, or - the lobster
          // - at the next clue. Taps and food still outrank it, above.
          swimmer.targetX = gameTarget.x
          swimmer.targetY = gameTarget.y
          swimmer.pauseUntil = 0
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1.5) {
            const step = Math.min(distance, Math.max(0.07, swimmer.speed * gameTarget.speed) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            if (Math.abs(dx) > 2) swimmer.facing = dx >= 0 ? 1 : -1
          } else if (gameTarget.facing) {
            swimmer.facing = gameTarget.facing
          }
          if (gameTarget.excited) swimmer.moodBoostUntil = time + 240
        } else if (sheldonLineup && canJoinFeeding) {
          // Squeaky clean glass: everyone presses up to the front in a loose
          // row and wiggles their approval.
          const lineup = getWindowWasherLineupTarget(index, creatures.length, size.width, size.height, spriteSize, time)
          swimmer.targetX = lineup.x
          swimmer.targetY = lineup.y
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              Math.max(0.16, swimmer.speed * 4.6) * Math.max(1, moodBehavior.reactionSpeedMultiplier) * delta,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 240
        } else if (mermaidPosition.visible && canJoinFeeding) {
          // Royalty is passing through: the school falls in behind her in a
          // loose escort. Taps and food still outrank her, above.
          const escort = getMermaidEscortTarget(mermaidPosition, index, spriteSize, time)
          swimmer.targetX = Math.min(Math.max(escort.x, spriteSize * 0.55), size.width - spriteSize * 0.55)
          swimmer.targetY = Math.min(Math.max(escort.y, spriteSize * 0.62), size.height - spriteSize * 0.9)
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              Math.max(0.08, swimmer.speed * 2.2) * moodBehavior.reactionSpeedMultiplier * delta,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 240
        } else if (activeSurprise && canJoinFeeding) {
          const surpriseTarget = getTankSurpriseTarget(
            activeSurprise,
            index,
            creatures.length,
            spriteSize,
            size.width,
            size.height,
            time,
          )
          swimmer.targetX = surpriseTarget.x
          swimmer.targetY = surpriseTarget.y
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const eventMultiplier = activeSurprise.kind === 'disco-pearl'
              ? Math.max(1.15, moodBehavior.reactionSpeedMultiplier)
              : activeSurprise.kind === 'gold-coin'
                ? Math.max(0.9, moodBehavior.reactionSpeedMultiplier * 0.85)
                : moodBehavior.reactionSpeedMultiplier * 0.58
            const step = Math.min(distance, Math.max(0.12, swimmer.speed * 5.4) * eventMultiplier * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          if (activeSurprise.kind === 'disco-pearl') swimmer.moodBoostUntil = time + 260
        } else if (cameraPoints.length > 0 && canJoinFeeding && submarinePoseIncludes(index, submarineParticipation)) {
          // Say cheese: the school splits between the divers on deck, each
          // group a loose cluster in front of that camera, held until the crew
          // packs up. Hungry tanks skip this entirely (participation 0).
          const camera = cameraPoints[index % cameraPoints.length]
          const slot = Math.floor(index / cameraPoints.length)
          const slotCount = Math.ceil(creatures.length / cameraPoints.length)
          const pose = getSubmarinePoseTarget(slot, slotCount, spriteSize, size.width, size.height, time, camera.point.x, camera.point.y, camera.facing)
          swimmer.targetX = pose.x
          swimmer.targetY = pose.y
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              Math.max(0.14, swimmer.speed * 4.4) * Math.max(1, moodBehavior.reactionSpeedMultiplier) * delta,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          } else {
            // In position: face the lens for the picture.
            swimmer.facing = camera.facing === 1 ? -1 : 1
          }
          swimmer.moodBoostUntil = time + 240
        } else if (phonePosition) {
          const huddle = getPhoneHuddleTarget(phonePosition, index, creatures.length, spriteSize, phoneSize, time)
          swimmer.targetX = Math.min(Math.max(huddle.x, spriteSize * 0.55), size.width - spriteSize * 0.55)
          swimmer.targetY = Math.min(Math.max(huddle.y, spriteSize * 0.62), size.height - spriteSize * 0.9)
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              Math.max(0.088, swimmer.speed * 3.1) * moodBehavior.reactionSpeedMultiplier * delta,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 240
        } else if (!isBottomDweller(creature.species_id) && hookPosition.visible && hookPosition.attraction > 0) {
          const huddle = getFishHookCuriousTarget(hookPosition, index, creatures.length, spriteSize, time)
          swimmer.targetX = Math.min(Math.max(huddle.x, spriteSize * 0.55), size.width - spriteSize * 0.55)
          swimmer.targetY = Math.min(Math.max(huddle.y, spriteSize * 0.62), size.height - spriteSize * 0.9)
          swimmer.pauseUntil = 0

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(
              distance,
              Math.max(0.062, swimmer.speed * 2.35)
                * moodBehavior.reactionSpeedMultiplier
                * delta
                * hookPosition.attraction,
            )
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 160
        } else if (conga && conga.order.includes(creature.id)) {
          const congaIndex = conga.order.indexOf(creature.id)
          swimmer.pauseUntil = 0

          if (congaIndex === 0) {
            const lead = getCongaLeaderTarget(size.width, size.height, spriteSize, time - conga.startedAt)
            swimmer.targetX = lead.x
            swimmer.targetY = lead.y
          } else {
            const crumb = getCongaFollowerTarget(congaTrailRef.current, congaIndex - 1, time)
            if (crumb) {
              swimmer.targetX = crumb.x
              swimmer.targetY = crumb.y
            }
          }

          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            // Followers hustle a touch faster than the leader so the line
            // holds formation instead of stringing out.
            const congaPace = congaIndex === 0
              ? Math.max(0.09, swimmer.speed * 2.6)
              : Math.max(0.1, swimmer.speed * 3)
            const step = Math.min(distance, congaPace * moodBehavior.reactionSpeedMultiplier * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
          swimmer.moodBoostUntil = time + 200
        } else if (onStage && stagePoint) {
          // It is talking, or being talked to: float to the middle and stay.
          swimmer.targetX = stagePoint.x
          swimmer.targetY = stagePoint.y
          swimmer.pauseUntil = 0
          const dx = stagePoint.x - swimmer.x
          const dy = stagePoint.y - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1.5) {
            const step = Math.min(distance, stageApproachSpeed(distance, size.width) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            if (Math.abs(dx) > 6) swimmer.facing = dx >= 0 ? 1 : -1
          }
          stageTarget = stagePresence(distance, clearance)
        } else if (stageRetreat && stagePoint) {
          // Somebody else is talking: back away slowly, still facing them, and
          // hang there a moment once clear.
          swimmer.targetX = stageRetreat.x
          swimmer.targetY = stageRetreat.y
          swimmer.pauseUntil = time + randomBetween(1_200, 2_600)
          const dx = stageRetreat.x - swimmer.x
          const dy = stageRetreat.y - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(distance, stageRetreatSpeed(swimmer.speed, Math.hypot(swimmer.x - stagePoint.x, swimmer.y - stagePoint.y), clearance) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
          }
          if (Math.abs(stagePoint.x - swimmer.x) > 4) swimmer.facing = stagePoint.x >= swimmer.x ? 1 : -1
        } else if (pearlPosition && canJoinFeeding && index % 2 === 0 && sleep === 'awake') {
          // Gus's pearl: half the school circles it, nosing in and backing
          // off, until somebody taps it. The other half carries on.
          const chase = getTurtlePearlChaseTarget(pearlPosition, index, creatures.length, spriteSize, size.width, size.height, time)
          swimmer.targetX = chase.x
          swimmer.targetY = chase.y
          swimmer.pauseUntil = 0
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 1) {
            const step = Math.min(distance, Math.max(0.06, swimmer.speed * 1.6) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            swimmer.facing = dx >= 0 ? 1 : -1
          }
        } else if (sleep === 'asleep') {
          // Night: drift to this fish's bed and doze there (nightMode.ts).
          // The danios bed down together, and whoever the cast had in the
          // wings at dusk sleeps out there.
          const bed = danioSlot !== undefined
            ? schoolSlot(bedSpot(danios[0].id, size.width, size.height, spriteSize), danioSlot, danios.length, 0, spriteSize)
            : bedSpot(creature.id, size.width, size.height, spriteSize)
          if (member?.place === 'out') {
            const wing = wingRange(size.width, spriteSize, member.side, tankOverhang)
            bed.x = member.side < 0 ? wing.right : wing.left
          }
          swimmer.targetX = bed.x
          swimmer.targetY = bed.y
          swimmer.pauseUntil = 0
          const dx = bed.x - swimmer.x
          const dy = bed.y - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 3) {
            const step = Math.min(distance, Math.max(0.035, swimmer.speed * 1.1) * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            if (Math.abs(dx) > 8) swimmer.facing = dx >= 0 ? 1 : -1
          }
          settledAsleep = distance < 24
        } else if (school && danioSlot !== undefined) {
          // A danio: keep its place in the school. Where somebody is talking,
          // the slot is moved out of their space, so the school flows round.
          let slot = schoolSlot(school, danioSlot, danios.length, time, spriteSize)
          if (stagePoint) slot = backAwayTarget(slot, stagePoint, clearance, stageBounds, school.facing) ?? slot
          swimmer.targetX = slot.x
          swimmer.targetY = slot.y
          swimmer.pauseUntil = 0
          const dx = slot.x - swimmer.x
          const dy = slot.y - swimmer.y
          const distance = Math.hypot(dx, dy)
          if (distance > 0.5) {
            const sleepy = sleep === 'drowsy' ? 0.5 : 1
            const step = Math.min(distance, slotChaseSpeed(distance, school.speed * moodBehavior.cruiseSpeedMultiplier) * sleepy * delta)
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
          }
          // In formation it faces the way the school is heading; catching up, the way it is going.
          swimmer.facing = distance > spriteSize * 0.5 && Math.abs(dx) > 2 ? (dx >= 0 ? 1 : -1) : school.facing
        } else if (time >= swimmer.pauseUntil) {
          const dx = swimmer.targetX - swimmer.x
          const dy = swimmer.targetY - swimmer.y
          const distance = Math.hypot(dx, dy)

          if (distance < 5) {
            const next = member
              ? pickCastTarget(creature, member, size.width, size.height, spriteSize)
              : pickCreatureTarget(creature, size.width, size.height, spriteSize, { visibleOnly: true })
            if (stagePoint && canJoinFeeding) {
              // Not into the speaker's space, and not across it either: stay on this side.
              const side = swimmer.x >= stagePoint.x ? 1 : -1
              for (let attempt = 0; attempt < 5 && (crowdsStage(next, stagePoint, clearance) || (next.x - stagePoint.x) * side < 0); attempt += 1) {
                const again = member
                  ? pickCastTarget(creature, member, size.width, size.height, spriteSize)
                  : pickCreatureTarget(creature, size.width, size.height, spriteSize, { visibleOnly: true })
                next.x = again.x
                next.y = again.y
              }
              if (crowdsStage(next, stagePoint, clearance) || (next.x - stagePoint.x) * side < 0) {
                next.x = stagePoint.x + side * (clearance + randomBetween(0, clearance * 0.6))
              }
            }
            if (sleep === 'drowsy') next.y = Math.max(next.y, Math.min(drowsyMinY(size.height), size.height * 0.8 - spriteSize * 0.5))
            swimmer.targetX = next.x
            swimmer.targetY = next.y
            swimmer.facing = next.x >= swimmer.x ? 1 : -1
            swimmer.speed = getCreatureCruiseSpeed(creature.species_id)
            if (isBottomDweller(creature.species_id)) {
              // Crabs (and the lobster) settle in and hang out, lingering much longer when
              // they've reached one of the algae clusters at the edges.
              const nearAlgae = swimmer.x < size.width * 0.2 || swimmer.x > size.width * 0.8
              swimmer.pauseUntil = time + (nearAlgae ? randomBetween(3200, 6000) : randomBetween(900, 2000))
            } else {
              swimmer.pauseUntil = time + randomBetween(moodBehavior.pauseMinMs, moodBehavior.pauseMaxMs) * (sleep === 'drowsy' ? 2.5 : 1)
            }
          } else {
            const boost = time < swimmer.moodBoostUntil ? 1.8 : 1
            const sleepy = sleep === 'drowsy' ? 0.4 : 1
            const step = swimmer.speed * moodBehavior.cruiseSpeedMultiplier * boost * sleepy * delta
            swimmer.x += (dx / distance) * step
            swimmer.y += (dy / distance) * step
            if (creature.species_id === 'seahorse') {
              swimmer.y += Math.sin(time / 850 + swimmer.bobOffset) * 0.08 * delta
            }
            swimmer.facing = dx >= 0 ? 1 : -1
          }
        }

        sprite.style.width = `${spriteSize}px`
        sprite.style.height = `${spriteSize}px`
        const isJellyfish = creature.species_id === 'happy-jellyfish'
        const floatY = isJellyfish
          ? Math.sin(time / 720 + swimmer.bobOffset) * 10
          : creature.species_id === 'seahorse'
            ? Math.sin(time / 900 + swimmer.bobOffset) * 8
            : 0
        const feedingTilt = !tankInteraction && feedingFrenzy && canJoinFeeding && !isJellyfish
          ? -45 + Math.sin(time / 90 + swimmer.bobOffset) * 8
          : 0
        const reactionIsFast = tankInteraction?.mode === 'engaged' || Boolean(feedingFrenzy)
        const reactionWiggle = tankInteraction?.mode === 'engaged'
          ? 10
          : tankInteraction?.mode === 'startled'
            ? 5
            : tankInteraction?.mode === 'wary'
              ? 3
              : 5.5
        const wiggle = time < swimmer.moodBoostUntil
          ? Math.sin(time / (reactionIsFast ? 58 : 140) + swimmer.bobOffset)
            * (isJellyfish ? 2.5 : feedingFrenzy ? 10 : reactionWiggle)
            * Math.max(0.35, moodBehavior.reactionSpeedMultiplier)
          : 0
        const droop = mood === 'sad' ? (isJellyfish ? 3 : 9) : mood === 'very_hungry' ? (isJellyfish ? 2 : 4) : 0
        // Sleepy fish sag nose-down a little; sleeping ones bob slowly in place.
        const sleepTilt = isJellyfish ? 0 : sleep === 'asleep' ? 7 : sleep === 'drowsy' ? 4 : 0
        const sleepBob = sleep === 'asleep' ? Math.sin(time / 1_700 + swimmer.bobOffset) * 3.5 : 0
        sprite.classList.toggle('is-drowsy', sleep === 'drowsy' || (sleep === 'asleep' && !settledAsleep))
        sprite.classList.toggle('is-asleep', settledAsleep)
        // On the stage: drawn a little bigger and in front, as if up at the
        // glass. It bobs while it waits and wobbles while it talks.
        swimmer.stage += (stageTarget - swimmer.stage) * Math.min(1, delta * 0.005)
        if (swimmer.stage < 0.002 && stageTarget === 0) swimmer.stage = 0
        const front = swimmer.stage
        sprite.classList.toggle('on-stage', onStage || front > 0.05)
        const talking = onStage && stageSpeaking
        const stageBob = front > 0 ? Math.sin(time / (talking ? 170 : 640) + swimmer.bobOffset) * (talking ? 3 : 4.5) * front : 0
        const stageTilt = front > 0
          ? (talking ? Math.sin(time / 95 + swimmer.bobOffset) * (isJellyfish ? 3 : 6) : Math.sin(time / 1_300 + swimmer.bobOffset) * 4) * front
          : 0
        sprite.style.transform = `translate3d(${swimmer.x - spriteSize / 2}px, ${swimmer.y - spriteSize / 2 + floatY + sleepBob + stageBob}px, 0)`
        if (creatureArt) {
          const facing = isJellyfish ? 1 : swimmer.facing
          const grown = front > 0 ? ` scale(${(1 + stageGrow * front).toFixed(3)})` : ''
          creatureArt.style.transform = `scaleX(${facing}) rotate(${feedingTilt + wiggle + droop + sleepTilt * facing + stageTilt}deg)${grown}`
        }
      }

      frameRef.current = window.requestAnimationFrame(tick)
    }

    frameRef.current = window.requestAnimationFrame(tick)
    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current)
        frameRef.current = null
      }
    }
  }, [celebrateSheldonFinish, creatures, fireSubmarineShutter, markAlgaeCleaned, mood, showSheldonNotice, size.height, size.width])

  useEffect(() => {
    if (size.width <= 0) return undefined
    const behavior = getTankMoodBehavior(mood)

    const bubbleInterval = window.setInterval(() => {
      const bubble: AmbientBubble = {
        id: Date.now() + Math.round(Math.random() * 1000),
        x: randomBetween(size.width * 0.08, size.width * 0.92),
        size: randomBetween(7, 18),
        durationMs: randomBetween(4200, 7200),
      }
      setAmbientBubbles((current) => [...current, bubble].slice(-18))
      const timeoutId = window.setTimeout(() => {
        setAmbientBubbles((current) => current.filter((item) => item.id !== bubble.id))
        bubbleTimeoutsRef.current.delete(timeoutId)
      }, bubble.durationMs)
      bubbleTimeoutsRef.current.add(timeoutId)
    }, behavior.bubbleIntervalMs)

    return () => window.clearInterval(bubbleInterval)
  }, [mood, size.width])

  useEffect(
    () => () => {
      for (const timeoutId of bubbleTimeoutsRef.current) {
        window.clearTimeout(timeoutId)
      }
      bubbleTimeoutsRef.current.clear()
    },
    [],
  )

  // What the tank games need from the tank.
  const gameFish = useMemo(() => creatures.map((creature) => ({ id: creature.id, speciesId: creature.species_id })), [creatures])
  const gameSpriteSizeOf = useCallback((fishId: number) => {
    const creature = creatures.find((entry) => entry.id === fishId)
    return creature ? getCreatureSize(creature, size.width) : 100
  }, [creatures, size.width])
  // A game only starts in daylight and when nothing else has the floor.
  const canHostTankGame = useCallback(() => !(
    tankSurpriseRef.current !== null
    || mermaidVisitRef.current !== null
    || catPawRef.current !== null
    || congaRef.current !== null
    || hookCaptureRef.current !== null
    || feedingFrenzyRef.current !== null
    || feederActiveRef.current
    || isWindowWasherBusy(windowWasherRef.current)
    || submarineRef.current !== null
    || raveRef.current.phase !== 'hidden'
    || nightPhaseRef.current !== 'day'
  ), [])
  const notifyTankGame = useCallback((text: string) => {
    setFeedNotice(text)
    const noticeTimeout = window.setTimeout(() => {
      setFeedNotice((current) => (current === text ? '' : current))
      bubbleTimeoutsRef.current.delete(noticeTimeout)
    }, 4_600)
    bubbleTimeoutsRef.current.add(noticeTimeout)
  }, [])
  useEffect(() => {
    onTestGameReady((kind) => tankGamesRef.current?.start(kind))
    return () => onTestGameReady(() => undefined)
  }, [onTestGameReady])

  const creatureSummary = useMemo(
    () => creatures.map((creature) => `${creature.growth_stage} ${displaySpecies(creature.species_id)}`).join(', '),
    [creatures],
  )

  return (
    <div
      ref={tankRef}
      className={`aquarium-tank aquarium-rave-${rave.phase}${rave.phase === 'raving' ? ' aquarium-raving' : ''} aquarium-night-${nightPhase}`}
      role="group"
      tabIndex={0}
      aria-label={`Interactive aquarium with ${creatureSummary}. Tap the water repeatedly to gain the fish's curiosity and draw them closer.${immersive ? ' Tap the top edge or swipe up from the bottom to exit.' : ''}`}
      onPointerDown={handleTankPointerDown}
      onPointerUp={handleTankPointerUp}
      onPointerCancel={handleTankPointerCancel}
      onKeyDown={handleTankKeyDown}
    >
      <div className="aquarium-light" />
      {nightPhase !== 'day' && (
        <>
          <div className="aquarium-moonlight" aria-hidden="true" />
          <div className="aquarium-night-veil" aria-hidden="true" />
        </>
      )}
      {mood === 'happy' && (
        <div className="aquarium-sparkle-field" aria-hidden="true">
          {sparkleField.map((sparkle) => (
            <span
              key={sparkle.id}
              style={
                {
                  '--sparkle-x': `${sparkle.x}%`,
                  '--sparkle-y': `${sparkle.y}%`,
                  '--sparkle-size': `${sparkle.size}px`,
                  '--sparkle-delay': `${sparkle.delayMs}ms`,
                  '--sparkle-duration': `${sparkle.durationMs}ms`,
                } as CSSProperties
              }
            >✦</span>
          ))}
        </div>
      )}
      {(mood === 'very_hungry' || mood === 'sad') && (
        <div className="aquarium-murk-field" aria-hidden="true">
          {murkField.map((mote) => (
            <span
              key={mote.id}
              style={
                {
                  '--murk-x': `${mote.x}%`,
                  '--murk-y': `${mote.y}%`,
                  '--murk-size': `${mote.size}px`,
                  '--murk-delay': `${mote.delayMs}ms`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}
      <div className="aquarium-sand" />
      <TankPlants ref={plantsRef} width={size.width} height={size.height} mood={mood} raving={rave.phase === 'raving'}>
        <div className="aquarium-rock rock-one" />
        <div className="aquarium-rock rock-two" />
      </TankPlants>
      <div className="bubble-stream stream-one"><span /><span /><span /><span /></div>
      <div className="bubble-stream stream-two"><span /><span /><span /></div>
      <div ref={hookRef} className="aquarium-fish-hook" aria-hidden="true">
        <span className="fish-hook-line" />
        <svg className="fish-hook-art" viewBox="0 0 54 64" aria-hidden="true">
          <path className="fish-hook-shank" d="M28 5 C28 16 25 28 21 39" />
          <path className="fish-hook-bend" d="M21 39 C16 53 29 63 42 54 C49 49 48 39 39 36" />
          <path className="fish-hook-point" d="M39 36 L47 29" />
          <path className="fish-hook-barb" d="M39 36 L33 35" />
          <circle className="fish-hook-eye" cx="28" cy="5" r="3.6" />
          <circle className="fish-hook-glint" cx="42" cy="49" r="2.8" />
          <g className="fish-hook-worm">
            <path className="worm-body" d="M22 34 C29 27 40 27 47 34 C53 40 50 49 42 50 C36 51 30 47 29 42 C28 38 30 35 34 34 C37 33 40 35 42 38" />
            <circle className="worm-face" cx="47" cy="36" r="5" />
            <circle className="worm-eye" cx="45.4" cy="34.9" r="0.9" />
            <circle className="worm-eye" cx="48.8" cy="34.9" r="0.9" />
            <path className="worm-smile" d="M44.7 37.5 Q47.1 40 49.7 37.5" />
          </g>
        </svg>
      </div>

      {tankSurprise && (
        <div
          className={`aquarium-tank-surprise aquarium-tank-surprise-${tankSurprise.kind}`}
          role="img"
          aria-label={
            tankSurprise.kind === 'disco-pearl'
              ? 'A mystery chest revealing a sparkling disco pearl'
              : tankSurprise.kind === 'gold-coin'
                ? 'A mystery chest revealing a shiny gold doubloon'
                : 'A mystery chest revealing an old boot and murky water'
          }
        >
          <svg viewBox="0 0 180 180" aria-hidden="true">
            <ellipse className="surprise-shadow" cx="90" cy="153" rx="63" ry="13" />
            <g className="surprise-chest">
              <path className="surprise-chest-lid" d="M38 88 C42 54 62 39 90 39 C118 39 138 54 142 88 Z" />
              <path className="surprise-chest-band" d="M86 40 H96 V88 H86 Z" />
              <path className="surprise-chest-body" d="M34 86 H146 L137 151 H43 Z" />
              <path className="surprise-chest-rim" d="M31 83 H149 V99 H31 Z" />
              <rect className="surprise-chest-lock" x="79" y="91" width="23" height="27" rx="5" />
            </g>
            {tankSurprise.kind === 'disco-pearl' ? (
              <g className="surprise-disco-pearl">
                <path className="surprise-ray" d="M90 51 V9 M63 58 L43 20 M117 58 L138 20 M51 77 L14 61 M129 77 L167 61" />
                <circle className="surprise-pearl-glow" cx="90" cy="64" r="31" />
                <circle className="surprise-pearl" cx="90" cy="64" r="21" />
                <path className="surprise-pearl-grid" d="M69 61 H111 M72 50 H108 M74 74 H106 M83 44 V84 M97 44 V84" />
              </g>
            ) : tankSurprise.kind === 'gold-coin' ? (
              <g className="surprise-gold-coin">
                <path className="surprise-coin-ray" d="M90 40 V22 M66 49 L55 34 M114 49 L125 34" />
                <circle className="surprise-coin-glow" cx="90" cy="66" r="27" />
                <ellipse className="surprise-coin-face" cx="90" cy="66" rx="22" ry="22" />
                <ellipse className="surprise-coin-inner" cx="90" cy="66" rx="15" ry="15" />
                <path className="surprise-coin-mark" d="M84 57 H96 M90 57 V76 M85 76 H95 M86 62 C86 60 94 60 94 62 C94 65 86 67 86 70 C86 72 94 72 94 70" />
                <path className="surprise-coin-glint" d="M77 53 L81 49" />
              </g>
            ) : (
              <g className="surprise-old-boot">
                <path d="M76 30 H111 L106 72 C116 76 130 85 141 99 C145 105 140 115 131 116 H69 C57 116 51 106 58 98 L78 78 Z" />
                <path className="boot-patch" d="M87 43 H103 L100 62 H84 Z" />
                <path className="boot-lace" d="M80 68 L104 77 M76 77 L112 89" />
              </g>
            )}
          </svg>
        </div>
      )}

      {feedNotice && <div className="aquarium-feed-notice">{feedNotice}</div>}

      {/* The Fish Tank Rave: a disco ball on a string, and once it is lit, the
          truss, the beams, the strobe. discoRave.ts owns the lifecycle. */}
      {rave.phase !== 'hidden' && (
        <div
          key={`disco-${rave.raveId}`}
          className={`disco-rig disco-rig-${rave.phase}`}
          style={{ '--rave-charge': raveChargeLevel(rave.taps) } as CSSProperties}
        >
          <span className="disco-string" aria-hidden="true" />
          <button
            type="button"
            className={`disco-ball${rave.taps > 0 || rave.phase === 'raving' ? ' spinning' : ''}`}
            data-aquarium-control
            onPointerDown={handleDiscoBallTap}
            aria-label={
              rave.phase === 'raving'
                ? 'Disco ball — rave in progress'
                : `Disco ball — tap to light it up (${rave.taps} of ${raveTapsToStart})`
            }
          >
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <defs>
                <clipPath id="disco-clip">
                  <circle cx="50" cy="50" r="44" />
                </clipPath>
                <radialGradient id="disco-shade" cx="38%" cy="32%" r="70%">
                  <stop offset="0%" stopColor="#ffffff" />
                  <stop offset="55%" stopColor="#cbd5e1" />
                  <stop offset="100%" stopColor="#475569" />
                </radialGradient>
              </defs>
              <circle cx="50" cy="50" r="44" fill="url(#disco-shade)" />
              <g className="disco-facets" clipPath="url(#disco-clip)">
                {Array.from({ length: 14 }, (_, column) => (
                  <g key={column}>
                    {Array.from({ length: 9 }, (_, row) => (
                      <rect
                        key={row}
                        x={-2 + column * 11}
                        y={6 + row * 10}
                        width="9"
                        height="8"
                        rx="1"
                        fill="#f8fafc"
                        opacity={((column + row) % 3) * 0.22 + 0.16}
                      />
                    ))}
                  </g>
                ))}
              </g>
              <circle cx="50" cy="50" r="44" fill="none" stroke="rgb(15 23 42 / 0.35)" strokeWidth="2" />
            </svg>
            <span className="disco-ball-glow" aria-hidden="true" />
          </button>
          {(rave.phase === 'idle' || rave.phase === 'charging') && (
            <span className="disco-hint" aria-hidden="true">
              {rave.taps === 0 ? 'Tap me!' : rave.taps >= raveTapsToStart - 1 ? 'One more!' : 'Keep tapping!'}
            </span>
          )}
        </div>
      )}

      {(rave.phase === 'raving' || rave.phase === 'retracting') && (
        <div key={`stage-${rave.raveId}`} className={`rave-stage rave-stage-${rave.phase}`} aria-hidden="true">
          <div className="rave-truss">
            {raveLightColors.map((color, index) => (
              <span
                key={index}
                className="rave-light"
                style={{ '--light-color': color, '--light-index': index, left: `${12 + index * 19}%` } as CSSProperties}
              >
                <span className="rave-beam" />
              </span>
            ))}
          </div>
          <div className="rave-floor-spots" />
          <div className="rave-strobe" />
        </div>
      )}

      {feeder && (        <div
          className={`aquarium-feeder${feeder.exiting ? ' aquarium-feeder-exit' : ''}`}
          data-aquarium-control
        >
          <span className="aquarium-feeder-line" aria-hidden="true" />
          <button
            type="button"
            className="aquarium-feeder-button"
            aria-label={
              feeder.tapsLeft > 0
                ? `Shake the fish food. ${feeder.tapsLeft} shake${feeder.tapsLeft === 1 ? '' : 's'} left.`
                : 'The fish food canister is empty.'
            }
            onPointerDown={(event) => {
              if (event.isPrimary) handleFeederTap()
            }}
            onClick={(event) => {
              // Pointer taps are handled on pointerdown for kiosk snappiness;
              // detail === 0 means this click came from the keyboard.
              if (event.detail === 0) handleFeederTap()
            }}
          >
            {feeder.tapsLeft > 0 && !feeder.exiting && <span className="aquarium-feeder-halo" aria-hidden="true" />}
            <span
              key={feeder.shakeSeq}
              className={`aquarium-feeder-canister${feeder.shakeSeq > 0 ? ' aquarium-feeder-shake' : ''}`}
              aria-hidden="true"
            >
              <FeederCanisterArt tapsLeft={feeder.tapsLeft} />
            </span>
            <span className="aquarium-feeder-pips" aria-hidden="true">
              {Array.from({ length: celebrationFeederTaps }, (_, index) => (
                <i key={index} className={index < celebrationFeederTaps - feeder.tapsLeft ? 'spent' : ''} />
              ))}
            </span>
          </button>
          <div className="aquarium-feeder-hint" aria-hidden="true">
            {feeder.tapsLeft === celebrationFeederTaps
              ? '👆 Tap the food to feed the fish!'
              : feeder.tapsLeft > 1
                ? `${feeder.tapsLeft} shakes left!`
                : feeder.tapsLeft === 1
                  ? 'One more shake!'
                  : 'All gone — the fish loved it!'}
          </div>
        </div>
      )}

      <AquariumPhoneBubble
        nodeRef={(node) => {
          phoneRef.current = node
        }}
      />

      <TankGames
        ref={tankGamesRef}
        width={size.width}
        height={size.height}
        mood={mood}
        fish={gameFish}
        swimmers={swimmersRef}
        spriteSizeOf={gameSpriteSizeOf}
        canHost={canHostTankGame}
        notify={notifyTankGame}
        getAudioContext={getAudioContext}
        onBottleNote={onBottleNote}
      />

      <div
        ref={mermaidNodeRef}
        className="aquarium-mermaid"
        data-aquarium-control
        role="img"
        aria-label="A friendly mermaid swimming through the tank. Tap her to say hello."
        onPointerDown={(event) => {
          if (event.isPrimary) handleMermaidTap()
        }}
      >
        <MermaidArt />
      </div>

      <div
        ref={catPawNodeRef}
        className="aquarium-cat-paw"
        data-aquarium-control
        role="img"
        aria-label="A cat's paw dipping into the tank. Tap it to shoo the cat away."
        onPointerDown={(event) => {
          if (event.isPrimary) handleCatPawTap(event.clientX, event.clientY)
        }}
      >
        <CatPawArt />
      </div>

      <div
        ref={turtleNodeRef}
        className="aquarium-turtle"
        data-aquarium-control
        role="img"
        aria-label="Gus the turtle, slowly crossing the tank. Tap him and he hides in his shell."
        onPointerDown={(event) => {
          if (event.isPrimary) handleTurtleTap()
        }}
      >
        <TurtleArt />
        <span className="aquarium-turtle-count" aria-hidden="true" />
      </div>

      <button
        ref={turtlePearlNodeRef}
        type="button"
        className="aquarium-turtle-pearl"
        data-aquarium-control
        aria-label="A pearl Gus dropped. First tap takes it."
        onPointerDown={(event) => {
          if (event.isPrimary) handleTurtlePearlTap()
        }}
      >
        <span className="aquarium-turtle-pearl-ring" aria-hidden="true" />
        <span className="aquarium-turtle-pearl-shine" aria-hidden="true" />
        <span className="aquarium-turtle-pearl-label" aria-hidden="true">{'Gus\u2019s pearl \u2014 tap!'}</span>
      </button>

      <div className="aquarium-algae" role="group" aria-label="Algae on the glass. Tap a smudge to scrub it off.">
        {algaeSmudges.map((smudge) => (
          <button
            key={smudge.id}
            type="button"
            ref={(node) => {
              if (node) {
                algaeNodeRefs.current.set(smudge.id, node)
              } else {
                algaeNodeRefs.current.delete(smudge.id)
              }
            }}
            className="aquarium-algae-smudge"
            data-aquarium-control
            aria-label="Algae smudge. Tap to scrub it off."
            style={
              {
                left: `${smudge.x * 100}%`,
                top: `${smudge.y * 100}%`,
                width: `${smudge.size * 100}%`,
                '--algae-rotation': `${smudge.rotation}deg`,
              } as CSSProperties
            }
            onPointerDown={(event) => {
              if (event.isPrimary) handleAlgaeTap(smudge)
            }}
            onClick={(event) => {
              if (event.detail === 0) handleAlgaeTap(smudge)
            }}
          >
            <AlgaeSmudgeArt variant={smudge.variant} />
          </button>
        ))}
        {algaeFading.map((smudge) => (
          <span
            key={`ghost-${smudge.id}`}
            className="aquarium-algae-smudge fading"
            aria-hidden="true"
            style={
              {
                left: `${smudge.x * 100}%`,
                top: `${smudge.y * 100}%`,
                width: `${smudge.size * 100}%`,
                '--algae-rotation': `${smudge.rotation}deg`,
              } as CSSProperties
            }
          >
            <AlgaeSmudgeArt variant={smudge.variant} />
          </span>
        ))}
      </div>

      <div
        ref={sheldonNodeRef}
        className="aquarium-sheldon"
        role="img"
        data-aquarium-control
        aria-label="Sheldon the snail. He naps by the plants and washes the glass. Tap him to wake him up."
        onPointerDown={(event) => {
          if (event.isPrimary) wakeSheldon()
        }}
      >
        <SheldonArt />
        <span className="aquarium-sheldon-speech" aria-hidden="true">{windowWasherCopy.oh}</span>
        <span className="aquarium-sheldon-zzz" aria-hidden="true">{windowWasherCopy.zzz}</span>
      </div>

      <div className="aquarium-shrimp-layer">
        {shrimpCrew.map((presence) => (
          <div
            key={presence.morph}
            ref={(node) => {
              if (node) {
                shrimpNodeRefs.current.set(presence.morph, node)
              } else {
                shrimpNodeRefs.current.delete(presence.morph)
              }
            }}
            className={`aquarium-shrimp shrimp-${presence.morph}${presence.leaving ? ' leaving' : ''}`}
            data-aquarium-control
            role="img"
            aria-label={`${shrimpMorphLabels[presence.morph]} the freshwater shrimp. Tap for a little trick.`}
            onPointerDown={(event) => {
              if (event.isPrimary) handleShrimpTap(presence.morph)
            }}
          >
            <div className="aquarium-shrimp-art">
              <ShrimpArt morph={presence.morph} />
            </div>
          </div>
        ))}
      </div>

      <div
        ref={submarineNodeRef}
        className="aquarium-submarine"
        data-aquarium-control
        role="button"
        tabIndex={-1}
        aria-hidden="true"
        aria-label="A submarine surfacing from the sand with two divers taking pictures. Tap it to have a diver photograph the tank."
        onPointerDown={(event) => {
          if (event.isPrimary) handleSubmarineTap()
        }}
        onClick={(event) => {
          if (event.detail === 0) handleSubmarineTap()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            handleSubmarineTap()
          }
        }}
      >
        <div ref={submarineHullRef} className="aquarium-submarine-hull">
          <SubmarineArt />
        </div>
        {Array.from({ length: submarineDiverCount }, (_, index) => (
          <div
            key={index}
            ref={(node) => {
              diverNodeRefs.current[index] = node
            }}
            className="aquarium-diver"
            aria-hidden="true"
          >
            <DiverArt />
          </div>
        ))}
        <span className="aquarium-submarine-puff" aria-hidden="true" />
      </div>
      <div ref={submarineFlashRef} className="aquarium-submarine-flash" aria-hidden="true" />

      {creatures.map((creature) => (
        <div
          key={creature.id}
          ref={(node) => {
            if (node) {
              spriteRefs.current.set(creature.id, node)
            } else {
              spriteRefs.current.delete(creature.id)
            }
          }}
          className={`aquarium-creature aquarium-creature-${creature.species_id}`}
          aria-label={`${creature.growth_stage} ${displaySpecies(creature.species_id)}`}
        >
          <div
            className="aquarium-creature-art"
            style={
              {
                '--dance-delay': `${danceDelayMs(creature.id)}ms`,
                '--spin-delay': `${spinTimesMs(creature.id)[0] ?? 3_000}ms`,
              } as CSSProperties
            }
          >
            <CreatureArt speciesId={creature.species_id} mood={mood} />
          </div>
          <span className="creature-zzz" aria-hidden="true"><span>z</span><span>z</span><span>Z</span></span>
          <span className="creature-speech" aria-hidden="true"><CatSpeechIcons /></span>
        </div>
      ))}

      {/* The egg closest to hatching takes the front spot (the ceremony is
          anchored there) and escalates with the drama; once its shell opens
          the HatchStage draws it instead. */}
      {[...eggs]
        .sort((a, b) => (a.id === hatch.watch?.egg.id ? -1 : b.id === hatch.watch?.egg.id ? 1 : 0))
        .filter((egg) => egg.id !== hatch.ceremony?.egg.id)
        .map((egg) => {
          const drama = hatch.watch?.egg.id === egg.id ? hatch.watch.drama : 'calm'
          return (
            <div
              key={egg.id}
              className={`aquarium-egg${drama !== 'calm' ? ` aquarium-egg-drama-${drama}` : ''}`}
              aria-label={`${displaySpecies(egg.species_id)} egg`}
            >
              <span className="aquarium-egg-occupant" aria-hidden="true">
                <CreatureArt speciesId={egg.species_id} mood={mood} />
              </span>
              <span className="aquarium-egg-seam" />
              <span className="aquarium-egg-tag">{displaySpecies(egg.species_id)}</span>
            </div>
          )
        })}

      <HatchStage
        watch={hatch.watch}
        finalSecond={hatch.finalSecond}
        ceremony={hatch.ceremony}
        mood={mood}
        tankSize={size}
      />

      {food.map((drop) => (
        <span
          key={drop.id}
          className="aquarium-food-particle"
          style={
            {
              left: drop.x,
              top: drop.y,
              '--food-target-y': `${drop.targetY - drop.y}px`,
              '--food-drift-x': `${drop.driftX}px`,
              width: drop.size,
              height: drop.size,
              animationDelay: `${drop.delayMs}ms`,
            } as CSSProperties
          }
        />
      ))}

      {hearts.map((heart) => (
        <span
          key={heart.id}
          className="aquarium-heart"
          style={
            {
              left: heart.x,
              top: heart.y,
              fontSize: heart.size,
              animationDelay: `${heart.delayMs}ms`,
            } as CSSProperties
          }
        >
          ♥
        </span>
      ))}

      {bursts.map((burst) => (
        <span
          key={burst.id}
          className={`aquarium-burst-bubble${burst.tone ? ` aquarium-burst-${burst.tone}` : ''}`}
          style={
            {
              left: burst.x,
              top: burst.y,
              width: burst.size,
              height: burst.size,
            } as CSSProperties
          }
        />
      ))}

      {ambientBubbles.map((bubble) => (
        <span
          key={bubble.id}
          className="aquarium-random-bubble"
          style={
            {
              left: bubble.x,
              bottom: randomBetween(8, 18),
              width: bubble.size,
              height: bubble.size,
              animationDuration: `${bubble.durationMs}ms`,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

function pickCreatureTarget(
  creature: AquariumCreature,
  width: number,
  height: number,
  spriteSize: number,
  options: TargetOptions = {},
) {
  if (isBottomDweller(creature.species_id)) {
    // The crab walks along the sandy floor and likes to amble over to the
    // algae/seaweed on the left (~5%) and right (~6%) edges to hang out.
    const minX = spriteSize * 0.7
    const maxX = Math.max(minX, width - spriteSize * 0.7)
    const clampX = (value: number) => Math.min(Math.max(value, minX), maxX)
    const floorY = randomBetween(height * 0.8, height * 0.86)
    const roll = Math.random()

    if (roll < 0.45) {
      // Left algae cluster.
      return { x: clampX(width * 0.1 + randomBetween(-spriteSize * 0.15, spriteSize * 0.35)), y: floorY }
    }
    if (roll < 0.9) {
      // Right algae cluster.
      return { x: clampX(width * 0.9 + randomBetween(-spriteSize * 0.35, spriteSize * 0.15)), y: floorY }
    }
    // Occasionally wander the open floor between the plants.
    return { x: randomBetween(minX, maxX), y: floorY }
  }

  if (creature.species_id === 'clam') {
    // The clam settles onto the sandy floor and stays put, parked between the
    // plants rather than tucked against the algae at the very edges.
    const minX = spriteSize * 0.8
    const maxX = Math.max(minX, width - spriteSize * 0.8)
    const x = randomBetween(width * 0.3, width * 0.7)
    return { x: Math.min(Math.max(x, minX), maxX), y: height * 0.85 }
  }

  if (creature.species_id === 'seahorse') {
    const target = pickTarget(width, height, spriteSize, options)
    return { ...target, y: Math.max(spriteSize, target.y - randomBetween(18, 70)) }
  }

  if (creature.species_id === 'happy-jellyfish') {
    const minY = spriteSize * 0.92
    const maxY = Math.max(minY, height * 0.68)
    return {
      x: randomBetween(spriteSize * 0.7, Math.max(spriteSize * 0.7, width - spriteSize * 0.7)),
      y: randomBetween(minY, maxY),
    }
  }

  return pickTarget(width, height, spriteSize, options)
}

// Where a creature the cast has placed should head: somewhere inside the glass
// while it is "in", somewhere in its wing while it is "out" (tankCast.ts).
function pickCastTarget(creature: AquariumCreature, member: CastMember, width: number, height: number, spriteSize: number) {
  const inside = pickCreatureTarget(creature, width, height, spriteSize, { visibleOnly: true })
  if (member.place === 'in') return inside
  const wing = wingRange(width, spriteSize, member.side, tankOverhang)
  return { x: randomBetween(wing.left, wing.right), y: inside.y }
}

function parseUtcLikeTimestamp(value: string) {
  return Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`)
}

function getPhoneBubbleSize(tankWidth: number) {
  return Math.round(Math.min(Math.max(tankWidth * 0.09, 58), 96))
}

function getPhoneTextPosition(width: number, height: number, phoneSize: number, activeUntilMs: number, time: number) {
  const remainingMs = Math.max(0, activeUntilMs - Date.now())
  const progress = Math.max(0, Math.min(1, 1 - remainingMs / 60_000))
  const drift = progress * Math.PI * 2
  const left = phoneSize * 1.05
  const right = Math.max(left, width - phoneSize * 1.05)
  const top = phoneSize * 1.05
  const bottom = Math.max(top, height * 0.68)
  const x = width * (0.5 + Math.sin(drift) * 0.22 + Math.sin(drift * 2.4) * 0.06)
  const y = height * (0.38 + Math.cos(drift + 0.7) * 0.12 + Math.sin(time / 1900) * 0.025)

  return {
    x: Math.min(Math.max(x, left), right),
    y: Math.min(Math.max(y, top), bottom),
  }
}

function getPhoneHuddleTarget(
  phonePosition: { x: number; y: number },
  index: number,
  creatureCount: number,
  spriteSize: number,
  phoneSize: number,
  time: number,
) {
  const angle = time / 1650 + index * ((Math.PI * 2) / Math.max(1, creatureCount))
  const radius = Math.max(spriteSize * 0.58, phoneSize * 0.72) + (index % 2) * 12

  return {
    x: phonePosition.x + Math.cos(angle) * radius + Math.sin(time / 740 + index) * 7,
    y: phonePosition.y + Math.sin(angle) * radius * 0.7 + Math.cos(time / 820 + index) * 6,
  }
}

function getFishHookCuriousTarget(
  hookPosition: { x: number; y: number },
  index: number,
  creatureCount: number,
  spriteSize: number,
  time: number,
) {
  const angle = time / 1700 + index * ((Math.PI * 2) / Math.max(1, creatureCount))
  const radius = spriteSize * (0.74 + (index % 3) * 0.12)

  return {
    x: hookPosition.x + Math.cos(angle) * radius + Math.sin(time / 810 + index) * 8,
    y: hookPosition.y + spriteSize * 0.42 + Math.sin(angle) * radius * 0.48 + Math.cos(time / 920 + index) * 7,
  }
}

function getTankSurpriseTarget(
  surprise: TankSurprise,
  index: number,
  creatureCount: number,
  spriteSize: number,
  width: number,
  height: number,
  time: number,
) {
  const centerX = width * 0.5
  const centerY = height * 0.7
  const elapsed = time - surprise.startedAt
  const minX = spriteSize * 0.58
  const maxX = Math.max(minX, width - spriteSize * 0.58)
  const minY = spriteSize * 0.62
  const maxY = Math.max(minY, height - spriteSize * 1.1)

  if (surprise.kind === 'disco-pearl') {
    const angle = elapsed / 260 + index * ((Math.PI * 2) / Math.max(1, creatureCount))
    const radius = Math.min(width * 0.24, 115) + (index % 3) * 16
    return {
      x: Math.min(Math.max(centerX + Math.cos(angle) * radius, minX), maxX),
      y: Math.min(Math.max(centerY - 28 + Math.sin(angle) * radius * 0.46, minY), maxY),
    }
  }

  if (surprise.kind === 'gold-coin') {
    // Curious, not ecstatic: a loose arc in front of the chest, gently bobbing.
    const slots = Math.max(1, creatureCount)
    const angle = Math.PI * (0.15 + 0.7 * ((index + 0.5) / slots))
    const radius = Math.min(width * 0.26, 130) + (index % 3) * 18
    return {
      x: Math.min(Math.max(centerX + Math.cos(angle) * radius, minX), maxX),
      y: Math.min(Math.max(centerY - 30 - Math.sin(angle) * radius * 0.65 + Math.sin(elapsed / 420 + index) * 5, minY), maxY),
    }
  }

  const retreatSide = index % 2 === 0 ? -1 : 1
  return {
    x: Math.min(Math.max(centerX + retreatSide * width * 0.42, minX), maxX),
    y: Math.min(Math.max(height * (0.28 + (index % 4) * 0.12), minY), maxY),
  }
}

function getFeedingFrenzyTarget(
  frenzy: FeedingFrenzy,
  index: number,
  creatureCount: number,
  spriteSize: number,
  width: number,
  height: number,
  time: number,
) {
  const elapsed = time - frenzy.startedAt
  const sideSweep = Math.sin(elapsed / 180 + index * 1.7) * Math.min(width * 0.24, 145)
  const orbitAngle = elapsed / 210 + index * ((Math.PI * 2) / Math.max(1, creatureCount))
  const orbitX = Math.cos(orbitAngle) * (spriteSize * 0.32 + (index % 3) * 11)
  const orbitY = Math.sin(orbitAngle) * spriteSize * 0.2
  const minX = spriteSize * 0.58
  const maxX = Math.max(minX, width - spriteSize * 0.58)
  const minY = spriteSize * 0.56
  const maxY = Math.max(minY, height * 0.24)

  return {
    x: Math.min(Math.max(frenzy.centerX + sideSweep + orbitX, minX), maxX),
    y: Math.min(Math.max(frenzy.surfaceY + (index % 4) * 13 + orbitY, minY), maxY),
  }
}

function AquariumPhoneBubble({ nodeRef }: { nodeRef: (node: HTMLDivElement | null) => void }) {
  return (
    <div ref={nodeRef} className="aquarium-phone-bubble" role="img" aria-label="A phone floating in a bubble">
      <svg viewBox="0 0 104 104" aria-hidden="true">
        <circle className="phone-bubble-shell" cx="52" cy="52" r="46" />
        <circle className="phone-bubble-shine" cx="36" cy="30" r="12" />
        <rect className="phone-body" x="34" y="19" width="36" height="66" rx="9" />
        <rect className="phone-screen" x="38" y="25" width="28" height="51" rx="5" />
        <rect className="message-app-tile" x="43" y="34" width="18" height="18" rx="5" />
        <path className="message-app-bubble" d="M48 42 C48 39 51 37 54 37 C58 37 61 39 61 42 C61 45 58 47 54 47 L50 50 L51 47 C49 46 48 44 48 42 Z" />
        <circle className="phone-speaker" cx="52" cy="22" r="1.8" />
        <circle className="phone-home" cx="52" cy="80" r="2.5" />
      </svg>
    </div>
  )
}

// The mermaid is drawn swimming toward the right; the tick loop flips her
// with scaleX when she crosses the other way. Tail and hair run their own
// CSS sway loops; the raised arm only animates while the .waving class is on.
// The Cat Paw (catPaw.ts). The node is the whole leg hanging from the top
// edge: a black cat's leg, a long tube with the paw at the bottom; the svg is
// pinned to the bottom (xMidYMax slice) so the paw is always pawSize wide and
// the leg art runs up out of the node (overflow visible) to the top of the
// glass however deep the paw reaches. A sheen down one side, pale claws and
// pink toe beans keep a black paw readable against the dark water.
function CatPawArt() {
  const id = `cat-paw-${useId().replace(/:/g, '')}`
  const fur = '#1c1b22'
  const furDark = '#08080c'
  const sheen = '#4a4857'
  // Pink toe beans (Jeremy, 2026-10-27), with a darker rim so they read as pads.
  const pad = '#f4a3b8'
  const padEdge = '#c9627f'

  return (
    <svg className="cat-paw-svg" viewBox="0 0 120 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-leg`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={furDark} />
          <stop offset="0.3" stopColor={fur} />
          <stop offset="0.62" stopColor={sheen} stopOpacity="0.9" />
          <stop offset="0.8" stopColor={fur} />
          <stop offset="1" stopColor={furDark} />
        </linearGradient>
        <radialGradient id={`${id}-paw`} cx="0.42" cy="0.3" r="0.8">
          <stop offset="0" stopColor={sheen} />
          <stop offset="0.55" stopColor={fur} />
          <stop offset="1" stopColor={furDark} />
        </radialGradient>
      </defs>
      <g className="cat-paw-leg">
        <rect x="30" y="-2600" width="60" height="2890" rx="28" fill={`url(#${id}-leg)`} />
        <rect x="72" y="-2600" width="5" height="2860" rx="2.5" fill={sheen} opacity="0.35" />
      </g>
      <g className="cat-paw-paw">
        <ellipse cx="60" cy="330" rx="46" ry="40" fill={`url(#${id}-paw)`} />
        <ellipse cx="26" cy="300" rx="16" ry="18" fill={fur} />
        <ellipse cx="94" cy="300" rx="16" ry="18" fill={fur} />
        <ellipse cx="45" cy="284" rx="15" ry="18" fill={fur} />
        <ellipse cx="75" cy="284" rx="15" ry="18" fill={fur} />
        <ellipse cx="22" cy="294" rx="6" ry="8" fill={sheen} opacity="0.35" />
        <ellipse cx="41" cy="277" rx="5.5" ry="8" fill={sheen} opacity="0.35" />
        <ellipse cx="71" cy="277" rx="5.5" ry="8" fill={sheen} opacity="0.3" />
        <ellipse cx="90" cy="294" rx="6" ry="8" fill={sheen} opacity="0.3" />
        <ellipse cx="60" cy="340" rx="24" ry="19" fill={pad} stroke={padEdge} strokeWidth="1.5" />
        <ellipse cx="27" cy="302" rx="8" ry="10" fill={pad} stroke={padEdge} strokeWidth="1.2" />
        <ellipse cx="93" cy="302" rx="8" ry="10" fill={pad} stroke={padEdge} strokeWidth="1.2" />
        <ellipse cx="45" cy="285" rx="7.5" ry="10" fill={pad} stroke={padEdge} strokeWidth="1.2" />
        <ellipse cx="75" cy="285" rx="7.5" ry="10" fill={pad} stroke={padEdge} strokeWidth="1.2" />
        <g className="cat-paw-claws" fill="#fdf4e7" stroke="#2a2730" strokeWidth="1.2">
          <path d="M20 318 l-9 14 l14 -6z" />
          <path d="M42 300 l-6 16 l13 -8z" />
          <path d="M78 300 l6 16 l-13 -8z" />
          <path d="M100 318 l9 14 l-14 -6z" />
        </g>
        <path className="cat-paw-algae" d="M34 356 q10 18 -4 32 q18 -8 24 10 q6 -20 -8 -34" fill="#4d7c0f" opacity="0" />
      </g>
    </svg>
  )
}

// The fish's worry bubbles during the cat paw warning (catPaw.ts,
// getCatPawWarySpeech): a black cat's face and a paw print; the sprite's
// speech-cat / speech-paw class picks which one shows.
function CatSpeechIcons() {
  return (
    <>
      <svg className="speech-cat-icon" viewBox="0 0 40 40" aria-hidden="true">
        <path d="M8 18 L6 5 L15 12 Q20 10 25 12 L34 5 L32 18 Q35 25 30 31 Q20 37 10 31 Q5 25 8 18 Z" fill="#1c1b22" stroke="#08080c" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M9 8 L13 12 M31 8 L27 12" stroke="#f4a3b8" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="15" cy="21" rx="3" ry="3.6" fill="#f5e663" />
        <ellipse cx="25" cy="21" rx="3" ry="3.6" fill="#f5e663" />
        <ellipse cx="15" cy="21" rx="1" ry="3" fill="#08080c" />
        <ellipse cx="25" cy="21" rx="1" ry="3" fill="#08080c" />
        <path d="M18.5 27 L21.5 27 L20 29 Z" fill="#f4a3b8" />
        <path d="M2 24 L11 26 M2 29 L11 28 M38 24 L29 26 M38 29 L29 28" stroke="#e5e7eb" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
      <svg className="speech-paw-icon" viewBox="0 0 40 40" aria-hidden="true">
        <ellipse cx="20" cy="26" rx="9" ry="7.5" fill="#1c1b22" />
        <ellipse cx="9" cy="17" rx="3.6" ry="4.4" fill="#1c1b22" />
        <ellipse cx="16" cy="11" rx="3.6" ry="4.4" fill="#1c1b22" />
        <ellipse cx="24" cy="11" rx="3.6" ry="4.4" fill="#1c1b22" />
        <ellipse cx="31" cy="17" rx="3.6" ry="4.4" fill="#1c1b22" />
        <ellipse cx="20" cy="27" rx="5" ry="4" fill="#f4a3b8" />
      </svg>
    </>
  )
}

// Gus the Turtle (turtleCrossing.ts). Walks left to right; the head and legs
// tuck into the shell on a tap (CSS classes on the node).
function TurtleArt() {
  const id = `turtle-${useId().replace(/:/g, '')}`
  const shell = '#3f8f4a'
  const shellDark = '#2f6b37'
  const skin = '#9bc55a'
  const skinDark = '#6f9a3a'

  return (
    <svg className="turtle-svg" viewBox="0 0 150 94" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-shell`} cx="0.45" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#6ab06f" />
          <stop offset="1" stopColor={shell} />
        </radialGradient>
      </defs>
      <g className="turtle-legs" fill={skin} stroke={skinDark} strokeWidth="2">
        <ellipse className="turtle-leg turtle-leg-back" cx="44" cy="78" rx="14" ry="9" />
        <ellipse className="turtle-leg turtle-leg-front" cx="98" cy="78" rx="14" ry="9" />
      </g>
      <g className="turtle-tail" fill={skin} stroke={skinDark} strokeWidth="2">
        <path d="M24 60 q-16 2 -20 12 q10 -2 18 2z" />
      </g>
      <g className="turtle-head" fill={skin} stroke={skinDark} strokeWidth="2">
        <ellipse cx="122" cy="52" rx="18" ry="14" />
        <circle className="turtle-eye" cx="129" cy="48" r="3.2" fill="#1f2937" stroke="none" />
        <path d="M133 56 q4 2 6 0" fill="none" strokeLinecap="round" />
      </g>
      <g className="turtle-shell">
        <path d="M24 64 q6 -46 52 -50 q46 4 52 50 q-8 8 -52 8 q-44 0 -52 -8z" fill={`url(#${id}-shell)`} stroke={shellDark} strokeWidth="3" />
        <path d="M30 66 q46 -10 92 0" fill="none" stroke={shellDark} strokeWidth="3" opacity="0.6" />
        <g fill="none" stroke={shellDark} strokeWidth="2.2" opacity="0.7">
          <path d="M58 26 l18 -8 l18 8 l-4 20 l-28 0z" />
          <path d="M34 48 l14 -14 l10 0 l-2 22 l-16 4z" />
          <path d="M118 48 l-14 -14 l-10 0 l2 22 l16 4z" />
        </g>
        <ellipse cx="60" cy="24" rx="9" ry="4" fill="#ffffff" opacity="0.28" />
      </g>
      <g className="turtle-zzz" fill="#e0f2fe" fontFamily="system-ui, sans-serif" fontWeight="700" opacity="0">
        <text x="112" y="24" fontSize="14">z</text>
        <text x="126" y="12" fontSize="18">z</text>
      </g>
    </svg>
  )
}

function MermaidArt() {
  const id = `mermaid-${useId().replace(/:/g, '')}`
  const outline = '#14405c'
  const skin = '#ffd9b3'

  return (
    <svg className="mermaid-svg" viewBox="0 0 210 150" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-tail`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#0d9488" />
        </linearGradient>
        <linearGradient id={`${id}-hair`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#c2570e" />
        </linearGradient>
      </defs>

      <g className="mermaid-tail">
        <path
          d="M40 74 C22 56 16 44 12 28 C28 36 38 46 46 58 C44 46 42 30 48 14 C60 30 66 50 64 66 Z"
          fill={`url(#${id}-tail)`}
          stroke={outline}
          strokeWidth="3.4"
          strokeLinejoin="round"
        />
      </g>

      <path
        className="mermaid-body"
        d="M42 72 C66 54 96 48 124 56 C140 61 150 72 148 84 C134 96 106 100 80 94 C60 89 46 82 42 72 Z"
        fill={`url(#${id}-tail)`}
        stroke={outline}
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
      <path d="M70 60 C76 66 76 80 70 90 M92 55 C98 63 98 81 92 93 M114 55 C119 63 119 79 114 91" fill="none" stroke="#0f766e" strokeWidth="2.4" strokeLinecap="round" opacity="0.65" />

      <path
        className="mermaid-torso"
        d="M124 58 C134 52 144 50 152 54 L150 80 C142 86 132 86 124 82 Z"
        fill={skin}
        stroke={outline}
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M124 62 C131 58 139 56 146 58 C147 65 146 72 144 78 C137 80 130 79 125 76 Z" fill="#7dd3fc" stroke={outline} strokeWidth="2.6" strokeLinejoin="round" />

      <g className="mermaid-arm">
        <path d="M140 70 C148 60 154 50 162 40" fill="none" stroke={skin} strokeWidth="9" strokeLinecap="round" />
        <path d="M140 70 C148 60 154 50 162 40" fill="none" stroke={outline} strokeWidth="12.5" strokeLinecap="round" opacity="0.28" />
        <circle cx="164" cy="37" r="6.5" fill={skin} stroke={outline} strokeWidth="2.8" />
      </g>

      <g className="mermaid-hair">
        <path
          d="M150 44 C138 30 118 30 104 42 C96 50 92 62 96 72 C104 66 110 60 114 52 C112 62 114 70 120 76 C124 68 128 62 134 58 C132 66 136 72 142 74 C146 66 150 56 150 44 Z"
          fill={`url(#${id}-hair)`}
          stroke={outline}
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </g>

      <circle className="mermaid-head" cx="168" cy="62" r="23" fill={skin} stroke={outline} strokeWidth="3.4" />
      <path
        d="M150 44 C158 34 176 32 188 44 C192 50 193 56 191 62 C186 54 180 50 174 49 C179 55 180 61 178 66 C173 58 166 53 158 53 C154 55 151 58 149 62 C147 55 147 49 150 44 Z"
        fill={`url(#${id}-hair)`}
        stroke={outline}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="174" cy="60" r="2.8" fill={outline} />
      <circle cx="161" cy="62" r="2.8" fill={outline} />
      <path d="M162 71 Q168 76 175 70" fill="none" stroke={outline} strokeWidth="2.6" strokeLinecap="round" />
      <circle cx="157" cy="69" r="3.4" fill="#fca5a5" opacity="0.75" />
      <circle cx="179" cy="67" r="3.4" fill="#fca5a5" opacity="0.75" />
      <path d="M186 46 L190 40 L193 47 L199 45 L195 51" fill="none" stroke="#fef3c7" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// Cleaned smudges are stored as {id: minuteOfDayScrubbed} so they can regrow.
// The pre-2026-08-23 format was a plain id array — read it as "scrubbed at
// minute 0" so the transition day just regrows them promptly.
function loadAlgaeCleaned(dateKey: string): Map<string, number> {
  try {
    const raw = window.localStorage.getItem(getAlgaeCleanedStorageKey(dateKey))
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    if (Array.isArray(parsed)) {
      return new Map(parsed.filter((item): item is string => typeof item === 'string').map((id) => [id, 0]))
    }
    if (parsed && typeof parsed === 'object') {
      return new Map(
        Object.entries(parsed as Record<string, unknown>)
          .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1])),
      )
    }
    return new Map()
  } catch {
    return new Map()
  }
}

function saveAlgaeCleaned(dateKey: string, cleaned: Map<string, number>) {
  try {
    window.localStorage.setItem(getAlgaeCleanedStorageKey(dateKey), JSON.stringify(Object.fromEntries(cleaned)))
  } catch {
    // Private mode / full storage: the algae just regrows on reload.
  }
}

// A translucent green blob on the inside of the glass. Three outlines, picked
// by the smudge's seeded variant so the layer doesn't look stamped.
const algaeSmudgePaths = [
  'M18 46 C6 38 4 22 16 14 C26 6 44 4 58 12 C74 20 80 38 70 52 C60 66 34 68 18 46 Z',
  'M12 36 C8 22 20 8 38 8 C54 8 62 18 70 26 C80 36 74 56 58 60 C40 64 18 56 12 36 Z',
  'M14 30 C14 16 30 6 46 10 C60 14 78 24 74 40 C70 56 52 66 34 62 C18 58 14 44 14 30 Z',
]

function AlgaeSmudgeArt({ variant }: { variant: number }) {
  const path = algaeSmudgePaths[Math.min(algaeSmudgePaths.length - 1, Math.floor(variant * algaeSmudgePaths.length))]
  return (
    <svg viewBox="0 0 84 72" aria-hidden="true">
      <path className="algae-blob" d={path} />
      <path className="algae-blob-core" d={path} transform="translate(42 36) scale(0.58) translate(-42 -36)" />
      <circle className="algae-fleck" cx="30" cy="28" r="3" />
      <circle className="algae-fleck" cx="52" cy="42" r="2.4" />
      <circle className="algae-fleck" cx="44" cy="22" r="1.8" />
    </svg>
  )
}

// The Shrimp Crew: a small freshwater shrimp drawn facing left — arched
// segmented back, fan tail, sweeping antennae, one big friendly eye. The
// morph picks the shell color; the swimmerets flutter via CSS.
const shrimpOutline = '#173247'
const shrimpSoftOutline = '#284b5d'
const shrimpCream = '#fff8e7'

type ShrimpPalette = { light: string; base: string; shadow: string }

const shrimpPalettes: Readonly<Record<ShrimpMorph, ShrimpPalette>> = {
  cherry: { light: '#ff9d94', base: '#ef5350', shadow: '#c62828' },
  lemon: { light: '#ffe082', base: '#ffca28', shadow: '#ef9f00' },
  blueberry: { light: '#a5d3fb', base: '#5aa9ee', shadow: '#2274c4' },
}

function ShrimpSegment({ cx, cy, rx, ry, rotation, palette }: {
  cx: number
  cy: number
  rx: number
  ry: number
  rotation: number
  palette: ShrimpPalette
}) {
  return (
    <g transform={`rotate(${rotation} ${cx} ${cy})`}>
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={palette.base} stroke={shrimpOutline} strokeWidth={3} />
      <ellipse cx={cx - rx * 0.18} cy={cy - ry * 0.3} rx={rx * 0.62} ry={ry * 0.5} fill={palette.light} opacity={0.75} />
      <ellipse cx={cx + rx * 0.15} cy={cy + ry * 0.42} rx={rx * 0.7} ry={ry * 0.34} fill={palette.shadow} opacity={0.55} />
    </g>
  )
}

function ShrimpTailPetal({ cx, cy, rotation, palette }: { cx: number; cy: number; rotation: number; palette: ShrimpPalette }) {
  return (
    <ellipse
      cx={cx}
      cy={cy}
      rx={16}
      ry={7.5}
      transform={`rotate(${rotation} ${cx} ${cy})`}
      fill={palette.base}
      stroke={shrimpOutline}
      strokeWidth={3}
    />
  )
}

function ShrimpArt({ morph }: { morph: ShrimpMorph }) {
  const palette = shrimpPalettes[morph]
  return (
    <svg className="shrimp-svg" viewBox="0 0 200 150" aria-hidden="true">
      <path d="M50 46 C 70 16, 122 10, 170 28" fill="none" stroke={shrimpSoftOutline} strokeWidth={3} strokeLinecap="round" />
      <path d="M50 50 C 78 28, 132 28, 180 54" fill="none" stroke={shrimpSoftOutline} strokeWidth={3} strokeLinecap="round" />
      <path d="M48 54 C 40 48, 32 46, 24 46" fill="none" stroke={shrimpSoftOutline} strokeWidth={2.5} strokeLinecap="round" />
      <ShrimpTailPetal cx={170} cy={92} rotation={28} palette={palette} />
      <ShrimpTailPetal cx={175} cy={102} rotation={52} palette={palette} />
      <ShrimpTailPetal cx={164} cy={108} rotation={8} palette={palette} />
      <ShrimpSegment cx={149} cy={84} rx={12} ry={11} rotation={42} palette={palette} />
      <ShrimpSegment cx={139} cy={71} rx={15} ry={13} rotation={32} palette={palette} />
      <ShrimpSegment cx={124} cy={60} rx={18} ry={15} rotation={18} palette={palette} />
      <ShrimpSegment cx={104} cy={53} rx={21} ry={17} rotation={6} palette={palette} />
      <g transform="rotate(-14 112 70)"><ellipse className="shrimp-swimmeret" cx={112} cy={70} rx={4.5} ry={7} fill={palette.light} stroke={shrimpSoftOutline} strokeWidth={2} /></g>
      <g transform="rotate(-24 126 78)"><ellipse className="shrimp-swimmeret" cx={126} cy={78} rx={4.5} ry={7} fill={palette.light} stroke={shrimpSoftOutline} strokeWidth={2} /></g>
      <g transform="rotate(-34 139 87)"><ellipse className="shrimp-swimmeret" cx={139} cy={87} rx={4.5} ry={7} fill={palette.light} stroke={shrimpSoftOutline} strokeWidth={2} /></g>
      <ShrimpSegment cx={72} cy={61} rx={29} ry={25} rotation={-8} palette={palette} />
      <ellipse cx={70} cy={42} rx={11} ry={5} transform="rotate(-10 70 42)" fill={shrimpCream} opacity={0.85} />
      <path d="M46 52 Q 33 46 28 48 Q 38 54 47 60 Z" fill={palette.base} stroke={shrimpOutline} strokeWidth={3} strokeLinejoin="round" />
      {[58, 68, 78, 88, 96].map((legX) => (
        <path key={legX} d={`M ${legX} 78 q 3 9 -4 17`} fill="none" stroke={shrimpSoftOutline} strokeWidth={3} strokeLinecap="round" />
      ))}
      <circle cx={56} cy={52} r={9} fill={shrimpCream} stroke={shrimpOutline} strokeWidth={2.5} />
      <circle cx={53.5} cy={53} r={4.4} fill={shrimpOutline} />
      <circle cx={52} cy={51.2} r={1.6} fill="#fff" />
      <ellipse cx={63} cy={66} rx={4.5} ry={3} fill={shrimpCream} opacity={0.35} />
      <path d="M46 66 q 6 6 14 3" fill="none" stroke={shrimpOutline} strokeWidth={3} strokeLinecap="round" />
    </svg>
  )
}

// Sheldon: a snail with a spiral shell, eye stalks, a tiny squeegee in "hand"
// and a bucket in tow. Faces right by default; the tick flips him with scaleX.
function SheldonArt() {
  const id = `sheldon-${useId().replace(/:/g, '')}`
  const outline = '#4a2c1a'

  return (
    <svg className="sheldon-svg" viewBox="0 0 160 130" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}-shell`} cx="0.42" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#fcd34d" />
          <stop offset="0.6" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#b45309" />
        </radialGradient>
        <linearGradient id={`${id}-body`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a3e635" />
          <stop offset="1" stopColor="#65a30d" />
        </linearGradient>
      </defs>

      {/* bucket, dragged behind */}
      <g className="sheldon-bucket">
        <path d="M14 84 L20 118 H44 L50 84 Z" fill="#94a3b8" stroke={outline} strokeWidth="3" strokeLinejoin="round" />
        <path d="M12 82 H52" stroke={outline} strokeWidth="3.4" strokeLinecap="round" />
        <path d="M18 84 C22 70 42 70 46 84" fill="none" stroke={outline} strokeWidth="2.6" strokeLinecap="round" />
        <path d="M22 88 H42" stroke="#bfdbfe" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
        <circle cx="30" cy="96" r="2.4" fill="#e0f2fe" />
        <circle cx="38" cy="102" r="1.8" fill="#e0f2fe" />
      </g>

      {/* body / foot */}
      <path
        className="sheldon-body"
        d="M44 112 C48 96 60 88 76 88 C96 88 112 76 122 62 C130 52 138 52 142 60 C146 70 138 82 128 90 C114 102 96 116 70 118 C58 119 48 118 44 112 Z"
        fill={`url(#${id}-body)`}
        stroke={outline}
        strokeWidth="3.4"
        strokeLinejoin="round"
      />

      {/* shell */}
      <g className="sheldon-shell">
        <circle cx="76" cy="70" r="34" fill={`url(#${id}-shell)`} stroke={outline} strokeWidth="3.6" />
        <path
          d="M76 70 C76 60 88 58 92 66 C96 76 84 86 72 82 C58 78 58 58 72 52 C90 44 108 62 100 80"
          fill="none"
          stroke={outline}
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.75"
        />
        <ellipse cx="64" cy="56" rx="7" ry="4" fill="#fff7ed" opacity="0.7" transform="rotate(-30 64 56)" />
      </g>

      {/* head, eye stalks, face */}
      <g className="sheldon-head">
        <path d="M118 66 C120 52 118 42 116 34" fill="none" stroke="#65a30d" strokeWidth="6" strokeLinecap="round" />
        <path d="M118 66 C120 52 118 42 116 34" fill="none" stroke={outline} strokeWidth="8.4" strokeLinecap="round" opacity="0.28" />
        <path d="M130 64 C134 52 136 44 140 36" fill="none" stroke="#65a30d" strokeWidth="6" strokeLinecap="round" />
        <path d="M130 64 C134 52 136 44 140 36" fill="none" stroke={outline} strokeWidth="8.4" strokeLinecap="round" opacity="0.28" />
        <circle cx="116" cy="30" r="7" fill="#fff" stroke={outline} strokeWidth="2.6" />
        <circle cx="141" cy="32" r="7" fill="#fff" stroke={outline} strokeWidth="2.6" />
        <circle cx="117.5" cy="30" r="3" fill={outline} />
        <circle cx="142.5" cy="32" r="3" fill={outline} />
        <path d="M128 76 Q134 82 140 76" fill="none" stroke={outline} strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="146" cy="70" r="3" fill="#fca5a5" opacity="0.7" />
      </g>

      {/* squeegee: handle in "hand", blade held up over the shell so the wipe
          lands on the smudge the sprite is centred under */}
      <g className="sheldon-squeegee">
        <path d="M112 78 C108 60 100 38 90 18" fill="none" stroke="#7c2d12" strokeWidth="5" strokeLinecap="round" />
        <path d="M72 14 H108" stroke={outline} strokeWidth="7" strokeLinecap="round" />
        <path d="M72 11 H108" stroke="#e2e8f0" strokeWidth="3" strokeLinecap="round" />
        <path d="M78 20 L80 28 M90 20 L91 29 M102 20 L100 28" stroke="#bae6fd" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      </g>
    </svg>
  )
}

function FeederCanisterArt({ tapsLeft }: { tapsLeft: number }) {
  const id = `feeder-${useId().replace(/:/g, '')}`
  const fillTop = 86 + ((celebrationFeederTaps - tapsLeft) / celebrationFeederTaps) * 88

  return (
    <svg viewBox="0 0 140 196" role="img" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-lid`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff8a70" />
          <stop offset="0.5" stopColor="#e2543f" />
          <stop offset="1" stopColor="#b03a2c" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.55" />
          <stop offset="0.25" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="0.8" stopColor="#ffffff" stopOpacity="0.12" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.4" />
        </linearGradient>
        <linearGradient id={`${id}-flakes`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd257" />
          <stop offset="1" stopColor="#e8940f" />
        </linearGradient>
        <clipPath id={`${id}-body`}>
          <rect x="22" y="44" width="96" height="132" rx="18" />
        </clipPath>
      </defs>

      <rect x="22" y="44" width="96" height="132" rx="18" fill={`url(#${id}-glass)`} stroke="#173247" strokeWidth="4" />

      <g clipPath={`url(#${id}-body)`}>
        <rect x="22" y={fillTop} width="96" height="132" fill={`url(#${id}-flakes)`} style={{ transition: 'y 0.4s ease' }} />
        <g fill="#b45309" opacity={0.55 * Math.max(0.2, tapsLeft / celebrationFeederTaps)}>
          <circle cx="42" cy="112" r="3" /><circle cx="66" cy="126" r="2.4" />
          <circle cx="92" cy="108" r="2.8" /><circle cx="54" cy="146" r="2.6" />
          <circle cx="82" cy="152" r="3.1" /><circle cx="100" cy="136" r="2.2" />
          <circle cx="38" cy="160" r="2.5" /><circle cx="70" cy="166" r="2.8" />
        </g>
      </g>

      <rect x="22" y="96" width="96" height="42" fill="#fff8e7" stroke="#173247" strokeWidth="3.4" />
      <text x="70" y="114" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="15" fontWeight="900" fill="#173247" letterSpacing="1">FISH</text>
      <text x="70" y="131" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="15" fontWeight="900" fill="#e2543f" letterSpacing="1">FLAKES</text>

      <path d="M34 54 C31 90 31 130 34 166" fill="none" stroke="#ffffff" strokeOpacity="0.65" strokeWidth="6" strokeLinecap="round" />

      <rect x="14" y="18" width="112" height="34" rx="12" fill={`url(#${id}-lid)`} stroke="#173247" strokeWidth="4" />
      <rect x="14" y="40" width="112" height="8" fill="#8f2f23" opacity="0.55" />
      <path d="M26 26 C56 21 84 21 114 26" fill="none" stroke="#ffc9b8" strokeOpacity="0.8" strokeWidth="4" strokeLinecap="round" />

      <g fill="#173247" opacity="0.85">
        <circle cx="46" cy="30" r="2.6" /><circle cx="62" cy="27" r="2.6" />
        <circle cx="78" cy="27" r="2.6" /><circle cx="94" cy="30" r="2.6" />
      </g>
    </svg>
  )
}
