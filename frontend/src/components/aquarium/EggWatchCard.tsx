import { useEffect, useState } from 'react'

import { CreatureArt, aquariumSpeciesLabels, isAquariumSpecies, type AquariumMood } from './CreatureArt'
import { describeEggHatch, hatchBannerCopy, parseSqlTimestamp, type HatchDrama } from './eggHatch'
import type { HatchDirector } from './useHatchDirector'

export type EggWatchEgg = {
  id: number
  species_id: string
  hatch_after: string
  laid_at?: string
}

type EggWatchCardProps = {
  eggs: EggWatchEgg[]
  mood: AquariumMood
  hatch: HatchDirector
  /** Incubation length, so the card can say when the egg is *ready* vs when it hatches. */
  incubationMinutes?: number
}

function readyAtFor(egg: EggWatchEgg, incubationMinutes: number | undefined) {
  if (!egg.laid_at || !incubationMinutes) return null
  const laid = parseSqlTimestamp(egg.laid_at)
  return laid ? new Date(laid.getTime() + incubationMinutes * 60_000) : null
}

function speciesLabel(speciesId: string) {
  return isAquariumSpecies(speciesId) ? aquariumSpeciesLabels[speciesId] : 'Aquarium friend'
}

const dramaDetail: Partial<Record<HatchDrama, string>> = {
  soon: 'Five minutes. Gather round the tank!',
  imminent: 'One minute! Eyes on the egg.',
  final: 'Here it comes…',
}

export function EggWatchCard({ eggs, mood, hatch, incubationMinutes }: EggWatchCardProps) {
  const [now, setNow] = useState(() => Date.now())

  const statuses = eggs.map((egg) => ({
    egg,
    status: describeEggHatch(egg.hatch_after, now, undefined, { readyAt: readyAtFor(egg, incubationMinutes) }),
  }))

  // Days out, a lazy tick is plenty. Once hatching hour opens the countdown
  // runs in seconds, so the card starts ticking once a second instead.
  const hatchingHour = statuses.some(({ status }) => status !== null && status.phase !== 'incubating')

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), hatchingHour ? 1000 : 20_000)
    return () => window.clearInterval(intervalId)
  }, [hatchingHour])

  const ceremony = hatch.ceremony
  if (eggs.length === 0 && !ceremony) return null

  return (
    <section className="aquarium-egg-card">
      <div className="aquarium-card-heading">
        <h2>🥚 Egg watch</h2>
        <button
          type="button"
          className={`aquarium-egg-sound${hatch.soundEnabled ? '' : ' is-off'}`}
          onClick={hatch.toggleSound}
          aria-pressed={hatch.soundEnabled}
          aria-label={hatch.soundEnabled ? 'Hatch sounds on. Turn off.' : 'Hatch sounds off. Turn on.'}
        >
          {hatch.soundEnabled ? '🔔 Sound on' : '🔕 Sound off'}
        </button>
      </div>
      <ul className="aquarium-egg-watch-list">
        {ceremony && (
          <li key={`hatched-${ceremony.egg.id}`} className="aquarium-egg-watch aquarium-egg-watch-celebrating">
            <span className="aquarium-egg-watch-art" aria-hidden="true">
              <span className="aquarium-egg-watch-occupant">
                <CreatureArt speciesId={ceremony.egg.species_id} mood="happy" />
              </span>
            </span>
            <div className="aquarium-egg-watch-body">
              <strong className="aquarium-egg-watch-species">{speciesLabel(ceremony.egg.species_id)}</strong>
              <span className="aquarium-egg-watch-countdown">🎉</span>
              <span className="aquarium-egg-watch-detail">{hatchBannerCopy(speciesLabel(ceremony.egg.species_id))}</span>
            </div>
          </li>
        )}
        {statuses
          .filter(({ egg }) => egg.id !== ceremony?.egg.id)
          .map(({ egg, status }) => {
            const drama: HatchDrama = hatch.watch?.egg.id === egg.id ? hatch.watch.drama : 'calm'
            const phaseClass = status?.phase ?? 'incubating'
            return (
              <li
                key={egg.id}
                className={`aquarium-egg-watch aquarium-egg-watch-${phaseClass}${drama !== 'calm' ? ` aquarium-egg-watch-drama-${drama}` : ''}`}
              >
                <span className="aquarium-egg-watch-art" aria-hidden="true">
                  <span className="aquarium-egg-watch-occupant">
                    <CreatureArt speciesId={egg.species_id} mood={mood} />
                  </span>
                </span>
                <div className="aquarium-egg-watch-body">
                  <strong className="aquarium-egg-watch-species">{speciesLabel(egg.species_id)}</strong>
                  {status ? (
                    <>
                      <span className="aquarium-egg-watch-countdown">{status.countdown}</span>
                      <span className="aquarium-egg-watch-detail">{dramaDetail[drama] ?? status.detail}</span>
                      {status.note && drama === 'calm' && <span className="aquarium-egg-watch-why">{status.note}</span>}
                    </>
                  ) : (
                    <span className="aquarium-egg-watch-detail">Wiggling away in there.</span>
                  )}
                </div>
              </li>
            )
          })}
      </ul>
      <p className="aquarium-egg-watch-note">Eggs only ever hatch between 6 and 8pm.</p>
    </section>
  )
}
