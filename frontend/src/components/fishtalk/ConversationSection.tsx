// Talking fish lab, bet 3: a real conversation.

import { useEffect, useRef, useState } from 'react'

import {
  chooseSpeaker,
  exchangeCount,
  forget,
  phaseLabels,
  remember,
  rememberInTank,
  remembered,
  rememberedByTank,
  tankExchangeCount,
  type ConversationPhase,
  type Memory,
} from './conversation.ts'
import { describeVoice, fishIds, fishKinds, fishNames, nextFish, type FishId } from './fishVoices.ts'
import { everyone, greetingFor, whoAnswers } from './handsFree.ts'
import type { TurnContext, TurnOutcome } from './handsFreeController'
import { HandsFreePanel } from './HandsFreePanel'
import type { ReplyProviderId, TranscriptionProviderId } from './labApi'
import { errorText, isAbort, type LabShared } from './labShared'
import { describeMediaError, microphoneSupported, startRecording, type ActiveRecording } from './micRecorder'
import { stateLabels } from './recognition.ts'
import { spokenWords } from './selfTest.ts'
import { addUsage, openAiTranscriptionDollars, recordLimit, spokenUsage, utcDay, type TurnRecord } from './trialLog.ts'
import { encodeWav, maxRecordingSeconds, minRecordingSeconds, silenceRms, speechSampleRate } from './wav.ts'

type Line = {
  id: number
  fish: FishId
  speaker: string | null
  input: 'voice' | 'typed' | 'greeting'
  /** True when hands-free mode started this turn, not the Talk button. */
  handsFree: boolean
  heard: string
  reply: string
  voice: string
  transcribeMs: number | null
  /** Null when the voice answered for itself, so no reply model was asked. */
  replyMs: number | null
  voiceMs: number | null
  totalMs: number | null
  /** Index of this turn in the scorecard, once it has been timed. */
  recordIndex: number | null
  misheard: boolean
}

const seconds = (ms: number | null) => (ms === null ? 'n/a' : `${(ms / 1000).toFixed(1)} s`)

