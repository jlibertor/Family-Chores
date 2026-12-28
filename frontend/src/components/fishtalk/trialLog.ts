// Talking fish lab: the scorecard.
//
// What the trial collects (tallies, ratings, timings and counts; never a
// transcript, a recording or an image), what it cost, how it measures up to
// the targets in the test plan, and the write-up to copy out at the end.
// Pure: the page decides where to keep it.
// (docs/handoff/open/talking_fish_test_plan.md)

import type { BlindTally, FishId, VoiceEngine, VoiceRating } from './fishVoices'
import { blindPlays, emptyVoiceRating, fishIds, fishNames, forEachFish, ratingScales } from './fishVoices.ts'
import type { ApproachRecord } from './recognition'
import { median, summarizeApproaches } from './recognition.ts'

export const bets = ['voices', 'recognition', 'conversation'] as const
export type Bet = (typeof bets)[number]

export const betNames: Record<Bet, string> = {
  voices: 'Voices',
  recognition: 'Recognition',
  conversation: 'Conversation',
}

export type Verdict = 'proceed' | 'revise' | 'drop'
export const verdicts: readonly Verdict[] = ['proceed', 'revise', 'drop']

/** One conversation turn: timings and sizes only, never what was said. */
export type TurnRecord = {
  fish: FishId
  input: 'voice' | 'typed'
  engine: VoiceEngine
  /** Releasing Talk (or pressing Send) to the first spoken word. */
  totalMs: number
  transcribeMs: number | null
  replyMs: number
  voiceMs: number
  /** Characters sent to the cloud voice; 0 when the tablet voice spoke. */
  spokenChars: number
  /** Seconds of audio sent for transcription; 0 for a typed turn. */
  audioSeconds: number
  inputTokens: number
  outputTokens: number
  /** Marked by the tester when the tablet heard the wrong thing. */
  misheard: boolean
  /** Dollars of OpenAI hearing and voice in this turn. Absent on turns saved before OpenAI was an option. */
  openAiDollars?: number
  /** True when OpenAI did the hearing, so `audioSeconds` is not priced as Cloudflare's. */
  heardByOpenAi?: boolean
  /**
   * True when an OpenAI voice answered for itself in one call. There was no
   * reply model, so `replyMs` and the token counts are 0 and `voiceMs` is the
   * whole wait from asking to the first word.
   */
  direct?: boolean
}

export type DayUsage = {
  speakChars: number
  speakCalls: number
  transcribeSeconds: number
  transcribeCalls: number
  replyCalls: number
  inputTokens: number
  outputTokens: number
  /** Seconds of recording OpenAI transcribed. Kept apart: they are not Cloudflare neurons. */
  openAiTranscribeSeconds: number
  /** Dollars of OpenAI hearing and voice, priced as each call came back. Replies are priced from their tokens. */
  openAiDollars: number
}

export const emptyDayUsage = (): DayUsage => ({
  speakChars: 0,
  speakCalls: 0,
  transcribeSeconds: 0,
  transcribeCalls: 0,
  replyCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  openAiTranscribeSeconds: 0,
  openAiDollars: 0,
})

export type ChatRating = {
  /** Do the fish read as different characters? */
  distinct: boolean | null
  /** Would you do this again? 1..5 */
  again: number | null
}

export type TrialLog = {
  version: 1
  startedAt: string
  /** Blind listening tallies, by listener. */
  blind: Record<string, BlindTally>
  /** Voice ratings, by listener then fish. */
  ratings: Record<string, Record<FishId, VoiceRating>>
  approaches: ApproachRecord[]
  /** Recognition speed: frames analysed and how long they took. */
  frames: { count: number; totalMs: number; worstMs: number }
  turns: TurnRecord[]
  /** The made-up-fact test, per fish. */
  memoryTest: Record<FishId, 'pass' | 'mixup' | null>
  chat: Record<string, ChatRating>
  /** Cloud use by UTC day, which is how Cloudflare's free allowance resets. */
  usage: Record<string, DayUsage>
  verdicts: Record<Bet, Verdict | null>
  notes: Record<Bet | 'tablet', string>
}

export const recordLimit = 300

