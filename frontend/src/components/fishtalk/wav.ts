// Talking fish lab: turning what the microphone heard into the small WAV the
// Worker sends for transcription, and measuring how loud a clip is so two
// voices can be played at matched volume. Pure arithmetic on sample arrays.

/** Whisper works at 16 kHz mono; anything more is wasted upload. */
export const speechSampleRate = 16_000

/** Averages the channels into one. */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0)
  if (channels.length === 1) return channels[0]
  const length = Math.min(...channels.map((channel) => channel.length))
  const mono = new Float32Array(length)
  for (const channel of channels) {
    for (let index = 0; index < length; index += 1) mono[index] += channel[index]
  }
  for (let index = 0; index < length; index += 1) mono[index] /= channels.length
  return mono
}

/**
 * Changes the sample rate. Going down, each output sample is the average of
 * the input samples it covers, which doubles as the low-pass filter that
 * stops high frequencies folding back into the speech band. Going up, it
 * interpolates.
 */
export function resample(samples: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples
  const ratio = fromRate / toRate
  const length = Math.max(1, Math.round(samples.length / ratio))
  const output = new Float32Array(length)

  if (ratio > 1) {
    for (let index = 0; index < length; index += 1) {
      const start = Math.floor(index * ratio)
      const end = Math.min(samples.length, Math.max(start + 1, Math.floor((index + 1) * ratio)))
      let sum = 0
      for (let source = start; source < end; source += 1) sum += samples[source]
      output[index] = sum / (end - start)
    }
    return output
  }

  for (let index = 0; index < length; index += 1) {
    const position = index * ratio
    const before = Math.min(samples.length - 1, Math.floor(position))
    const after = Math.min(samples.length - 1, before + 1)
    const blend = position - before
    output[index] = samples[before] * (1 - blend) + samples[after] * blend
  }
  return output
}

/** 16-bit PCM mono WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytesPerSample = 2
  const dataBytes = samples.length * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index))
  }

  writeText(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true) // fmt chunk length
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * bytesPerSample, true) // byte rate
  view.setUint16(32, bytesPerSample, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeText(36, 'data')
  view.setUint32(40, dataBytes, true)

  for (let index = 0; index < samples.length; index += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[index]))
    view.setInt16(44 + index * bytesPerSample, Math.round(clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff), true)
  }
  return new Uint8Array(buffer)
}

/** Base64 without building one enormous argument list for `String.fromCharCode`. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk))
  }
  return btoa(binary)
}

/** Root-mean-square level, 0..1. */
export function rmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0
  let sum = 0
  for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index]
  return Math.sqrt(sum / samples.length)
}

export function peakLevel(samples: Float32Array): number {
  let peak = 0
  for (let index = 0; index < samples.length; index += 1) peak = Math.max(peak, Math.abs(samples[index]))
  return peak
}

/** Target loudness for cloud clips: about -20 dBFS RMS, comfortably below clipping. */
export const targetRms = 0.1

/**
 * The gain that brings a clip to the target loudness without letting its
 * peaks clip, and without turning a near-silent clip into a roar.
 */
export function matchingGain(rms: number, peak: number, target = targetRms): number {
  if (!(rms > 0.0005)) return 1
  const wanted = target / rms
  const headroom = peak > 0 ? 0.98 / peak : wanted
  return Math.max(0.25, Math.min(wanted, headroom, 6))
}

/** Below this a recording is treated as silence: the mic heard nothing useful. */
export const silenceRms = 0.004

/** A recording has to be at least this long to be worth sending. */
export const minRecordingSeconds = 0.35

/** The longest recording the lab will send. */
export const maxRecordingSeconds = 20
