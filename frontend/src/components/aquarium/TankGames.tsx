// The on-screen half of the four tank games (tankGameRules.ts has the rules):
// Hide and Seek, Message in a Bottle, Detective Lobster's Stakeout and The
// Rubber Duck. This component owns their actors (duck, bottle, bushes, clue
// markers, the fedora, the stamp), their taps, their sounds and their place on
// the shared event clock. AquariumView only has to (a) ask `fishTarget` where
// each fish should go and (b) treat `busy()` like any other headline event.

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref, type RefObject } from 'react'

import { aquariumSpeciesLabels, isAquariumSpecies } from './CreatureArt'
import { eventClock } from './eventClock'
import { buildTankPlants } from './plantPhysics'
import {
  closeBottleNote,
  createBottle,
  createDuck,
  createHideSeek,
  createStakeout,
  currentStakeoutClue,
  duckRescueRadius,
  duckRescuerId,
  gameKinds,
  gameRetryMaxMs,
  gameRetryMinMs,
  gameSchedules,
  getBottlePhase,
  getBottlePose,
  getBottleSize,
  getDuckPose,
  getDuckSize,
  getGameFishTarget,
  getHideSeekCount,
  getHideSeekPhase,
  getStakeoutPhase,
  hidersLeft,
  isDuckOver,
  openBottle,
  pickBetween,
  pickFallbackNote,
  pickHideSpots,
  stakeoutVerdictByMood,
  stepDuck,
  stepStakeout,
  tapDuck,
  tapHideSpot,
  tapStakeoutClue,
  type BottleNote,
  type BottlePhase,
  type FishTarget,
  type GameFish,
  type GameKind,
  type GameMood,
  type GameState,
  type HideSeekPhase,
  type HideSpot,
  type StakeoutVerdict,
} from './tankGameRules'
import './tankGames.css'

type SwimmerLike = { x: number; y: number; facing: 1 | -1 }

export type TankGamesHandle = {
  /** A game has the floor: other headline events should wait. */
  busy: () => boolean
  /** Where this fish should be this frame, or null to leave it alone. */
  fishTarget: (fishId: number, speciesId: string, spriteSize: number, time: number) => FishTarget | null
  /** Start a game now (test buttons). Skips the clock, not the "one at a time" rule. */
  start: (kind: GameKind) => void
}

type TankGamesProps = {
  ref?: Ref<TankGamesHandle>
  width: number
  height: number
  mood: GameMood
  fish: readonly GameFish[]
  /** The tick loop's live fish positions, by creature id. */
  swimmers: RefObject<Map<number, SwimmerLike>>
  spriteSizeOf: (fishId: number) => number
  /** False while another event has the floor or the tank is asleep. */
  canHost: () => boolean
  notify: (text: string) => void
  getAudioContext: () => AudioContext | null
  /** This week's note for the bottle, from the server. */
  onBottleNote: () => Promise<BottleNote | null>
}

type View =
  | { kind: 'duck'; direction: 1 | -1 }
  | { kind: 'bottle'; note: BottleNote | null; uncorked: boolean }
  | { kind: 'hideSeek'; spots: HideSpot[]; found: number[]; /** Taps per bush, to replay its rustle. */ rustles: Record<number, number>; over: boolean }
  | { kind: 'stakeout'; clues: { id: number; x: number; done: boolean; current: boolean }[]; verdict: StakeoutVerdict | null; inspecting: boolean }

// ---------------------------------------------------------------- sounds
// Small WebAudio voices, same pattern as the mermaid shimmer in AquariumView.
function chirp(context: AudioContext, type: OscillatorType, points: [number, number][], peak: number, startAt = context.currentTime) {
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  const end = startAt + points[points.length - 1][0]
  oscillator.type = type
  oscillator.frequency.setValueAtTime(points[0][1], startAt)
  for (const [at, frequency] of points.slice(1)) oscillator.frequency.exponentialRampToValueAtTime(frequency, startAt + at)
  gain.gain.setValueAtTime(0.0001, startAt)
  gain.gain.linearRampToValueAtTime(peak, startAt + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, end)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.start(startAt)
  oscillator.stop(end + 0.02)
}

type GameSound = 'squeak' | 'glug' | 'pop' | 'found' | 'rustle' | 'stamp' | 'cheer'

