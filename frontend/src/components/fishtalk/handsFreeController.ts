// Talking fish lab: running hands-free mode. Joins the camera's verdicts,
// the open microphone and the conversation together, and does the waiting
// and the turn-taking. The decisions themselves are in handsFree.ts.

import { pickLesson } from './faceLearning.ts'
import { initialFaceTracks, stepFaceTracks, type FaceTracks } from './faceTracks.ts'
import {
  companionsOf,
  defaultFacingDegrees,
  defaultHandsFreeConfig,
  engage,
  handsFreeMaxMs,
  hasCompany,
  hasStranger,
  initialAttention,
  initialGuestWatch,
  judgeUtterance,
  micRetryDue,
  stepAttention,
  stepGuestWatch,
  type Attention,
  type GuestConfig,
  type GuestWatch,
  type HandsFreeConfig,
  type MicProblem,
} from './handsFree.ts'
import { AudioBlockedError, openHandsFreeMic, type HeardUtterance, type OpenMic } from './handsFreeMic'
import { describeMediaError } from './micRecorder'
import type { FrameReport } from './useRecognition'

export type TurnOutcome = 'answered' | 'no_words' | 'failed'

export type HandsFreeView = {
  running: boolean
  person: string | null
  facing: boolean
  /** The person being attended to is in this frame. False while they are held on to through a look away. */
  inView: boolean
  /** They have the fish's attention, so a look away is forgiven for longer. */
  engaged: boolean
  company: boolean
  /** The other people the camera can name who are at the glass with them, in the order they came. */
  others: string[]
  /** Those of them not facing the tablet in this frame: held on to, as their person is through a look away. */
  othersAway: string[]
  /** A face the camera cannot name is at the glass with them. */
  strangers: boolean
  /** Someone the camera cannot name is facing the tablet, and nobody enrolled is being attended to. */
  guest: boolean
  micOpen: boolean
  /** A try at opening the microphone is under way. */
  micOpening: boolean
  /** Why the last try at the microphone failed. Empty once it is open. */
  micProblem: MicProblem
  hearing: boolean
  busy: boolean
  yaw: number | null
  pitch: number | null
  /** Room level and speech threshold, RMS 0..1. Null while the mic is closed. */
  room: number | null
  threshold: number | null
  counts: { greetings: number; answered: number; lookedAway: number; noWords: number }
  /** When hands-free will stop by itself (`Date.now()` time). */
  stopsAt: number | null
  lastEvent: string
  error: string
}

export const idleView = (): HandsFreeView => ({
  running: false,
  person: null,
  facing: false,
  inView: false,
  engaged: false,
  company: false,
  others: [],
  othersAway: [],
  strangers: false,
  guest: false,
  micOpen: false,
  micOpening: false,
  micProblem: '',
  hearing: false,
  busy: false,
  yaw: null,
  pitch: null,
  room: null,
  threshold: null,
  counts: { greetings: 0, answered: 0, lookedAway: 0, noWords: 0 },
  stopsAt: null,
  lastEvent: '',
  error: '',
})

/**
 * Who a sentence came from, as far as the camera can say. Alone, `speaker`
 * is that person. In company nobody is presumed to have spoken: `speaker` is
 * null, `present` names everyone at the glass the camera can name (the one
 * who leads first), and `strangers` says a face it cannot name is there too.
 */
export type TurnContext = { speaker: string | null; company: boolean; present: string[]; strangers: boolean }

export type HandsFreeDeps = {
  audio: () => Promise<AudioContext>
  greet: (name: string) => Promise<void>
  turn: (utterance: HeardUtterance, context: TurnContext) => Promise<TurnOutcome>
  onView: (view: HandsFreeView) => void
  onMic: (open: boolean) => void
  /** Called when hands-free stops for any reason, including by itself. */
  onStopped: () => void
  /**
   * The talking tank only: says a recorded hello to someone the camera does
   * not recognise. Left out, guests are never greeted (the lab).
   */
  hello?: () => Promise<void>
  /**
   * The talking tank only: false while it may greet but not listen (over the
   * day's cap), so the microphone stays closed and nobody is greeted by name.
   */
  mayListen?: () => boolean
  /**
   * The talking tank only: keeps one more descriptor of someone it is sure
   * of, as they look now (faceLearning.ts). Left out, nothing is learned:
   * the lab measures recognition as it was enrolled.
   */
  learn?: (name: string, descriptor: readonly number[]) => void
}

