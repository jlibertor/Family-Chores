// Talking fish lab: the Parent debug page for trying fish voices, face
// recognition and short conversations on the kitchen tablet.
// (docs/handoff/open/talking_fish_test_plan.md)
//
// Plain on purpose: big buttons, text, live readings and a scorecard. Each
// test starts and fails on its own.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import './fishtalk.css'
import { ConversationSection } from './ConversationSection'
import { DeviceSection } from './DeviceSection'
import { describeHost } from './deviceInfo.ts'
import { adoptOpenAiVoices, sanitizeVoiceSettings, type VoiceSettings } from './fishVoices.ts'
import { createLabApi, type LabStatus } from './labApi'
import { errorText, readStored, storageKeys, writeStored, type LabShared } from './labShared'
import { RecognitionSection } from './RecognitionSection'
import { ResultsSection, type SaveState } from './ResultsSection'
import { buildSummary, parseTrialLog, utcDay, type TrialLog } from './trialLog.ts'
import {
  addExtraPerson,
  buildParticipants,
  isChildName,
  listenerNames,
  parseExtraPeople,
  removeExtraPerson,
  type ExtraPerson,
  type PersonKind,
} from './participants.ts'
import { useRecognition } from './useRecognition'
import { VoicePlayer, fullyBridge } from './voicePlayer'
import { TankTalkSection } from './TankTalkSection'
import { VoicesSection } from './VoicesSection'

type LabMember = { id: number; display_name: string; nickname: string | null; member_type: string; active: number }

