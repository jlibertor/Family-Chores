#!/usr/bin/env node
// Records the tank's spoken lines in each character's voice: what a hungry
// tank says, the hello the talking tank can give a guest, and the answers to
// small talk ("hi", "how are you") that the talking tank plays in place of
// asking the AI.
//
// The lines live in frontend/src/components/aquarium/hungryLines.ts (and
// tankHellos.ts, tankSmallTalk.ts) and the
// voices in frontend/src/components/fishtalk/fishVoices.ts (each character's
// OpenAI voice, its written direction, and the speed-and-pitch lift the lab
// plays it with). This asks the talking fish lab's own `speak` route for
// every line, checks the voice kept to the words, applies the lift, plays the
// finished take back into the lab's hearing to check it can be understood,
// and leaves one folder of takes per cue for the level-matching script:
//
//   LAB_PIN=<parent PIN of the Worker below> node scripts/generate-hungry-lines.mjs
//   python scripts/level-match-tank-sounds.py --takes tmp/hungry-lines --out frontend/public/sounds/fish
//
// It needs a Worker with an OPENAI_API_KEY (a local one is fine: the
// `worker-lab-test` entry in .claude/launch.json), ffmpeg and ffprobe on PATH,
// and it spends OpenAI credit: about 0.7 cent a line, retries included.
//
//   LAB_API_BASE   the Worker, default http://127.0.0.1:8787
//   LAB_PIN        its parent PIN (never printed)
//   --out <dir>    where the takes go, default tmp/hungry-lines (git-ignored)
//   --set s        which lines: hungry, hello, talk (small-talk answers), or all (the default)
//   --only a,b     only these characters, e.g. --only gus,crab
//   --redo a:t:n   only these lines, e.g. --redo benny:urgent:2,crab:hello:1,gus:how:3
//                  (character:tier:number, where a hello's tier is "hello" and
//                  a small-talk answer's is its kind: hi, how, name, ...);
//                  the other takes are left as they are
//   --tries <n>    attempts per line, default 4. The clearest attempt is kept.

import { execFileSync } from 'node:child_process'
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const load = (path) => import(pathToFileURL(join(root, path)).href)
const { hungryLines, hungryLineCue, hungryTiers, talkerIds, talkerNames } = await load('frontend/src/components/aquarium/hungryLines.ts')
const { guestHellos, helloCue } = await load('frontend/src/components/aquarium/tankHellos.ts')
const { smallTalkCue, smallTalkKinds, smallTalkLines } = await load('frontend/src/components/aquarium/tankSmallTalk.ts')
const { defaultVoiceSettings } = await load('frontend/src/components/fishtalk/fishVoices.ts')

const argument = (name, fallback) => {
  const at = process.argv.indexOf(name)
  return at >= 0 && process.argv[at + 1] ? process.argv[at + 1] : fallback
}
const out = resolve(root, argument('--out', 'tmp/hungry-lines'))
const set = argument('--set', 'all')
const only = argument('--only', '')
const redo = argument('--redo', '')
  .split(',')
  .map((entry) => entry.trim())
  .filter(Boolean)
const tries = Number(argument('--tries', '4'))
const base = (process.env.LAB_API_BASE ?? 'http://127.0.0.1:8787').replace(/\/$/, '')
const pin = process.env.LAB_PIN
if (!pin) {
  console.error('Set LAB_PIN to the parent PIN of the Worker at ' + base)
  process.exit(2)
}
if (!['all', 'hungry', 'hello', 'talk'].includes(set)) {
  console.error('--set takes hungry, hello, talk or all')
  process.exit(2)
}

/** The words alone, so "food" and "food." count as the same line. */
const wordList = (text) =>
  text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
const words = (text) => wordList(text).join(' ')

/** Sounds a transcript writes down or leaves out as it pleases: not a reason to call a take unclear. */
const sighs = new Set(['oh', 'ohh', 'ooh', 'mm', 'mmm', 'hm', 'hmm'])

/** How much of the line came back when the finished take was listened to: 1 is every word, in order. */
function heardScore(line, heard) {
  const want = wordList(line).filter((word) => !sighs.has(word))
  const got = wordList(heard).filter((word) => !sighs.has(word))
  if (want.join(' ') === got.join(' ')) return 1
  return (want.filter((word) => got.includes(word)).length / Math.max(1, want.length)) * 0.99
}