export type HandsFreeOptions = {
  /** How long it runs before stopping by itself. Null never stops: the talking tank runs all day. */
  maxMs: number | null
  /** How soon and how often `hello` is called for someone the camera cannot name. Left out, the recorded hello's pace. */
  guests?: GuestConfig
  /**
   * The talking tank: let the microphone go for as long as a character is
   * speaking, and take it again afterwards, instead of keeping it open and
   * ignoring it. That is how the lab's push-to-talk conversation has always
   * worked, and it is the one arrangement known to be heard on the kitchen
   * tablet: with a microphone held open, a device may play sound as a phone
   * call (its own volume, its own route) and the answer is not heard.
   */
  releaseMicToSpeak?: boolean
}

/** The longest the end of a turn waits for the microphone to come back before carrying on without it. */
const micReturnMs = 3_000

export class HandsFreeController {
  private readonly deps: () => HandsFreeDeps
  private view = idleView()
  private attention: Attention = initialAttention()
  private config: HandsFreeConfig = { ...defaultHandsFreeConfig }
  private facingDegrees = defaultFacingDegrees
  private mic: OpenMic | null = null
  private micWanted = false
  private micOpening = false
  /** Settles when the try at the microphone now under way (or the last one) is over, whichever way it went. */
  private micOpened: Promise<void> = Promise.resolve()
  /** When the last try at the microphone began (`performance.now()`). */
  private micTriedAt = Number.NEGATIVE_INFINITY
  private busy = false
  private run = 0
  private stopTimer: number | null = null
  private guests: GuestWatch = initialGuestWatch()
  /** The faces being followed from frame to frame, so one that has been named keeps its name. */
  private tracks: FaceTracks = initialFaceTracks()
  /** When each person was last learned from (`performance.now()`). */
  private learnedAt: Record<string, number> = {}
  private readonly options: HandsFreeOptions

  /** `deps` is a getter so the page can hand over fresh callbacks on every render. */
  constructor(deps: () => HandsFreeDeps, options: HandsFreeOptions = { maxMs: handsFreeMaxMs }) {
    this.deps = deps
    this.options = options
  }

  get running(): boolean {
    return this.view.running
  }

  setFacingDegrees(degrees: number): void {
    this.facingDegrees = degrees
  }

  setGreeting(enabled: boolean): void {
    this.config = { ...this.config, greet: enabled }
  }

  /** Tries the microphone again on the next frame: the page has just been touched, which may be all it was waiting for. */
  retryMicNow(): void {
    this.micTriedAt = Number.NEGATIVE_INFINITY
  }

  private show(change: Partial<HandsFreeView>): void {
    this.view = { ...this.view, ...change }
    this.deps().onView(this.view)
  }

  start(): void {
    if (this.view.running) return
    this.run += 1
    this.attention = initialAttention()
    this.tracks = initialFaceTracks()
    this.busy = false
    const maxMs = this.options.maxMs
    const stopsAt = maxMs === null ? null : Date.now() + maxMs
    if (maxMs !== null) {
      this.stopTimer = window.setTimeout(() => this.stop('Hands-free stopped by itself after two hours.'), maxMs)
    }
    this.guests = initialGuestWatch()
    this.show({ ...idleView(), running: true, stopsAt, lastEvent: 'Watching for an enrolled face.' })
  }

  stop(reason = ''): void {
    if (!this.view.running) return
    this.run += 1
    if (this.stopTimer !== null) window.clearTimeout(this.stopTimer)
    this.stopTimer = null
    this.closeMic()
    this.attention = initialAttention()
    this.tracks = initialFaceTracks()
    this.busy = false
    this.show({ ...idleView(), counts: this.view.counts, lastEvent: reason })
    this.deps().onStopped()
  }

