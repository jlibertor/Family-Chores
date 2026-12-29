// Talking fish lab: the "Talking tank" tab. This is where a parent switches
// the talking tank on for a tablet, sets its hours and its daily spending
// cap, sees and switches off the tablets it is on for, and reads back what
// was said to the tank. Everything here is behind the parent PIN.
// (worker/src/tankTalk.ts has the server's half; ./TalkingTank.tsx runs it.)

import { useCallback, useEffect, useState } from 'react'

import { householdClock } from '../aquarium/hungryLines.ts'
import { fishNames } from './fishVoices.ts'
import { errorText, type LabShared } from './labShared'
import {
  clockLabel,
  openHouseEnds,
  parseKidLog,
  readTankDevice,
  talkLogText,
  talkOutcomeNotes,
  tankDeviceKey,
  tankKidLogKey,
  type KidLog,
  type TalkLogEntry,
  type TankDevice,
} from './tankTalk.ts'

type Overview = {
  settings: { from: string; until: string; cap_cents: number }
  devices: { id: string; name: string; created_at: string }[]
  today: { day: string; spent_cents: number; turns: number }
  openai: boolean
  limits: { maxDevices: number; maxCapCents: number }
  /** An open house: until `until` the hours do not apply and `cap_cents` (double the usual) is the day's cap. */
  open_house?: { until: number | null; cap_cents: number; max_hours: number }
}

/** A page of the record of what was said to the tank. */
type TalkLogPage = { entries: TalkLogEntry[]; more: boolean; keep_days: number }

/** How long an open house started here lasts. */
const openHouseHours = 48

