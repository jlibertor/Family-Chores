// The talking tank: the tank itself recognising enrolled people and talking
// with them, on a tablet a parent has switched on. Mounted beside the tank
// (never inside the lab) and loaded only on such a tablet, since it brings the
// face library with it.
//
// It is the lab's hands-free mode with the lab taken away: the same camera
// loop and the same voices, but running all day inside the hours the Worker
// allows, asking the Worker through this tablet's key, and showing only a
// small mark and the words being said.
//
// The fish never speak first (tankTalk.ts, `tankSpeaksFirst`). When someone
// is recognised and the microphone is open for them, one of the characters
// swims up to the glass and waits (aquarium/tankStage.ts); speak to it and it
// answers; say nothing and it says nothing. A character at the glass means
// "I am listening": when the tank cannot listen, none comes, and the mark
// says why.
// (docs/handoff/open/talking_fish_test_plan.md, "The talking tank")

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { householdClock, movingTalkers, nextHungryTalker, presentTalkers, type TalkerId } from '../aquarium/hungryLines.ts'
import { helloCaption, helloCue } from '../aquarium/tankHellos.ts'
import { isJustACall, smallTalkCue, smallTalkKind, smallTalkLine } from '../aquarium/tankSmallTalk.ts'
import { playTankCue, stopLazyCue, takeTankCue } from '../aquarium/tankSounds.ts'
import { stageRestMs, tankStage } from '../aquarium/tankStage.ts'
import { rememberInTank, rememberedByTank, type Memory } from './conversation.ts'
import { fishNames, sanitizeVoiceSettings, type FishId, type VoiceSettings } from './fishVoices.ts'
import { askedForAbsent, everyone, greetingFor, pickAttendant, whoAnswersAtTank } from './handsFree.ts'
import { HandsFreeController, idleView, type HandsFreeView, type TurnContext, type TurnOutcome } from './handsFreeController'
import type { HeardUtterance } from './handsFreeMic'
import { LabError } from './labApi'
import { readStored, storageKeys } from './labShared'
import { buildParticipants, isChildName, parseExtraPeople } from './participants.ts'
import { spokenWords } from './selfTest.ts'
import { createTankApi } from './tankApi'
import TankMarkIcon from './TankMarkIcon'
import {
  addKidLogEntry,
  attendantOnReturn,
  kidLogLabel,
  parseKidLog,
  tankAttendHoldMs,
  tankGuestHoldMs,
  tankGuestLook,
  tankGuestVisits,
  tankKidLogKey,
  tankLeaveMs,
  tankMark,
  tankMicWaitMs,
  tankMode,
  tankModeWatches,
  tankNoteMs,
  tankNotes,
  tankPauseMs,
  tankRecordedSmallTalk,
  tankSmallTalkMaxMs,
  tankSpeaksFirst,
  type TankDevice,
  type TankStatus,
} from './tankTalk.ts'
import { useRecognition } from './useRecognition'
import { VoicePlayer } from './voicePlayer'
import { encodeWav, speechSampleRate } from './wav.ts'
import './tankTalk.css'

type TankMember = { id: number; display_name: string; member_type: string; active: number }

/** How often the tank asks the Worker whether it may still talk. */
const statusEveryMs = 60_000
/** How long a recorded hello holds the floor: the longest of them is about six seconds. */
const helloHoldMs = 6_500

