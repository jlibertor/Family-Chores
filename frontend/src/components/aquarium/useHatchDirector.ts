// The director runs the hatch as an event: it watches the nearest egg, raises
// the drama level at five minutes / one minute / ten seconds, cues the sounds,
// counts the final ten seconds on exact boundaries, and then runs the ceremony
// (crack → rise → hero → settle) once the shell opens.
//
// Only one piece of state is a clock (`clockMs`), and it only moves when a
// timer fires — once a second inside the last six minutes, on the exact second
// boundaries of the final countdown, and on each ceremony phase boundary.
// Everything visible (drama, numeral, phase) is derived from it, so the host
// re-renders only when something on screen should change.

import { useCallback, useEffect, useRef, useState } from 'react'

import {
  ceremonyPhaseAt,
  ceremonyPhaseMs,
  finalCountdownSchedule,
  hatchCuesBetween,
  hatchDramaFor,
  hatchFinalMs,
  hatchSoonMs,
  msUntilNextCeremonyPhase,
  parseSqlTimestamp,
  type CeremonyPhase,
  type HatchDrama,
} from './eggHatch'
import { isHatchSoundEnabled, playHatchCue, primeHatchAudio, setHatchSoundEnabled } from './hatchSounds'
import { playTankCue } from './tankSounds'

export type HatchEgg = {
  id: number
  species_id: string
  hatch_after: string
}

export type HatchCeremony = {
  egg: HatchEgg
  startedAt: number
  phase: CeremonyPhase
}

export type HatchWatch = {
  egg: HatchEgg
  hatchAtMs: number
  drama: HatchDrama
}

export type HatchDirector = {
  /** The egg closest to hatching, with its current drama level. */
  watch: HatchWatch | null
  /** 10 … 1 during the final countdown; null otherwise. */
  finalSecond: number | null
  ceremony: HatchCeremony | null
  soundEnabled: boolean
  toggleSound: () => void
}

type Options = {
  /** The shell has opened — a good moment to ask the server for the newborn. */
  onHatch?: (egg: HatchEgg) => void
  /** The newborn has settled into the tank; safe to reveal the real creature. */
  onCeremonyEnd?: (egg: HatchEgg) => void
}

type Nearest = { egg: HatchEgg; hatchAtMs: number }

function nearestEgg(eggs: HatchEgg[]): Nearest | null {
  let best: Nearest | null = null
  for (const egg of eggs) {
    const hatchAt = parseSqlTimestamp(egg.hatch_after)
    if (!hatchAt) continue
    if (!best || hatchAt.getTime() < best.hatchAtMs) best = { egg, hatchAtMs: hatchAt.getTime() }
  }
  return best
}

