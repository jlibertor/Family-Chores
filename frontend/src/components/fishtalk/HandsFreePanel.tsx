// Talking fish lab: hands-free mode. No Talk button: the fish notice an
// enrolled adult, greet them if they linger, and answer while they face the
// tablet.

import { useEffect, useRef, useState } from 'react'

import { defaultFacingDegrees, handsFreeMaxMs } from './handsFree.ts'
import { HandsFreeController, idleView, type HandsFreeView, type TurnContext, type TurnOutcome } from './handsFreeController'
import type { HeardUtterance } from './handsFreeMic'
import type { LabShared } from './labShared'
import { microphoneSupported } from './micRecorder'

const decibels = (level: number | null) => (level === null || level <= 0 ? 'n/a' : `${Math.round(20 * Math.log10(level))} dB`)
const angle = (value: number | null) => (value === null ? 'n/a' : `${Math.round(value)}°`)

function statusWords(view: HandsFreeView): string {
  if (!view.running) return 'Off'
  if (!view.person) return 'Watching for an enrolled face'
  if (view.busy) return 'The fish are talking'
  if (view.hearing) return `Hearing ${view.person}…`
  if (!view.micOpen) return `${view.person} is here. Opening the microphone…`
  return view.facing ? `${view.person} is facing the tablet: listening` : `${view.person} is here but looking away: not listening`
}