/** Names the lab uses in place of household names ("Dad" on the chore list, "Jeremy" to the fish). */
const loadNames = (): Record<string, string> => {
  const saved = readStored(storageKeys.names)
  if (!saved || typeof saved !== 'object') return {}
  return Object.fromEntries(Object.entries(saved as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
}

const sections = [
  ['device', 'Tablet'],
  ['voices', '1. Voices'],
  ['recognition', '2. Recognition'],
  ['conversation', '3. Conversation'],
  ['results', 'Results'],
  ['tank', 'Talking tank'],
] as const
type SectionId = (typeof sections)[number][0]

/** While a test is running the lab keeps the Parent session open this long after the last touch. */
const holdOpenMs = 10 * 60 * 1000
const saveDelayMs = 4000

const readSavedTrial = (): string | null => {
  try {
    return window.localStorage.getItem(storageKeys.trial)
  } catch {
    return null
  }
}

const loadTrialLog = (): TrialLog => parseTrialLog(readSavedTrial(), new Date().toISOString())

export default function FishTalkLab({
  apiBaseUrl,
  pin,
  members,
  onHoldSession,
}: {
  apiBaseUrl: string
  pin: string
  members: readonly LabMember[]
  /** Counts as a touch for the Parent idle timeout. */
  onHoldSession: () => void
}) {
  const api = useMemo(() => createLabApi(apiBaseUrl, pin), [apiBaseUrl, pin])
  const [section, setSection] = useState<SectionId>('device')
  const [status, setStatus] = useState<LabStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [speaking, setSpeaking] = useState(false)
  const [micOn, setMicOn] = useState(false)
  const [sending, setSending] = useState<string | null>(null)
  const [sentLog, setSentLog] = useState<{ at: number; what: string }[]>([])
  const [voices, setVoicesState] = useState<VoiceSettings>(() => sanitizeVoiceSettings(readStored(storageKeys.voices)))
  const [log, setLog] = useState<TrialLog>(loadTrialLog)
  const [changes, setChanges] = useState(0)
  const [save, setSave] = useState<SaveState>({ state: 'idle', at: null, error: '' })
  const [names, setNames] = useState<Record<string, string>>(loadNames)
  const [openAiNotice, setOpenAiNotice] = useState(false)

  const stoppers = useRef(new Set<() => void>())
  const lastTouch = useRef(0)
  const heldUntil = useRef(0)

  const noteSent = useCallback((what: string | null) => {
    setSending(what)
    if (what) setSentLog((current) => [{ at: Date.now(), what }, ...current].slice(0, 12))
  }, [])

  const [player] = useState(() => new VoicePlayer(api, setSpeaking, noteSent))
  useEffect(() => () => player.dispose(), [player])

  const updateLog = useCallback((change: (current: TrialLog) => TrialLog) => {
    setLog(change)
    setChanges((count) => count + 1)
  }, [])

  const { recognition, videoRef, canvasRef } = useRecognition(updateLog)

  const setVoices = useCallback((change: (current: VoiceSettings) => VoiceSettings) => {
    setVoicesState((current) => {
      const next = change(current)
      writeStored(storageKeys.voices, next)
      return next
    })
  }, [])

  const refreshStatus = useCallback(() => {
    api
      .status()
      .then((next) => {
        setStatus(next)
        setStatusError('')
        // Once per device, when the server first has an OpenAI key.
        if (next.enabled && next.voice.openai?.available && readStored(storageKeys.openAiAdopted) !== true) {
          writeStored(storageKeys.openAiAdopted, true)
          setVoices(adoptOpenAiVoices)
          setOpenAiNotice(true)
        }
      })
      .catch((error: unknown) => setStatusError(errorText(error)))
  }, [api, setVoices])

  useEffect(() => {
    refreshStatus()
  }, [refreshStatus])

  // Everyone who can take part: family members of any age, and people added on this device.
  const [extras, setExtras] = useState<ExtraPerson[]>(() => parseExtraPeople(readStored(storageKeys.extraPeople)))
  const participants = useMemo(() => buildParticipants(members, names, extras), [members, names, extras])
  const people = useMemo(() => participants.map((person) => person.labName), [participants])
  const listeners = useMemo(() => listenerNames(participants), [participants])
  const isChild = useCallback((name: string | null) => isChildName(participants, name), [participants])

  const renameMember = useCallback((key: string, labName: string) => {
    if (!key.startsWith('m')) return
    setNames((current) => {
      const next = { ...current, [key.slice(1)]: labName.slice(0, 40) }
      writeStored(storageKeys.names, next)
      return next
    })
  }, [])

  const addPerson = useCallback(
    (name: string, kind: PersonKind) => {
      const added = addExtraPerson(extras, name, kind, people)
      if (!added.ok) return added.error
      setExtras(added.extras)
      writeStored(storageKeys.extraPeople, added.extras)
      return null
    },
    [extras, people],
  )

  const host = useMemo(
    () =>
      describeHost({
        userAgent: navigator.userAgent,
        hasFullyBridge: fullyBridge() !== null,
        standalone: window.matchMedia('(display-mode: standalone)').matches,
      }),
    [],
  )

  // The scorecard stays on this device, and is also saved with the household
  // a few seconds after the last change so it can be read somewhere else.
  const resultsStore = status?.resultsStore === true
  const model = status?.conversation.model ?? ''
  const saveNow = useCallback(
    (current: TrialLog) => {
      setSave((previous) => ({ ...previous, state: 'saving', error: '' }))
      api
        .saveResults({
          log: current,
          summary: buildSummary(current, { listeners, host: host.host, model, today: utcDay(Date.now()) }),
          host: host.host,
        })
        .then((saved) => setSave({ state: 'saved', at: saved.savedAt, error: '' }))
        .catch((error: unknown) => setSave({ state: 'failed', at: null, error: errorText(error) }))
    },
    [api, host.host, model, listeners],
  )

  useEffect(() => {
    if (changes === 0) return
    writeStored(storageKeys.trial, log)
    if (!resultsStore) return
    const timer = window.setTimeout(() => saveNow(log), saveDelayMs)
    return () => window.clearTimeout(timer)
  }, [changes, log, resultsStore, saveNow])

  // A running test keeps the Parent session open for a while after the last
  // touch; then the usual timeout fires, which unmounts the lab and so
  // releases the camera and microphone.
  const active = recognition.cameraOn || micOn || speaking
  const holdSession = useRef(onHoldSession)
  useEffect(() => {
    holdSession.current = onHoldSession
  }, [onHoldSession])
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => {
      if (Date.now() - lastTouch.current < holdOpenMs || Date.now() < heldUntil.current) holdSession.current()
    }, 20_000)
    return () => window.clearInterval(timer)
  }, [active])

  const holdSessionUntil = useCallback((until: number | null) => {
    heldUntil.current = until ?? 0
  }, [])

  const onStopAll = useCallback((stop: () => void) => {
    stoppers.current.add(stop)
    return () => {
      stoppers.current.delete(stop)
    }
  }, [])

  // Removing someone added here deletes their face profile too: nothing of theirs is left on the tablet.
  const forgetProfile = recognition.forgetProfile
  const removePerson = useCallback(
    (name: string) => {
      forgetProfile(name)
      setExtras((current) => {
        const next = removeExtraPerson(current, name)
        writeStored(storageKeys.extraPeople, next)
        return next
      })
    },
    [forgetProfile],
  )

  const stopRecognition = recognition.stop
  const stopAll = useCallback(() => {
    for (const stop of stoppers.current) stop()
    player.stop()
    stopRecognition()
    setMicOn(false)
    setSending(null)
  }, [player, stopRecognition])

  const lab: LabShared = {
    api,
    status,
    refreshStatus,
    people,
    listeners,
    participants,
    renameMember,
    addPerson,
    removePerson,
    isChild,
    host,
    player,
    voices,
    setVoices,
    log,
    updateLog,
    speaking,
    setMicOn,
    noteSent,
    holdSessionUntil,
    onStopAll,
    recognition,
  }

  return (
    <div
      className="ft-lab"
      onPointerDown={() => {
        lastTouch.current = Date.now()
      }}
    >
      <div className="ft-strip">
        <span className={`ft-lamp ${recognition.cameraOn ? 'ft-lamp-on' : ''}`}>Camera {recognition.cameraOn ? 'ON' : 'off'}</span>
        <span className={`ft-lamp ${micOn ? 'ft-lamp-on' : ''}`}>Mic {micOn ? 'ON' : 'off'}</span>
        <span className={`ft-lamp ${speaking ? 'ft-lamp-on' : ''}`}>{speaking ? 'Speaking' : 'Quiet'}</span>
        <span className="ft-sending" aria-live="polite">
          {sending ? `Sending ${sending}` : 'Nothing is leaving the tablet'}
        </span>
        <button type="button" className="ft-stop" onClick={stopAll}>
          Stop all
        </button>
      </div>

      <details className="ft-sent">
        <summary>What has left the tablet this sitting ({sentLog.length})</summary>
        <p className="ft-muted">
          Camera pictures never leave. Sound leaves only while Talk is held. Text goes to the reply model and the cloud voice:
          Cloudflare's, or OpenAI's where that is chosen.
          Leaving this page, or three minutes without a touch once nothing is running, releases the camera and mic and clears
          the conversation.
        </p>
        <ul className="ft-list">
          {sentLog.map((entry) => (
            <li key={`${entry.at}-${entry.what}`}>
              {new Date(entry.at).toLocaleTimeString()}: {entry.what}
            </li>
          ))}
          {sentLog.length === 0 && <li>Nothing yet.</li>}
        </ul>
      </details>

      {openAiNotice && (
        <p className="ft-note">
          OpenAI is now set up on the chores server, so on this device the fish have moved to their OpenAI voices, and hearing
          and replies go to OpenAI too. Change any of it back on the Voices and Conversation tabs.{' '}
          <button type="button" className="ft-small" onClick={() => setOpenAiNotice(false)}>
            OK
          </button>
        </p>
      )}

      {statusError && (
        <p className="ft-error">
          The lab's server could not be reached: {statusError}{' '}
          <button type="button" className="ft-small" onClick={refreshStatus}>
            Try again
          </button>
        </p>
      )}

      <div className="ft-tabs" role="tablist" aria-label="Lab sections">
        {sections.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={section === id} className={section === id ? 'ft-chosen' : ''} onClick={() => setSection(id)}>
            {label}
          </button>
        ))}
      </div>

      {/* Every section stays mounted so a running test survives a change of tab. */}
      <div hidden={section !== 'device'}>
        <DeviceSection lab={lab} />
      </div>
      <div hidden={section !== 'voices'}>
        <VoicesSection lab={lab} />
      </div>
      <div hidden={section !== 'recognition'}>
        <RecognitionSection lab={lab} previewRef={canvasRef} />
      </div>
      <div hidden={section !== 'conversation'}>
        <ConversationSection lab={lab} />
      </div>
      <div hidden={section !== 'results'}>
        <ResultsSection lab={lab} save={save} onSaveNow={() => saveNow(log)} />
      </div>
      {/* Mounted when first opened: it asks the server who the talking tank is on for. */}
      {section === 'tank' && <TankTalkSection lab={lab} apiBaseUrl={apiBaseUrl} pin={pin} />}

      {/* The camera plays here, out of sight; the Recognition section shows the analysed frames. */}
      <video ref={videoRef} className="ft-video" muted playsInline />
    </div>
  )
}