export function ConversationSection({ lab }: { lab: LabShared }) {
  const { api, player, people, listeners, status, updateLog, recognition, noteSent, setMicOn, onStopAll } = lab
  const [fish, setFish] = useState<FishId>('benny')
  const [manual, setManual] = useState<string | null>(people[0] ?? null)
  const [useRecognized, setUseRecognized] = useState(false)
  const [provider, setProvider] = useState<ReplyProviderId | null>(null)
  const [hearing, setHearing] = useState<TranscriptionProviderId | null>(null)
  // An OpenAI voice can write and say its own reply in one streamed call.
  const [direct, setDirect] = useState(true)
  const [phase, setPhase] = useState<ConversationPhase>('idle')
  const [memory, setMemory] = useState<Memory>({})
  const [lines, setLines] = useState<Line[]>([])
  const [typed, setTyped] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [speakerNote, setSpeakerNote] = useState('')

  const recordingRef = useRef<ActiveRecording | null>(null)
  const limitTimerRef = useRef<number | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const turnRef = useRef(0)
  const lineIdRef = useRef(0)
  const greetingCountRef = useRef(0)
  // Whoever spoke last, so that hands-free the characters take turns.
  const lastSpokeRef = useRef<FishId | null>(null)
  const [handsFree, setHandsFree] = useState(false)
  const turnCountRef = useRef(lab.log.turns.length)

  useEffect(() => {
    turnCountRef.current = lab.log.turns.length
  }, [lab.log.turns.length])

  const halt = () => {
    turnRef.current += 1
    abortRef.current?.abort()
    abortRef.current = null
    if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current)
    limitTimerRef.current = null
    recordingRef.current?.cancel()
    recordingRef.current = null
    setMicOn(false)
    noteSent(null)
    player.stop()
    setPhase('idle')
  }

  // Stop all, and leaving the lab, both let go of the microphone and any call in flight.
  const haltRef = useRef(halt)
  useEffect(() => {
    haltRef.current = halt
  })
  useEffect(() => onStopAll(() => haltRef.current()), [onStopAll])
  useEffect(
    () => () => {
      abortRef.current?.abort()
      recordingRef.current?.cancel()
      if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current)
    },
    [],
  )

  const conversationReady = Boolean(status?.enabled && status.conversation.available)
  const providers = status?.conversation.providers.filter((entry) => entry.available) ?? []
  const activeProvider = provider ?? status?.conversation.provider ?? 'workers-ai'
  const replyModel = providers.find((entry) => entry.id === activeProvider)?.model ?? status?.conversation.model ?? ''
  const hearingProviders = status?.transcription.providers?.filter((entry) => entry.available) ?? []
  // Null leaves the choice to the Worker, which is also right for a Worker older than this page.
  const activeHearing = hearing && hearingProviders.some((entry) => entry.id === hearing) ? hearing : null
  const hearingModel =
    hearingProviders.find((entry) => entry.id === (activeHearing ?? status?.transcription.provider))?.model ??
    status?.transcription.model ??
    ''

  const openAiVoiceReady = Boolean(status?.voice.openai?.available)
  /** True when this fish's OpenAI voice will answer for itself, with no separate reply model. */
  const answersDirectly = (id: FishId) => direct && openAiVoiceReady && lab.voices[id].engine === 'openai'

  /**
   * One exchange. `auto` is set when hands-free mode heard it: then the
   * speaker comes from who the camera recognised, and the fish from whichever
   * was named.
   */
  const runTurn = async (
    input: { kind: 'voice'; samples: Float32Array; seconds: number } | { kind: 'typed'; text: string },
    releasedAt: number,
    auto?: TurnContext,
  ): Promise<TurnOutcome> => {
    const turn = (turnRef.current += 1)
    const abort = new AbortController()
    abortRef.current = abort
    const day = utcDay(Date.now())
    const choice = auto
      ? {
          speaker: auto.speaker,
          memoryPaused: auto.company,
          note: auto.company
            ? `Hands-free, with ${auto.present.length > 1 ? auto.present.join(' and ') : 'other people'} in view: nothing personal.`
            : `Hands-free: ${auto.speaker} is in view.`,
        }
      : chooseSpeaker({ useRecognition: useRecognized, manual, recognition: recognition.snapshot(), now: Date.now() })
    setSpeakerNote(choice.note)
    setError('')
    setNotice('')

    try {
      let heard = input.kind === 'typed' ? input.text : ''
      let transcribeMs: number | null = null
      // OpenAI's share of this turn, for the scorecard's cost per ten turns.
      let heardByOpenAi = false
      let hearingDollars = 0
      if (input.kind === 'voice') {
        setPhase('transcribing')
        noteSent(`${input.seconds.toFixed(1)} s of recorded audio to transcription`)
        const began = performance.now()
        const result = await api.transcribe(encodeWav(input.samples, speechSampleRate), abort.signal, activeHearing ?? undefined)
        transcribeMs = performance.now() - began
        noteSent(null)
        heardByOpenAi = result.provider === 'openai'
        hearingDollars = heardByOpenAi ? openAiTranscriptionDollars(input.seconds) : 0
        updateLog((log) =>
          addUsage(
            log,
            day,
            heardByOpenAi
              ? { openAiTranscribeSeconds: input.seconds, openAiDollars: hearingDollars, transcribeCalls: 1 }
              : { transcribeSeconds: input.seconds, transcribeCalls: 1 },
          ),
        )
        heard = result.text
        // With no Talk button, a cough or a clatter can reach here. Fewer than two words is not a question.
        if (!heard || (auto && spokenWords(heard).length < 2)) {
          if (!auto) setNotice("The tablet heard sound but no words. Try again, a little closer.")
          setPhase('idle')
          return 'no_words'
        }
      }
      if (turn !== turnRef.current) return 'failed'

      // Hands-free: a character that is named answers; otherwise they take turns. By hand: the one chosen above.
      const turnFish: FishId = auto ? whoAnswers(heard, lastSpokeRef.current) : fish
      if (turnFish !== fish) setFish(turnFish)

      setPhase('thinking')
      // In company nothing personal is used or kept. Hands-free still keeps a short
      // thread of the group's own talk, apart from anyone's memory, so follow-ups make sense.
      const memoryKey = choice.memoryPaused ? (auto ? everyone : null) : choice.speaker
      // Hands-free in company: the character is told who is at the glass, since it cannot tell which of them spoke,
      // and that it may be talking to a child if any of them is one.
      const together = auto?.company ? { present: auto.present, strangers: auto.strangers } : {}
      const child = auto?.company ? auto.present.some((name) => lab.isChild(name)) : lab.isChild(choice.speaker)
      // Hands-free the characters share one thread per person, each reply marked with who gave it, so a
      // follow-up answered by a different one still makes sense. By hand each keeps its own memory.
      const history = !memoryKey ? [] : auto ? rememberedByTank(memory, memoryKey) : remembered(memory, memoryKey, turnFish)
      const keep = (reply: string) => {
        lastSpokeRef.current = turnFish
        if (!memoryKey || !reply) return
        setMemory((current) =>
          auto
            ? rememberInTank(current, memoryKey, turnFish, { heard, reply }, memoryKey === everyone ? 6 : undefined)
            : remember(current, memoryKey, turnFish, { heard, reply }),
        )
      }

      if (answersDirectly(turnFish)) {
        // One streamed call: the OpenAI voice writes the reply and says it, and is heard while it does.
        const settings = lab.voices[turnFish]
        const lineId = (lineIdRef.current += 1)
        const line: Line = {
          id: lineId,
          fish: turnFish,
          speaker: choice.speaker,
          input: input.kind,
          handsFree: Boolean(auto),
          heard,
          reply: '',
          voice: describeVoice(settings),
          transcribeMs,
          replyMs: null,
          voiceMs: null,
          totalMs: null,
          recordIndex: null,
          misheard: false,
        }
        setLines((current) => [...current, line].slice(-40))
        const asked = performance.now()
        let firstWordAt: number | null = null
        const outcome = await player.answer(
          (signal) =>
            api.replySpoken(
              {
                fish: turnFish,
                speaker: choice.speaker,
                text: heard,
                history,
                bystanders: choice.memoryPaused,
                ...together,
                child,
                spoken: { voice: settings.openai.voice, style: settings.openai.style },
              },
              signal,
            ),
          settings,
          {
            signal: abort.signal,
            onText: (soFar) => setLines((current) => current.map((entry) => (entry.id === lineId ? { ...entry, reply: soFar } : entry))),
            onStart: () => {
              firstWordAt = performance.now()
              if (turn === turnRef.current) setPhase('speaking')
              const totalMs = firstWordAt - releasedAt
              const voiceMs = firstWordAt - asked
              const recordIndex = turnCountRef.current
              turnCountRef.current += 1
              setLines((current) => current.map((entry) => (entry.id === lineId ? { ...entry, totalMs, voiceMs, recordIndex } : entry)))
              const record: TurnRecord = {
                fish: turnFish,
                input: input.kind,
                engine: 'openai',
                totalMs,
                transcribeMs,
                replyMs: 0,
                voiceMs,
                spokenChars: 0,
                audioSeconds: input.kind === 'voice' ? input.seconds : 0,
                inputTokens: 0,
                outputTokens: 0,
                misheard: false,
                openAiDollars: hearingDollars,
                heardByOpenAi,
                direct: true,
              }
              updateLog((log) => ({ ...log, turns: [...log.turns, record].slice(-recordLimit) }))
            },
          },
        )
        const said = outcome.spoken ?? ''
        if (said) setLines((current) => current.map((entry) => (entry.id === lineId ? { ...entry, reply: said } : entry)))
        keep(said)
        const used = spokenUsage(outcome)
        if (used) {
          updateLog((log) => {
            const withUsage = addUsage(log, day, used)
            const last = withUsage.turns.length - 1
            return firstWordAt === null || last < 0
              ? withUsage
              : {
                  ...withUsage,
                  turns: withUsage.turns.map((entry, index) =>
                    index === last ? { ...entry, openAiDollars: (entry.openAiDollars ?? 0) + (used.openAiDollars ?? 0) } : entry,
                  ),
                }
          })
        }
        return firstWordAt === null ? 'failed' : 'answered'
      }

      noteSent('what was said to the reply model')
      const beganReply = performance.now()
      const answer = await api.reply(
        {
          fish: turnFish,
          speaker: choice.speaker,
          text: heard,
          history,
          bystanders: choice.memoryPaused,
          ...together,
          child,
          provider: activeProvider,
        },
        abort.signal,
      )
      const replyDoneAt = performance.now()
      noteSent(null)
      if (turn !== turnRef.current) return 'failed'
      updateLog((log) =>
        addUsage(log, day, { replyCalls: 1, inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens }),
      )
      keep(answer.reply)

      const settings = lab.voices[turnFish]
      const lineId = (lineIdRef.current += 1)
      const line: Line = {
        id: lineId,
        fish: turnFish,
        speaker: choice.speaker,
        input: input.kind,
        handsFree: Boolean(auto),
        heard,
        reply: answer.reply,
        voice: describeVoice(settings),
        transcribeMs,
        replyMs: replyDoneAt - beganReply,
        voiceMs: null,
        totalMs: null,
        recordIndex: null,
        misheard: false,
      }
      setLines((current) => [...current, line].slice(-40))

      setPhase('speaking')
      let firstWordAt: number | null = null
      const outcome = await player.speak(answer.reply, settings, {
        signal: abort.signal,
        stream: true,
        onStart: () => {
          firstWordAt = performance.now()
          const totalMs = firstWordAt - releasedAt
          const voiceMs = firstWordAt - replyDoneAt
          const recordIndex = turnCountRef.current
          turnCountRef.current += 1
          setLines((current) => current.map((entry) => (entry.id === lineId ? { ...entry, totalMs, voiceMs, recordIndex } : entry)))
          const record: TurnRecord = {
            fish: turnFish,
            input: input.kind,
            engine: settings.engine,
            totalMs,
            transcribeMs,
            replyMs: replyDoneAt - beganReply,
            voiceMs,
            spokenChars: 0,
            audioSeconds: input.kind === 'voice' ? input.seconds : 0,
            inputTokens: answer.usage.inputTokens,
            outputTokens: answer.usage.outputTokens,
            misheard: false,
            openAiDollars: hearingDollars,
            heardByOpenAi,
          }
          updateLog((log) => ({ ...log, turns: [...log.turns, record].slice(-recordLimit) }))
        },
      })
      const used = spokenUsage(outcome)
      if (used) {
        updateLog((log) => {
          const withUsage = addUsage(log, day, used)
          const last = withUsage.turns.length - 1
          return firstWordAt === null || last < 0
            ? withUsage
            : {
                ...withUsage,
                turns: withUsage.turns.map((entry, index) =>
                  index === last
                    ? {
                        ...entry,
                        spokenChars: outcome.billedChars,
                        openAiDollars: (entry.openAiDollars ?? 0) + (used.openAiDollars ?? 0),
                      }
                    : entry,
                ),
              }
        })
      }
      return 'answered'
    } catch (turnError) {
      if (!isAbort(turnError) && turn === turnRef.current) setError(errorText(turnError))
      return 'failed'
    } finally {
      noteSent(null)
      if (turn === turnRef.current) {
        setPhase('idle')
        lab.refreshStatus()
      }
    }
  }

  /** Hands-free: Benny says hello to an enrolled person who has lingered. */
  const greet = async (name: string) => {
    const turn = (turnRef.current += 1)
    const abort = new AbortController()
    abortRef.current = abort
    const text = greetingFor(name, new Date().getHours(), greetingCountRef.current)
    greetingCountRef.current += 1
    // Benny has had his say, so the first unnamed sentence after a hello goes to the next character.
    lastSpokeRef.current = 'benny'
    const settings = lab.voices.benny
    const lineId = (lineIdRef.current += 1)
    setLines((current) =>
      [
        ...current,
        {
          id: lineId,
          fish: 'benny' as FishId,
          speaker: name,
          input: 'greeting' as const,
          handsFree: true,
          heard: '',
          reply: text,
          voice: describeVoice(settings),
          transcribeMs: null,
          replyMs: 0,
          voiceMs: null,
          totalMs: null,
          recordIndex: null,
          misheard: false,
        },
      ].slice(-40),
    )
    setError('')
    setPhase('speaking')
    try {
      const outcome = await player.speak(text, settings, { signal: abort.signal, stream: true })
      const used = spokenUsage(outcome)
      if (used) {
        updateLog((log) => addUsage(log, utcDay(Date.now()), used))
        lab.refreshStatus()
      }
    } catch (greetError) {
      if (!isAbort(greetError) && turn === turnRef.current) setError(errorText(greetError))
    } finally {
      if (turn === turnRef.current) setPhase('idle')
    }
  }

  const beginTalk = async () => {
    if (recordingRef.current || !conversationReady) return
    // Talking over the fish cuts it off, so the microphone never hears its own reply.
    halt()
    player.prime()
    setError('')
    setNotice('')
    try {
      const audio = await player.audio()
      const recording = await startRecording(audio)
      recordingRef.current = recording
      setMicOn(true)
      setPhase('recording')
      limitTimerRef.current = window.setTimeout(() => void endTalk(), maxRecordingSeconds * 1000)
    } catch (micError) {
      setMicOn(false)
      setPhase('idle')
      setError(describeMediaError(micError, 'microphone'))
    }
  }

  const endTalk = async () => {
    const recording = recordingRef.current
    if (!recording) return
    recordingRef.current = null
    if (limitTimerRef.current !== null) window.clearTimeout(limitTimerRef.current)
    limitTimerRef.current = null
    const releasedAt = performance.now()
    try {
      const result = await recording.stop()
      setMicOn(false)
      if (result.seconds < minRecordingSeconds) {
        setNotice('Hold Talk down while you speak, and let go when you finish.')
        setPhase('idle')
        return
      }
      if (result.level < silenceRms) {
        setNotice('The microphone heard nothing. Check it is allowed and not covered.')
        setPhase('idle')
        return
      }
      await runTurn({ kind: 'voice', samples: result.samples, seconds: result.seconds }, releasedAt)
    } catch (stopError) {
      setMicOn(false)
      setPhase('idle')
      setError(`The recording could not be read: ${errorText(stopError)}`)
    }
  }

  const sendTyped = () => {
    const text = typed.trim()
    if (!text || !conversationReady) return
    halt()
    player.prime()
    setTyped('')
    void runTurn({ kind: 'typed', text }, performance.now())
  }

  const flagMisheard = (line: Line) => {
    const misheard = !line.misheard
    setLines((current) => current.map((entry) => (entry.id === line.id ? { ...entry, misheard } : entry)))
    if (line.recordIndex !== null) {
      const index = line.recordIndex
      updateLog((log) => ({ ...log, turns: log.turns.map((entry, at) => (at === index ? { ...entry, misheard } : entry)) }))
    }
  }

  const endConversation = () => {
    halt()
    setLines([])
    setMemory({})
    setNotice('Conversation ended. The transcript and everything the fish remembered are gone.')
  }

  const recognized = recognition.readout?.steady
  const preview = chooseSpeaker({
    useRecognition: useRecognized,
    manual,
    recognition: recognized ? { state: recognized.state, name: recognized.name, at: 0 } : null,
    now: 0,
    staleMs: Number.POSITIVE_INFINITY,
  })
  const last = lines[lines.length - 1]
  const busy = phase === 'transcribing' || phase === 'thinking'

  return (
    <div className="ft-stack">
      {status && !conversationReady && (
        <p className="ft-error">Conversation is not available: the server has no reply model set up, or the lab is switched off.</p>
      )}
      {error && <p className="ft-error">{error}</p>}

      <section className="panel">
        <h2>Who is talking to whom</h2>
        <div className="ft-row ft-cast" role="group" aria-label="Character">
          {fishIds.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={fish === id}
              className={`ft-big ${fish === id ? 'ft-chosen' : 'secondary-action'}`}
              onClick={() => {
                halt()
                setFish(id)
              }}
            >
              {fishNames[id]}
              <small>{fishKinds[id]}</small>
            </button>
          ))}
        </div>
        <div className="ft-row" role="group" aria-label="Who is speaking">
          <span>Speaking:</span>
          {people.map((name) => (
            <button key={name} type="button" aria-pressed={manual === name} className={manual === name ? 'ft-chosen' : 'secondary-action'} onClick={() => setManual(name)}>
              {name}
            </button>
          ))}
          <button type="button" aria-pressed={manual === null} className={manual === null ? 'ft-chosen' : 'secondary-action'} onClick={() => setManual(null)}>
            Don't say
          </button>
        </div>
        <label className="check-row">
          <input type="checkbox" checked={useRecognized} onChange={(event) => setUseRecognized(event.target.checked)} />
          <span>
            Use recognized identity
            <small>
              Try this only after the recognition test has passed on its own. Recognition is{' '}
              {recognition.cameraOn ? `on (${recognized ? (recognized.state === 'match' ? recognized.name : stateLabels[recognized.state]) : 'deciding'})` : 'off: start it in the Recognition section'}
              .
            </small>
          </span>
        </label>
        <p className="ft-note">
          Next turn: {preview.note} {fishNames[fish]} remembers {exchangeCount(memory, preview.speaker, fish)} exchange
          {exchangeCount(memory, preview.speaker, fish) === 1 ? '' : 's'} with {preview.speaker ?? 'nobody'}
          {preview.memoryPaused ? ' (memory paused while others are in view)' : ''}.
        </p>
        {providers.length > 1 && (
          <label>
            Replies written by
            <select value={activeProvider} onChange={(event) => setProvider(event.target.value as ReplyProviderId)}>
              {providers.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.model})
                </option>
              ))}
            </select>
          </label>
        )}
        {hearingProviders.length > 1 && (
          <label>
            Speech heard by
            <select
              value={activeHearing ?? status?.transcription.provider ?? 'workers-ai'}
              onChange={(event) => setHearing(event.target.value as TranscriptionProviderId)}
            >
              {hearingProviders.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.model})
                </option>
              ))}
            </select>
          </label>
        )}
        {openAiVoiceReady && fishIds.some((id) => lab.voices[id].engine === 'openai') && (
          <label className="check-row">
            <input type="checkbox" checked={direct} onChange={(event) => setDirect(event.target.checked)} />
            <span>
              Let an OpenAI voice answer for itself
              <small>
                One call writes the reply and says it, and the fish is heard while the rest is still being made. Untick to
                have the reply model above write the words and the voice read them, which is slower.
              </small>
            </span>
          </label>
        )}
        <p className="ft-muted">
          Voice: {describeVoice(lab.voices[fish])} (change it in Voices). Hearing: {hearingModel || 'not set up'}. Replies:{' '}
          {answersDirectly(fish)
            ? `said directly by the voice (${status?.voice.openai?.model ?? 'OpenAI'})`
            : replyModel || 'not set up'}
          .
        </p>
      </section>

      <HandsFreePanel
        lab={lab}
        ready={conversationReady}
        greet={greet}
        turn={(utterance, context) => runTurn({ kind: 'voice', samples: utterance.samples, seconds: utterance.seconds }, utterance.endedAt, context)}
        onRunning={setHandsFree}
      />

      <section className="panel">
        <h2>Talk</h2>
        <button
          type="button"
          className={`ft-talk ${phase === 'recording' ? 'ft-talk-live' : ''}`}
          disabled={!conversationReady || !microphoneSupported() || handsFree}
          onPointerDown={(event) => {
            try {
              // Keeps the release coming here even if the finger slides off the button.
              event.currentTarget.setPointerCapture(event.pointerId)
            } catch {
              // Some pointers cannot be captured; the button still works without it.
            }
            void beginTalk()
          }}
          onPointerUp={() => void endTalk()}
          onPointerCancel={() => void endTalk()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {phase === 'recording' ? 'Listening… let go when you finish' : `Hold to talk to ${fishNames[fish]}`}
        </button>
        {!microphoneSupported() && <p className="ft-error">This browser cannot record. Use the typed box below.</p>}
        {handsFree && <p className="ft-muted">Hands-free is running, so the Talk button is off. Typing still works.</p>}
        <p className="ft-readout" aria-live="polite">
          {phaseLabels[phase]}
        </p>
        {notice && <p className="ft-note">{notice}</p>}
        {speakerNote && phase !== 'idle' && <p className="ft-muted">{speakerNote}</p>}

        <form
          className="ft-row"
          onSubmit={(event) => {
            event.preventDefault()
            sendTyped()
          }}
        >
          <input
            className="ft-typed"
            type="text"
            placeholder="Or type what to say (isolates microphone problems)"
            maxLength={status?.limits.messageChars ?? 600}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
          <button type="submit" className="secondary-action" disabled={!typed.trim() || busy || !conversationReady}>
            Send
          </button>
        </form>

        <div className="ft-row">
          <button type="button" className="secondary-action" onClick={() => player.stop()} disabled={!lab.speaking}>
            Stop speaking
          </button>
          <button
            type="button"
            className="secondary-action"
            onClick={() => {
              halt()
              setFish(nextFish(fish))
            }}
          >
            Next character
          </button>
          <button type="button" className="danger-action" onClick={endConversation}>
            End conversation
          </button>
        </div>

        {last && (
          <dl className="ft-facts">
            <dt>Releasing Talk to the first word</dt>
            <dd className="ft-strong">{seconds(last.totalMs)}</dd>
            <dt>Transcription</dt>
            <dd>{last.input === 'typed' ? 'typed, none needed' : seconds(last.transcribeMs)}</dd>
            {last.replyMs === null ? (
              <>
                <dt>Reply and voice together</dt>
                <dd>
                  {seconds(last.voiceMs)} ({last.voice})
                </dd>
              </>
            ) : (
              <>
                <dt>Reply</dt>
                <dd>{seconds(last.replyMs)}</dd>
                <dt>Voice</dt>
                <dd>
                  {seconds(last.voiceMs)} ({last.voice})
                </dd>
              </>
            )}
          </dl>
        )}
      </section>

      <section className="panel">
        <h2>This conversation</h2>
        <p className="ft-muted">Kept only while the lab is open. Nothing said here is saved.</p>
        {lines.length === 0 && <p className="ft-muted">Nothing said yet.</p>}
        <ol className="ft-transcript">
          {lines.map((line) => (
            <li key={line.id}>
              {line.input !== 'greeting' && (
                <p>
                  <strong>{line.speaker ?? 'Someone'}</strong> (
                  {line.input === 'voice' ? (line.handsFree ? 'hands-free, the tablet heard' : 'the tablet heard') : 'typed'}): {line.heard}
                </p>
              )}
              {line.input === 'greeting' && (
                <p className="ft-muted">{line.speaker} lingered at the tank, so Benny said hello.</p>
              )}
              <p>
                <strong>{fishNames[line.fish]}</strong>: {line.reply}
              </p>
              <p className="ft-muted">
                {line.input !== 'greeting' && `First word after ${seconds(line.totalMs)}.`}{' '}
                {line.input === 'voice' && (
                  <label className="ft-inline-check">
                    <input type="checkbox" checked={line.misheard} onChange={() => flagMisheard(line)} />
                    The tablet heard this wrong
                  </label>
                )}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel">
        <h2>Memory</h2>
        <p className="ft-muted">
          Each character keeps a separate memory for each person. Try it: one adult tells Benny a made-up fact (a pretend boat
          called Pickle). Switch the speaker and ask Benny what their boat is called; he should say he doesn't know. Switch back
          and check he remembers. Hands-free is different: the characters take turns, so they share one short thread per person.
        </p>
        <ul className="ft-list">
          {fishIds.flatMap((id) =>
            people
              .filter((name) => exchangeCount(memory, name, id) > 0)
              .map((name) => (
                <li key={`${id}-${name}`}>
                  {fishNames[id]} and {name}: {exchangeCount(memory, name, id)} exchange
                  {exchangeCount(memory, name, id) === 1 ? '' : 's'} remembered
                </li>
              )),
          )}
          {[...people, everyone]
            .filter((name) => tankExchangeCount(memory, name) > 0)
            .map((name) => (
              <li key={`tank-${name}`}>
                The whole tank and {name === everyone ? 'a group' : name}, hands-free: {tankExchangeCount(memory, name)} exchange
                {tankExchangeCount(memory, name) === 1 ? '' : 's'} in the thread
              </li>
            ))}
          {Object.keys(memory).length === 0 && <li>Nothing remembered yet.</li>}
        </ul>
        <div className="ft-row">
          <button type="button" className="secondary-action" onClick={() => setMemory((current) => forget(current, preview.speaker, fish))} disabled={!preview.speaker}>
            Clear what {fishNames[fish]} remembers about {preview.speaker ?? 'this person'}
          </button>
          <button type="button" className="secondary-action" onClick={() => setMemory({})}>
            Clear all memory
          </button>
        </div>
        {fishIds.map((id) => (
          <div key={id} className="ft-scale" role="group" aria-label={`${fishNames[id]} memory test`}>
            <span>{fishNames[id]} memory test</span>
            {(
              [
                ['Passed', 'pass'],
                ['Mixed people up', 'mixup'],
                ['Not run', null],
              ] as const
            ).map(([label, value]) => (
              <button
                key={label}
                type="button"
                aria-pressed={lab.log.memoryTest[id] === value}
                className={lab.log.memoryTest[id] === value ? 'ft-chosen' : ''}
                onClick={() => updateLog((log) => ({ ...log, memoryTest: { ...log.memoryTest, [id]: value } }))}
              >
                {label}
              </button>
            ))}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>How was it?</h2>
        {listeners.map((name) => {
          const rating = lab.log.chat[name] ?? { distinct: null, again: null }
          const set = (change: Partial<typeof rating>) =>
            updateLog((log) => ({ ...log, chat: { ...log.chat, [name]: { ...(log.chat[name] ?? { distinct: null, again: null }), ...change } } }))
          return (
            <div key={name} className="ft-rating-person">
              <h3>{name}</h3>
              <div className="ft-scale" role="group" aria-label={`${name}: do the fish sound like different characters`}>
                <span>two different characters?</span>
                <button type="button" aria-pressed={rating.distinct === true} className={rating.distinct === true ? 'ft-chosen' : ''} onClick={() => set({ distinct: true })}>
                  Yes
                </button>
                <button type="button" aria-pressed={rating.distinct === false} className={rating.distinct === false ? 'ft-chosen' : ''} onClick={() => set({ distinct: false })}>
                  No
                </button>
              </div>
              <div className="ft-scale" role="group" aria-label={`${name}: would do it again`}>
                <span>would do it again?</span>
                {[1, 2, 3, 4, 5].map((score) => (
                  <button key={score} type="button" aria-pressed={rating.again === score} className={rating.again === score ? 'ft-chosen' : ''} onClick={() => set({ again: score })}>
                    {score}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
