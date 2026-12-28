import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

import { CreatureArt, aquariumSpeciesLabels, isAquariumSpecies, type AquariumMood } from './CreatureArt'
import { hatchBannerCopy, hatchFinalMs, heroFlight } from './eggHatch'
import type { HatchCeremony as Ceremony, HatchWatch } from './useHatchDirector'
import './hatchCeremony.css'

type HatchStageProps = {
  watch: HatchWatch | null
  finalSecond: number | null
  ceremony: Ceremony | null
  mood: AquariumMood
  tankSize: { width: number; height: number }
}

function speciesLabel(speciesId: string) {
  return isAquariumSpecies(speciesId) ? aquariumSpeciesLabels[speciesId] : 'Aquarium friend'
}

const sparkleCount = 16

/**
 * The ball's fall is a 10s CSS animation. It reads the clock once, when it
 * mounts, so a page opened at T-6s sees the ball already 40% of the way down
 * rather than starting over — and never re-syncs mid-fall.
 */
function TimeBall({ hatchAtMs }: { hatchAtMs: number }) {
  const [delayMs] = useState(() => {
    const msRemaining = Math.max(0, hatchAtMs - Date.now())
    return -(hatchFinalMs - Math.min(hatchFinalMs, msRemaining))
  })
  return <div className="hatch-time-ball" style={{ animationDelay: `${delayMs}ms` }} />
}

/**
 * Everything the hatch puts on top of the tank: the spotlight and dimming as
 * the minute closes in, the Times-Square ball and numerals for the last ten
 * seconds, and the ceremony itself once the shell opens. It is anchored on the
 * egg's own spot so the newborn visibly comes out of *that* egg.
 */
export function HatchStage({ watch, finalSecond, ceremony, mood, tankSize }: HatchStageProps) {
  const anchorRef = useRef<HTMLDivElement | null>(null)
  const [eggSize, setEggSize] = useState({ width: 64, height: 78 })

  useLayoutEffect(() => {
    const node = anchorRef.current
    if (!node) return
    const { offsetWidth, offsetHeight } = node
    if (offsetWidth > 0 && offsetHeight > 0) setEggSize({ width: offsetWidth, height: offsetHeight })
  }, [tankSize.width, tankSize.height])

  const drama = ceremony ? 'hatching' : (watch?.drama ?? 'calm')
  if (drama === 'calm' || drama === 'soon') return null

  const egg = ceremony?.egg ?? watch?.egg
  if (!egg) return null

  const flight = heroFlight(tankSize, eggSize)
  const label = speciesLabel(egg.species_id)

  const style = {
    '--hatch-dx': `${flight.dx}px`,
    '--hatch-dy': `${flight.dy}px`,
    '--hatch-scale': flight.scale,
    '--hatch-drop': `${flight.dropPx}px`,
  } as CSSProperties

  const phase = ceremony?.phase ?? null
  const rootClass = [
    'hatch-stage',
    `hatch-drama-${drama}`,
    phase ? `hatch-phase-${phase}` : '',
  ].join(' ')

  return (
    <div className={rootClass} style={style} aria-live="polite">
      <div className="hatch-dim" />

      <div ref={anchorRef} className="hatch-anchor" aria-hidden="true">
        <div className="hatch-spot" />
        {drama === 'final' && watch && (
          <>
            <div className="hatch-time-pole" />
            <TimeBall key={watch.egg.id} hatchAtMs={watch.hatchAtMs} />
          </>
        )}

        {ceremony && (
          <>
            <div className="hatch-shell hatch-shell-top" />
            <div className="hatch-shell hatch-shell-bottom" />
            <div className="hatch-flash" />
            <div className="hatch-hero">
              <div className="hatch-hero-body">
                <div className="hatch-hero-glow" />
                <CreatureArt speciesId={egg.species_id} mood={mood === 'sad' ? 'content' : mood} />
              </div>
            </div>
          </>
        )}
      </div>

      {ceremony && (
        <>
          <div className="hatch-rays hatch-rays-slow" />
          <div className="hatch-rays hatch-rays-fast" />
          <div className="hatch-sparkles">
            {Array.from({ length: sparkleCount }, (_, index) => (
              <span
                key={index}
                style={
                  {
                    '--sparkle-angle': `${(index / sparkleCount) * 360}deg`,
                    '--sparkle-distance': `${Math.round(tankSize.height * (0.16 + (index % 4) * 0.06))}px`,
                    '--sparkle-delay': `${(index % 5) * 180}ms`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
          <div className="hatch-banner" role="status">
            <strong>{hatchBannerCopy(label)}</strong>
            <span>Say hello to the newest friend in the tank.</span>
          </div>
        </>
      )}

      {drama === 'final' && finalSecond !== null && (
        <div key={finalSecond} className={`hatch-numeral${finalSecond <= 3 ? ' hatch-numeral-urgent' : ''}`}>
          {finalSecond}
        </div>
      )}
    </div>
  )
}
