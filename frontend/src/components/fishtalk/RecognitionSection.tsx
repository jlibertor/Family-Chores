// Talking fish lab, bet 2: does the tablet know who is there?

import { useState, type RefObject } from 'react'

import { describeBrightness } from './deviceInfo.ts'
import type { LabShared } from './labShared'
import {
  enrollmentProblem,
  enrollmentPrompts,
  outcomeLabels,
  scoreApproach,
  stateLabels,
  summarizeApproaches,
  type ActualPerson,
  type ApproachRecord,
} from './recognition.ts'

type Enrollment = { name: string; agreed: boolean; captures: number[][]; problem: string }

const answerWords = (record: Pick<ApproachRecord, 'first'>) => {
  if (!record.first) return 'never settled on an answer'
  const said = record.first.state === 'match' ? record.first.name : stateLabels[record.first.state]
  return `said "${said}" after ${(record.first.atMs / 1000).toFixed(1)} s`
}

export function RecognitionSection({ lab, previewRef }: { lab: LabShared; previewRef: RefObject<HTMLCanvasElement | null> }) {
  const { recognition, people, updateLog } = lab
  const { readout, profiles, thresholds, withheld } = recognition
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null)
  const on = recognition.phase === 'on'
  const summary = summarizeApproaches(lab.log.approaches)
  const recent = [...lab.log.approaches].reverse().slice(0, 12)
  const unmarked = lab.log.approaches.filter((record) => !record.actual).length

  const mark = (id: number, startedAt: number, actual: ActualPerson | null) =>
    updateLog((log) => ({
      ...log,
      approaches: log.approaches.map((record) => (record.id === id && record.startedAt === startedAt ? { ...record, actual } : record)),
    }))

  const takeCapture = () => {
    if (!enrollment) return
    const result = recognition.capture()
    if ('problem' in result) {
      setEnrollment({ ...enrollment, problem: result.problem })
      return
    }
    const captures = [...enrollment.captures, result.descriptor]
    if (captures.length >= enrollmentPrompts.length) {
      recognition.saveProfile(enrollment.name, captures)
      setEnrollment(null)
    } else {
      setEnrollment({ ...enrollment, captures, problem: '' })
    }
  }

  const liveProblem = readout ? enrollmentProblem(readout.faces) : 'Start the camera first.'
  const steadyWords = !readout
    ? 'Camera off'
    : readout.steady
      ? readout.steady.state === 'match'
        ? readout.steady.name
        : stateLabels[readout.steady.state]
      : 'Deciding…'
  const best =
    readout && readout.decision.faceCount === 1
      ? Object.entries(readout.faces.find((face) => Object.keys(face.similarities).length > 0)?.similarities ?? {}).sort(
          (a, b) => b[1] - a[1],
        )
      : []

  return (
    <div className="ft-stack">
      <section className="panel">
        <h2>Camera</h2>
        <p className="ft-muted">
          Everything in this test happens on the tablet. No picture, and no number taken from one, is sent anywhere. Recognition
          is only ever a hint for the conversation test: it never unlocks Parent or records a chore.
        </p>
        <div className="ft-row">
          {recognition.phase === 'off' ? (
            <button type="button" className="primary-action ft-big" onClick={() => void recognition.start()}>
              Start recognition
            </button>
          ) : (
            <button type="button" className="danger-action ft-big" onClick={recognition.stop}>
              {recognition.phase === 'starting' ? 'Starting… (tap to cancel)' : 'Stop recognition'}
            </button>
          )}
          <label className="check-row">
            <input type="checkbox" checked={recognition.counting} onChange={(event) => recognition.setCounting(event.target.checked)} />
            <span>
              Count approaches
              <small>Each walk-up is logged for you to mark. Leave off while enrolling or trying things out.</small>
            </span>
          </label>
        </div>
        {recognition.phase === 'starting' && (
          <p className="ft-muted">Loading the face models. The first time takes several seconds.</p>
        )}
        {recognition.error && <p className="ft-error">{recognition.error}</p>}
        {recognition.simulated && <p className="ft-note">Pretend camera: a still image is standing in for the camera.</p>}

        <div className="ft-camera">
          <canvas ref={previewRef} className="ft-preview" aria-label="Camera preview" />
          <div className="ft-live">
            <p className="ft-readout" data-state={readout?.steady?.state ?? 'off'}>
              {steadyWords}
            </p>
            <dl className="ft-facts">
              <dt>Faces in view</dt>
              <dd>{readout ? readout.decision.faceCount : 'none'}</dd>
              <dt>This frame</dt>
              <dd>{readout ? stateLabels[readout.decision.state] : 'none'}</dd>
              <dt>Similarity</dt>
              <dd>
                {best.length > 0
                  ? best.map(([name, value]) => `${name} ${value.toFixed(2)}`).join(', ')
                  : profiles.length === 0
                    ? 'nobody enrolled'
                    : 'none'}
              </dd>
              <dt>Time to a steady answer</dt>
              <dd>{readout?.stableMs != null ? `${(readout.stableMs / 1000).toFixed(1)} s` : 'none yet'}</dd>
              <dt>Analysis time</dt>
              <dd>{readout ? `${Math.round(readout.ms)} ms a frame, ${readout.fps.toFixed(1)} frames a second` : 'none'}</dd>
              <dt>Camera brightness</dt>
              <dd>{readout ? `${Math.round(readout.brightness)} of 255, ${describeBrightness(readout.brightness)}` : 'none'}</dd>
              {recognition.engineInfo && (
                <>
                  <dt>Models loaded in</dt>
                  <dd>
                    {(recognition.engineInfo.loadMs / 1000).toFixed(1)} s ({recognition.engineInfo.backend})
                  </dd>
                </>
              )}
            </dl>
          </div>
        </div>
      </section>

      <section className="panel">
        <h2>Enrolled people</h2>
        <p className="ft-muted">
          Enrolling keeps six sets of numbers that describe a face, on this tablet only, for up to 30 days. No picture is kept.
          Anyone listed under "Who is taking part" on the Tablet tab can be enrolled, children and visitors included.
        </p>
        {people.length === 0 && <p className="ft-error">Nobody is listed yet. Add people under "Who is taking part" on the Tablet tab.</p>}
        <ul className="ft-list">
          {people.map((name) => {
            const profile = profiles.find((entry) => entry.name === name)
            return (
              <li key={name} className="ft-profile">
                <strong>{name}</strong>
                <span>
                  {profile
                    ? `${profile.captures.length} captures${profile.learned?.length ? `, ${profile.learned.length} learned at the tank since` : ''}, enrolled ${new Date(profile.createdAt).toLocaleDateString()}`
                    : 'not enrolled'}
                </span>
                <button
                  type="button"
                  className="ft-small"
                  disabled={!on || enrollment !== null}
                  onClick={() => setEnrollment({ name, agreed: false, captures: [], problem: '' })}
                >
                  {profile ? `Enroll ${name} again` : `Enroll ${name}`}
                </button>
                {profile && (
                  <>
                    <label className="ft-inline-check">
                      <input type="checkbox" checked={withheld.includes(name)} onChange={() => recognition.toggleWithheld(name)} />
                      Withhold (treat as an unknown visitor)
                    </label>
                    <button type="button" className="ft-small danger-action" onClick={() => recognition.forgetProfile(name)}>
                      Forget profile
                    </button>
                  </>
                )}
              </li>
            )
          })}
        </ul>
        {!on && <p className="ft-muted">Start recognition to enroll.</p>}

        {enrollment && (
          <div className="ft-enroll">
            <h3>Enrolling {enrollment.name}</h3>
            {!enrollment.agreed ? (
              <>
                {lab.isChild(enrollment.name) ? (
                  <p>
                    {enrollment.name} is a child, so this is a parent&rsquo;s decision. It stores numbers describing
                    {' '}{enrollment.name}&rsquo;s face on this tablet so the fish can recognise them. Where the talking tank is on,
                    it adds a few more of those numbers over time, as it sees {enrollment.name} in different light. No picture is
                    kept, nothing leaves the tablet, and Forget profile deletes all of it at any time.
                  </p>
                ) : (
                  <p>
                    {enrollment.name}, this stores numbers describing your face on this tablet so the lab can test whether it
                    recognises you. Where the talking tank is on, it adds a few more of those numbers over time, as it sees you
                    in different light. You can delete all of them at any time with Forget profile.
                  </p>
                )}
                <div className="ft-row">
                  <button type="button" className="primary-action ft-big" onClick={() => setEnrollment({ ...enrollment, agreed: true })}>
                    {lab.isChild(enrollment.name) ? `I am ${enrollment.name}'s parent and I agree` : `I am ${enrollment.name} and I agree`}
                  </button>
                  <button type="button" className="secondary-action" onClick={() => setEnrollment(null)}>
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="ft-readout">
                  {enrollment.captures.length + 1} of {enrollmentPrompts.length}: {enrollmentPrompts[enrollment.captures.length]}
                </p>
                <p className={liveProblem ? 'ft-error' : 'ft-good'}>{liveProblem ?? 'Good. Hold still and tap Capture.'}</p>
                {enrollment.problem && <p className="ft-error">{enrollment.problem}</p>}
                <div className="ft-row">
                  <button type="button" className="primary-action ft-big" onClick={takeCapture} disabled={Boolean(liveProblem)}>
                    Capture
                  </button>
                  <button type="button" className="secondary-action" onClick={() => setEnrollment(null)}>
                    Cancel
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Approaches</h2>
        <p className="ft-muted">
          With Count approaches on, walk up to the tablet, wait a moment, and walk away. Then tap who it really was. Each
          approach is scored once, from the first steady answer.
        </p>
        {recognition.openApproach && recognition.counting && (
          <p className="ft-note">Approach {recognition.openApproach.id} in progress: {answerWords(recognition.openApproach)}.</p>
        )}
        {unmarked > 0 && <p className="ft-note">{unmarked} waiting to be marked.</p>}
        <ol className="ft-approaches">
          {recent.map((record) => (
            <li key={`${record.id}-${record.startedAt}`}>
              <p>
                <strong>Approach {record.id}</strong>: the tablet {answerWords(record)}
                {record.changes > 0 ? `, then changed its mind ${record.changes} time${record.changes === 1 ? '' : 's'}` : ''}
                {record.brightness !== null ? `. Brightness ${Math.round(record.brightness)}.` : '.'}
              </p>
              {record.actual ? (
                <p>
                  <span className={`ft-outcome ft-outcome-${scoreApproach(record)}`}>{outcomeLabels[scoreApproach(record)]}</span>{' '}
                  <button type="button" className="ft-small" onClick={() => mark(record.id, record.startedAt, null)}>
                    Change
                  </button>
                </p>
              ) : (
                <div className="ft-row" role="group" aria-label={`Who was approach ${record.id}?`}>
                  {people.map((name) => (
                    <button key={name} type="button" className="secondary-action" onClick={() => mark(record.id, record.startedAt, { kind: 'person', name })}>
                      {name}
                    </button>
                  ))}
                  <button type="button" className="secondary-action" onClick={() => mark(record.id, record.startedAt, { kind: 'someone_else' })}>
                    Someone else
                  </button>
                  <button type="button" className="secondary-action" onClick={() => mark(record.id, record.startedAt, { kind: 'several' })}>
                    Several people
                  </button>
                  <button type="button" className="secondary-action" onClick={() => mark(record.id, record.startedAt, { kind: 'nobody' })}>
                    Nobody
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
        {lab.log.approaches.length === 0 && <p className="ft-muted">No approaches counted yet.</p>}
        {lab.log.approaches.length > 0 && (
          <>
            <dl className="ft-facts">
              <dt>Counted</dt>
              <dd>
                {summary.total} ({summary.marked} marked)
              </dd>
              <dt>Correct name</dt>
              <dd>
                {summary.counts.correct} of {summary.singleKnown}
              </dd>
              <dt>Wrong name or unknown visitor named</dt>
              <dd className={summary.confidentWrong > 0 ? 'ft-bad-text' : ''}>{summary.confidentWrong}</dd>
              <dt>Missed</dt>
              <dd>{summary.counts.missed}</dd>
              <dt>Typical time to a steady answer</dt>
              <dd>{summary.medianStableMs === null ? 'none' : `${(summary.medianStableMs / 1000).toFixed(1)} s`}</dd>
            </dl>
            <button
              type="button"
              className="ft-small danger-action"
              onClick={() => {
                if (window.confirm('Delete every counted approach?')) updateLog((log) => ({ ...log, approaches: [] }))
              }}
            >
              Clear all approaches
            </button>
          </>
        )}
      </section>

      <section className="panel">
        <h2>How sure the tablet has to be</h2>
        <label>
          Say the name at or above ({thresholds.match.toFixed(2)})
          <input type="range" min={0.4} max={0.9} step={0.01} value={thresholds.match} onChange={(event) => recognition.setThresholds({ match: Number(event.target.value) })} />
        </label>
        <label>
          Below this it is an unknown face ({thresholds.uncertain.toFixed(2)})
          <input type="range" min={0.2} max={0.8} step={0.01} value={thresholds.uncertain} onChange={(event) => recognition.setThresholds({ uncertain: Number(event.target.value) })} />
        </label>
        <label>
          Lead over the other adult ({thresholds.margin.toFixed(2)})
          <input type="range" min={0} max={0.3} step={0.01} value={thresholds.margin} onChange={(event) => recognition.setThresholds({ margin: Number(event.target.value) })} />
        </label>
        <p className="ft-muted">
          Raise the first slider if the tablet ever gives a wrong name. A missed match is cheap; a wrong name is not.
        </p>
      </section>
    </div>
  )
}