const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`

const readLocalDevice = (): TankDevice | null => {
  try {
    return readTankDevice(window.localStorage)
  } catch {
    return null
  }
}

const readKidLog = (): KidLog => {
  const day = householdClock(Date.now()).day
  try {
    return parseKidLog(window.localStorage.getItem(tankKidLogKey), day)
  } catch {
    return { day, entries: [] }
  }
}

export function TankTalkSection({ lab, apiBaseUrl, pin }: { lab: LabShared; apiBaseUrl: string; pin: string }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<TankDevice | null>(readLocalDevice)
  const [name, setName] = useState('Kitchen tablet')
  const [draft, setDraft] = useState<{ from: string; until: string; cap: string } | null>(null)
  const [kidLog, setKidLog] = useState<KidLog>(readKidLog)
  const [talkLog, setTalkLog] = useState<TalkLogPage | null>(null)

  const call = useCallback(
    async (path: string, init: RequestInit = {}) => {
      const response = await fetch(`${apiBaseUrl}/api/admin/tank-talk${path}`, {
        ...init,
        headers: { 'Content-Type': 'application/json', 'X-Parent-Pin': pin, ...init.headers },
      })
      const body = (await response.json()) as Overview & { ok: boolean; error?: string; key?: string; device?: { id: string; name: string } }
      if (!response.ok) throw new Error(body.error ?? `The server answered ${response.status}.`)
      return body
    },
    [apiBaseUrl, pin],
  )

  const load = useCallback(async () => {
    try {
      setOverview(await call(''))
      setError('')
    } catch (loadError) {
      setError(errorText(loadError))
    }
  }, [call])

  /** The record of what was said, newest first; `older` adds the next page to what is shown. */
  const loadTalkLog = useCallback(
    async (older = false) => {
      try {
        const last = older ? talkLog?.entries.at(-1)?.id : undefined
        const page = (await call(`/log?limit=100${last ? `&before=${last}` : ''}`)) as unknown as TalkLogPage
        setTalkLog((current) => (older && current ? { ...page, entries: [...current.entries, ...page.entries] } : page))
        setError('')
      } catch (loadError) {
        setError(errorText(loadError))
      }
    },
    [call, talkLog],
  )

  useEffect(() => {
    const first = window.setTimeout(() => {
      void load()
      void loadTalkLog()
    }, 0)
    return () => window.clearTimeout(first)
    // Once, when the tab opens: `loadTalkLog` changes with every page it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await work()
    } catch (workError) {
      setError(errorText(workError))
    } finally {
      setBusy(false)
    }
  }

  const switchOn = () =>
    run(async () => {
      const made = await call('/devices', { method: 'POST', body: JSON.stringify({ name }) })
      if (!made.key || !made.device) throw new Error('The server did not hand over a key.')
      const device: TankDevice = { id: made.device.id, name: made.device.name, key: made.key }
      window.localStorage.setItem(tankDeviceKey, JSON.stringify(device))
      setLocal(device)
      setOverview(made)
      setNotice('The talking tank is on for this tablet. Go back to the tank to see it: look for the small mark in the corner.')
    })

  const switchOff = (id: string) =>
    run(async () => {
      setOverview(await call(`/devices/${id}`, { method: 'DELETE' }))
      if (local?.id === id) {
        window.localStorage.removeItem(tankDeviceKey)
        setLocal(null)
      }
      setNotice('Switched off. That tablet can no longer ask the server for anything.')
    })

  const settings = overview?.settings
  const shown = draft ?? (settings ? { from: settings.from, until: settings.until, cap: (settings.cap_cents / 100).toFixed(2) } : null)
  const capCents = shown ? Math.round(Number(shown.cap) * 100) : Number.NaN
  const draftOk = Boolean(shown) && shown!.until > shown!.from && Number.isFinite(capCents) && capCents >= 0 && capCents <= (overview?.limits.maxCapCents ?? 2000)

  const saveSettings = () =>
    run(async () => {
      if (!shown) return
      setOverview(await call('/settings', { method: 'PUT', body: JSON.stringify({ from: shown.from, until: shown.until, cap_cents: capCents }) }))
      setDraft(null)
      setNotice('Saved. An open tank picks it up within a minute.')
    })

  const openHouseUntil = overview?.open_house?.until ?? null
  const capToday = overview?.open_house?.cap_cents ?? settings?.cap_cents ?? 0

  const setOpenHouse = (hours: number) =>
    run(async () => {
      setOverview(await call('/open-house', { method: 'PUT', body: JSON.stringify({ hours }) }))
      setNotice(
        hours > 0
          ? `Open house: for ${hours} hours the tank talks at any hour and the daily cap is doubled. An open tank picks it up within a minute.`
          : 'The open house is over. The hours and the cap below apply again.',
      )
    })

  // A device this browser still holds a key for, but the server no longer lists: switched off from elsewhere.
  const orphaned = local !== null && overview !== null && !overview.devices.some((device) => device.id === local.id)
  const enrolled = lab.recognition.profiles.length

  return (
    <div className="ft-stack">
      {error && <p className="ft-error">{error}</p>}
      {notice && <p className="ft-note">{notice}</p>}

      <section className="panel">
        <h2>The talking tank</h2>
        <p className="ft-muted">
          On a tablet where this is switched on, the tank itself watches for the people enrolled on that tablet, with no PIN
          and no button. When it recognises one of them a character swims up to the glass and waits. It never speaks first:
          talk to it and it answers, say nothing and it says nothing. Anyone it does not recognise gets the same silent visit,
          and is not listened to. A small mark in the corner of the tank says what it is doing; tapping the mark pauses it for
          an hour.
        </p>
        {overview && !overview.openai && (
          <p className="ft-error">The chores server has no OpenAI key, so the tank cannot talk.</p>
        )}
        {enrolled === 0 && <p className="ft-error">Nobody is enrolled on this tablet yet, so everyone would be a guest. Enroll faces on the Recognition tab first.</p>}

        <h3>This tablet</h3>
        {local && !orphaned ? (
          <>
            <p>
              On for this tablet, as <strong>{local.name || 'a tablet'}</strong>. {enrolled} {enrolled === 1 ? 'person is' : 'people are'} enrolled
              here.
            </p>
            <button type="button" className="danger-action" disabled={busy} onClick={() => void switchOff(local.id)}>
              Switch the talking tank off for this tablet
            </button>
          </>
        ) : (
          <>
            {orphaned && <p className="ft-error">This tablet was switched off from another device. Switch it on again here if you want it back.</p>}
            <div className="ft-row">
              <input className="ft-typed" type="text" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} aria-label="A name for this tablet" />
              <button type="button" className="primary-action" disabled={busy || !overview} onClick={() => void switchOn()}>
                Switch the talking tank on for this tablet
              </button>
            </div>
            <p className="ft-muted">
              This puts a key in this browser that lets the tank ask the server for hearing and replies, inside the hours and the
              cap below, and nothing else. It needs the camera and microphone allowed for this site.
            </p>
          </>
        )}
      </section>

      <section className="panel">
        <h2>Hours and spending</h2>
        {shown && overview ? (
          <>
            <p className="ft-muted">
              Now: {clockLabel(overview.settings.from)} to {clockLabel(overview.settings.until)}, up to {dollars(overview.settings.cap_cents)} a day.
              Outside the hours the camera and microphone are off. Past the cap the tank stops listening until the next day; a
              character still comes up to look. A spoken reply costs about a cent. Times are household (Pacific) time.
            </p>
            <div className="ft-row">
              <label>
                From
                <input type="time" value={shown.from} onChange={(event) => setDraft({ ...shown, from: event.target.value })} />
              </label>
              <label>
                Until
                <input type="time" value={shown.until} onChange={(event) => setDraft({ ...shown, until: event.target.value })} />
              </label>
              <label>
                Most to spend in a day ($)
                <input type="number" min={0} max={overview.limits.maxCapCents / 100} step={0.5} value={shown.cap} onChange={(event) => setDraft({ ...shown, cap: event.target.value })} />
              </label>
              <button type="button" className="primary-action" disabled={busy || !draft || !draftOk} onClick={() => void saveSettings()}>
                Save
              </button>
            </div>
            {draft && !draftOk && <p className="ft-error">The hours must end later than they start, and the cap must be from $0 to {dollars(overview.limits.maxCapCents)}.</p>}
            {openHouseUntil !== null ? (
              <p className="ft-note">
                <strong>Open house until {openHouseEnds(openHouseUntil)}.</strong> Until then the tank talks at any hour, and the most it can spend
                in a day is {dollars(capToday)} instead of {dollars(overview.settings.cap_cents)}. After that the hours and the cap above apply
                again by themselves.{' '}
                <button type="button" className="ft-small" disabled={busy} onClick={() => void setOpenHouse(0)}>
                  End the open house now
                </button>
              </p>
            ) : (
              <p className="ft-muted">
                <button type="button" className="ft-small" disabled={busy} onClick={() => void setOpenHouse(openHouseHours)}>
                  Start a {openHouseHours}-hour open house
                </button>{' '}
                For two days the tank talks at any hour and the daily cap is doubled. Then both go back by themselves.
              </p>
            )}
            <p>
              Today ({overview.today.day}): {dollars(overview.today.spent_cents)} of {dollars(capToday)} spent, {overview.today.turns}{' '}
              spoken {overview.today.turns === 1 ? 'reply' : 'replies'}.{' '}
              <button type="button" className="ft-small" disabled={busy} onClick={() => void load()}>
                Refresh
              </button>
            </p>
          </>
        ) : (
          <p className="ft-muted">Loading…</p>
        )}
      </section>

      <section className="panel">
        <h2>Tablets it is on for</h2>
        {overview && overview.devices.length === 0 && <p className="ft-muted">None.</p>}
        <ul className="ft-list">
          {overview?.devices.map((device) => (
            <li key={device.id} className="ft-profile">
              <strong>{device.name}</strong>
              <span>
                since {new Date(device.created_at).toLocaleDateString()}
                {local?.id === device.id ? ' (this tablet)' : ''}
              </span>
              <button type="button" className="ft-small" disabled={busy} onClick={() => void switchOff(device.id)}>
                Switch off
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel">
        <h2>What was said to the fish</h2>
        <p className="ft-muted">
          Every sentence the tank heard from someone it recognised, who was at the tank, and what was answered. Kept on the
          chores server for {talkLog?.keep_days ?? 30} days and then removed. It can be read only here, behind the PIN, and
          it includes what children say.
        </p>
        {talkLog === null && <p className="ft-muted">Loading…</p>}
        {talkLog !== null && talkLog.entries.length === 0 && <p className="ft-muted">Nothing yet.</p>}
        <ol className="ft-transcript">
          {(talkLog?.entries ?? []).map((entry) => (
            <li key={entry.id}>
              <p>
                <strong>{entry.who || 'Someone'}</strong>
                {entry.child ? ' (child)' : ''},{' '}
                {new Date(entry.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}: {entry.heard}
              </p>
              {entry.outcome === 'no_words' || entry.outcome === 'failed' ? (
                <p className="ft-muted">{talkOutcomeNotes[entry.outcome]}</p>
              ) : (
                <p>
                  <strong>{(fishNames as Record<string, string>)[entry.fish] ?? (entry.fish || 'The tank')}</strong>
                  {entry.outcome === 'recorded' ? <small> ({talkOutcomeNotes.recorded})</small> : null}: {entry.reply}
                </p>
              )}
            </li>
          ))}
        </ol>
        <div className="ft-row">
          <button type="button" className="secondary-action" onClick={() => void loadTalkLog()}>
            Refresh
          </button>
          {talkLog?.more && (
            <button type="button" className="secondary-action" onClick={() => void loadTalkLog(true)}>
              Show older
            </button>
          )}
          <button
            type="button"
            className="secondary-action"
            disabled={!talkLog || talkLog.entries.length === 0}
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(talkLogText(talkLog?.entries ?? [], fishNames))
                setNotice('Copied what is shown, oldest first.')
              })
            }
          >
            Copy what is shown
          </button>
          <button
            type="button"
            className="secondary-action"
            disabled={busy || !talkLog || talkLog.entries.length === 0}
            onClick={() => {
              if (!window.confirm('Remove everything in the record of what was said? This cannot be undone.')) return
              void run(async () => {
                setTalkLog((await call('/log', { method: 'DELETE' })) as unknown as TalkLogPage)
                setNotice('The record is empty.')
              })
            }}
          >
            Clear the record
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Today's talk with children, on this tablet</h2>
        <p className="ft-muted">
          What was said and answered today while an enrolled child was at the tank, as this tablet kept it. This copy is in
          this browser only and is gone when the day changes. The same talk is also in the record above.
        </p>
        {kidLog.entries.length === 0 && <p className="ft-muted">Nothing today.</p>}
        <ol className="ft-transcript">
          {kidLog.entries.map((entry) => (
            <li key={`${entry.at}-${entry.child}`}>
              <p>
                <strong>{entry.child}</strong>, {new Date(entry.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}: {entry.heard}
              </p>
              <p>
                <strong>{entry.fish}</strong>: {entry.reply}
              </p>
            </li>
          ))}
        </ol>
        <div className="ft-row">
          <button type="button" className="secondary-action" onClick={() => setKidLog(readKidLog())}>
            Refresh
          </button>
          <button
            type="button"
            className="secondary-action"
            disabled={kidLog.entries.length === 0}
            onClick={() => {
              window.localStorage.removeItem(tankKidLogKey)
              setKidLog(readKidLog())
            }}
          >
            Clear today's talk
          </button>
        </div>
      </section>
    </div>
  )
}