const loadNames = (): Record<string, string> => {
  const saved = readStored(storageKeys.names)
  if (!saved || typeof saved !== 'object') return {}
  return Object.fromEntries(Object.entries(saved as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
}

/** The voices saved on this tablet, each put on its OpenAI voice: that is the only kind the tank can ask for. */
function loadTankVoices(): VoiceSettings {
  const saved = sanitizeVoiceSettings(readStored(storageKeys.voices))
  return Object.fromEntries(Object.entries(saved).map(([fish, settings]) => [fish, { ...settings, engine: 'openai' }])) as VoiceSettings
}

export default function TalkingTank({
  apiBaseUrl,
  device,
  members,
  speciesIds,
  turtlePhase,
}: {
  apiBaseUrl: string
  device: TankDevice
  members: readonly TankMember[]
  /** Which creatures are in the tank, so only a character that is there says hello. */
  speciesIds: readonly string[]
  turtlePhase: string | null
}) {
  const api = useMemo(() => createTankApi(apiBaseUrl, device.key), [apiBaseUrl, device.key])
  const [status, setStatus] = useState<TankStatus | null>(null)
  const [revoked, setRevoked] = useState(false)
  const [unreachable, setUnreachable] = useState(false)
  const [pausedUntil, setPausedUntil] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [view, setView] = useState<HandsFreeView>(idleView)
  const [caption, setCaption] = useState('')
  const [needsTap, setNeedsTap] = useState(false)
  const [problem, setProblem] = useState('')
  const [note, setNote] = useState('')
  const [micWaiting, setMicWaiting] = useState(false)
  const [speaking, setSpeaking] = useState(false)

  const noLog = useCallback(() => {}, [])
  const { recognition, videoRef, canvasRef } = useRecognition(noLog)
  const { onFrame, setSlowWhenIdle, start: startCamera, stop: stopCamera, error: cameraError, learnSample } = recognition

  const [player] = useState(() => new VoicePlayer(api, setSpeaking, () => {}))
  const [voices] = useState(loadTankVoices)
  const participants = useMemo(() => buildParticipants(members, loadNames(), parseExtraPeople(readStored(storageKeys.extraPeople))), [members])

  const memoryRef = useRef<Memory>({})
  const lastSpokeRef = useRef<FishId | null>(null)
  const lastHelloRef = useRef<TalkerId | null>(null)
  const greetingCountRef = useRef(0)
  const captionTimerRef = useRef(0)
  const noteTimerRef = useRef(0)
  const lookedAwayRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  /** The character up at the glass, being talked to. */
  const attendantRef = useRef<FishId | null>(null)
  const lastAttendantRef = useRef<FishId | null>(null)
  /** When the person the last character was up for went (`Date.now()`). */
  const leftAtRef = useRef(Number.NEGATIVE_INFINITY)
  const speciesRef = useRef(speciesIds)
  const turtlePhaseRef = useRef(turtlePhase)
  useEffect(() => {
    speciesRef.current = speciesIds
    turtlePhaseRef.current = turtlePhase
  }, [speciesIds, turtlePhase])

  /**
   * A character comes up to the glass and waits, saying nothing; or the one
   * already there stays a while longer. Which one is random, from those that
   * live in this tank and can swim or walk there; except that someone who
   * has only just gone gets the one they were talking to back.
   */
  const attend = useCallback((holdMs: number) => {
    const there = tankStage.current()
    const mine = attendantRef.current
    if (mine && there?.talker === mine) {
      tankStage.hold(holdMs)
      return
    }
    // Somebody is in the middle of saying something (a hungry line): let them finish.
    if (there && Date.now() < there.speakingUntil) return
    const movers = movingTalkers(speciesRef.current)
    const who = attendantOnReturn(lastAttendantRef.current, leftAtRef.current, Date.now(), movers) ?? pickAttendant(movers, lastAttendantRef.current, Math.random())
    if (!who) return
    attendantRef.current = who
    lastAttendantRef.current = who
    tankStage.take(who, { speakMs: 0, holdMs })
  }, [])

  const say = useCallback((text: string, holdMs = 6_000) => {
    setCaption(text)
    window.clearTimeout(captionTimerRef.current)
    captionTimerRef.current = window.setTimeout(() => setCaption(''), holdMs)
  }, [])

  /** A few words on the mark about something said to the tank that went nowhere, so it is not just silence. */
  const flash = useCallback((text: string) => {
    setNote(text)
    window.clearTimeout(noteTimerRef.current)
    noteTimerRef.current = window.setTimeout(() => setNote(''), tankNoteMs)
  }, [])

  /**
   * Whether the browser will let this page make sound. A page nobody has
   * touched may not be allowed to, and then asking never answers: so this
   * gives up waiting, and takes no answer as "no".
   */
  const probeSound = useCallback(() => {
    let settled = false
    const settle = (blocked: boolean) => {
      if (settled) return
      settled = true
      setNeedsTap(blocked)
    }
    window.setTimeout(() => settle(true), 1_500)
    void player
      .audio()
      .then((audio) => settle(audio.state !== 'running'))
      .catch(() => settle(true))
  }, [player])

  const refresh = useCallback(async () => {
    try {
      const answer = await api.status()
      setStatus(answer)
      setRevoked(false)
      setUnreachable(false)
    } catch (error) {
      if (error instanceof LabError && error.status === 401) setRevoked(true)
      else setUnreachable(true)
    }
  }, [api])

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0)
    const poll = window.setInterval(() => {
      setNow(Date.now())
      void refresh()
    }, statusEveryMs)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(poll)
    }
  }, [refresh])

  const mode = tankMode({ status, revoked, unreachable, pausedUntil, now })
  const watching = tankModeWatches(mode)
  const mayListen = mode === 'live'

  /** A call the Worker turned down because the tank closed in the meantime: ask again how things stand. */
  const closedMeanwhile = useCallback(
    (error: unknown) => {
      if (error instanceof LabError && (error.status === 401 || error.status === 403 || error.status === 429 || error.status === 503)) void refresh()
    },
    [refresh],
  )

  /**
   * Benny's hello to someone enrolled, by name. Only where the fish speak
   * first (`tankSpeaksFirst`), which they do not: the hands-free engine is
   * told not to greet. A paid call the first time each line is said.
   */
  const greet = useCallback(
    async (name: string) => {
      if (!tankSpeaksFirst) return
      const abort = new AbortController()
      abortRef.current = abort
      const text = greetingFor(name, new Date().getHours(), greetingCountRef.current)
      greetingCountRef.current += 1
      lastSpokeRef.current = 'benny'
      attendantRef.current = 'benny'
      tankStage.take('benny')
      say(`${fishNames.benny}: “${text}”`)
      try {
        await player.speak(text, voices.benny, { signal: abort.signal, stream: true })
      } catch (error) {
        closedMeanwhile(error)
      } finally {
        tankStage.rest()
      }
    },
    [closedMeanwhile, player, say, voices],
  )

  /**
   * Someone the camera cannot name has stopped at the tank. A character comes
   * up to look at them and says nothing; nothing is listened to and nothing is
   * sent. (Where the fish speak first, it is a recorded hello instead.)
   */
  const hello = useCallback(async () => {
    if (!tankSpeaksFirst) {
      attend(tankGuestHoldMs)
      return
    }
    const talker = nextHungryTalker(presentTalkers({ speciesIds, turtlePhase }), lastHelloRef.current, Math.random())
    if (!talker) return
    lastHelloRef.current = talker
    const take = playTankCue(helloCue(talker))
    const words = take === null ? null : helloCaption(talker, take)
    if (words) say(words)
    if (take !== null) tankStage.take(talker, { speakMs: helloHoldMs - 1_500, holdMs: 2_500 })
    await new Promise((resolve) => window.setTimeout(resolve, helloHoldMs))
  }, [attend, say, speciesIds, turtlePhase])

  /** One sentence heard from someone enrolled: to words, to whoever's turn it is, and out loud. */
  const turn = useCallback(
    async (utterance: HeardUtterance, context: TurnContext): Promise<TurnOutcome> => {
      const abort = new AbortController()
      abortRef.current = abort
      let answering: FishId | null = null
      /** Once the sentence is known: how to put it in the record, and who was to answer it. */
      let said: { record: (outcome: 'failed', by: FishId | null) => void; fish: FishId | null } | null = null
      try {
        const heard = (await api.transcribe(encodeWav(utterance.samples, speechSampleRate), abort.signal)).text
        // Somebody called by name who is not in the tank just now cannot come:
        // whoever is at the glass says so, in a live answer.
        const here = presentTalkers({ speciesIds: speciesRef.current, turtlePhase: turtlePhaseRef.current })
        const askedFor = askedForAbsent(heard, here)
        // A name and nothing else ("Pufferfish!") is a call to come over, answered like a hello.
        const small = !tankRecordedSmallTalk || askedFor ? null : (smallTalkKind(heard) ?? (isJustACall(heard) ? 'hi' : null))
        // A cough or a clatter can reach here. Fewer than two words is not a
        // question, unless it is plainly a hello or somebody's name. (Not a
        // lone "bye" or "thanks": those are what hearing tends to make of a noise.)
        // What was said and how it ended goes into the record a parent reads back (Parent setup, behind the PIN).
        const record = (outcome: 'answered' | 'recorded' | 'no_words' | 'failed', by: FishId | null, reply = '') =>
          api.log({
            present: context.present,
            strangers: context.strangers,
            child: context.present.some((name) => isChildName(participants, name)),
            ...(by ? { fish: by } : {}),
            heard,
            reply,
            outcome,
          })
        if (!heard || (spokenWords(heard).length < 2 && small !== 'hi' && !askedFor)) {
          flash(tankNotes.noWords)
          // A word that was thrown away is worth seeing afterwards: it may have been a child's whole question.
          if (heard) record('no_words', null)
          return 'no_words'
        }
        said = { record, fish: null }

        // The one at the glass answers, unless another is asked for by name;
        // that one then comes to the middle and is the one being talked to.
        const fish = whoAnswersAtTank(heard, attendantRef.current, lastSpokeRef.current, here)
        answering = fish
        said.fish = fish
        attendantRef.current = fish
        lastAttendantRef.current = fish
        tankStage.take(fish, { speakMs: 0, holdMs: 20_000 })
        const settings = voices[fish]
        // In company nobody is presumed to have spoken, and nothing personal is used or kept. The character is
        // told who is at the glass, so it can talk to them together and by name.
        const thread = context.company ? everyone : context.speaker
        const history = thread ? rememberedByTank(memoryRef.current, thread) : []
        // Any child at the glass may be the one talking, so the character speaks as to a child, and the talk is kept.
        const kids = kidLogLabel(context.present, (name) => isChildName(participants, name), context.strangers)
        const child = kids !== ''

        /** What was said and answered goes into the short thread the characters share, and for a child into the day's log. */
        const keep = (reply: string) => {
          lastSpokeRef.current = fish
          if (thread) memoryRef.current = rememberInTank(memoryRef.current, thread, fish, { heard, reply }, thread === everyone ? 6 : undefined)
          // The day's talk with a child is kept on this tablet, for a parent to read behind the PIN.
          if (child) {
            try {
              const day = householdClock(Date.now()).day
              const log = addKidLogEntry(parseKidLog(window.localStorage.getItem(tankKidLogKey), day), day, {
                at: Date.now(),
                child: kids,
                heard,
                fish: fishNames[fish],
                reply,
              })
              window.localStorage.setItem(tankKidLogKey, JSON.stringify(log))
            } catch {
              // No storage here: the talk goes unrecorded, and still happens.
            }
          }
        }

        // Small talk ("hi", "how are you", "bye") is answered with one of the
        // character's own recorded lines. No reply is asked of the AI. The
        // line is played by the voice player, the same way a live answer is:
        // that is the sound this tablet is known to make, and it says whether
        // the line really began. If it did not (the file would not come, or
        // would not play), the live voice answers instead: never "Talking"
        // with nothing to hear.
        if (small) {
          const { take, source } = takeTankCue(smallTalkCue(fish, small))
          const line = smallTalkLine(fish, small, take)
          if (line) {
            let begun = false
            try {
              await player.playRecording(source, settings.openai.volume, {
                signal: abort.signal,
                onStart: () => {
                  begun = true
                  tankStage.take(fish)
                  say(`${fishNames[fish]}: “${line}”`, tankSmallTalkMaxMs)
                },
              })
            } catch {
              // Falls through to the live voice below.
            }
            if (abort.signal.aborted) return 'failed'
            if (begun) {
              say(`${fishNames[fish]}: “${line}”`, 3_000)
              keep(line)
              record('recorded', fish, line)
              return 'answered'
            }
          }
        }

        let started = false
        const outcome = await player.answer(
          (signal) =>
            api.replySpoken(
              {
                fish,
                speaker: context.speaker,
                text: heard,
                history,
                bystanders: context.company,
                ...(context.company ? { present: context.present, strangers: context.strangers } : {}),
                ...(askedFor ? { askedFor } : {}),
                child,
                spoken: { voice: settings.openai.voice, style: settings.openai.style },
              },
              signal,
            ),
          settings,
          {
            signal: abort.signal,
            onStart: () => {
              started = true
              // The voice has begun: it wobbles as it talks, until `rest` below.
              tankStage.take(fish)
            },
            onText: (soFar) => say(`${fishNames[fish]}: “${soFar}”`, 12_000),
          },
        )
        const reply = outcome.spoken ?? ''
        lastSpokeRef.current = fish
        if (reply) {
          say(`${fishNames[fish]}: “${reply}”`, 4_000)
          keep(reply)
        }
        if (!started) flash(tankNotes.failed)
        record(started ? 'answered' : 'failed', fish, reply)
        return started ? 'answered' : 'failed'
      } catch (error) {
        closedMeanwhile(error)
        if (!abort.signal.aborted) flash(tankNotes.failed)
        // Heard, and then the answer fell over: still something that was asked.
        said?.record('failed', said.fish)
        return 'failed'
      } finally {
        // Said, or not: it stops talking and stays to listen. Whether it then
        // stays on is up to whoever is still standing there.
        if (answering && tankStage.current()?.talker === answering) tankStage.rest(stageRestMs)
      }
    },
    [api, closedMeanwhile, flash, participants, player, say, voices],
  )

  // The controller outlives renders, so it reaches the current callbacks through this.
  const latest = useRef({ greet, hello, turn, mayListen })
  useEffect(() => {
    latest.current = { greet, hello, turn, mayListen }
  })

  const [controller] = useState(() => {
    const engine = new HandsFreeController(
      () => ({
        audio: () => player.audio(),
        greet: (name) => latest.current.greet(name),
        turn: (utterance, context) => latest.current.turn(utterance, context),
        // Left out, nobody the camera cannot name is ever noticed.
        hello: tankSpeaksFirst || tankGuestVisits ? () => latest.current.hello() : undefined,
        mayListen: () => latest.current.mayListen,
        // The tank goes on learning the faces it is sure of, in whatever light it finds them (faceLearning.ts).
        learn: learnSample,
        onView: setView,
        // An open microphone means sound has started, whatever an earlier look said.
        onMic: (open) => {
          if (open) setNeedsTap(false)
        },
        onStopped: () => {},
      }),
      { maxMs: null, guests: tankSpeaksFirst ? undefined : tankGuestLook, releaseMicToSpeak: true },
    )
    engine.setGreeting(tankSpeaksFirst)
    return engine
  })

  useEffect(() => onFrame((report) => controller.frame(report)), [onFrame, controller])

  // Someone enrolled is at the tank and the microphone is open for them: a
  // character comes up and stays for as long as they do. It says nothing;
  // what they say to it, it answers. No character without the microphone: it
  // would be a fish that ignores whatever is said to it.
  // (While it is answering the microphone is let go; it is still theirs.)
  const personHere = watching && view.person !== null && (view.micOpen || view.busy)
  useEffect(() => {
    if (!personHere || tankSpeaksFirst) return undefined
    attend(tankAttendHoldMs)
    const keep = window.setInterval(() => attend(tankAttendHoldMs), 1_000)
    return () => {
      window.clearInterval(keep)
      // They have gone: it drifts off, unless it is in the middle of a sentence.
      const there = tankStage.current()
      if (there && there.talker === attendantRef.current && Date.now() >= there.speakingUntil) tankStage.rest(tankLeaveMs)
      if (attendantRef.current) leftAtRef.current = Date.now()
      attendantRef.current = null
    }
  }, [attend, personHere])

  // The camera runs only while the tank may greet or listen. Outside the hours, paused or switched off, it is let go.
  useEffect(() => {
    if (!watching) return undefined
    let live = true
    void (async () => {
      const on = await startCamera()
      if (!live) return
      if (!on) {
        setProblem('Talking: the camera did not start')
        return
      }
      setProblem('')
      setSlowWhenIdle(true)
      controller.start()
      // Asked once the camera is on: a browser may let a page that is recording start sound untouched.
      probeSound()
    })()
    return () => {
      live = false
      controller.stop()
      abortRef.current?.abort()
      player.stop()
      stopLazyCue()
      tankStage.leave()
      attendantRef.current = null
      // After this frame's work: the camera may be mid-analysis.
      window.setTimeout(() => stopCamera(), 0)
    }
  }, [watching, controller, player, probeSound, setSlowWhenIdle, startCamera, stopCamera])

  // Browsers may let sound start by itself only after the page has been
  // touched once. A touch is tried at once: sound, and then the microphone.
  useEffect(() => {
    const unlock = () => {
      player.prime()
      probeSound()
      controller.retryMicNow()
    }
    window.addEventListener('pointerdown', unlock)
    return () => window.removeEventListener('pointerdown', unlock)
  }, [controller, player, probeSound])

  // The microphone has been asked for and has not answered: the browser is
  // most likely showing its question. Said on the mark after a few seconds.
  const micOpening = watching && view.micOpening
  useEffect(() => {
    if (!micOpening) return undefined
    const slow = window.setTimeout(() => setMicWaiting(true), tankMicWaitMs)
    return () => {
      window.clearTimeout(slow)
      setMicWaiting(false)
    }
  }, [micOpening])

  // Speech that was dropped because nobody enrolled was facing the tank: said so, once each time.
  const lookedAway = view.counts.lookedAway
  useEffect(() => {
    if (lookedAway > lookedAwayRef.current) flash(tankNotes.lookedAway)
    lookedAwayRef.current = lookedAway
  }, [flash, lookedAway])

  useEffect(
    () => () => {
      window.clearTimeout(captionTimerRef.current)
      window.clearTimeout(noteTimerRef.current)
      player.dispose()
    },
    [player],
  )

  const mark = tankMark(mode, status, {
    person: view.person,
    micOpen: view.micOpen,
    hearing: view.hearing,
    busy: view.busy,
    // Sound that has not started is a problem only until the microphone proves otherwise.
    needsTap: watching && !view.micOpen && (needsTap || view.micProblem === 'audio'),
    problem: watching
      ? problem || (cameraError ? 'Talking: the camera is blocked' : '') || (view.micProblem === 'refused' ? 'Talking: the microphone is blocked on this tablet' : '')
      : '',
    guest: watching && view.guest,
    micWaiting: watching && micWaiting,
    note: watching ? note : '',
    speaking,
    away: !view.facing,
    others: view.others,
    othersAway: view.othersAway,
    strangers: view.strangers,
  })
  const canPause = mode === 'live' || mode === 'recorded' || mode === 'paused'

  return (
    <div className="tank-talk" data-mode={mode}>
      <button
        type="button"
        className={`tank-talk-mark${mark.alert ? ' tank-talk-alert' : ''}`}
        data-spelled={mark.spelled}
        title={mark.text}
        disabled={!canPause}
        aria-label={mode === 'paused' ? 'The fish are paused. Wake them.' : `${mark.text}. Tap to pause the talking for an hour.`}
        onClick={() => {
          setNow(Date.now())
          setPausedUntil(mode === 'paused' ? 0 : Date.now() + tankPauseMs)
        }}
      >
        <span className="tank-talk-dot" data-on={watching ? (view.micOpen ? 'mic' : 'camera') : 'off'} aria-hidden="true" />
        {mark.letter && (
          <span className="tank-talk-letter" data-faint={mark.faint} aria-hidden="true">
            {mark.letter}
          </span>
        )}
        {mark.others.map((other, index) => (
          <span key={index} className="tank-talk-letter tank-talk-other" data-faint={other.faint} aria-hidden="true">
            {other.letter}
          </span>
        ))}
        <TankMarkIcon icon={mark.icon} />
        {mark.spelled && <span>{mark.text}</span>}
      </button>
      {caption && (
        <p className="tank-talk-caption" aria-live="polite">
          {caption}
        </p>
      )}
      <video ref={videoRef} className="tank-talk-eye" muted playsInline />
      <canvas ref={canvasRef} className="tank-talk-eye" />
    </div>
  )
}