export const emptyTrialLog = (startedAt: string): TrialLog => ({
  version: 1,
  startedAt,
  blind: {},
  ratings: {},
  approaches: [],
  frames: { count: 0, totalMs: 0, worstMs: 0 },
  turns: [],
  memoryTest: forEachFish(() => null),
  chat: {},
  usage: {},
  verdicts: { voices: null, recognition: null, conversation: null },
  notes: { voices: '', recognition: '', conversation: '', tablet: '' },
})

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** Reads a saved scorecard back. Anything missing or the wrong shape falls back to empty. */
export function parseTrialLog(raw: string | null, nowIso: string): TrialLog {
  const empty = emptyTrialLog(nowIso)
  if (!raw) return empty
  try {
    const saved: unknown = JSON.parse(raw)
    if (!isRecord(saved) || saved.version !== 1) return empty
    return {
      version: 1,
      startedAt: typeof saved.startedAt === 'string' ? saved.startedAt : empty.startedAt,
      blind: isRecord(saved.blind) ? (saved.blind as TrialLog['blind']) : empty.blind,
      ratings: isRecord(saved.ratings) ? (saved.ratings as TrialLog['ratings']) : empty.ratings,
      approaches: Array.isArray(saved.approaches) ? (saved.approaches as ApproachRecord[]).slice(-recordLimit) : [],
      frames: isRecord(saved.frames) ? { ...empty.frames, ...(saved.frames as TrialLog['frames']) } : empty.frames,
      turns: Array.isArray(saved.turns) ? (saved.turns as TurnRecord[]).slice(-recordLimit) : [],
      memoryTest: isRecord(saved.memoryTest)
        ? { ...empty.memoryTest, ...(saved.memoryTest as TrialLog['memoryTest']) }
        : empty.memoryTest,
      chat: isRecord(saved.chat) ? (saved.chat as TrialLog['chat']) : empty.chat,
      usage: isRecord(saved.usage) ? (saved.usage as TrialLog['usage']) : empty.usage,
      verdicts: isRecord(saved.verdicts) ? { ...empty.verdicts, ...(saved.verdicts as TrialLog['verdicts']) } : empty.verdicts,
      notes: isRecord(saved.notes) ? { ...empty.notes, ...(saved.notes as TrialLog['notes']) } : empty.notes,
    }
  } catch {
    return empty
  }
}

export const utcDay = (now: number) => new Date(now).toISOString().slice(0, 10)

export function addUsage(log: TrialLog, day: string, delta: Partial<DayUsage>): TrialLog {
  const current = { ...emptyDayUsage(), ...log.usage[day] }
  const next = { ...current }
  for (const key of Object.keys(delta) as (keyof DayUsage)[]) next[key] = (current[key] ?? 0) + (delta[key] ?? 0)
  return { ...log, usage: { ...log.usage, [day]: next } }
}

export function ratingFor(log: TrialLog, listener: string, fish: FishId): VoiceRating {
  return log.ratings[listener]?.[fish] ?? emptyVoiceRating()
}

export function setRating(log: TrialLog, listener: string, fish: FishId, change: Partial<VoiceRating>): TrialLog {
  // Ratings saved when there were two fish have no entry for the later characters.
  const forListener = { ...forEachFish(emptyVoiceRating), ...log.ratings[listener] }
  return {
    ...log,
    ratings: { ...log.ratings, [listener]: { ...forListener, [fish]: { ...forListener[fish], ...change } } },
  }
}

// ---------------------------------------------------------------------- cost

/**
 * List prices, checked on the date below. Cloudflare bills Workers AI in
 * "neurons"; the free plan stops at 10,000 a day.
 * https://developers.cloudflare.com/workers-ai/platform/pricing/
 */
export const prices = {
  checkedOn: '2026-12-27',
  voicePerThousandChars: 0.03,
  voiceNeuronsPerThousandChars: 2727.27,
  // Deepgram Nova-3. (Whisper large v3 turbo is a tenth of this, and several times slower.)
  transcriptionPerMinute: 0.0052,
  transcriptionNeuronsPerMinute: 472.73,
  /** Workers AI charges $0.011 for a thousand neurons. */
  dollarsPerThousandNeurons: 0.011,
  freeNeuronsPerDay: 10_000,
} as const

/**
 * OpenAI list prices, read from https://developers.openai.com/api/docs/pricing
 * and the gpt-audio-1.5 model page on the date below. The voice model bills
 * text and audio tokens separately, per million.
 */
