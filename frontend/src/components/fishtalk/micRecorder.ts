// Talking fish lab: the microphone. It is opened when Talk is pressed and
// let go as soon as Talk is released, so the tablet never listens between
// turns. What comes out is 16 kHz mono samples ready to be made into a WAV.

import { downmixToMono, resample, rmsLevel, speechSampleRate } from './wav.ts'

export type RecordingResult = {
  samples: Float32Array
  seconds: number
  /** Root-mean-square level, 0..1: how loud the room was. */
  level: number
}

export type ActiveRecording = {
  startedAt: number
  /** Stops listening and returns what was heard. */
  stop: () => Promise<RecordingResult>
  /** Stops listening and throws the audio away. */
  cancel: () => void
}

export function microphoneSupported(): boolean {
  return Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined'
}

/** A plain sentence for the usual ways asking for a device fails. */
export function describeMediaError(error: unknown, device: 'microphone' | 'camera'): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return `The ${device} is blocked. Allow it for this site (in Fully Kiosk: Web Content Settings), then try again.`
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return `No ${device} was found on this device.`
  if (name === 'NotReadableError') return `The ${device} is in use by something else.`
  return `The ${device} could not be started${error instanceof Error && error.message ? `: ${error.message}` : '.'}`
}

export async function startRecording(audioContext: AudioContext): Promise<ActiveRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  })
  const release = () => stream.getTracks().forEach((track) => track.stop())

  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream)
  } catch (error) {
    release()
    throw error
  }

  const chunks: Blob[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })
  recorder.start()
  const startedAt = performance.now()
  let done = false

  return {
    startedAt,
    stop: async () => {
      if (done) throw new Error('This recording has already been stopped.')
      done = true
      recorder.stop()
      await stopped
      release()
      const blob = new Blob(chunks, { type: recorder.mimeType })
      if (blob.size === 0) return { samples: new Float32Array(0), seconds: 0, level: 0 }
      const buffer = await audioContext.decodeAudioData(await blob.arrayBuffer())
      const mono = downmixToMono(Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index)))
      const samples = resample(mono, buffer.sampleRate, speechSampleRate)
      return { samples, seconds: samples.length / speechSampleRate, level: rmsLevel(samples) }
    },
    cancel: () => {
      if (done) return
      done = true
      try {
        recorder.stop()
      } catch {
        // Never started.
      }
      release()
    },
  }
}
