// Talking fish lab: the camera and the face library. Everything here runs in
// the browser; no frame, and no number taken from one, is sent anywhere.
//
// The library (@vladmandic/human, MIT) and its three model files are loaded
// only when the recognition test is started, so the rest of the app never
// pays for them.

import type { Human } from '@vladmandic/human'

import type { FaceObservation, FaceProfile } from './recognition'
import { meanBrightness, profileSimilarity } from './recognition.ts'

export type SeenFace = FaceObservation & {
  /** Left, top, width, height as fractions of the frame. */
  box: [number, number, number, number]
  /** The face's descriptor, or null when the library could not produce one. */
  descriptor: number[] | null
  /** How far the head is turned left or right, and tipped up or down, in degrees. Null when not measured. */
  yaw: number | null
  pitch: number | null
}

const degrees = (radians: number | undefined) =>
  typeof radians === 'number' && Number.isFinite(radians) ? (radians * 180) / Math.PI : null

export type FrameAnalysis = {
  faces: SeenFace[]
  /** Milliseconds the analysis took. */
  ms: number
  /** Mean brightness of the frame, 0..255. */
  brightness: number
}

/** Where the build puts the model files (scripts/copy-face-models.mjs). */
export const faceModelPath = `${import.meta.env.BASE_URL}models/human/`

export class FaceEngine {
  private readonly human: Human
  private readonly probe: HTMLCanvasElement

  private constructor(human: Human) {
    this.human = human
    this.probe = document.createElement('canvas')
    this.probe.width = 32
    this.probe.height = 24
  }

  /** Downloads the library and models and warms them up. Takes a few seconds the first time. */
  static async load(): Promise<{ engine: FaceEngine; loadMs: number; backend: string }> {
    const began = performance.now()
    const { default: HumanClass } = await import('@vladmandic/human')
    const human = new HumanClass({
      modelBasePath: faceModelPath,
      // Every frame is analysed afresh: a cached answer would hide how steady the real one is.
      cacheSensitivity: 0,
      filter: { enabled: true, equalization: false, flip: false },
      face: {
        enabled: true,
        detector: { rotation: false, maxDetected: 4, minConfidence: 0.3 },
        mesh: { enabled: true },
        attention: { enabled: false },
        iris: { enabled: false },
        description: { enabled: true },
        emotion: { enabled: false },
        antispoof: { enabled: false },
        liveness: { enabled: false },
      },
      body: { enabled: false },
      hand: { enabled: false },
      object: { enabled: false },
      gesture: { enabled: false },
      segmentation: { enabled: false },
    })
    await human.load()
    await human.warmup()
    return { engine: new FaceEngine(human), loadMs: performance.now() - began, backend: String(human.tf.getBackend?.() ?? '') }
  }

  async analyse(video: HTMLVideoElement, profiles: readonly FaceProfile[]): Promise<FrameAnalysis> {
    const began = performance.now()
    const result = await this.human.detect(video)
    const faces: SeenFace[] = result.face.map((face) => {
      const descriptor = Array.isArray(face.embedding) && face.embedding.length > 0 ? face.embedding : null
      const similarities: Record<string, number> = {}
      const anchor: Record<string, number> = {}
      const closest: Record<string, number> = {}
      if (descriptor) {
        for (const profile of profiles) {
          const enrolled = profile.captures.map((capture) => this.human.match.similarity(descriptor, capture))
          const learned = (profile.learned ?? []).map((sample) => this.human.match.similarity(descriptor, sample.values))
          // Who it is, from everything known of them; and from the enrolment alone, which is what learning is held to.
          similarities[profile.name] = profileSimilarity([...enrolled, ...learned])
          anchor[profile.name] = profileSimilarity(enrolled)
          closest[profile.name] = Math.max(0, ...enrolled, ...learned)
        }
      }
      const [left, top, width, height] = face.boxRaw
      return {
        score: face.faceScore || face.boxScore || face.score || 0,
        size: width,
        similarities,
        anchor,
        closest,
        box: [left, top, width, height],
        descriptor,
        yaw: degrees(face.rotation?.angle.yaw),
        pitch: degrees(face.rotation?.angle.pitch),
      }
    })
    const ms = performance.now() - began

    let brightness = 0
    const context = this.probe.getContext('2d', { willReadFrequently: true })
    if (context && video.videoWidth > 0) {
      context.drawImage(video, 0, 0, this.probe.width, this.probe.height)
      brightness = meanBrightness(context.getImageData(0, 0, this.probe.width, this.probe.height).data)
    }
    return { faces, ms, brightness }
  }
}

export type CameraFeed = { stream: MediaStream; stop: () => void; simulated: boolean }

/**
 * The front camera. In a development build only, `?labCamera=<image url>`
 * swaps in a still image as a pretend camera, so the recognition test can be
 * exercised on a computer with no webcam.
 */
export async function openCamera(): Promise<CameraFeed> {
  const pretend = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('labCamera') : null
  if (pretend) return pretendCamera(pretend)

  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  })
  return { stream, stop: () => stream.getTracks().forEach((track) => track.stop()), simulated: false }
}

async function pretendCamera(url: string): Promise<CameraFeed> {
  const image = new Image()
  image.src = url
  await image.decode()
  const canvas = document.createElement('canvas')
  canvas.width = 640
  canvas.height = 480
  const context = canvas.getContext('2d')
  // `?labCrop=x,y,w,h` (fractions of the image) picks one part of it, so one
  // picture of several faces can stand in for different people.
  // Read afresh on every frame, so changing the address bar moves the "camera".
  const draw = () => {
    const crop = (new URLSearchParams(window.location.search).get('labCrop') ?? '0,0,1,1').split(',').map(Number)
    const [cx, cy, cw, ch] = crop.length === 4 && crop.every(Number.isFinite) ? crop : [0, 0, 1, 1]
    context?.drawImage(
      image,
      cx * image.naturalWidth,
      cy * image.naturalHeight,
      cw * image.naturalWidth,
      ch * image.naturalHeight,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  }
  draw()
  const timer = window.setInterval(draw, 100)
  const stream = canvas.captureStream(10)
  return {
    stream,
    simulated: true,
    stop: () => {
      window.clearInterval(timer)
      stream.getTracks().forEach((track) => track.stop())
    },
  }
}
