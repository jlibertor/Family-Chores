// Talking fish lab: the open microphone for hands-free mode. Open only while
// an enrolled adult is in view. It hands back one utterance at a time; what
// is said between utterances, and everything while a fish is talking, is
// dropped here and goes nowhere.

import { UtteranceCollector, defaultVadConfig } from './vad.ts'
import { resample, speechSampleRate } from './wav.ts'

export type HeardUtterance = {
  /** 16 kHz mono. */
  samples: Float32Array
  seconds: number
  /** `performance.now()` times. */
  startedAt: number
  endedAt: number
}

export type OpenMic = {
  stop: () => void
  /** While paused nothing is collected: used while a fish is speaking. */
  pause: (paused: boolean) => void
  /** Room level and speech threshold (RMS, 0..1), and whether speech is in progress. */
  readout: () => { floor: number; threshold: number; speaking: boolean }
}

export async function openHandsFreeMic(context: AudioContext, onUtterance: (utterance: HeardUtterance) => void): Promise<OpenMic> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })

  const collector = new UtteranceCollector(speechSampleRate)
  const frameSamples = Math.round((defaultVadConfig.frameMs / 1000) * speechSampleRate)
  let pending = new Float32Array(0)
  let paused = false
  let stopped = false

  const source = context.createMediaStreamSource(stream)
  // A script processor is the one way to read microphone samples that every
  // kiosk browser has. It only runs while connected through to the output,
  // so it feeds a silent gain.
  const processor = context.createScriptProcessor(2048, 1, 1)
  const silent = context.createGain()
  silent.gain.value = 0
  source.connect(processor)
  processor.connect(silent)
  silent.connect(context.destination)

  processor.onaudioprocess = (event) => {
    if (stopped || paused) return
    const block = resample(new Float32Array(event.inputBuffer.getChannelData(0)), context.sampleRate, speechSampleRate)
    const joined = new Float32Array(pending.length + block.length)
    joined.set(pending)
    joined.set(block, pending.length)

    let offset = 0
    while (joined.length - offset >= frameSamples) {
      const heard = collector.push(joined.slice(offset, offset + frameSamples))
      offset += frameSamples
      if (heard) {
        const now = performance.now()
        onUtterance({
          samples: heard.samples,
          seconds: heard.samples.length / speechSampleRate,
          startedAt: now - heard.startedMsAgo,
          endedAt: now - heard.endedMsAgo,
        })
      }
    }
    pending = joined.slice(offset)
  }

  return {
    stop: () => {
      if (stopped) return
      stopped = true
      processor.onaudioprocess = null
      source.disconnect()
      processor.disconnect()
      silent.disconnect()
      stream.getTracks().forEach((track) => track.stop())
    },
    pause: (next) => {
      paused = next
      pending = new Float32Array(0)
      collector.pause()
    },
    readout: () => ({ ...collector.levels, speaking: collector.speaking }),
  }
}