export function HandsFreePanel({
  lab,
  ready,
  greet,
  turn,
  onRunning,
}: {
  lab: LabShared
  /** False while the cloud side is not available. */
  ready: boolean
  greet: (name: string) => Promise<void>
  turn: (utterance: HeardUtterance, context: TurnContext) => Promise<TurnOutcome>
  onRunning: (running: boolean) => void
}) {
  const { recognition, player, setMicOn, holdSessionUntil, onStopAll } = lab
  const { onFrame, setSlowWhenIdle, start: startCamera, stop: stopCamera } = recognition
  const [view, setView] = useState<HandsFreeView>(idleView)
  const [facingDegrees, setFacingDegrees] = useState(defaultFacingDegrees)
  const [greeting, setGreeting] = useState(true)
  const [starting, setStarting] = useState(false)
  const [notice, setNotice] = useState('')
  const startedCamera = useRef(false)

  // The controller outlives renders, so it reaches the page's current callbacks through this.
  const latest = useRef({ greet, turn, onRunning, stopCamera })
  useEffect(() => {
    latest.current = { greet, turn, onRunning, stopCamera }
  })

  const [controller] = useState(
    () =>
      new HandsFreeController(() => ({
        audio: () => player.audio(),
        greet: (name) => latest.current.greet(name),
        turn: (utterance, context) => latest.current.turn(utterance, context),
        onView: setView,
        onMic: setMicOn,
        onStopped: () => {
          holdSessionUntil(null)
          setSlowWhenIdle(false)
          latest.current.onRunning(false)
          if (startedCamera.current) {
            startedCamera.current = false
            // Hands-free switched the camera on, so it switches it off again. After this
            // frame's work is done: the camera may be what told us to stop.
            window.setTimeout(() => latest.current.stopCamera(), 0)
          }
        },
      })),
  )

  useEffect(() => onFrame((report) => controller.frame(report)), [onFrame, controller])
  useEffect(() => onStopAll(() => controller.stop('Stopped.')), [onStopAll, controller])
  useEffect(() => () => controller.stop(), [controller])

  const start = async () => {
    setNotice('')
    setStarting(true)
    // From this tap, so the fish may speak by themselves later.
    player.prime()
    try {
      if (!recognition.cameraOn) {
        startedCamera.current = true
        const on = await startCamera()
        if (!on) {
          startedCamera.current = false
          setNotice('The camera did not start. See the Recognition section for why.')
          return
        }
      }
      setSlowWhenIdle(true)
      holdSessionUntil(Date.now() + handsFreeMaxMs)
      controller.setFacingDegrees(facingDegrees)
      controller.setGreeting(greeting)
      controller.start()
      onRunning(true)
    } finally {
      setStarting(false)
    }
  }

  const enrolled = recognition.profiles.filter((profile) => !recognition.withheld.includes(profile.name))
  const blocked = !ready
    ? 'The cloud side is not available.'
    : !microphoneSupported()
      ? 'This browser cannot record.'
      : enrolled.length === 0
        ? 'Enroll at least one adult in the Recognition section first.'
        : ''

  return (
    <section className="panel">
      <h2>Hands-free</h2>
      <p className="ft-muted">
        No Talk button. The fish react only when the camera recognises someone who is enrolled
        {enrolled.length > 0 ? ` (${enrolled.map((profile) => profile.name).join(', ')})` : ''}: Benny says hello if they linger, and
        the characters take turns answering what they say while they face the tablet. Say a name (Benny, Pufferfish, Gus,
        Sheldon, Crab or Jellyfish) to choose who answers.
      </p>
      <p className="ft-note">
        While this runs the camera stays on, and the microphone is open whenever an enrolled person is in view. Sound leaves the
        tablet one sentence at a time, and only sentences spoken while that person faces the tablet; that can include other people
        talking beside them. Pictures never leave. It stops by itself after two hours.
      </p>

      <div className="ft-row">
        {view.running ? (
          <button type="button" className="danger-action ft-big" onClick={() => controller.stop('Stopped.')}>
            Stop hands-free
          </button>
        ) : (
          <button type="button" className="primary-action ft-big" onClick={() => void start()} disabled={Boolean(blocked) || starting}>
            {starting ? 'Starting the camera…' : 'Start hands-free'}
          </button>
        )}
        <label className="check-row">
          <input
            type="checkbox"
            checked={greeting}
            onChange={(event) => {
              setGreeting(event.target.checked)
              controller.setGreeting(event.target.checked)
            }}
          />
          <span>
            Greet people who linger
            <small>After about three seconds facing the tank, and not again for ten minutes.</small>
          </span>
        </label>
      </div>
      {blocked && !view.running && <p className="ft-error">{blocked}</p>}
      {notice && <p className="ft-error">{notice}</p>}
      {view.error && <p className="ft-error">{view.error}</p>}

      <p className="ft-readout" aria-live="polite" data-state={view.person ? (view.facing ? 'match' : 'uncertain') : 'off'}>
        {statusWords(view)}
        {view.running && view.company
          ? ` (${view.others.length > 0 ? `with ${view.others.join(' and ')}${view.strangers ? ' and someone else' : ''}` : 'others in view'}: nothing personal)`
          : ''}
      </p>
      {view.lastEvent && <p className="ft-muted">{view.lastEvent}</p>}

      {view.running && (
        <dl className="ft-facts">
          <dt>Head turned / tipped</dt>
          <dd>
            {angle(view.yaw)} / {angle(view.pitch)} (counts as facing within {facingDegrees}°)
          </dd>
          <dt>Microphone</dt>
          <dd>
            {view.micOpen ? 'Open' : 'Closed'}
            {view.micOpen && (
              <small>
                Room {decibels(view.room)}, speech has to reach {decibels(view.threshold)}.
              </small>
            )}
          </dd>
          <dt>So far</dt>
          <dd>
            {view.counts.greetings} greeting{view.counts.greetings === 1 ? '' : 's'}, {view.counts.answered} answered,{' '}
            {view.counts.lookedAway} ignored (not facing), {view.counts.noWords} ignored (no words)
          </dd>
          <dt>Stops by itself at</dt>
          <dd>{view.stopsAt ? new Date(view.stopsAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'n/a'}</dd>
        </dl>
      )}

      <label>
        How directly they must face the tablet ({facingDegrees}° either way)
        <input
          type="range"
          min={10}
          max={60}
          step={1}
          value={facingDegrees}
          onChange={(event) => {
            const degrees = Number(event.target.value)
            setFacingDegrees(degrees)
            controller.setFacingDegrees(degrees)
          }}
        />
      </label>
      <p className="ft-muted">
        Smaller is stricter. If the fish ignore you while you look at them, raise it; if they answer while you cook, lower it.
      </p>
    </section>
  )
}
