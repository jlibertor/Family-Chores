// Talking fish lab: running hands-free mode. Joins the camera's verdicts,
// the open microphone and the conversation together, and does the waiting
// and the turn-taking. The decisions themselves are in handsFree.ts.

import {
  defaultFacingDegrees,
  defaultHandsFreeConfig,
  handsFreeMaxMs,
  hasCompany,
  initialAttention,
  judgeFaces,
  judgeUtterance,
  stepAttention,
  type Attention,
  type HandsFreeConfig,
} from './handsFree.ts'
import { openHandsFreeMic, type HeardUtterance, type OpenMic } from './handsFreeMic'
import { describeMediaError } from './micRecorder'
import type { FrameReport } from './useRecognition'

export type TurnOutcome = 'answered' | 'no_words' | 'failed'

export type HandsFreeView = {
  running: boolean
  person: string | null
  facing: boolean
  company: boolean
  micOpen: boolean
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
  company: false,
  micOpen: false,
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

export type HandsFreeDeps = {
  audio: () => Promise<AudioContext>
  greet: (name: string) => Promise<void>
  turn: (utterance: HeardUtterance, context: { speaker: string | null; company: boolean }) => Promise<TurnOutcome>
  onView: (view: HandsFreeView) => void
  onMic: (open: boolean) => void
  /** Called when hands-free stops for any reason, including by itself. */
  onStopped: () => void
}

export class HandsFreeController {
  private readonly deps: () => HandsFreeDeps
  private view = idleView()
  private attention: Attention = initialAttention()
  private config: HandsFreeConfig = { ...defaultHandsFreeConfig }
  private facingDegrees = defaultFacingDegrees
  private mic: OpenMic | null = null
  private micWanted = false
  private busy = false
  private run = 0
  private stopTimer: number | null = null

  /** `deps` is a getter so the page can hand over fresh callbacks on every render. */
  constructor(deps: () => HandsFreeDeps) {
    this.deps = deps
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

  private show(change: Partial<HandsFreeView>): void {
    this.view = { ...this.view, ...change }
    this.deps().onView(this.view)
  }

  start(): void {
    if (this.view.running) return
    this.run += 1
    this.attention = initialAttention()
    this.busy = false
    const stopsAt = Date.now() + handsFreeMaxMs
    this.stopTimer = window.setTimeout(() => this.stop('Hands-free stopped by itself after two hours.'), handsFreeMaxMs)
    this.show({ ...idleView(), running: true, stopsAt, lastEvent: 'Watching for an enrolled face.' })
  }

  stop(reason = ''): void {
    if (!this.view.running) return
    this.run += 1
    if (this.stopTimer !== null) window.clearTimeout(this.stopTimer)
    this.stopTimer = null
    this.closeMic()
    this.attention = initialAttention()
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
    const verdicts = judgeFaces(report.faces, report.names, report.thresholds, this.facingDegrees)
    const { state, events } = stepAttention(this.attention, verdicts, now, this.config)
    this.attention = state

    for (const event of events) {
      if (event.type === 'arrived') {
        this.openMic()
        this.show({ lastEvent: `${event.name} is here.` })
      } else if (event.type === 'left') {
        this.closeMic()
        this.show({ lastEvent: `${event.name} left.` })
      } else if (event.type === 'greet') {
        void this.greet(event.name)
      }
    }

    const seen = state.person ? verdicts.find((verdict) => verdict.name === state.person) : undefined
    const levels = this.mic?.readout()
    this.show({
      person: state.person,
      facing: Boolean(seen?.facing),
      company: hasCompany(state, now, this.config),
      yaw: seen?.yaw ?? null,
      pitch: seen?.pitch ?? null,
      room: levels ? levels.floor : null,
      threshold: levels ? levels.threshold : null,
      hearing: Boolean(levels?.speaking),
      busy: this.busy,
    })
  }

  private openMic(): void {
    this.micWanted = true
    if (this.mic) return
    const run = this.run
    void (async () => {
      try {
        const mic = await openHandsFreeMic(await this.deps().audio(), (utterance) => void this.heard(utterance))
        if (run !== this.run || !this.micWanted) {
          mic.stop()
          return
        }
        this.mic = mic
        if (this.busy) mic.pause(true)
        this.deps().onMic(true)
        this.show({ micOpen: true, error: '' })
      } catch (error) {
        if (run === this.run) this.show({ error: describeMediaError(error, 'microphone') })
      }
    })()
  }

  private closeMic(): void {
    this.micWanted = false
    if (!this.mic) return
    this.mic.stop()
    this.mic = null
    this.deps().onMic(false)
    this.show({ micOpen: false, hearing: false, room: null, threshold: null })
  }

  /** Holds the floor for one greeting or one answer; the microphone hears nothing meanwhile. */
  private async takeTurn(work: () => Promise<void>): Promise<void> {
    const run = this.run
    this.busy = true
    this.mic?.pause(true)
    this.show({ busy: true })
    try {
      await work()
    } finally {
      if (run === this.run) {
        // A short gap so the tail of the fish's own voice is not taken for a reply.
        await new Promise((resolve) => window.setTimeout(resolve, 350))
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
    await this.takeTurn(async () => {
      this.show({ lastEvent: 'Heard something. Working on a reply.' })
      const outcome = await this.deps().turn(utterance, { speaker: verdict.speaker, company: verdict.company })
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
