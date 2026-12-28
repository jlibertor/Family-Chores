// Talking fish lab: the cloud check.
//
// One tap that proves the three cloud calls work without a microphone: the
// cloud voice speaks a known line, that audio goes straight to transcription,
// and what comes back is compared with what was said. If this passes and a
// spoken turn still fails, the problem is the microphone or the room, not the
// cloud. Pure: the page does the calls and hands the text here.

/** Short on purpose: the cloud voice is billed by the character. */
export const selfTestLine = 'The fish in the kitchen tank would like their dinner now.'

/** Lower-case words with punctuation stripped, so "Dinner!" and "dinner" are the same word. */
export function spokenWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

/**
 * How much of what was said came back, 0..1: the words of `expected` found
 * in `heard`, in order. Extra or missing words cost; word order matters, so
 * the right words in a jumble do not pass.
 */
export function heardScore(expected: string, heard: string): number {
  const want = spokenWords(expected)
  const got = spokenWords(heard)
  if (want.length === 0) return got.length === 0 ? 1 : 0
  if (got.length === 0) return 0

  // Longest common subsequence of words.
  let previous = new Array<number>(got.length + 1).fill(0)
  for (const word of want) {
    const row = [0]
    for (let index = 1; index <= got.length; index += 1) {
      row[index] = word === got[index - 1] ? previous[index - 1] + 1 : Math.max(previous[index], row[index - 1])
    }
    previous = row
  }
  return previous[got.length] / Math.max(want.length, got.length)
}

/** At or above this the round trip counts as understood. */
export const heardPassScore = 0.8

export type SelfTestStepId = 'voice' | 'transcription' | 'reply'

export type SelfTestStep = {
  id: SelfTestStepId
  label: string
  state: 'waiting' | 'running' | 'passed' | 'failed' | 'skipped'
  ms: number | null
  detail: string
}

export const selfTestSteps = (): SelfTestStep[] => [
  { id: 'voice', label: 'Cloud voice speaks a line', state: 'waiting', ms: null, detail: '' },
  { id: 'transcription', label: 'Transcription hears that line back', state: 'waiting', ms: null, detail: '' },
  { id: 'reply', label: 'A fish writes a reply', state: 'waiting', ms: null, detail: '' },
]

export function updateStep(steps: readonly SelfTestStep[], id: SelfTestStepId, change: Partial<SelfTestStep>): SelfTestStep[] {
  return steps.map((step) => (step.id === id ? { ...step, ...change } : step))
}

/** Once one step fails, the ones that depend on it are marked skipped rather than left waiting. */
export function skipWaiting(steps: readonly SelfTestStep[]): SelfTestStep[] {
  return steps.map((step) => (step.state === 'waiting' ? { ...step, state: 'skipped' } : step))
}

export function selfTestVerdict(steps: readonly SelfTestStep[]): 'passed' | 'failed' | 'running' | 'idle' {
  if (steps.some((step) => step.state === 'running')) return 'running'
  if (steps.some((step) => step.state === 'failed')) return 'failed'
  if (steps.every((step) => step.state === 'passed')) return 'passed'
  return 'idle'
}