export const openAiPrices = {
  checkedOn: '2026-12-28',
  voiceTextInPerMillion: 2.5,
  voiceTextOutPerMillion: 10,
  voiceAudioInPerMillion: 32,
  voiceAudioOutPerMillion: 64,
  // gpt-transcribe.
  transcriptionPerMinute: 0.0045,
} as const

/** Dollars for one OpenAI voice clip, from the tokens it reported. */
export function openAiVoiceDollars(usage: {
  textInTokens: number
  textOutTokens: number
  audioInTokens: number
  audioOutTokens: number
}): number {
  return (
    (usage.textInTokens * openAiPrices.voiceTextInPerMillion +
      usage.textOutTokens * openAiPrices.voiceTextOutPerMillion +
      usage.audioInTokens * openAiPrices.voiceAudioInPerMillion +
      usage.audioOutTokens * openAiPrices.voiceAudioOutPerMillion) /
    1_000_000
  )
}

export const openAiTranscriptionDollars = (seconds: number) => (seconds / 60) * openAiPrices.transcriptionPerMinute

/**
 * What to add to the day's use after a line was spoken, or null when it cost
 * nothing (the tablet voice, or a replay from the cache).
 */
export function spokenUsage(outcome: {
  billedChars: number
  openAi: { textInTokens: number; textOutTokens: number; audioInTokens: number; audioOutTokens: number } | null
}): Partial<DayUsage> | null {
  if (outcome.openAi) return { speakCalls: 1, openAiDollars: openAiVoiceDollars(outcome.openAi) }
  if (outcome.billedChars > 0) return { speakChars: outcome.billedChars, speakCalls: 1 }
  return null
}

export type ReplyPrice = {
  inputPerMillion: number
  outputPerMillion: number
  /** True when the reply model runs on Workers AI, so its tokens also count as neurons. */
  onWorkersAi: boolean
}

/** Dollars per million tokens for the reply models the lab might be pointed at. */
export function replyPrice(model: string): ReplyPrice | null {
  if (/llama-3\.3-70b-instruct-fp8-fast$/.test(model)) return { inputPerMillion: 0.293, outputPerMillion: 2.253, onWorkersAi: true }
  if (/^gpt-6-luna/.test(model)) return { inputPerMillion: 0.1, outputPerMillion: 0.5, onWorkersAi: false }
  if (/^claude-haiku-5/.test(model)) return { inputPerMillion: 0.1, outputPerMillion: 0.5, onWorkersAi: false }
  if (/^claude-haiku-4/.test(model)) return { inputPerMillion: 1, outputPerMillion: 5, onWorkersAi: false }
  if (/^claude-sonnet-5/.test(model)) return { inputPerMillion: 2, outputPerMillion: 10, onWorkersAi: false }
  if (/^claude-opus-5-[56]/.test(model)) return { inputPerMillion: 4, outputPerMillion: 20, onWorkersAi: false }
  return null
}

type Billable = Pick<DayUsage, 'speakChars' | 'transcribeSeconds' | 'inputTokens' | 'outputTokens'> & {
  openAiDollars?: number
}

const replyDollars = (use: Pick<Billable, 'inputTokens' | 'outputTokens'>, price: ReplyPrice) =>
  (use.inputTokens / 1_000_000) * price.inputPerMillion + (use.outputTokens / 1_000_000) * price.outputPerMillion

/**
 * Workers AI neurons for some use: the number the free plan counts. Reply
 * tokens count only when the reply model runs on Workers AI.
 */
export function neuronsFor(use: Billable, reply: ReplyPrice | null = null): number {
  return (
    (use.speakChars / 1000) * prices.voiceNeuronsPerThousandChars +
    (use.transcribeSeconds / 60) * prices.transcriptionNeuronsPerMinute +
    (reply?.onWorkersAi ? (replyDollars(use, reply) / prices.dollarsPerThousandNeurons) * 1000 : 0)
  )
}

/** Dollars at list price. Null when the reply model's price is not known. */
export function dollarsFor(use: Billable, reply: ReplyPrice | null): number | null {
  if (!reply) return null
  return (
    (use.speakChars / 1000) * prices.voicePerThousandChars +
    (use.transcribeSeconds / 60) * prices.transcriptionPerMinute +
    replyDollars(use, reply) +
    (use.openAiDollars ?? 0)
  )
}

