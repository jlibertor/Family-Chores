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
// is recognised one of the characters swims up to the glass and waits
// (aquarium/tankStage.ts); speak to it and it answers; say nothing and it
// says nothing.
// (docs/handoff/open/talking_fish_test_plan.md, "The talking tank")

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { householdClock, movingTalkers, nextHungryTalker, presentTalkers, type TalkerId } from '../aquarium/hungryLines.ts'
import { helloCaption, helloCue } from '../aquarium/tankHellos.ts'
import { smallTalkCue, smallTalkKind, smallTalkLine } from '../aquarium/tankSmallTalk.ts'
import { lazyCueFinished, playTankCue, stopLazyCue } from '../aquarium/tankSounds.ts'
import { stageRestMs, tankStage } from '../aquarium/tankStage.ts'
import { rememberInTank, rememberedByTank, type Memory } from './conversation.ts'
import { fishNames, sanitizeVoiceSettings, type FishId, type VoiceSettings } from './fishVoices.ts'
import { everyone, greetingFor, pickAttendant, whoAnswersAtTank } from './handsFree.ts'
import { HandsFreeController, idleView, type HandsFreeView, type TurnOutcome } from './handsFreeController'
import type { HeardUtterance } from './handsFreeMic'
import { LabError } from './labApi'
import { readStored, storageKeys } from './labShared'
import { buildParticipants, isChildName, parseExtraPeople } from './participants.ts'
import { spokenWords } from './selfTest.ts'
import { createTankApi } from './tankApi'
import {
  addKidLogEntry,
  parseKidLog,
  tankAttendHoldMs,
  tankGuestHoldMs,
  tankGuestLook,
  tankKidLogKey,
  tankLeaveMs,
  tankMarkText,
  tankMode,
  tankModeWatches,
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

  const noLog = useCallback(() => {}, [])
  const { recognition, videoRef, canvasRef } = useRecognition(noLog)
  const { onFrame, setSlowWhenIdle, start: startCamera, stop: stopCamera, error: cameraError } = recognition

  const [player] = useState(() => new VoicePlayer(api, () => {}, () => {}))
  const [voices] = useState(loadTankVoices)
  const participants = useMemo(() => buildParticipants(members, loadNames(), parseExtraPeople(readStored(storageKeys.extraPeople))), [members])

  const memoryRef = useRef<Memory>({})
  const lastSpokeRef = useRef<FishId | null>(null)
  const lastHelloRef = useRef<TalkerId | null>(null)
  const greetingCountRef = useRef(0)
  const captionTimerRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  /** The character up at the glass, being talked to. */
  const attendantRef = useRef<FishId | null>(null)
  const lastAttendantRef = useRef<FishId | null>(null)
  const speciesRef = useRef(speciesIds)
  useEffect(() => {
    speciesRef.current = speciesIds
  }, [speciesIds])

  /**
   * A character comes up to the glass and waits, saying nothing; or the one
   * already there stays a while longer. Which one is random, from those that
   * live in this tank and can swim or walk there.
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
    const who = pickAttendant(movingTalkers(speciesRef.current), lastAttendantRef.current, Math.random())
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
    async (utterance: HeardUtterance, context: { speaker: string | null; company: boolean }): Promise<TurnOutcome> => {
      const abort = new AbortController()
      abortRef.current = abort
      let answering: FishId | null = null
      try {
        const heard = (await api.transcribe(encodeWav(utterance.samples, speechSampleRate), abort.signal)).text
        const small = tankRecordedSmallTalk ? smallTalkKind(heard) : null
        // A cough or a clatter can reach here. Fewer than two words is not a
        // question, unless it is plainly a hello. (Not a lone "bye" or
        // "thanks": those are what hearing tends to make of a noise.)
        if (!heard || (spokenWords(heard).length < 2 && small !== 'hi')) return 'no_words'

        // The one at the glass answers, unless another is asked for by name;
        // that one then comes to the middle and is the one being talked to.
        const fish = whoAnswersAtTank(heard, attendantRef.current, lastSpokeRef.current)
        answering = fish
        attendantRef.current = fish
        lastAttendantRef.current = fish
        tankStage.take(fish, { speakMs: 0, holdMs: 20_000 })
        const settings = voices[fish]
        // In company nobody is presumed to have spoken, and nothing personal is used or kept.
        const thread = context.company ? everyone : context.speaker
        const history = thread ? rememberedByTank(memoryRef.current, thread) : []
        const child = isChildName(participants, context.speaker)

        /** What was said and answered goes into the short thread the characters share, and for a child into the day's log. */
        const keep = (reply: string) => {
          lastSpokeRef.current = fish
          if (thread) memoryRef.current = rememberInTank(memoryRef.current, thread, fish, { heard, reply }, thread === everyone ? 6 : undefined)
          // The day's talk with a child is kept on this tablet, for a parent to read behind the PIN.
          if (child && context.speaker) {
            try {
              const day = householdClock(Date.now()).day
              const log = addKidLogEntry(parseKidLog(window.localStorage.getItem(tankKidLogKey), day), day, {
                at: Date.now(),
                child: context.speaker,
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
        // character's own recorded lines. No reply is asked of the AI.
        if (small) {
          const take = playTankCue(smallTalkCue(fish, small))
          const line = take === null ? null : smallTalkLine(fish, small, take)
          if (line) {
            tankStage.take(fish)
            say(`${fishNames[fish]}: “${line}”`, tankSmallTalkMaxMs)
            await lazyCueFinished(tankSmallTalkMaxMs)
            if (abort.signal.aborted) return 'failed'
            say(`${fishNames[fish]}: “${line}”`, 3_000)
            keep(line)
            return 'answered'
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
        return started ? 'answered' : 'failed'
      } catch (error) {
        closedMeanwhile(error)
        return 'failed'
      } finally {
        // Said, or not: it stops talking and stays to listen. Whether it then
        // stays on is up to whoever is still standing there.
        if (answering && tankStage.current()?.talker === answering) tankStage.rest(stageRestMs)
      }
    },
    [api, closedMeanwhile, participants, player, say, voices],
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
        hello: () => latest.current.hello(),
        mayListen: () => latest.current.mayListen,
        onView: setView,
        onMic: () => {},
        onStopped: () => {},
      }),
      tankSpeaksFirst ? { maxMs: null } : { maxMs: null, guests: tankGuestLook },
    )
    engine.setGreeting(tankSpeaksFirst)
    return engine
  })

  useEffect(() => onFrame((report) => controller.frame(report)), [onFrame, controller])

  // Someone enrolled is at the tank: a character comes up and stays for as
  // long as they do. It says nothing; what they say to it, it answers.
  const personHere = watching && view.person !== null
  useEffect(() => {
    if (!personHere || tankSpeaksFirst) return undefined
    attend(tankAttendHoldMs)
    const keep = window.setInterval(() => attend(tankAttendHoldMs), 1_000)
    return () => {
      window.clearInterval(keep)
      // They have gone: it drifts off, unless it is in the middle of a sentence.
      const there = tankStage.current()
      if (there && there.talker === attendantRef.current && Date.now() >= there.speakingUntil) tankStage.rest(tankLeaveMs)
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
  }, [watching, controller, player, setSlowWhenIdle, startCamera, stopCamera])

  // Browsers let sound start by itself only after the page has been touched once.
  useEffect(() => {
    const unlock = () => {
      player.prime()
      void player
        .audio()
        .then((audio) => setNeedsTap(audio.state !== 'running'))
        .catch(() => setNeedsTap(true))
    }
    const check = window.setTimeout(() => {
      void player
        .audio()
        .then((audio) => setNeedsTap(audio.state !== 'running'))
        .catch(() => setNeedsTap(true))
    }, 1_500)
    window.addEventListener('pointerdown', unlock)
    return () => {
      window.clearTimeout(check)
      window.removeEventListener('pointerdown', unlock)
    }
  }, [player])

  useEffect(
    () => () => {
      window.clearTimeout(captionTimerRef.current)
      player.dispose()
    },
    [player],
  )

  const mark = tankMarkText(mode, status, {
    person: view.person,
    micOpen: view.micOpen,
    hearing: view.hearing,
    busy: view.busy,
    needsTap: watching && needsTap,
    problem: watching ? problem || (cameraError ? 'Talking: the camera is blocked' : '') || (view.error ? 'Talking: the microphone is blocked' : '') : '',
  })
  const canPause = mode === 'live' || mode === 'recorded' || mode === 'paused'

  return (
    <div className="tank-talk" data-mode={mode}>
      <button
        type="button"
        className={`tank-talk-mark${mark.alert ? ' tank-talk-alert' : ''}`}
        disabled={!canPause}
        aria-label={mode === 'paused' ? 'The fish are paused. Wake them.' : `${mark.text}. Tap to pause the talking for an hour.`}
        onClick={() => {
          setNow(Date.now())
          setPausedUntil(mode === 'paused' ? 0 : Date.now() + tankPauseMs)
        }}
      >
        <span className="tank-talk-dot" data-on={watching ? (view.micOpen ? 'mic' : 'camera') : 'off'} aria-hidden="true" />
        {mark.text}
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
