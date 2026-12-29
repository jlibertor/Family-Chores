// Talking fish lab: what this tablet can do, and a one-tap check of the cloud.

import { useEffect, useState } from 'react'

import { androidLightSensorType, describeLux } from './deviceInfo.ts'
import { cloudVoiceRequest, describeVoice, fishNames } from './fishVoices.ts'
import { errorText, isAbort, type LabShared } from './labShared'
import { describeMediaError, microphoneSupported, unblockAdviceHere } from './micRecorder'
import type { PersonKind } from './participants'
import {
  heardPassScore,
  heardScore,
  selfTestLine,
  selfTestSteps,
  selfTestVerdict,
  skipWaiting,
  updateStep,
  type SelfTestStep,
} from './selfTest.ts'
import { addUsage, openAiTranscriptionDollars, spokenUsage, utcDay } from './trialLog.ts'
import { fullyBridge, tabletSpeech } from './voicePlayer'
import { encodeWav, speechSampleRate } from './wav.ts'

type Permission = 'granted' | 'denied' | 'prompt' | 'unknown'

const permissionWords: Record<Permission, string> = {
  granted: 'Allowed',
  denied: 'Blocked',
  prompt: 'Will ask',
  unknown: 'Cannot tell until tried',
}

async function queryPermission(name: 'camera' | 'microphone'): Promise<Permission> {
  try {
    const status = await navigator.permissions.query({ name: name as PermissionName })
    return status.state
  } catch {
    return 'unknown'
  }
}

function graphicsChip(): string {
  try {
    const gl = document.createElement('canvas').getContext('webgl')
    if (!gl) return 'No WebGL (recognition will be slow or fail)'
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'WebGL available'
  } catch {
    return 'Unknown'
  }
}

type LightReading = { lux: number | null; source: string }

/** Live lux from Fully Kiosk's sensor bridge or the browser's light sensor, where either exists. */
function useLightSensor(): LightReading {
  const [reading, setReading] = useState<LightReading>({ lux: null, source: 'Unavailable' })

  useEffect(() => {
    const bridge = fullyBridge()
    if (typeof bridge?.getSensorValue === 'function') {
      const read = () => {
        try {
          const lux = Number(bridge.getSensorValue?.(androidLightSensorType))
          setReading(Number.isFinite(lux) && lux >= 0 ? { lux, source: 'Fully Kiosk sensor bridge' } : { lux: null, source: 'Unavailable (Fully reports no light sensor)' })
        } catch {
          setReading({ lux: null, source: 'Unavailable (Fully sensor bridge failed)' })
        }
      }
      const timer = window.setInterval(read, 1000)
      const first = window.setTimeout(read, 0)
      return () => {
        window.clearInterval(timer)
        window.clearTimeout(first)
      }
    }

    const SensorClass = (window as unknown as { AmbientLightSensor?: new () => EventTarget & { illuminance: number; start(): void; stop(): void } })
      .AmbientLightSensor
    if (!SensorClass) return
    try {
      const sensor = new SensorClass()
      const onReading = () => setReading({ lux: sensor.illuminance, source: 'Browser light sensor' })
      const onError = () => setReading({ lux: null, source: 'Unavailable (the browser blocked the light sensor)' })
      sensor.addEventListener('reading', onReading)
      sensor.addEventListener('error', onError)
      sensor.start()
      return () => {
        sensor.removeEventListener('reading', onReading)
        sensor.removeEventListener('error', onError)
        sensor.stop()
      }
    } catch {
      return
    }
  }, [])

  return reading
}