function playGameSound(context: AudioContext | null, sound: GameSound) {
  if (!context || context.state !== 'running') return
  const now = context.currentTime
  if (sound === 'squeak') {
    chirp(context, 'triangle', [[0, 1150], [0.07, 1900], [0.2, 980]], 0.16, now)
    chirp(context, 'triangle', [[0, 1300], [0.05, 1750], [0.13, 1100]], 0.09, now + 0.21)
  } else if (sound === 'glug') {
    chirp(context, 'sine', [[0, 260], [0.16, 120]], 0.18, now)
    chirp(context, 'sine', [[0, 340], [0.12, 180]], 0.1, now + 0.17)
  } else if (sound === 'pop') {
    chirp(context, 'sine', [[0, 620], [0.08, 150]], 0.26, now)
  } else if (sound === 'found') {
    chirp(context, 'sine', [[0, 784], [0.16, 784]], 0.12, now)
    chirp(context, 'sine', [[0, 1175], [0.3, 1175]], 0.12, now + 0.1)
  } else if (sound === 'rustle') {
    chirp(context, 'triangle', [[0, 420], [0.05, 300], [0.1, 380]], 0.05, now)
  } else if (sound === 'stamp') {
    chirp(context, 'sine', [[0, 170], [0.22, 55]], 0.34, now)
    chirp(context, 'square', [[0, 90], [0.06, 60]], 0.05, now)
  } else {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => chirp(context, 'sine', [[0, frequency], [0.32, frequency]], 0.09, now + index * 0.09))
  }
}

function speciesLabel(speciesId: string) {
  return isAquariumSpecies(speciesId) ? aquariumSpeciesLabels[speciesId].toLowerCase() : 'fish'
}

const verdictNotice: Record<StakeoutVerdict, string> = {
  closed: 'Case closed! Chores done, fish fed. Good work, everybody.',
  open: 'The case stays open. One more chore would crack it.',
  wanted: 'WANTED: one chore, any chore. Reward: dinner.',
}