  /** One analysed camera frame, or null when the camera has stopped. */
  frame(report: FrameReport): void {
    if (!this.view.running) return
    if (!report) {
      this.stop('Hands-free stopped because the camera stopped.')
      return
    }
    const now = performance.now()
    // Who each face is: from this frame, and from what earlier frames said of the same face.
    const followed = stepFaceTracks(this.tracks, report.faces, report.names, report.thresholds, now, this.facingDegrees)
    this.tracks = followed.state
    const verdicts = followed.verdicts
    const { state, events } = stepAttention(this.attention, verdicts, now, this.config, this.busy)
    this.attention = state

    const learn = this.deps().learn
    if (learn) {
      const lesson = pickLesson({
        faces: report.faces,
        verdicts,
        tracks: followed.state.tracks,
        thresholds: report.thresholds,
        now,
        lastLearned: this.learnedAt,
      })
      if (lesson) {
        this.learnedAt = { ...this.learnedAt, [lesson.name]: now }
        learn(lesson.name, lesson.descriptor)
      }
    }

    const mayListen = this.deps().mayListen?.() ?? true
    for (const event of events) {
      if (event.type === 'arrived') {
        this.show({ lastEvent: `${event.name} is here.` })
      } else if (event.type === 'handover') {
        // The microphone stays open: the visit carries on with whoever is still there.
        this.show({ lastEvent: `${event.from} stepped away. ${event.to} is still here.` })
      } else if (event.type === 'left') {
        this.closeMic()
        this.show({ lastEvent: `${event.name} left.` })
      } else if (event.type === 'greet') {
        // A greeting by name is a paid call; without them it is the recorded hello.
        if (mayListen) void this.greet(event.name)
        else void this.sayHello()
      }
    }
    // The microphone is open for as long as someone enrolled is here and
    // listening is allowed. A try that failed is made again after a while,
    // so one bad moment does not leave the fish deaf for the whole visit.
    if (!mayListen || !state.person) {
      if (this.mic || this.micWanted) this.closeMic()
    } else if (
      // While a character is speaking with the microphone let go, the end of the turn takes it back, not this.
      !(this.busy && this.options.releaseMicToSpeak) &&
      micRetryDue(
        { wanted: true, open: this.mic !== null, opening: this.micOpening, triedAt: this.micTriedAt, problem: this.view.micProblem },
        now,
      )
    ) {
      this.openMic()
    }

    // Someone the camera cannot name gets a recorded hello, and no listening.
    if (this.deps().hello) {
      const watch = stepGuestWatch(this.guests, verdicts, state.person !== null, now, this.options.guests)
      this.guests = watch.state
      if (watch.hello) void this.sayHello()
    }

    const seen = state.person ? verdicts.find((verdict) => verdict.name === state.person) : undefined
    const levels = this.mic?.readout()
    const others = companionsOf(state, now, this.config)
    this.show({
      person: state.person,
      facing: Boolean(seen?.facing),
      inView: Boolean(seen),
      engaged: state.engaged,
      company: hasCompany(state, now, this.config),
      others,
      othersAway: others.filter((name) => !verdicts.some((verdict) => verdict.name === name && verdict.facing)),
      strangers: hasStranger(state, now, this.config),
      guest: state.person === null && verdicts.some((verdict) => verdict.name === null && verdict.facing),
      yaw: seen?.yaw ?? null,
      pitch: seen?.pitch ?? null,
      room: levels ? levels.floor : null,
      threshold: levels ? levels.threshold : null,
      hearing: Boolean(levels?.speaking),
      busy: this.busy,
    })
  }

  private openMic(): Promise<void> {
    this.micWanted = true
    if (this.mic || this.micOpening) return this.micOpened
    this.micOpening = true
    this.micTriedAt = performance.now()
    const run = this.run
    this.show({ micOpening: true })
    this.micOpened = (async () => {
      try {
        const mic = await openHandsFreeMic(() => this.deps().audio(), (utterance) => void this.heard(utterance))
        if (run !== this.run || !this.micWanted) {
          mic.stop()
          return
        }
        this.mic = mic
        if (this.busy) mic.pause(true)
        this.deps().onMic(true)
        this.show({ micOpen: true, micProblem: '', error: '' })
      } catch (error) {
        if (run !== this.run) return
        const blocked = error instanceof AudioBlockedError
        this.show({ micProblem: blocked ? 'audio' : 'refused', error: blocked ? error.message : describeMediaError(error, 'microphone') })
      } finally {
        this.micOpening = false
        if (run === this.run) this.show({ micOpening: false })
      }
    })()
    return this.micOpened
  }