export function DeviceSection({ lab }: { lab: LabShared }) {
  const [camera, setCamera] = useState<Permission>('unknown')
  const [microphone, setMicrophone] = useState<Permission>('unknown')
  const [voiceCount, setVoiceCount] = useState<number | null>(null)
  const [gpu] = useState(graphicsChip)
  // What the last press of each Try button found, so a press always shows something.
  const [tries, setTries] = useState<Record<'camera' | 'microphone', { ok: boolean | null; text: string } | null>>({
    camera: null,
    microphone: null,
  })
  const [steps, setSteps] = useState<SelfTestStep[]>(selfTestSteps)
  const light = useLightSensor()
  const family = lab.participants.filter((person) => !person.added)
  const added = lab.participants.filter((person) => person.added)
  const [newName, setNewName] = useState('')
  const [newKind, setNewKind] = useState<PersonKind>('adult')
  const [addProblem, setAddProblem] = useState('')
  const speech = tabletSpeech()
  const { api, player, status, updateLog, noteSent, onStopAll } = lab

  useEffect(() => {
    let live = true
    void queryPermission('camera').then((state) => live && setCamera(state))
    void queryPermission('microphone').then((state) => live && setMicrophone(state))
    if ('speechSynthesis' in window) {
      const count = () => live && setVoiceCount(window.speechSynthesis.getVoices().length)
      window.speechSynthesis.addEventListener('voiceschanged', count)
      const first = window.setTimeout(count, 0)
      return () => {
        live = false
        window.clearTimeout(first)
        window.speechSynthesis.removeEventListener('voiceschanged', count)
      }
    }
    return () => {
      live = false
    }
  }, [])

  const ask = async (device: 'camera' | 'microphone') => {
    const setState = device === 'camera' ? setCamera : setMicrophone
    const note = (ok: boolean | null, text: string) => setTries((current) => ({ ...current, [device]: { ok, text } }))
    // The time is shown so a second press that finds the same thing still visibly did something.
    const clock = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })
    note(null, 'Asking the browser…')
    try {
      const stream = await navigator.mediaDevices.getUserMedia(device === 'camera' ? { video: true } : { audio: true })
      const label = stream.getTracks()[0]?.label
      stream.getTracks().forEach((track) => track.stop())
      setState('granted')
      note(true, `Working, tried at ${clock()}${label ? `: ${label}` : ''}.`)
    } catch (error) {
      const blocked = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
      if (blocked) setState('denied')
      note(false, `Tried at ${clock()}. ${describeMediaError(error, device)}`)
    }
  }

  /** The line under a Try button: the last result, or how to unblock a device the browser already reports as blocked. */
  const tryLine = (device: 'camera' | 'microphone', state: Permission) => {
    const tried = tries[device]
    if (tried) {
      return tried.ok === false ? <p className="ft-error">{tried.text}</p> : <small aria-live="polite">{tried.text}</small>
    }
    return state === 'denied' ? <p className="ft-error">Blocked for this page. {unblockAdviceHere(device)}</p> : null
  }

  const [controller, setController] = useState<AbortController | null>(null)
  useEffect(() => onStopAll(() => controller?.abort()), [onStopAll, controller])

  const runCloudCheck = async () => {
    const abort = new AbortController()
    setController(abort)
    let current = selfTestSteps()
    const set = (id: SelfTestStep['id'], change: Partial<SelfTestStep>) => {
      current = updateStep(current, id, change)
      setSteps(current)
    }
    const fail = (id: SelfTestStep['id'], error: unknown, began: number) => {
      current = skipWaiting(
        updateStep(current, id, {
          state: 'failed',
          ms: performance.now() - began,
          detail: isAbort(error) ? 'Stopped.' : errorText(error),
        }),
      )
      setSteps(current)
    }
    const day = utcDay(Date.now())
    // Benny's own cloud voice, so the check exercises what a conversation would use.
    const engine = lab.voices.benny.engine === 'openai' ? 'openai' : 'cloud'
    const ask = cloudVoiceRequest(lab.voices.benny, engine)
    const voice = describeVoice({ ...lab.voices.benny, engine })

    let began = performance.now()
    set('voice', { state: 'running' })
    let samples: Float32Array
    try {
      const spoken = await player.cloudSamples(selfTestLine, ask, abort.signal)
      samples = spoken.samples
      const used = spokenUsage(spoken)
      if (used) updateLog((log) => addUsage(log, day, used))
      set('voice', {
        state: 'passed',
        ms: performance.now() - began,
        detail: `${(samples.length / speechSampleRate).toFixed(1)} s of audio from the ${voice}.`,
      })
    } catch (error) {
      return fail('voice', error, began)
    }

    began = performance.now()
    set('transcription', { state: 'running' })
    try {
      noteSent('the cloud voice clip to transcription')
      const heard = await api.transcribe(encodeWav(samples, speechSampleRate), abort.signal)
      const clipSeconds = samples.length / speechSampleRate
      updateLog((log) =>
        addUsage(
          log,
          day,
          heard.provider === 'openai'
            ? { openAiTranscribeSeconds: clipSeconds, openAiDollars: openAiTranscriptionDollars(clipSeconds), transcribeCalls: 1 }
            : { transcribeSeconds: clipSeconds, transcribeCalls: 1 },
        ),
      )
      const score = heardScore(selfTestLine, heard.text)
      set('transcription', {
        state: score >= heardPassScore ? 'passed' : 'failed',
        ms: performance.now() - began,
        detail: `Heard "${heard.text || 'nothing'}" (${Math.round(score * 100)}% of the words, in order; ${heard.model}).`,
      })
      if (score < heardPassScore) {
        current = skipWaiting(current)
        setSteps(current)
        return
      }
    } catch (error) {
      return fail('transcription', error, began)
    } finally {
      noteSent(null)
    }

    began = performance.now()
    set('reply', { state: 'running' })
    try {
      noteSent('a test question to the reply model')
      const answer = await api.reply(
        { fish: 'benny', speaker: null, text: 'Say hello in one short sentence.', history: [], bystanders: false },
        abort.signal,
      )
      updateLog((log) =>
        addUsage(log, day, { replyCalls: 1, inputTokens: answer.usage.inputTokens, outputTokens: answer.usage.outputTokens }),
      )
      set('reply', {
        state: 'passed',
        ms: performance.now() - began,
        detail: `${fishNames.benny} said "${answer.reply}" (${answer.model}).`,
      })
    } catch (error) {
      fail('reply', error, began)
    } finally {
      noteSent(null)
      lab.refreshStatus()
    }
  }

  const verdict = selfTestVerdict(steps)
  const cloud = status
    ? [
        ['Cloudflare voice', status.voice.available, status.voice.model],
        ['OpenAI voice', Boolean(status.voice.openai?.available), status.voice.openai?.model || 'needs an OPENAI_API_KEY secret'],
        ['Transcription', status.transcription.available, status.transcription.model],
        ['Fish replies', status.conversation.available, status.conversation.model],
      ]
    : []

  return (
    <div className="ft-stack">
      <section className="panel">
        <h2>This tablet</h2>
        <dl className="ft-facts">
          <dt>Showing the tank</dt>
          <dd>
            {lab.host.host}
            {lab.host.engine ? ` (${lab.host.engine})` : ''}
            {lab.host.android ? `, Android ${lab.host.android}` : ''}
            {lab.host.device ? `, ${lab.host.device}` : ''}
          </dd>
          <dt>Secure page (needed for camera and mic)</dt>
          <dd>{window.isSecureContext ? 'Yes' : 'No: open the https address'}</dd>
          <dt>Camera</dt>
          <dd>
            {permissionWords[camera]}{' '}
            <button type="button" className="ft-small" onClick={() => void ask('camera')}>
              Try the camera
            </button>
            {tryLine('camera', camera)}
          </dd>
          <dt>Microphone</dt>
          <dd>
            {microphoneSupported() ? permissionWords[microphone] : 'This browser cannot record'}{' '}
            <button type="button" className="ft-small" onClick={() => void ask('microphone')} disabled={!microphoneSupported()}>
              Try the microphone
            </button>
            {microphoneSupported() && tryLine('microphone', microphone)}
          </dd>
          <dt>Speaker</dt>
          <dd>
            <button type="button" className="ft-small" onClick={() => void player.testTone()}>
              Play a test tone
            </button>
          </dd>
          <dt>Tablet voice</dt>
          <dd>
            {speech === 'browser' && `Browser speech, ${voiceCount ?? 0} voice${voiceCount === 1 ? '' : 's'} installed`}
            {speech === 'fully' && "Fully Kiosk's speech"}
            {speech === 'none' && 'None: only the cloud voice will work here'}
          </dd>
          <dt>Graphics chip</dt>
          <dd>{gpu}</dd>
          <dt>Room light</dt>
          <dd>
            {light.lux === null ? light.source : `${Math.round(light.lux)} lux, ${describeLux(light.lux)} (${light.source})`}
            {light.lux !== null && <small> Switch the kitchen lights on and off and watch this change.</small>}
            {light.lux === null && <small> The recognition test logs camera brightness instead.</small>}
          </dd>
        </dl>
        {lab.host.advice && <p className="ft-note">{lab.host.advice}</p>}
      </section>

      <section className="panel">
        <h2>Cloud check</h2>
        <p className="ft-muted">
          Speaks one line with the cloud voice, plays that audio straight into transcription, and asks a fish for a reply. No
          microphone or speaker is involved, so a pass here means any trouble in the conversation test is the mic or the room.
          Uses 3 of today's calls.
        </p>
        <button
          type="button"
          className="primary-action ft-big"
          onClick={() => void runCloudCheck()}
          disabled={verdict === 'running' || !status?.enabled}
        >
          {verdict === 'running' ? 'Checking…' : 'Check the cloud'}
        </button>
        <ol className="ft-steps">
          {steps.map((step) => (
            <li key={step.id} className={`ft-step ft-step-${step.state}`}>
              <strong>{step.label}</strong>
              <span>
                {step.state === 'waiting' && 'Not run'}
                {step.state === 'running' && 'Running…'}
                {step.state === 'passed' && `Passed in ${((step.ms ?? 0) / 1000).toFixed(1)} s`}
                {step.state === 'failed' && 'Failed'}
                {step.state === 'skipped' && 'Skipped'}
              </span>
              {step.detail && <small>{step.detail}</small>}
            </li>
          ))}
        </ol>
        {verdict === 'passed' && <p className="ft-good">The cloud side works from this device.</p>}

        <h3>Cloud services</h3>
        {!status && <p className="ft-muted">Checking what is set up…</p>}
        {status && !status.enabled && <p className="ft-error">The lab's cloud routes are switched off on the server.</p>}
        {status && (
          <dl className="ft-facts">
            {cloud.map(([label, available, model]) => (
              <div key={String(label)} className="ft-fact-row">
                <dt>{label}</dt>
                <dd>
                  {available ? 'Ready' : 'Not set up'} <small>{model}</small>
                </dd>
              </div>
            ))}
            <dt>Calls today</dt>
            <dd>
              {status.usage.calls} of {status.limits.dailyCalls}
              <small> Resets at midnight UTC.</small>
            </dd>
          </dl>
        )}
      </section>

      <section className="panel">
        <h2>Who is taking part</h2>
        <p className="ft-muted">
          Everyone in Family members, and anyone else you add below. Each can be enrolled on the Recognition tab and chosen as
          the speaker. If the chore list calls someone "Dad", put the name the fish should use here. Set this before enrolling
          faces or scoring anything: the lab files its results under these names.
        </p>
        {family.length === 0 && <p className="ft-error">Nobody is listed in Family members.</p>}
        {family.map((person) => (
          <label key={person.key}>
            {person.householdName} <small>({person.kind})</small>
            <input
              type="text"
              maxLength={40}
              placeholder={person.householdName}
              defaultValue={person.labName === person.householdName ? '' : person.labName}
              onBlur={(event) => lab.renameMember(person.key, event.target.value)}
            />
          </label>
        ))}

        <h3>Someone else</h3>
        <p className="ft-muted">
          A grandparent, a sitter, a friend: anyone not on the chore list. Kept on this device only. Only adults are asked to
          rate the voices; the fish are told when they are talking to a child.
        </p>
        {added.length > 0 && (
          <ul className="ft-list">
            {added.map((person) => (
              <li key={person.key} className="ft-profile">
                <strong>{person.labName}</strong>
                <span>{person.kind}</span>
                <button type="button" className="ft-small" onClick={() => lab.removePerson(person.labName)}>
                  Remove {person.labName}, and their face profile
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          className="ft-row"
          onSubmit={(event) => {
            event.preventDefault()
            const problem = lab.addPerson(newName, newKind)
            setAddProblem(problem ?? '')
            if (!problem) setNewName('')
          }}
        >
          <input
            className="ft-typed"
            type="text"
            maxLength={40}
            placeholder="Name the fish should use"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
          />
          <select value={newKind} onChange={(event) => setNewKind(event.target.value as PersonKind)} aria-label="Adult or child">
            <option value="adult">adult</option>
            <option value="child">child</option>
          </select>
          <button type="submit" className="secondary-action" disabled={!newName.trim()}>
            Add
          </button>
        </form>
        {addProblem && <p className="ft-error">{addProblem}</p>}
      </section>

      <section className="panel">
        <h2>Notes about the tablet</h2>
        <textarea
          className="ft-notes"
          rows={3}
          placeholder="Slowdowns, heat, anything odd about the kiosk app…"
          value={lab.log.notes.tablet}
          onChange={(event) => {
            const text = event.target.value
            updateLog((log) => ({ ...log, notes: { ...log.notes, tablet: text } }))
          }}
        />
      </section>
    </div>
  )
}