export function totalUsage(log: TrialLog): DayUsage {
  const total = emptyDayUsage()
  for (const day of Object.values(log.usage)) {
    for (const key of Object.keys(total) as (keyof DayUsage)[]) total[key] += day[key] ?? 0
  }
  return total
}

/** What ten turns like the ones so far would cost, in dollars. */
export function costPerTenTurns(turns: readonly TurnRecord[], reply: ReplyPrice | null): number | null {
  if (turns.length === 0 || !reply) return null
  let total = 0
  for (const turn of turns) {
    total +=
      dollarsFor(
        {
          speakChars: turn.spokenChars,
          transcribeSeconds: turn.heardByOpenAi ? 0 : turn.audioSeconds,
          inputTokens: turn.inputTokens,
          outputTokens: turn.outputTokens,
          openAiDollars: turn.openAiDollars ?? 0,
        },
        reply,
      ) ?? 0
  }
  return (total / turns.length) * 10
}

// ------------------------------------------------------------------- timings

export type DelayStats = { count: number; medianMs: number; worstMs: number }

/** Delay to the first word. Voice turns only, unless there are none. */
export function delayStats(turns: readonly TurnRecord[]): DelayStats | null {
  const voice = turns.filter((turn) => turn.input === 'voice')
  const used = voice.length > 0 ? voice : turns
  const medianMs = median(used.map((turn) => turn.totalMs))
  if (medianMs === null) return null
  return { count: used.length, medianMs, worstMs: Math.max(...used.map((turn) => turn.totalMs)) }
}

// ------------------------------------------------------------------- targets

