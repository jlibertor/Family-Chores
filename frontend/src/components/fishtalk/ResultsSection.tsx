// Talking fish lab: the scorecard, and Proceed / Revise / Drop for each bet.

import { useState } from 'react'

import type { SavedResults } from './labApi'
import { errorText, type LabShared } from './labShared'
import {
  betNames,
  bets,
  buildSummary,
  conversationChecks,
  costPerTenTurns,
  emptyDayUsage,
  emptyTrialLog,
  neuronsFor,
  parseTrialLog,
  prices,
  recognitionChecks,
  replyPrice,
  utcDay,
  verdicts,
  voiceChecks,
  type Bet,
  type TargetCheck,
} from './trialLog.ts'

export type SaveState = { state: 'idle' | 'saving' | 'saved' | 'failed'; at: string | null; error: string }

function Checks({ checks }: { checks: readonly TargetCheck[] }) {
  return (
    <table className="ft-checks">
      <thead>
        <tr>
          <th scope="col">Measure</th>
          <th scope="col">So far</th>
          <th scope="col">Target</th>
          <th scope="col">Result</th>
        </tr>
      </thead>
      <tbody>
        {checks.map((check) => (
          <tr key={check.label}>
            <th scope="row">{check.label}</th>
            <td>{check.value}</td>
            <td>{check.target}</td>
            <td className={check.pass === null ? 'ft-muted' : check.pass ? 'ft-good' : 'ft-bad-text'}>
              {check.pass === null ? 'No data yet' : check.pass ? 'Met' : 'Not met'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function ResultsSection({ lab, save, onSaveNow }: { lab: LabShared; save: SaveState; onSaveNow: () => void }) {
  // The scorecard is the adults' verdict, so it is read against them only.
  const { log, updateLog, listeners: people, status, api } = lab
  const [copied, setCopied] = useState('')
  const [remote, setRemote] = useState<SavedResults | null | 'none'>(null)
  const [remoteError, setRemoteError] = useState('')
  const model = status?.conversation.model ?? ''
  const price = replyPrice(model)
  const [today] = useState(() => utcDay(Date.now()))
  const todayUse = { ...emptyDayUsage(), ...log.usage[today] }
  const neurons = neuronsFor(todayUse, price)
  const tenTurns = costPerTenTurns(log.turns, price)
  const summary = buildSummary(log, { listeners: people, host: lab.host.host, model, today })

  const checks: Record<Bet, TargetCheck[]> = {
    voices: voiceChecks(log, people),
    recognition: recognitionChecks(log),
    conversation: conversationChecks(log, price),
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summary)
      setCopied('Copied.')
    } catch {
      setCopied('Copying is blocked here. Select the text below instead.')
    }
  }

  const loadRemote = async () => {
    setRemoteError('')
    try {
      setRemote((await api.loadResults()) ?? 'none')
    } catch (error) {
      setRemoteError(errorText(error))
    }
  }

  return (
    <div className="ft-stack">
      {bets.map((bet) => (
        <section className="panel" key={bet}>
          <h2>{betNames[bet]}</h2>
          <Checks checks={checks[bet]} />
          <div className="ft-scale" role="group" aria-label={`${betNames[bet]} decision`}>
            <span>Decision</span>
            {verdicts.map((verdict) => (
              <button
                key={verdict}
                type="button"
                aria-pressed={log.verdicts[bet] === verdict}
                className={`ft-verdict ${log.verdicts[bet] === verdict ? 'ft-chosen' : ''}`}
                onClick={() =>
                  updateLog((current) => ({
                    ...current,
                    verdicts: { ...current.verdicts, [bet]: current.verdicts[bet] === verdict ? null : verdict },
                  }))
                }
              >
                {verdict[0].toUpperCase() + verdict.slice(1)}
              </button>
            ))}
          </div>
          <textarea
            className="ft-notes"
            rows={2}
            placeholder={`Notes on ${betNames[bet].toLowerCase()}: wrong-name examples, what annoyed, what delighted…`}
            value={log.notes[bet]}
            onChange={(event) => {
              const text = event.target.value
              updateLog((current) => ({ ...current, notes: { ...current.notes, [bet]: text } }))
            }}
          />
        </section>
      ))}

      <section className="panel">
        <h2>Cloud use</h2>
        <dl className="ft-facts">
          <dt>Today's free allowance (resets midnight UTC)</dt>
          <dd className={neurons > prices.freeNeuronsPerDay * 0.8 ? 'ft-bad-text' : ''}>
            about {Math.round(neurons).toLocaleString()} of {prices.freeNeuronsPerDay.toLocaleString()} Workers AI neurons
          </dd>
          <dt>Today</dt>
          <dd>
            {todayUse.speakChars} characters of cloud voice, {Math.round(todayUse.transcribeSeconds)} s transcribed,{' '}
            {todayUse.replyCalls} replies
          </dd>
          <dt>Calls today (server count)</dt>
          <dd>{status ? `${status.usage.calls} of ${status.limits.dailyCalls}` : 'unknown'}</dd>
          <dt>Cost per ten turns, at list price</dt>
          <dd>{tenTurns === null ? 'no turns yet' : `${(tenTurns * 100).toFixed(1)} cents`}</dd>
        </dl>
        <p className="ft-muted">
          The cloud voice is most of it: about 2.7 neurons a character, so a day covers roughly 33 short spoken replies. Replays
          of a line already fetched are free. Estimates from list prices checked {prices.checkedOn}.
        </p>
      </section>

      <section className="panel">
        <h2>Write-up</h2>
        <p className="ft-muted">
          Scores, ratings, timings and notes only. No transcript, recording, picture or face data is ever part of this.
        </p>
        <p className={save.state === 'failed' ? 'ft-error' : 'ft-muted'} aria-live="polite">
          {!status?.resultsStore && 'Kept on this device only.'}
          {status?.resultsStore && save.state === 'idle' && 'Saved with the household so it can be read from another device.'}
          {status?.resultsStore && save.state === 'saving' && 'Saving…'}
          {status?.resultsStore && save.state === 'saved' && `Saved with the household at ${save.at ? new Date(save.at).toLocaleTimeString() : ''}.`}
          {save.state === 'failed' && `Could not save: ${save.error}`}
        </p>
        <div className="ft-row">
          <button type="button" className="primary-action" onClick={() => void copy()}>
            Copy the write-up
          </button>
          {status?.resultsStore && (
            <button type="button" className="secondary-action" onClick={onSaveNow} disabled={save.state === 'saving'}>
              Save now
            </button>
          )}
          {status?.resultsStore && (
            <button type="button" className="secondary-action" onClick={() => void loadRemote()}>
              Show the saved results
            </button>
          )}
        </div>
        {copied && <p className="ft-muted">{copied}</p>}
        <pre className="ft-summary">{summary}</pre>

        {remoteError && <p className="ft-error">{remoteError}</p>}
        {remote === 'none' && <p className="ft-muted">Nothing has been saved yet.</p>}
        {remote && remote !== 'none' && (
          <div className="ft-remote">
            <h3>
              Saved {new Date(remote.savedAt).toLocaleString()} from {remote.host || 'an unnamed device'}
            </h3>
            <pre className="ft-summary">{remote.summary}</pre>
            <button
              type="button"
              className="secondary-action"
              onClick={() => {
                if (!window.confirm('Replace the results on this device with the saved ones?')) return
                const loaded = parseTrialLog(JSON.stringify(remote.log), new Date().toISOString())
                updateLog(() => loaded)
              }}
            >
              Use these results on this device
            </button>
          </div>
        )}
      </section>

      <section className="panel">
        <h2>Start over</h2>
        <button
          type="button"
          className="danger-action"
          onClick={() => {
            if (window.confirm('Delete all scores, ratings, timings and notes on this device?')) {
              updateLog(() => emptyTrialLog(new Date().toISOString()))
            }
          }}
        >
          Reset trial data
        </button>
        <p className="ft-muted">Face profiles are separate: forget them in the Recognition section.</p>
      </section>
    </div>
  )
}