export function TankGames({ ref, width, height, mood, fish, swimmers, spriteSizeOf, canHost, notify, getAudioContext, onBottleNote }: TankGamesProps) {
  const [view, setView] = useState<View | null>(null)
  const gameRef = useRef<GameState | null>(null)
  // Everything the frame loop and the schedulers read goes through refs: the
  // tank poll replaces `fish` every 20 s, and a scheduler that re-armed on
  // that could never fire (the conga bug of 2026-08-15).
  const liveRef = useRef({ width, height, mood, fish, spriteSizeOf, canHost, notify, getAudioContext, onBottleNote })
  useEffect(() => {
    liveRef.current = { width, height, mood, fish, spriteSizeOf, canHost, notify, getAudioContext, onBottleNote }
  })

  const duckNodeRef = useRef<HTMLDivElement | null>(null)
  const bottleNodeRef = useRef<HTMLDivElement | null>(null)
  const countNodeRef = useRef<HTMLDivElement | null>(null)
  const hatNodeRef = useRef<HTMLDivElement | null>(null)
  const noteRef = useRef<BottleNote | null>(null)
  const lastPhaseRef = useRef<string>('')

  const sound = useCallback((name: GameSound) => playGameSound(liveRef.current.getAudioContext(), name), [])

  const end = useCallback(() => {
    gameRef.current = null
    lastPhaseRef.current = ''
    setView(null)
  }, [])

  const start = useCallback((kind: GameKind): boolean => {
    const live = liveRef.current
    if (gameRef.current || live.width <= 0 || live.height <= 0) return false
    const now = performance.now()
    lastPhaseRef.current = ''

    if (kind === 'duck') {
      const duck = createDuck(now, live.fish, live.mood)
      gameRef.current = duck
      setView({ kind: 'duck', direction: duck.direction })
      live.notify('A rubber duck! Give it a tap. 🦆')
      sound('squeak')
      return true
    }
    if (kind === 'bottle') {
      gameRef.current = createBottle(now, live.width)
      noteRef.current = null
      void live.onBottleNote().then((note) => {
        noteRef.current = note
      }).catch(() => undefined)
      setView({ kind: 'bottle', note: null, uncorked: false })
      live.notify('A message in a bottle! Tap it when it lands. 🍾')
      return true
    }
    if (kind === 'hideSeek') {
      const plantXs = buildTankPlants(live.width, live.height).flatMap((plant) => (plant.blades[0] ? [plant.blades[0].x] : []))
      const spots = pickHideSpots(plantXs, live.width, live.height)
      const game = createHideSeek(now, live.fish, spots)
      if (!game) return false
      gameRef.current = game
      // Only bushes somebody is hiding in are drawn, plus none spare: every bush has a fish.
      const used = new Set(game.hiders.map((hider) => hider.spotId))
      setView({ kind: 'hideSeek', spots: spots.filter((spot) => used.has(spot.id)), found: [], rustles: {}, over: false })
      live.notify('Hide and seek! Benny is counting... 🙈')
      return true
    }
    const lobster = live.fish.find((entry) => entry.speciesId === 'lobster')
    const lobsterAt = lobster ? swimmers.current?.get(lobster.id) : undefined
    if (!lobster || !lobsterAt) return false
    const stakeout = createStakeout(now, lobster.id, lobsterAt.x, live.width)
    gameRef.current = stakeout
    setView({
      kind: 'stakeout',
      clues: stakeout.clues.map((clue) => ({ id: clue.id, x: clue.x, done: false, current: clue.id === stakeout.queue[0] })),
      verdict: null,
      inspecting: false,
    })
    live.notify('Detective Lobster is on the case. Tap a clue to send him to it. 🔎')
    return true
  }, [sound, swimmers])

  useImperativeHandle(ref, () => ({
    busy: () => gameRef.current !== null,
    fishTarget: (fishId, speciesId, spriteSize, time) => {
      const state = gameRef.current
      if (!state) return null
      const live = liveRef.current
      const lobsterX = state.kind === 'stakeout' ? swimmers.current?.get(state.lobsterId)?.x ?? null : null
      return getGameFishTarget(state, { id: fishId, speciesId }, spriteSize, { width: live.width, height: live.height, mood: live.mood, fish: live.fish, lobsterX }, time)
    },
    start: (kind) => {
      if (start(kind)) return
      const live = liveRef.current
      if (gameRef.current) live.notify('One game at a time: wait for this one to finish.')
      else if (kind === 'stakeout') live.notify('No lobster in the tank yet, so no detective.')
      else if (kind === 'hideSeek') live.notify('Not enough fish to play hide and seek yet.')
    },
  }), [start, swimmers])

  // ---------------------------------------------------------------- the clock
  // Each game keeps its own due time on the shared event clock, so they stay
  // fifteen minutes clear of every other headline event and of each other.
  useEffect(() => {
    const timers = new Map<GameKind, number>()
    for (const kind of gameKinds) {
      const schedule = gameSchedules[kind]
      const repeat = () => pickBetween(schedule.repeatMinMs, schedule.repeatMaxMs)
      const retry = () => pickBetween(gameRetryMinMs, gameRetryMaxMs)
      const arm = (at: number) => {
        window.clearTimeout(timers.get(kind))
        timers.set(kind, window.setTimeout(fire, Math.max(0, at - Date.now())))
      }
      const fire = () => {
        const now = Date.now()
        if (document.visibilityState !== 'visible' || gameRef.current !== null || !liveRef.current.canHost()) {
          arm(now + retry())
          return
        }
        const gap = eventClock.gapRemaining(now, kind)
        if (gap > 0) {
          arm(now + gap + retry())
          return
        }
        if (start(kind)) eventClock.fired(kind, now, repeat())
        // Could not run (no lobster yet, too few fish): try again a whole gap later, quietly.
        else eventClock.reschedule(kind, now, repeat())
        arm(eventClock.dueAt(kind, Date.now(), repeat))
      }
      arm(eventClock.dueAt(kind, Date.now(), () => pickBetween(schedule.firstMinMs, schedule.firstMaxMs)))
    }
    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer)
    }
  }, [start])

  useEffect(() => () => {
    gameRef.current = null
  }, [])

  // ---------------------------------------------------------------- the frame loop
  const activeKind = view?.kind ?? null
  useEffect(() => {
    if (!activeKind) return undefined
    let frame = 0
    const tick = () => {
      frame = window.requestAnimationFrame(tick)
      const state = gameRef.current
      if (!state) return
      const live = liveRef.current
      const now = performance.now()

      if (state.kind === 'duck') {
        const size = getDuckSize(live.width)
        const pose = getDuckPose(state, live.width, live.height, now)
        const rescuerId = duckRescuerId(state)
        const rescuer = rescuerId === null ? undefined : swimmers.current?.get(rescuerId)
        const rescuerSize = rescuerId === null ? size : live.spriteSizeOf(rescuerId)
        const rescuerAtDuck = rescuer !== undefined && Math.hypot(rescuer.x - pose.x, rescuer.y - (pose.y + rescuerSize * 0.42)) < rescuerSize * duckRescueRadius
        const stepped = stepDuck(state, now, rescuerAtDuck)
        if (stepped.righted) {
          gameRef.current = stepped.state
          sound('pop')
          live.notify('Saved! The duck is the right way up again. 🦆')
        }
        if (isDuckOver(stepped.state, now)) {
          end()
          return
        }
        const node = duckNodeRef.current
        if (node) {
          node.style.width = `${size}px`
          node.style.height = `${size}px`
          node.style.transform = `translate3d(${pose.x - size / 2}px, ${pose.y - size / 2}px, 0)`
          node.style.setProperty('--duck-tilt', `${pose.tilt.toFixed(2)}deg`)
          node.classList.toggle('capsized', pose.capsized)
          node.classList.toggle('squeaking', pose.squeaking && !pose.capsized)
        }
        return
      }

      if (state.kind === 'bottle') {
        const size = getBottleSize(live.width)
        const pose = getBottlePose(state, live.width, live.height, now)
        const phase: BottlePhase = pose.phase
        if (phase !== lastPhaseRef.current) {
          const before = lastPhaseRef.current
          lastPhaseRef.current = phase
          if (phase === 'done') {
            end()
            return
          }
          if (phase === 'leaving' && before === 'open') setView((current) => (current?.kind === 'bottle' ? { ...current, note: null } : current))
          if (phase === 'floating-away') live.notify('Nobody opened the bottle. Off it floats...')
        }
        const node = bottleNodeRef.current
        if (node) {
          node.style.width = `${size}px`
          node.style.height = `${size * 2}px`
          node.style.opacity = pose.opacity.toFixed(3)
          node.style.transform = `translate3d(${pose.x - size / 2}px, ${pose.y - size}px, 0) rotate(${pose.tilt.toFixed(2)}deg)`
          node.classList.toggle('tappable', phase === 'resting')
        }
        return
      }

      if (state.kind === 'hideSeek') {
        const phase: HideSeekPhase = getHideSeekPhase(state, now)
        if (phase !== lastPhaseRef.current) {
          lastPhaseRef.current = phase
          if (phase === 'done') {
            end()
            return
          }
          if (phase === 'seeking') live.notify('Ready or not! Tap the bushes to find them. 🌿')
          if (phase === 'finale') {
            const left = hidersLeft(state)
            setView((current) => (current?.kind === 'hideSeek' ? { ...current, over: true } : current))
            if (left === 0) {
              sound('cheer')
              live.notify('You found everyone! 🎉')
            } else {
              live.notify(`${left} ${left === 1 ? 'fish was' : 'fish were'} never found. Very pleased with ${left === 1 ? 'itself' : 'themselves'}.`)
            }
          }
        }
        const node = countNodeRef.current
        if (node) {
          const count = getHideSeekCount(state, now)
          const seeker = swimmers.current?.get(state.seekerId)
          if (count === null || !seeker) {
            node.classList.remove('counting')
          } else {
            const seekerSize = live.spriteSizeOf(state.seekerId)
            const label = String(count)
            if (node.textContent !== label) node.textContent = label
            node.classList.add('counting')
            node.style.transform = `translate3d(${seeker.x - 22}px, ${seeker.y - seekerSize * 0.62 - 44}px, 0)`
          }
        }
        return
      }

      // Stakeout.
      const lobster = swimmers.current?.get(state.lobsterId)
      if (!lobster) {
        end() // the lobster left the tank mid-case
        return
      }
      const stepped = stepStakeout(state, lobster.x, now)
      if (stepped !== state) {
        gameRef.current = stepped
        const current = currentStakeoutClue(stepped)
        const verdict = stepped.verdictAt !== null ? stakeoutVerdictByMood[live.mood] : null
        if (verdict && state.verdictAt === null) {
          sound('stamp')
          live.notify(verdictNotice[verdict])
        } else if (stepped.inspectingSince === null && state.inspectingSince !== null) {
          sound('found')
        }
        setView({
          kind: 'stakeout',
          clues: stepped.clues.map((clue) => ({ id: clue.id, x: clue.x, done: clue.inspectedAt !== null, current: verdict === null && clue.id === current?.id })),
          verdict,
          inspecting: stepped.inspectingSince !== null,
        })
      }
      if (getStakeoutPhase(stepped, now) === 'done') {
        end()
        return
      }
      const node = hatNodeRef.current
      if (node) {
        const lobsterSize = live.spriteSizeOf(state.lobsterId)
        node.style.width = `${lobsterSize}px`
        node.style.height = `${lobsterSize}px`
        node.style.transform = `translate3d(${lobster.x - lobsterSize / 2}px, ${lobster.y - lobsterSize / 2}px, 0)`
        node.style.setProperty('--detective-facing', String(lobster.facing))
      }
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [activeKind, end, sound, swimmers])

  // ---------------------------------------------------------------- taps
  const handleDuckTap = useCallback(() => {
    const state = gameRef.current
    if (state?.kind !== 'duck') return
    const tapped = tapDuck(state, performance.now())
    gameRef.current = tapped.state
    if (tapped.effect === 'capsize') {
      sound('glug')
      liveRef.current.notify('Uh oh, it flipped! A fish will have to help.')
    } else {
      sound(tapped.effect === 'glug' ? 'glug' : 'squeak')
    }
  }, [sound])

  const handleBottleTap = useCallback(() => {
    const state = gameRef.current
    if (state?.kind !== 'bottle') return
    const now = performance.now()
    const opened = openBottle(state, now)
    if (opened === state) return
    gameRef.current = opened
    sound('pop')
    setView({ kind: 'bottle', note: noteRef.current ?? pickFallbackNote(), uncorked: true })
  }, [sound])

  const handleNoteTap = useCallback(() => {
    const state = gameRef.current
    if (state?.kind !== 'bottle') return
    const now = performance.now()
    if (getBottlePhase(state, now) !== 'open') return
    gameRef.current = closeBottleNote(state, now)
    setView((current) => (current?.kind === 'bottle' ? { ...current, note: null } : current))
  }, [])

  const handleSpotTap = useCallback((spotId: number) => {
    const state = gameRef.current
    if (state?.kind !== 'hideSeek') return
    const now = performance.now()
    const tapped = tapHideSpot(state, spotId, now)
    if (tapped.foundFishId === null) {
      sound('rustle')
      setView((current) => (current?.kind === 'hideSeek' ? { ...current, rustles: { ...current.rustles, [spotId]: (current.rustles[spotId] ?? 0) + 1 } } : current))
      return
    }
    gameRef.current = tapped.state
    sound('found')
    const live = liveRef.current
    const who = live.fish.find((entry) => entry.id === tapped.foundFishId)
    const left = hidersLeft(tapped.state)
    live.notify(`Found the ${who ? speciesLabel(who.speciesId) : 'fish'}! ${left === 0 ? 'That is everyone!' : `${left} still hiding.`}`)
    setView((current) => (current?.kind === 'hideSeek' ? { ...current, found: [...current.found, spotId], rustles: { ...current.rustles, [spotId]: (current.rustles[spotId] ?? 0) + 1 } } : current))
  }, [sound])

  const handleClueTap = useCallback((clueId: number) => {
    const state = gameRef.current
    if (state?.kind !== 'stakeout') return
    const tapped = tapStakeoutClue(state, clueId)
    if (tapped === state) return
    gameRef.current = tapped
    sound('rustle')
    setView((current) => (current?.kind === 'stakeout' ? { ...current, clues: current.clues.map((clue) => ({ ...clue, current: clue.id === clueId })) } : current))
  }, [sound])

  if (!view) return null

  const spriteGuess = Math.min(Math.max(width * 0.12, 90), 134)
  const sandY = height * 0.84

  return (
    <div className="tank-games" aria-live="polite">
      {view.kind === 'duck' && (
        <div
          ref={duckNodeRef}
          className="tank-game-duck"
          data-aquarium-control
          role="button"
          aria-label="A rubber duck floating by. Tap it to make it squeak."
          onPointerDown={(event) => {
            if (event.isPrimary) handleDuckTap()
          }}
        >
          <div className="tank-game-duck-art" style={{ transform: `scaleX(${view.direction})` }}>
            <DuckArt />
          </div>
        </div>
      )}

      {view.kind === 'bottle' && (
        <>
          <div
            ref={bottleNodeRef}
            className={`tank-game-bottle${view.uncorked ? ' uncorked' : ''}`}
            data-aquarium-control
            role="button"
            aria-label="A message in a bottle. Tap it to pull the cork."
            onPointerDown={(event) => {
              if (event.isPrimary) handleBottleTap()
            }}
          >
            <BottleArt />
          </div>
          {view.note && (
            <div
              className="tank-game-note"
              data-aquarium-control
              role="button"
              aria-label={`${view.note.heading}. ${view.note.text} Tap to put the note away.`}
              onPointerDown={(event) => {
                if (event.isPrimary) handleNoteTap()
              }}
            >
              <span className="tank-game-note-heading">{view.note.heading}</span>
              <p>{view.note.text}</p>
              <span className="tank-game-note-hint">tap to put it away</span>
            </div>
          )}
        </>
      )}

      {view.kind === 'hideSeek' && (
        <>
          {view.spots.map((spot) => {
            const bush = spriteGuess * 1.3
            const emptied = view.found.includes(spot.id)
            return (
              <div
                key={`${spot.id}-${view.rustles[spot.id] ?? 0}`}
                className={`tank-game-bush${emptied ? ' emptied' : ''}${view.over ? ' over' : ''}${view.rustles[spot.id] ? ' rustling' : ''}`}
                data-aquarium-control
                role="button"
                aria-label={emptied ? 'An empty bush.' : 'A bush. Is somebody hiding in it? Tap to find out.'}
                style={{ width: bush, height: bush, transform: `translate3d(${spot.x - bush / 2}px, ${spot.y - bush * 0.78}px, 0)`, '--bush-delay': `${(spot.id * 1.7) % 5}s` } as CSSProperties}
                onPointerDown={(event) => {
                  if (event.isPrimary) handleSpotTap(spot.id)
                }}
              >
                <BushArt />
              </div>
            )
          })}
          <div ref={countNodeRef} className="tank-game-count" aria-hidden="true" />
        </>
      )}

      {view.kind === 'stakeout' && (
        <>
          {view.clues.map((clue, index) => (
            <div
              key={clue.id}
              className={`tank-game-clue${clue.done ? ' done' : ''}${clue.current ? ' current' : ''}`}
              data-aquarium-control
              role="button"
              aria-label={clue.done ? `Clue ${index + 1}, inspected.` : `Clue ${index + 1}. Tap to send the detective here next.`}
              style={{ transform: `translate3d(${clue.x - 19}px, ${sandY - 30}px, 0)` }}
              onPointerDown={(event) => {
                if (event.isPrimary) handleClueTap(clue.id)
              }}
            >
              <span>{clue.done ? '✓' : index + 1}</span>
            </div>
          ))}
          <div ref={hatNodeRef} className={`tank-game-detective${view.inspecting ? ' inspecting' : ''}`} aria-hidden="true">
            <DetectiveKit />
          </div>
          {view.verdict === 'closed' && <div className="tank-game-stamp closed" role="img" aria-label="Stamped: case closed">CASE CLOSED</div>}
          {view.verdict === 'open' && <div className="tank-game-stamp open" role="img" aria-label="Stamped: case open">CASE OPEN</div>}
          {view.verdict === 'wanted' && (
            <div className="tank-game-wanted" role="img" aria-label="A wanted poster: one chore, any chore. Reward: dinner.">
              <strong>WANTED</strong>
              <span>one chore, any chore</span>
              <em>REWARD: DINNER</em>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- art
const ink = '#173247'

function DuckArt() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <ellipse cx="50" cy="86" rx="40" ry="6" fill="#e0f2fe" opacity="0.55" />
      <path d="M14 62 C12 44 30 40 46 46 C58 50 70 50 80 44 C90 56 84 82 56 84 C34 86 16 80 14 62 Z" fill="#fde047" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <path d="M10 56 C4 50 6 42 16 46 C18 52 16 56 10 56 Z" fill="#fde047" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <path d="M34 62 C40 54 54 54 60 62 C56 72 40 74 34 62 Z" fill="#facc15" stroke={ink} strokeWidth="3.4" strokeLinejoin="round" />
      <circle cx="68" cy="34" r="19" fill="#fde047" stroke={ink} strokeWidth="4" />
      <path d="M84 30 C94 30 98 34 96 38 C92 42 86 42 82 40 Z" fill="#fb923c" stroke={ink} strokeWidth="3.4" strokeLinejoin="round" />
      <circle cx="72" cy="29" r="3.6" fill={ink} />
      <circle cx="73.2" cy="27.8" r="1.1" fill="#fff" />
      <path d="M58 22 C62 18 68 17 72 18" fill="none" stroke="#fef9c3" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

function BottleArt() {
  return (
    <svg viewBox="0 0 60 120" aria-hidden="true">
      <g className="tank-game-cork">
        <rect x="22" y="4" width="16" height="16" rx="3" fill="#b0763f" stroke={ink} strokeWidth="3" />
        <path d="M25 9 H35 M25 14 H35" stroke="#7a4f27" strokeWidth="1.6" />
      </g>
      <path d="M22 18 H38 V40 C50 46 54 56 54 68 V104 C54 112 48 116 40 116 H20 C12 116 6 112 6 104 V68 C6 56 10 46 22 40 Z" fill="#a7f3d0" fillOpacity="0.62" stroke={ink} strokeWidth="4" strokeLinejoin="round" />
      <rect x="18" y="62" width="24" height="42" rx="5" fill="#fff7d6" stroke={ink} strokeWidth="2.6" transform="rotate(8 30 83)" />
      <path d="M22 74 H38 M22 82 H36 M22 90 H38" stroke="#b08a4a" strokeWidth="2" strokeLinecap="round" transform="rotate(8 30 83)" />
      <path d="M14 62 C14 54 18 50 22 48" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" opacity="0.85" />
      <rect x="19" y="18" width="22" height="6" rx="2" fill="#6ee7b7" stroke={ink} strokeWidth="3" />
    </svg>
  )
}

function BushArt() {
  // Same greens as the tank's own plants, a shade brighter so it reads as "new".
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <ellipse cx="60" cy="113" rx="50" ry="7" fill="#0b2a22" opacity="0.3" />
      <path d="M22 114 C8 86 12 54 26 38 C32 62 38 86 42 114 Z" fill="#1f6b3a" stroke="#0f3d2e" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M98 114 C112 88 108 56 96 40 C88 64 82 88 78 114 Z" fill="#1f6b3a" stroke="#0f3d2e" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M32 114 C22 70 32 30 46 12 C54 46 58 82 58 114 Z" fill="#2c8a4b" stroke="#0f3d2e" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M88 114 C98 72 90 34 76 16 C68 48 64 84 62 114 Z" fill="#2c8a4b" stroke="#0f3d2e" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M44 114 C36 62 48 22 60 4 C72 22 84 62 76 114 Z" fill="#3aa55d" stroke="#0f3d2e" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M60 20 C58 50 58 84 60 110 M44 34 C46 60 49 88 51 110 M78 36 C74 62 71 88 69 110" fill="none" stroke="#14532d" strokeWidth="1.8" strokeLinecap="round" opacity="0.6" />
      <path d="M52 30 C50 50 50 70 52 92" fill="none" stroke="#86efac" strokeWidth="2.2" strokeLinecap="round" opacity="0.45" />
    </svg>
  )
}

// Drawn in the lobster's own 128x128 art box (face at 90,60, facing right) so
// it sits on his head whatever size he has grown to.
function DetectiveKit() {
  return (
    <svg viewBox="0 0 128 128" aria-hidden="true">
      <g transform="rotate(-8 84 36)">
        <ellipse cx="84" cy="40" rx="27" ry="6.5" fill="#3d3027" stroke={ink} strokeWidth="3" />
        <path d="M66 39 C66 24 72 17 84 18 C96 17 102 24 102 39 Z" fill="#4d3d31" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
        <path d="M67 34 C78 37 90 37 101 34 L101.6 39 C90 42 78 42 66.4 39 Z" fill="#1d1612" />
        <path d="M76 20 C80 23 88 23 92 20" fill="none" stroke="#2b211b" strokeWidth="2" strokeLinecap="round" />
      </g>
      <g className="tank-game-magnifier">
        <path d="M112 50 L104 66" stroke={ink} strokeWidth="6.5" strokeLinecap="round" />
        <path d="M112 50 L104 66" stroke="#8b5e3c" strokeWidth="3" strokeLinecap="round" />
        <circle cx="117" cy="40" r="12" fill="#e0f2fe" fillOpacity="0.55" stroke={ink} strokeWidth="4" />
        <path d="M110 36 C112 32 116 30 120 31" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </svg>
  )
}