export type TargetCheck = {
  label: string
  value: string
  target: string
  /** Null while there is not enough data to say. */
  pass: boolean | null
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`
const percent = (ratio: number) => `${Math.round(ratio * 100)}%`
const mean = (values: readonly number[]) => (values.length > 0 ? values.reduce((a, b) => a + b, 0) / values.length : null)

export const targets = {
  /** Two plays of each character. */
  blindPlays,
  blindCorrect: 0.9,
  clarity: 4,
  naturalness: 3.5,
  personality: 3.5,
  correctNameRate: 0.8,
  stableMedianMs: 2000,
  stableWorstMs: 4000,
  frameMs: 300,
  delayMedianMs: 2500,
  delayWorstMs: 5000,
  turns: 20,
  understood: 0.9,
  /** How many characters the made-up-fact test has to pass on. */
  memoryCharacters: 2,
  dollarsPerTenTurns: 0.05,
} as const

export function voiceChecks(log: TrialLog, listeners: readonly string[]): TargetCheck[] {
  const checks: TargetCheck[] = []

  for (const listener of listeners) {
    const tally = log.blind[listener]
    const plays = tally?.plays ?? 0
    checks.push({
      label: `${listener} names the fish blind`,
      value: plays > 0 ? `${tally.correct} of ${plays}` : 'not tried',
      target: `at least ${Math.ceil(targets.blindCorrect * targets.blindPlays)} of ${targets.blindPlays}`,
      pass: plays >= targets.blindPlays ? tally.correct / plays >= targets.blindCorrect : null,
    })
  }

  for (const fish of fishIds) {
    for (const scale of ratingScales) {
      const scores = listeners
        .map((listener) => log.ratings[listener]?.[fish]?.[scale])
        .filter((score): score is number => typeof score === 'number')
      const average = mean(scores)
      checks.push({
        label: `${fishNames[fish]}: ${scale}`,
        value: average === null ? 'not rated' : `${average.toFixed(1)} of 5`,
        target: `at least ${targets[scale]}`,
        pass: average === null ? null : average >= targets[scale],
      })
    }
    const annoyed = listeners.map((listener) => log.ratings[listener]?.[fish]?.annoying).filter((value) => value !== null && value !== undefined)
    checks.push({
      label: `${fishNames[fish]}: annoying after ten replies`,
      value: annoyed.length === 0 ? 'not answered' : annoyed.some(Boolean) ? 'yes' : 'no',
      target: 'no',
      pass: annoyed.length === 0 ? null : !annoyed.some(Boolean),
    })
  }
  return checks
}

export function recognitionChecks(log: TrialLog): TargetCheck[] {
  const summary = summarizeApproaches(log.approaches)
  const groups = summary.counts.group_ok + summary.counts.group_named + summary.counts.group_missed
  const frameMs = log.frames.count > 0 ? log.frames.totalMs / log.frames.count : null
  return [
    {
      label: 'Confident wrong names',
      value: summary.marked > 0 ? String(summary.confidentWrong) : 'nothing marked',
      target: 'none',
      pass: summary.marked > 0 ? summary.confidentWrong === 0 : null,
    },
    {
      label: 'Correct name, one enrolled adult',
      value:
        summary.correctRate === null
          ? 'nothing marked'
          : `${summary.counts.correct} of ${summary.singleKnown} (${percent(summary.correctRate)})`,
      target: `at least ${percent(targets.correctNameRate)}`,
      pass: summary.correctRate === null ? null : summary.correctRate >= targets.correctNameRate,
    },
    {
      label: 'Time to a steady answer, typical',
      value: summary.medianStableMs === null ? 'no approaches' : seconds(summary.medianStableMs),
      target: `at most ${seconds(targets.stableMedianMs)}`,
      pass: summary.medianStableMs === null ? null : summary.medianStableMs <= targets.stableMedianMs,
    },
    {
      label: 'Time to a steady answer, worst',
      value: summary.worstStableMs === null ? 'no approaches' : seconds(summary.worstStableMs),
      target: `at most ${seconds(targets.stableWorstMs)}`,
      pass: summary.worstStableMs === null ? null : summary.worstStableMs <= targets.stableWorstMs,
    },
    {
      label: 'Two people read as "Multiple people"',
      value: groups > 0 ? `${summary.counts.group_ok} of ${groups}` : 'not tried',
      target: 'every time',
      pass: groups > 0 ? summary.counts.group_ok === groups : null,
    },
    {
      label: 'Analysis time per frame',
      value: frameMs === null ? 'not run' : `${Math.round(frameMs)} ms (worst ${Math.round(log.frames.worstMs)} ms)`,
      target: `under ${targets.frameMs} ms`,
      pass: frameMs === null ? null : frameMs < targets.frameMs,
    },
  ]
}

export function conversationChecks(log: TrialLog, reply: ReplyPrice | null): TargetCheck[] {
  const delay = delayStats(log.turns)
  const voiceTurns = log.turns.filter((turn) => turn.input === 'voice')
  const understood = voiceTurns.length > 0 ? 1 - voiceTurns.filter((turn) => turn.misheard).length / voiceTurns.length : null
  const tenTurns = costPerTenTurns(log.turns, reply)
  const memory = fishIds.map((fish) => log.memoryTest[fish])
  const memoryRun = fishIds.filter((fish) => log.memoryTest[fish])
  return [
    {
      label: 'Turns tried',
      value: String(log.turns.length),
      target: `at least ${targets.turns}`,
      pass: log.turns.length > 0 ? log.turns.length >= targets.turns : null,
    },
    {
      label: 'Releasing Talk to the first word, typical',
      value: delay ? seconds(delay.medianMs) : 'no turns',
      target: `at most ${seconds(targets.delayMedianMs)}`,
      pass: delay ? delay.medianMs <= targets.delayMedianMs : null,
    },
    {
      label: 'Releasing Talk to the first word, worst',
      value: delay ? seconds(delay.worstMs) : 'no turns',
      target: `at most ${seconds(targets.delayWorstMs)}`,
      pass: delay ? delay.worstMs <= targets.delayWorstMs : null,
    },
    {
      label: 'Understood without repeating',
      value: understood === null ? 'no voice turns' : percent(understood),
      target: `at least ${percent(targets.understood)}`,
      pass: understood === null ? null : understood >= targets.understood,
    },
    {
      label: 'Memory test',
      value: memoryRun.length > 0 ? memoryRun.map((fish) => `${fishNames[fish]} ${log.memoryTest[fish]}`).join(', ') : 'not run',
      target: `no mix-ups, on at least ${targets.memoryCharacters} characters`,
      // Keeping people apart is the same code for every character, so two that pass are the evidence; one mix-up fails it.
      pass: memory.some((result) => result === 'mixup')
        ? false
        : memory.filter((result) => result === 'pass').length >= targets.memoryCharacters
          ? true
          : null,
    },
    {
      label: 'Cost per ten turns',
      value: tenTurns === null ? 'no turns' : `${(tenTurns * 100).toFixed(1)} cents`,
      target: `at most ${targets.dollarsPerTenTurns * 100} cents`,
      pass: tenTurns === null ? null : tenTurns <= targets.dollarsPerTenTurns,
    },
  ]
}

// ------------------------------------------------------------------- write-up

const verdictWord = (verdict: Verdict | null) => (verdict ? verdict.toUpperCase() : 'not decided')

const checkLines = (checks: readonly TargetCheck[]) =>
  checks.map((check) => {
    const mark = check.pass === null ? 'no data' : check.pass ? 'met' : 'NOT met'
    return `- ${check.label}: ${check.value} (target ${check.target}; ${mark})`
  })

/** The plain-text write-up of the trial, for pasting into the handoff. */
export function buildSummary(
  log: TrialLog,
  context: { listeners: readonly string[]; host: string; model: string; today: string },
): string {
  const reply = replyPrice(context.model)
  const approaches = summarizeApproaches(log.approaches)
  const today = log.usage[context.today] ?? emptyDayUsage()
  const total = totalUsage(log)
  const totalDollars = dollarsFor(total, reply)
  const lines: string[] = [
    '# Talking fish trial: results',
    '',
    `Started ${log.startedAt.slice(0, 10)}. Tablet: ${context.host}. Reply model: ${context.model}.`,
    '',
    `## Voices: ${verdictWord(log.verdicts.voices)}`,
    ...checkLines(voiceChecks(log, context.listeners)),
  ]
  if (log.notes.voices.trim()) lines.push(`- Notes: ${log.notes.voices.trim()}`)

  lines.push(
    '',
    `## Recognition: ${verdictWord(log.verdicts.recognition)}`,
    `- Approaches: ${approaches.total}, of which ${approaches.marked} marked`,
    ...checkLines(recognitionChecks(log)),
    `- Missed (no name given): ${approaches.counts.missed}. Never settled on an answer: ${approaches.neverStable}.`,
  )
  for (const example of approaches.wrongExamples) {
    lines.push(
      `- Wrong name, approach ${example.id}: said ${example.said}, was ${example.actual}, after ${seconds(example.atMs)}` +
        (example.brightness === null ? '' : `, brightness ${Math.round(example.brightness)} of 255`),
    )
  }
  if (log.notes.recognition.trim()) lines.push(`- Notes: ${log.notes.recognition.trim()}`)

  lines.push('', `## Conversation: ${verdictWord(log.verdicts.conversation)}`, ...checkLines(conversationChecks(log, reply)))
  const direct = log.turns.filter((turn) => turn.direct).length
  if (direct > 0) {
    lines.push(`- Answered by the OpenAI voice itself, in one call: ${direct} of ${log.turns.length} turns`)
  }
  for (const listener of context.listeners) {
    const rating = log.chat[listener]
    if (!rating || (rating.distinct === null && rating.again === null)) continue
    lines.push(
      `- ${listener}: fish read as different characters: ${rating.distinct === null ? 'not answered' : rating.distinct ? 'yes' : 'no'}; ` +
        `would do it again: ${rating.again === null ? 'not answered' : `${rating.again} of 5`}`,
    )
  }
  if (log.notes.conversation.trim()) lines.push(`- Notes: ${log.notes.conversation.trim()}`)

  lines.push(
    '',
    '## Cloud use',
    `- Today (UTC ${context.today}): ${today.speakChars} characters of cloud voice, ${Math.round(today.transcribeSeconds)} s transcribed, ` +
      `${today.replyCalls} replies. About ${Math.round(neuronsFor(today, reply))} of ${prices.freeNeuronsPerDay} free Workers AI neurons.`,
    `- Whole trial: ${total.speakChars} characters of cloud voice, ${Math.round(total.transcribeSeconds)} s transcribed, ${total.replyCalls} replies` +
      (totalDollars === null ? '.' : `. About $${totalDollars.toFixed(2)} at list prices.`),
  )
  if (total.openAiDollars > 0 || total.openAiTranscribeSeconds > 0) {
    lines.push(
      `- Of that, OpenAI hearing and voice: about $${total.openAiDollars.toFixed(2)} ` +
        `(${Math.round(total.openAiTranscribeSeconds)} s transcribed; $${today.openAiDollars.toFixed(2)} today). ` +
        'None of it counts against the Workers AI neurons.',
    )
  }

  if (log.notes.tablet.trim()) lines.push('', '## Tablet notes', log.notes.tablet.trim())
  return lines.join('\n')
}
