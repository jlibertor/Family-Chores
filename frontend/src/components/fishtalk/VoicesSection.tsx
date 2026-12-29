// Talking fish lab, bet 1: audition the fish.

import { useEffect, useRef, useState } from 'react'

import {
  auditionLine,
  blindOrder,
  describeBlindTally,
  defaultVoiceStyles,
  emptyBlindTally,
  engineNames,
  fishIds,
  fishKinds,
  fishNames,
  openAiVoicePrefix,
  pitchRange,
  rateRange,
  ratingScales,
  recordBlindPlay,
  sampleLines,
  styleLimit,
  voiceEngines,
  type FishId,
  type FishVoiceSettings,
  type VoiceEngine,
} from './fishVoices.ts'
import { errorText, isAbort, type LabShared } from './labShared'
import { heardScore } from './selfTest.ts'
import { addUsage, ratingFor, setRating, spokenUsage, targets, utcDay } from './trialLog.ts'
import { tabletSpeech } from './voicePlayer'

type BlindRound = { listener: string; order: FishId[]; index: number; played: boolean }

export function VoicesSection({ lab }: { lab: LabShared }) {
  // The adults: only they stand as listeners and rate the voices.
  const { player, voices, setVoices, status, updateLog, listeners: people, onStopAll } = lab
  const [line, setLine] = useState(auditionLine)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  /** Set when an OpenAI voice said something other than the line it was given. */
  const [strayed, setStrayed] = useState('')
  const [tabletVoices, setTabletVoices] = useState<SpeechSynthesisVoice[]>([])
  const [listener, setListener] = useState(people[0] ?? '')
  const [round, setRound] = useState<BlindRound | null>(null)
  const runRef = useRef(0)
  const speech = tabletSpeech()
  const limit = status?.limits.speakChars ?? 400
  const cloudReady = Boolean(status?.enabled && status.voice.available)
  const openAi = status?.voice.openai
  const openAiReady = Boolean(status?.enabled && openAi?.available)
  const engineReady = (engine: VoiceEngine) =>
    engine === 'cloud' ? cloudReady : engine === 'openai' ? openAiReady : speech !== 'none'

  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const read = () => setTabletVoices(window.speechSynthesis.getVoices())
    window.speechSynthesis.addEventListener('voiceschanged', read)
    const first = window.setTimeout(read, 0)
    return () => {
      window.clearTimeout(first)
      window.speechSynthesis.removeEventListener('voiceschanged', read)
    }
  }, [])

  useEffect(
    () =>
      onStopAll(() => {
        runRef.current += 1
        setBusy(null)
      }),
    [onStopAll],
  )

  const change = (fish: FishId, next: (current: FishVoiceSettings) => FishVoiceSettings) =>
    setVoices((current) => ({ ...current, [fish]: next(current[fish]) }))

  /** Plays one line and counts what it cost. Returns false if it was cut off or failed. */
  const say = async (fish: FishId, text: string, tag: string): Promise<boolean> => {
    setError('')
    setStrayed('')
    setBusy(tag)
    const run = (runRef.current += 1)
    try {
      const outcome = await player.speak(text, voices[fish])
      const used = spokenUsage(outcome)
      if (used) {
        updateLog((log) => addUsage(log, utcDay(Date.now()), used))
        lab.refreshStatus()
      }
      // OpenAI's voice is a model reading the line, and it can stray from it.
      if (outcome.spoken !== null && heardScore(text, outcome.spoken) < 1) {
        setStrayed(`${fishNames[fish]}'s voice did not keep to the line. It said: "${outcome.spoken || 'nothing'}"`)
      }
      return outcome.finished
    } catch (speakError) {
      if (!isAbort(speakError)) setError(errorText(speakError))
      return false
    } finally {
      if (run === runRef.current) setBusy(null)
    }
  }

  const playTen = async (fish: FishId) => {
    const tag = `ten-${fish}`
    for (const text of sampleLines[fish]) {
      const finished = await say(fish, text, tag)
      if (!finished) return
      setBusy(tag)
      await new Promise((resolve) => window.setTimeout(resolve, 350))
    }
    setBusy(null)
  }

  const stop = () => {
    runRef.current += 1
    player.stop()
    setBusy(null)
  }

  const startRound = () => {
    if (!listener) return
    setRound({ listener, order: blindOrder(targets.blindPlays), index: 0, played: false })
  }

  const playHidden = async () => {
    if (!round) return
    const fish = round.order[round.index]
    setRound({ ...round, played: true })
    await say(fish, line.trim() || auditionLine, 'blind')
  }

  const answer = (guess: FishId) => {
    if (!round) return
    const actual = round.order[round.index]
    updateLog((log) => ({
      ...log,
      blind: { ...log.blind, [round.listener]: recordBlindPlay(log.blind[round.listener] ?? emptyBlindTally(), actual, guess) },
    }))
    const next = round.index + 1
    setRound(next >= round.order.length ? null : { ...round, index: next, played: false })
  }

  const clearBlind = (who: string) =>
    updateLog((log) => ({ ...log, blind: Object.fromEntries(Object.entries(log.blind).filter(([name]) => name !== who)) }))

  const text = line.trim()
  const tooLong = text.length > limit
  const tenChars = (fish: FishId) => sampleLines[fish].reduce((sum, sample) => sum + sample.length, 0)

  return (
    <div className="ft-stack">
      {error && <p className="ft-error">{error}</p>}
      {strayed && <p className="ft-error">{strayed}</p>}

      <section className="panel">
        <h2>The line</h2>
        <p className="ft-muted">Every character says the same words, so the only difference is the voice.</p>
        <textarea className="ft-notes" rows={2} value={line} onChange={(event) => setLine(event.target.value)} />
        <p className={tooLong ? 'ft-error' : 'ft-muted'}>
          {text.length} of {limit} characters.{' '}
          <button type="button" className="ft-small" onClick={() => setLine(auditionLine)}>
            Use the standard line
          </button>
        </p>
      </section>

      <div className="ft-two">
        {fishIds.map((fish) => {
          const settings = voices[fish]
          const engineUnavailable = !engineReady(settings.engine)
          return (
            <section className="panel" key={fish}>
              <h2>
                {fishNames[fish]} <small className="ft-kind">{fishKinds[fish]}</small>
              </h2>
              <div className="ft-choice" role="group" aria-label={`${fishNames[fish]} voice engine`}>
                {voiceEngines.map((engine) => (
                  <button
                    key={engine}
                    type="button"
                    aria-pressed={settings.engine === engine}
                    className={settings.engine === engine ? 'ft-chosen' : ''}
                    onClick={() => change(fish, (current) => ({ ...current, engine }))}
                  >
                    {engineNames[engine]}
                  </button>
                ))}
              </div>
              <p className="ft-muted">
                The engine picked here is the one {fishNames[fish]} keeps for the conversation test.
              </p>

              {settings.engine === 'openai' ? (
                <>
                  <label>
                    Voice
                    <select
                      value={settings.openai.voice}
                      onChange={(event) => {
                        const voice = event.target.value
                        change(fish, (current) => ({ ...current, openai: { ...current.openai, voice } }))
                      }}
                    >
                      {(openAi?.voices.length
                        ? openAi.voices
                        : [{ id: settings.openai.voice, name: settings.openai.voice.slice(openAiVoicePrefix.length), note: '' }]
                      ).map(
                        (voice) => (
                          <option key={voice.id} value={voice.id}>
                            {voice.name}
                            {voice.note ? `: ${voice.note}` : ''}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <label>
                    How {fishNames[fish]} should sound ({settings.openai.style.length} of {styleLimit})
                    <textarea
                      className="ft-notes"
                      rows={4}
                      maxLength={styleLimit}
                      value={settings.openai.style}
                      onChange={(event) => {
                        const style = event.target.value
                        change(fish, (current) => ({ ...current, openai: { ...current.openai, style } }))
                      }}
                    />
                  </label>
                  <p className="ft-muted">
                    Describe the voice in plain words: pitch, pace, mood, who it is like. Each new wording is a new paid clip.{' '}
                    <button
                      type="button"
                      className="ft-small"
                      onClick={() =>
                        change(fish, (current) => ({ ...current, openai: { ...current.openai, style: defaultVoiceStyles[fish] } }))
                      }
                    >
                      Use the starting direction
                    </button>
                  </p>
                  <label>
                    Speed and pitch ({settings.openai.rate.toFixed(2)})
                    <input
                      type="range"
                      {...rateRange}
                      value={settings.openai.rate}
                      onChange={(event) => {
                        const rate = Number(event.target.value)
                        change(fish, (current) => ({ ...current, openai: { ...current.openai, rate } }))
                      }}
                    />
                  </label>
                  {!openAiReady && (
                    <p className="ft-error">
                      The OpenAI voice is not set up. It needs an OPENAI_API_KEY secret on the chores server.
                    </p>
                  )}
                </>
              ) : settings.engine === 'cloud' ? (
                <>
                  <label>
                    Voice
                    <select
                      value={settings.cloud.voice}
                      onChange={(event) => {
                        const voice = event.target.value
                        change(fish, (current) => ({ ...current, cloud: { ...current.cloud, voice } }))
                      }}
                    >
                      {(status?.voice.voices ?? [{ id: settings.cloud.voice, gender: '', accent: '', traits: '' }]).map((voice) => (
                        <option key={voice.id} value={voice.id}>
                          {voice.id}
                          {voice.traits ? `: ${voice.gender}, ${voice.accent}, ${voice.traits}` : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Speed and pitch ({settings.cloud.rate.toFixed(2)})
                    <input
                      type="range"
                      {...rateRange}
                      value={settings.cloud.rate}
                      onChange={(event) => {
                        const rate = Number(event.target.value)
                        change(fish, (current) => ({ ...current, cloud: { ...current.cloud, rate } }))
                      }}
                    />
                  </label>
                  {!cloudReady && <p className="ft-error">The cloud voice is not available right now.</p>}
                </>
              ) : (
                <>
                  {speech === 'browser' && (
                    <label>
                      Voice
                      <select
                        value={settings.tablet.voiceURI ?? ''}
                        onChange={(event) => {
                          const voiceURI = event.target.value || null
                          change(fish, (current) => ({ ...current, tablet: { ...current.tablet, voiceURI } }))
                        }}
                      >
                        <option value="">The tablet's default voice</option>
                        {tabletVoices.map((voice) => (
                          <option key={voice.voiceURI} value={voice.voiceURI}>
                            {voice.name} ({voice.lang})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Speed ({settings.tablet.rate.toFixed(2)})
                    <input
                      type="range"
                      {...rateRange}
                      value={settings.tablet.rate}
                      onChange={(event) => {
                        const rate = Number(event.target.value)
                        change(fish, (current) => ({ ...current, tablet: { ...current.tablet, rate } }))
                      }}
                    />
                  </label>
                  {speech === 'browser' && (
                    <label>
                      Pitch ({settings.tablet.pitch.toFixed(2)})
                      <input
                        type="range"
                        {...pitchRange}
                        value={settings.tablet.pitch}
                        onChange={(event) => {
                          const pitch = Number(event.target.value)
                          change(fish, (current) => ({ ...current, tablet: { ...current.tablet, pitch } }))
                        }}
                      />
                    </label>
                  )}
                  {speech === 'fully' && <p className="ft-muted">Fully Kiosk's speech takes no pitch or voice choice from the page.</p>}
                  {speech === 'none' && <p className="ft-error">This browser has no built-in voice.</p>}
                </>
              )}

              <button
                type="button"
                className="primary-action ft-big"
                onClick={() => void say(fish, text || auditionLine, `play-${fish}`)}
                disabled={busy !== null || tooLong || engineUnavailable}
              >
                {busy === `play-${fish}` ? 'Speaking…' : `Play ${fishNames[fish]}`}
              </button>
              <button
                type="button"
                className="secondary-action"
                onClick={() => void playTen(fish)}
                disabled={busy !== null || engineUnavailable}
              >
                {busy === `ten-${fish}` ? 'Playing ten lines…' : 'Play ten lines in a row'}
              </button>
              {settings.engine === 'cloud' && (
                <p className="ft-muted">
                  Ten lines are about {tenChars(fish)} characters of cloud voice the first time; replays are free.
                </p>
              )}
              {settings.engine === 'openai' && (
                <p className="ft-muted">
                  The OpenAI voice arrives whole, so a new line takes a few seconds to start. Ten lines are ten paid clips the
                  first time; replays are free, and none of it uses Cloudflare's daily allowance.
                </p>
              )}
            </section>
          )
        })}
      </div>

      {busy !== null && (
        <button type="button" className="danger-action ft-big" onClick={stop}>
          Stop speaking
        </button>
      )}

      <section className="panel">
        <h2>Blind round</h2>
        <p className="ft-muted">
          The listener stands across the kitchen and cannot see the screen. Play the hidden fish, ask who it was, and tap their
          answer. {targets.blindPlays} plays, shuffled, the same line each time.
        </p>
        {people.length === 0 && <p className="ft-error">Mark at least one family member as an adult to record listeners.</p>}
        {!round && (
          <div className="ft-row">
            <label>
              Listener
              <select value={listener} onChange={(event) => setListener(event.target.value)}>
                {people.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
            <button type="button" className="primary-action" onClick={startRound} disabled={!listener || busy !== null}>
              Start a blind round
            </button>
          </div>
        )}
        {round && (
          <div className="ft-blind">
            <p className="ft-readout">
              {round.listener}: play {round.index + 1} of {round.order.length}
            </p>
            <button type="button" className="primary-action ft-big" onClick={() => void playHidden()} disabled={busy !== null}>
              {busy === 'blind' ? 'Speaking…' : round.played ? 'Play it again' : 'Play the hidden fish'}
            </button>
            <p>Who did {round.listener} say it was?</p>
            <div className="ft-row">
              {fishIds.map((fish) => (
                <button key={fish} type="button" className="secondary-action ft-big" onClick={() => answer(fish)} disabled={!round.played || busy !== null}>
                  {fishNames[fish]}
                </button>
              ))}
            </div>
            <button type="button" className="ft-small" onClick={() => setRound(null)}>
              Abandon this round
            </button>
          </div>
        )}
        <ul className="ft-list">
          {people.map((name) => {
            const tally = lab.log.blind[name]
            return (
              <li key={name}>
                <strong>{name}</strong>:{' '}
                {tally ? `${tally.correct} of ${tally.plays} correct (${describeBlindTally(tally)})` : 'not tried'}
                {tally && (
                  <button type="button" className="ft-small" onClick={() => clearBlind(name)}>
                    Clear
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="panel">
        <h2>Ratings</h2>
        <p className="ft-muted">After hearing ten lines in a row, each adult scores each fish from 1 (poor) to 5 (great).</p>
        {people.map((name) => (
          <div key={name} className="ft-rating-person">
            <h3>{name}</h3>
            {fishIds.map((fish) => {
              const rating = ratingFor(lab.log, name, fish)
              return (
                <div key={fish} className="ft-rating-fish">
                  <strong>{fishNames[fish]}</strong>
                  {ratingScales.map((scale) => (
                    <div key={scale} className="ft-scale" role="group" aria-label={`${name}: ${fishNames[fish]} ${scale}`}>
                      <span>{scale}</span>
                      {[1, 2, 3, 4, 5].map((score) => (
                        <button
                          key={score}
                          type="button"
                          aria-pressed={rating[scale] === score}
                          className={rating[scale] === score ? 'ft-chosen' : ''}
                          onClick={() => updateLog((log) => setRating(log, name, fish, { [scale]: score }))}
                        >
                          {score}
                        </button>
                      ))}
                    </div>
                  ))}
                  <div className="ft-scale" role="group" aria-label={`${name}: ${fishNames[fish]} annoying after ten replies`}>
                    <span>annoying after ten?</span>
                    {[
                      ['No', false],
                      ['Yes', true],
                    ].map(([label, value]) => (
                      <button
                        key={String(label)}
                        type="button"
                        aria-pressed={rating.annoying === value}
                        className={rating.annoying === value ? 'ft-chosen' : ''}
                        onClick={() => updateLog((log) => setRating(log, name, fish, { annoying: value as boolean }))}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </section>
    </div>
  )
}