  /** Lets the microphone go for the length of a turn. It is still wanted: the end of the turn takes it back. */
  private releaseMic(): void {
    if (!this.mic) return
    this.mic.stop()
    this.mic = null
    this.deps().onMic(false)
    this.show({ micOpen: false, hearing: false, room: null, threshold: null })
  }

  private closeMic(): void {
    this.micWanted = false
    // Whoever comes next gets a try straight away.
    this.micTriedAt = Number.NEGATIVE_INFINITY
    if (!this.mic) return
    this.mic.stop()
    this.mic = null
    this.deps().onMic(false)
    this.show({ micOpen: false, hearing: false, room: null, threshold: null })
  }

  /** Holds the floor for one greeting or one answer; the microphone hears nothing meanwhile. */
  private async takeTurn(work: () => Promise<void>): Promise<void> {
    const run = this.run
    const release = this.options.releaseMicToSpeak === true
    this.busy = true
    // Let go at once, before the answer is even asked for, so the device has
    // settled back to playing ordinary sound by the time there is any.
    if (release) this.releaseMic()
    else this.mic?.pause(true)
    this.show({ busy: true })
    try {
      await work()
    } finally {
      if (run === this.run) {
        // A short gap so the tail of the fish's own voice is not taken for a reply.
        await new Promise((resolve) => window.setTimeout(resolve, 350))
        // The microphone back, if its person is still here; the turn is not over until it is (or will not come).
        if (run === this.run && release && this.micWanted && this.attention.person && (this.deps().mayListen?.() ?? true)) {
          await Promise.race([this.openMic(), new Promise((resolve) => window.setTimeout(resolve, micReturnMs))])
        }
        if (run === this.run) {
          this.busy = false
          this.mic?.pause(false)
          this.show({ busy: false })
        }
      }
    }
  }

  private async greet(name: string): Promise<void> {
    if (this.busy) return
    await this.takeTurn(async () => {
      this.show({ lastEvent: `Greeting ${name}.`, counts: { ...this.view.counts, greetings: this.view.counts.greetings + 1 } })
      await this.deps().greet(name)
    })
  }

  private async sayHello(): Promise<void> {
    const hello = this.deps().hello
    if (!hello || this.busy) return
    await this.takeTurn(async () => {
      this.show({ lastEvent: 'Said hello to a guest.', counts: { ...this.view.counts, greetings: this.view.counts.greetings + 1 } })
      await hello()
    })
  }

  private async heard(utterance: HeardUtterance): Promise<void> {
    if (!this.view.running || this.busy) return
    const verdict = judgeUtterance(this.attention, utterance, this.config)
    if (!verdict.accept) {
      if (verdict.reason === 'not_facing') {
        this.show({
          lastEvent: 'Heard speech, but nobody enrolled was facing the tablet. Ignored; nothing was sent.',
          counts: { ...this.view.counts, lookedAway: this.view.counts.lookedAway + 1 },
        })
      }
      return
    }
    // Whoever is being answered has the fish's attention from here on.
    this.attention = engage(this.attention)
    await this.takeTurn(async () => {
      this.show({ lastEvent: 'Heard something. Working on a reply.' })
      const outcome = await this.deps().turn(utterance, {
        speaker: verdict.speaker,
        company: verdict.company,
        present: verdict.present,
        strangers: verdict.strangers,
      })
      const counts = { ...this.view.counts }
      if (outcome === 'answered') counts.answered += 1
      if (outcome === 'no_words') counts.noWords += 1
      this.show({
        counts,
        lastEvent:
          outcome === 'answered'
            ? 'Answered.'
            : outcome === 'no_words'
              ? 'That was sound without words. Ignored.'
              : 'The reply failed. See the message above.',
      })
    })
  }
}