export function useHatchDirector(eggs: HatchEgg[], options: Options = {}): HatchDirector {
  const [clockMs, setClockMs] = useState(() => Date.now())
  const [running, setRunning] = useState<{ egg: HatchEgg; startedAt: number } | null>(null)
  const [soundEnabled, setSoundEnabled] = useState(() => isHatchSoundEnabled())

  const soundEnabledRef = useRef(soundEnabled)
  const optionsRef = useRef(options)
  const previousRemainingRef = useRef<{ eggId: number; ms: number } | null>(null)
  // Every egg gets exactly one ceremony, even if the server is slow to remove
  // its row afterwards.
  const celebratedEggIdsRef = useRef<Set<number>>(new Set())

  useEffect(() => {
    soundEnabledRef.current = soundEnabled
  }, [soundEnabled])

  useEffect(() => {
    optionsRef.current = options
  }, [options])

  const nearest = nearestEgg(eggs)
  const nearestId = nearest?.egg.id ?? null
  const nearestHatchAtMs = nearest?.hatchAtMs ?? null

  // Browsers only let a page make sound after it has been touched. The tank is
  // touched constantly, so this quietly unlocks audio long before hatching hour.
  useEffect(() => {
    const prime = () => {
      if (soundEnabledRef.current) primeHatchAudio()
    }
    document.addEventListener('pointerdown', prime, { passive: true })
    document.addEventListener('keydown', prime)
    return () => {
      document.removeEventListener('pointerdown', prime)
      document.removeEventListener('keydown', prime)
    }
  }, [])

  const cue = useCallback((c: Parameters<typeof playHatchCue>[0]) => {
    if (soundEnabledRef.current) playHatchCue(c)
  }, [])

  const startCeremony = useCallback(
    (egg: HatchEgg) => {
      if (celebratedEggIdsRef.current.has(egg.id)) return
      celebratedEggIdsRef.current.add(egg.id)
      const startedAt = Date.now()
      setClockMs(startedAt)
      setRunning({ egg, startedAt })
      cue({ kind: 'hatch' })
      // The recorded shell crack lands with the synth sweep; the newborn's
      // first peep waits for the rise phase, when it clears the shell.
      if (soundEnabledRef.current) {
        playTankCue('egg-crack')
        window.setTimeout(() => {
          if (soundEnabledRef.current) playTankCue('hatch-debut')
        }, ceremonyPhaseMs.crack)
      }
      optionsRef.current.onHatch?.(egg)
    },
    [cue],
  )

  // The watch loop: drama level and the two chimes. One second while an egg is
  // inside the last six minutes, twenty seconds otherwise.
  useEffect(() => {
    if (nearestId === null || nearestHatchAtMs === null) {
      previousRemainingRef.current = null
      return
    }
    const egg = eggs.find((candidate) => candidate.id === nearestId)
    if (!egg) return

    const tick = () => {
      const now = Date.now()
      const remaining = nearestHatchAtMs - now

      if (remaining <= 0) {
        // Either the clock just ran out under us, or the page opened after the
        // scheduled minute with the egg still unhatched: hatch it now.
        startCeremony(egg)
        return
      }

      const previous = previousRemainingRef.current
      if (previous && previous.eggId === egg.id) {
        for (const c of hatchCuesBetween(previous.ms, remaining)) {
          // Ticks and the hatch itself are fired by the exact-boundary timers
          // below; the loop only owns the two chimes.
          if (c.kind === 'soon' || c.kind === 'imminent') cue(c)
        }
      }
      previousRemainingRef.current = { eggId: egg.id, ms: remaining }
      setClockMs(now)
    }

    const remainingNow = nearestHatchAtMs - Date.now()
    const intervalMs = remainingNow <= hatchSoonMs + 60_000 ? 1000 : 20_000
    // First tick on the next turn of the event loop, then on the interval.
    const kickoff = window.setTimeout(tick, 0)
    const intervalId = window.setInterval(tick, intervalMs)
    return () => {
      window.clearTimeout(kickoff)
      window.clearInterval(intervalId)
    }
    // `eggs` is intentionally not a dependency: the nearest egg's identity and
    // hatch time are what matter, and the 30s household poll replaces the
    // array every time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearestId, nearestHatchAtMs, startCeremony, cue])

  // The final ten seconds and the hatch itself run on exact timestamps, not on
  // whatever the interval happens to land on — a countdown that drifts is not
  // a countdown. Armed as soon as the egg is inside its last minute.
  const remainingForArming = nearestHatchAtMs === null ? Infinity : nearestHatchAtMs - clockMs
  const armed = remainingForArming <= 60_000 + 5_000 && remainingForArming > -Infinity

  useEffect(() => {
    if (!armed || nearestId === null || nearestHatchAtMs === null) return
    const egg = eggs.find((candidate) => candidate.id === nearestId)
    if (!egg) return

    const now = Date.now()
    const timers: number[] = []
    for (const { second, atMs } of finalCountdownSchedule(nearestHatchAtMs, now)) {
      timers.push(
        window.setTimeout(() => {
          setClockMs(atMs)
          cue({ kind: 'tick', second })
        }, atMs - now),
      )
    }
    timers.push(window.setTimeout(() => startCeremony(egg), Math.max(0, nearestHatchAtMs - now)))

    return () => {
      for (const id of timers) window.clearTimeout(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [armed, nearestId, nearestHatchAtMs, startCeremony, cue])

  // Ceremony phases: sleep until each boundary, then wake the clock.
  useEffect(() => {
    if (!running) return
    const egg = running.egg
    let timer = 0
    const advance = () => {
      const elapsed = Date.now() - running.startedAt
      if (ceremonyPhaseAt(elapsed) === 'done') {
        setRunning(null)
        optionsRef.current.onCeremonyEnd?.(egg)
        return
      }
      setClockMs(Date.now())
      timer = window.setTimeout(advance, msUntilNextCeremonyPhase(elapsed) + 5)
    }
    timer = window.setTimeout(advance, msUntilNextCeremonyPhase(Date.now() - running.startedAt) + 5)
    return () => window.clearTimeout(timer)
  }, [running])

  const toggleSound = useCallback(() => {
    setSoundEnabled((current) => {
      const next = !current
      setHatchSoundEnabled(next)
      if (next) primeHatchAudio()
      return next
    })
  }, [])

  // ---- derived view -------------------------------------------------------

  const ceremony: HatchCeremony | null = running
    ? { egg: running.egg, startedAt: running.startedAt, phase: ceremonyPhaseAt(clockMs - running.startedAt) }
    : null

  let watch: HatchWatch | null = null
  let finalSecond: number | null = null
  if (nearest && !ceremony) {
    const remaining = nearest.hatchAtMs - clockMs
    const drama = hatchDramaFor(remaining)
    watch = { egg: nearest.egg, hatchAtMs: nearest.hatchAtMs, drama }
    if (drama === 'final') {
      finalSecond = Math.min(hatchFinalMs / 1000, Math.max(1, Math.ceil(remaining / 1000)))
    }
  }

  return { watch, finalSecond, ceremony, soundEnabled, toggleSound }
}
