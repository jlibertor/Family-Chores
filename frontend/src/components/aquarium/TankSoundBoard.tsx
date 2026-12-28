// Test-mode sound board: every tank cue on one panel, each playing at the
// volume the tank itself uses, so a new take can be judged in a couple of
// minutes without waiting for the event that triggers it.
import { useState } from 'react'

import { playTankCue, tankCues } from './tankSounds'
import './tankSoundBoard.css'

export type SynthCue = {
  id: string
  label: string
  when: string
  play: () => void
}

type TankSoundBoardProps = {
  synths: readonly SynthCue[]
}

export function TankSoundBoard({ synths }: TankSoundBoardProps) {
  const [open, setOpen] = useState(false)
  const [lastPlayed, setLastPlayed] = useState<string | null>(null)

  return (
    <div className="aquarium-sound-board">
      <button
        type="button"
        className="secondary-action"
        aria-expanded={open}
        aria-controls="aquarium-sound-board-panel"
        onClick={() => setOpen((current) => !current)}
      >
        {open ? 'Hide sound board' : 'Sound board'}
      </button>
      {open && (
        <div id="aquarium-sound-board-panel" className="aquarium-sound-board-panel" role="group" aria-label="Tank sound board">
          <p className="aquarium-sound-board-hint">
            Each clip plays at its in-tank volume. Cues with several takes rotate, so tap again to hear the next one.
          </p>
          <h4>Clips</h4>
          <ul>
            {tankCues.map((cue) => (
              <li key={cue.id} className={lastPlayed === cue.id ? 'playing' : undefined}>
                <button
                  type="button"
                  aria-label={`Play ${cue.label}`}
                  onClick={() => {
                    playTankCue(cue.id)
                    setLastPlayed(cue.id)
                  }}
                >
                  ▶
                </button>
                <span className="aquarium-sound-board-name">{cue.label}</span>
                <span className="aquarium-sound-board-meta">
                  {cue.files.length} take{cue.files.length === 1 ? '' : 's'} · {Math.round(cue.volume * 100)}% · {cue.when}
                </span>
              </li>
            ))}
          </ul>
          <h4>Synth cues</h4>
          <ul>
            {synths.map((cue) => (
              <li key={cue.id} className={lastPlayed === cue.id ? 'playing' : undefined}>
                <button
                  type="button"
                  aria-label={`Play ${cue.label}`}
                  onClick={() => {
                    cue.play()
                    setLastPlayed(cue.id)
                  }}
                >
                  ▶
                </button>
                <span className="aquarium-sound-board-name">{cue.label}</span>
                <span className="aquarium-sound-board-meta">{cue.when}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