/** What the lab's hearing makes of a finished take. */
async function listen(file) {
  const wav = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', '16000', '-f', 'wav', '-'], { maxBuffer: 1 << 26 })
  const response = await fetch(`${base}/api/admin/fish-talk/transcribe?provider=openai`, {
    method: 'POST',
    headers: { 'X-Parent-Pin': pin, 'Content-Type': 'audio/wav' },
    body: wav,
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`${response.status} ${body.error ?? ''}`.trim())
  return body.text ?? ''
}

async function speak(text, voice, style) {
  const response = await fetch(`${base}/api/admin/fish-talk/speak`, {
    method: 'POST',
    headers: { 'X-Parent-Pin': pin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice, style }),
  })
  const body = await response.json()
  if (!response.ok) throw new Error(`${response.status} ${body.error ?? ''} ${body.detail ?? ''}`.trim())
  return body
}

/** Dollars for one clip, at the list prices in trialLog.ts (2026-12-28). */
const dollars = (usage) =>
  (usage.textInTokens * 2.5 + usage.textOutTokens * 10 + usage.audioInTokens * 32 + usage.audioOutTokens * 64) / 1_000_000

const talkers = talkerIds.filter((talker) => !only || only.split(',').includes(talker))
let spent = 0
let made = 0
const unclear = []

/** Every cue to record for a character: its name in --redo, the cue's folder, and the lines. */
const wanted = (name) => set === 'all' || set === name
const cuesFor = (talker) => [
  ...(wanted('hungry') ? hungryTiers.map((tier) => ({ tier, cue: hungryLineCue(talker, tier), lines: hungryLines[talker][tier] })) : []),
  ...(wanted('hello') ? [{ tier: 'hello', cue: helloCue(talker), lines: guestHellos[talker] }] : []),
  ...(wanted('talk') ? smallTalkKinds.map((kind) => ({ tier: kind, cue: smallTalkCue(talker, kind), lines: smallTalkLines[talker][kind] })) : []),
]

for (const talker of talkers) {
  const { voice, style, rate } = defaultVoiceSettings[talker].openai
  for (const { tier, cue, lines } of cuesFor(talker)) {
    const folder = join(out, cue)
    // A full run starts each cue's folder afresh; a redo touches only the lines it names.
    if (redo.length === 0) rmSync(folder, { recursive: true, force: true })
    mkdirSync(folder, { recursive: true })

    for (const [index, line] of lines.entries()) {
      if (redo.length > 0 && !redo.includes(`${talker}:${tier}:${index + 1}`)) continue
      const take = join(folder, `${index + 1}.wav`)
      const attemptFile = join(folder, `attempt-${index + 1}.wav`)
      const raw = join(folder, `raw-${index + 1}.mp3`)
      let best = { score: -1, heard: '', spoken: '' }

      for (let attempt = 1; attempt <= tries && best.score < 1; attempt += 1) {
        const answer = await speak(line, voice, style)
        spent += dollars(answer.usage)
        // The lab plays each voice a little faster and higher (or, for Gus, slower and lower): the same lift here.
        writeFileSync(raw, Buffer.from(answer.audio, 'base64'))
        const sampleRate = Number(
          execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=sample_rate', '-of', 'csv=p=0', raw], { encoding: 'utf8' }).trim(),
        )
        execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', `asetrate=${Math.round(sampleRate * rate)},aresample=48000`, attemptFile])
        // A voice that strayed from the words is out; otherwise the take is judged by what a listener makes of it.
        const heard = await listen(attemptFile)
        const score = words(answer.spoken) === words(line) ? heardScore(line, heard) : 0
        if (score > best.score) {
          best = { score, heard, spoken: answer.spoken }
          renameSync(attemptFile, take)
        }
      }
      rmSync(raw, { force: true })
      rmSync(attemptFile, { force: true })
      made += 1
      const mark = best.score === 1 ? 'clear  ' : 'UNCLEAR'
      console.log(`${talkerNames[talker].padEnd(10)} ${tier.padEnd(6)} ${index + 1}  ${mark}  ${best.spoken}`)
      if (best.score < 1) unclear.push(`${talker}:${tier}:${index + 1}  wanted "${line}", a listener heard "${best.heard}"`)
    }
  }
}

console.log(`\n${made} lines recorded under ${out}. About $${spent.toFixed(2)} of OpenAI credit at list prices.`)
if (unclear.length > 0) {
  console.log(`\n${unclear.length} were not heard back word for word in ${tries} tries (the clearest attempt was kept).`)
  console.log('Listen to them, reword the line, or try again with --redo:')
  for (const entry of unclear) console.log(`  ${entry}`)
  process.exitCode = 1
}
