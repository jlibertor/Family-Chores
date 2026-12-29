// Talking fish lab: the running recognition test. Owns the camera, the face
// engine and the frame loop, and stays alive across the page's sections so
// the conversation test can use its answer as a hint.

import { useCallback, useEffect, useRef, useState } from 'react'

import { FaceEngine, openCamera, type CameraFeed, type SeenFace } from './faceEngine'
import { describeMediaError } from './micRecorder'
import type { RecognitionSnapshot } from './conversation'
import { readStored, storageKeys, writeStored } from './labShared'
import type { Answer, ApproachRecord, FaceProfile, FrameDecision, MatchThresholds, TrackerState } from './recognition'
import {
  addLearnedSample,
  createTracker,
  decideFrame,
  defaultThresholds,
  dropExpiredProfiles,
  enrollmentProblem,
  finishTracker,
  parseProfiles,
  roundDescriptor,
  stableAnswer,
  stepTracker,
} from './recognition.ts'
import { recordLimit, type TrialLog } from './trialLog.ts'

export type RecognitionReadout = {
  decision: FrameDecision
  /** The answer most recent frames agree on, or null while they disagree. */
  steady: Answer | null
  faces: SeenFace[]
  ms: number
  brightness: number
  /** How long the current approach took to reach its first steady answer. */
  stableMs: number | null
  /** Frames analysed per second, measured. */
  fps: number
}

export type Recognition = ReturnType<typeof useRecognition>['recognition']

/** What a frame listener is told: the faces just analysed, or null when the camera has stopped. */
export type FrameReport = { faces: readonly SeenFace[]; names: readonly string[]; thresholds: MatchThresholds } | null

const loadThresholds = (): MatchThresholds => {
  const saved = readStored(storageKeys.thresholds)
  const source = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {}
  const pick = (key: keyof MatchThresholds) =>
    typeof source[key] === 'number' && Number.isFinite(source[key]) ? (source[key] as number) : defaultThresholds[key]
  return {
    match: pick('match'),
    uncertain: pick('uncertain'),
    margin: pick('margin'),
    minFaceScore: defaultThresholds.minFaceScore,
    minFaceSize: defaultThresholds.minFaceSize,
  }
}

const readSavedProfiles = (): string | null => {
  try {
    return window.localStorage.getItem(storageKeys.faces)
  } catch {
    return null
  }
}

const loadProfiles = () => dropExpiredProfiles(parseProfiles(readSavedProfiles()), Date.now())

export function useRecognition(updateLog: (change: (current: TrialLog) => TrialLog) => void) {
  const [phase, setPhase] = useState<'off' | 'starting' | 'on'>('off')
  const [error, setError] = useState('')
  const [engineInfo, setEngineInfo] = useState<{ loadMs: number; backend: string } | null>(null)
  const [simulated, setSimulated] = useState(false)
  const [profiles, setProfiles] = useState<FaceProfile[]>(loadProfiles)
  const [withheld, setWithheld] = useState<string[]>([])
  const [thresholds, setThresholdsState] = useState<MatchThresholds>(loadThresholds)
  const [counting, setCounting] = useState(false)
  const [readout, setReadout] = useState<RecognitionReadout | null>(null)
  const [openApproach, setOpenApproach] = useState<ApproachRecord | null>(null)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<FaceEngine | null>(null)
  const feedRef = useRef<CameraFeed | null>(null)
  const timerRef = useRef<number | null>(null)
  const runRef = useRef(0)
  const trackerRef = useRef<TrackerState>(createTracker())
  const latestFacesRef = useRef<SeenFace[]>([])
  const snapshotRef = useRef<RecognitionSnapshot>(null)
  const frameStatsRef = useRef({ count: 0, totalMs: 0, worstMs: 0 })
  const lastFrameAtRef = useRef(0)
  const lastFaceAtRef = useRef(0)
  const slowWhenIdleRef = useRef(false)
  const frameListeners = useRef(new Set<(report: FrameReport) => void>())
  const settingsRef = useRef({ profiles, withheld, thresholds, counting })

  // The frame loop reads the settings through a ref so a slider move does not restart the camera.
  useEffect(() => {
    settingsRef.current = { profiles, withheld, thresholds, counting }
  }, [profiles, withheld, thresholds, counting])

  const flushFrameStats = useCallback(() => {
    const stats = frameStatsRef.current
    if (stats.count === 0) return
    frameStatsRef.current = { count: 0, totalMs: 0, worstMs: 0 }
    updateLog((log) => ({
      ...log,
      frames: {
        count: log.frames.count + stats.count,
        totalMs: log.frames.totalMs + stats.totalMs,
        worstMs: Math.max(log.frames.worstMs, stats.worstMs),
      },
    }))
  }, [updateLog])

  const keepApproach = useCallback(
    (record: ApproachRecord) => {
      updateLog((log) => ({ ...log, approaches: [...log.approaches, record].slice(-recordLimit) }))
    },
    [updateLog],
  )

  const draw = useCallback((faces: readonly SeenFace[], decision: FrameDecision) => {
    const canvas = canvasRef.current
    const video = videoRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !video || !context || video.videoWidth === 0) return
    if (canvas.width !== video.videoWidth) {
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
    }
    // Mirrored, like a mirror: moving left moves the picture left.
    context.save()
    context.scale(-1, 1)
    context.drawImage(video, -canvas.width, 0, canvas.width, canvas.height)
    context.restore()
    context.lineWidth = Math.max(2, canvas.width / 200)
    context.strokeStyle = decision.state === 'match' ? '#3fb950' : decision.state === 'multiple' ? '#d29922' : '#ffffff'
    for (const face of faces) {
      const [left, top, width, height] = face.box
      context.strokeRect((1 - left - width) * canvas.width, top * canvas.height, width * canvas.width, height * canvas.height)
    }
  }, [])

  const stop = useCallback(() => {
    runRef.current += 1
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    timerRef.current = null
    feedRef.current?.stop()
    feedRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null

    for (const listener of frameListeners.current) listener(null)

    const { state, finished } = finishTracker(trackerRef.current)
    trackerRef.current = state
    if (finished && settingsRef.current.counting) keepApproach(finished)
    flushFrameStats()
    latestFacesRef.current = []
    snapshotRef.current = null
    setOpenApproach(null)
    setReadout(null)
    setPhase('off')
  }, [flushFrameStats, keepApproach])

  /** Resolves true once frames are being analysed, false if the camera or the models could not start. */
  const start = useCallback(async (): Promise<boolean> => {
    if (feedRef.current) return true
    setError('')
    setPhase('starting')
    const run = (runRef.current += 1)
    try {
      // The camera first, so the permission prompt is not kept waiting behind a model download.
      const feed = await openCamera()
      if (run !== runRef.current) {
        feed.stop()
        return false
      }
      feedRef.current = feed
      setSimulated(feed.simulated)
      const video = videoRef.current
      if (!video) throw new Error('The preview is not ready.')
      video.srcObject = feed.stream
      await video.play()

      if (!engineRef.current) {
        const loaded = await FaceEngine.load()
        engineRef.current = loaded.engine
        setEngineInfo({ loadMs: loaded.loadMs, backend: loaded.backend })
      }
      if (run !== runRef.current) return false
      trackerRef.current = createTracker(trackerRef.current.nextId)
      setPhase('on')

      const tick = async () => {
        if (run !== runRef.current) return
        const engine = engineRef.current
        const liveVideo = videoRef.current
        if (!engine || !liveVideo) return
        const settings = settingsRef.current
        const active = settings.profiles.filter((profile) => !settings.withheld.includes(profile.name))
        const names = active.map((profile) => profile.name)
        try {
          const analysis = await engine.analyse(liveVideo, active)
          if (run !== runRef.current) return
          const now = performance.now()
          const decision = decideFrame(analysis.faces, names, settings.thresholds)
          const step = stepTracker(trackerRef.current, decision, now, { profiles: names, brightness: analysis.brightness })
          trackerRef.current = step.state
          if (step.finished && settings.counting) keepApproach(step.finished)

          if (analysis.faces.length > 0) lastFaceAtRef.current = now
          for (const listener of frameListeners.current) {
            listener({ faces: analysis.faces, names, thresholds: settings.thresholds })
          }

          const steady = stableAnswer(step.state.window)
          latestFacesRef.current = analysis.faces
          snapshotRef.current = steady ? { state: steady.state, name: steady.name, at: Date.now() } : null

          const stats = frameStatsRef.current
          frameStatsRef.current = {
            count: stats.count + 1,
            totalMs: stats.totalMs + analysis.ms,
            worstMs: Math.max(stats.worstMs, analysis.ms),
          }
          if (frameStatsRef.current.count >= 25) flushFrameStats()

          const sinceLast = lastFrameAtRef.current > 0 ? now - lastFrameAtRef.current : 0
          lastFrameAtRef.current = now
          draw(analysis.faces, decision)
          setOpenApproach(step.state.current)
          setReadout({
            decision,
            steady,
            faces: analysis.faces,
            ms: analysis.ms,
            brightness: analysis.brightness,
            stableMs: step.state.current?.first?.atMs ?? null,
            fps: sinceLast > 0 ? 1000 / sinceLast : 0,
          })
        } catch (frameError) {
          setError(frameError instanceof Error ? frameError.message : 'A frame could not be analysed.')
        }
        // Hands-free runs for hours: with nobody in view for a while, look only a couple of times a second.
        const idle = slowWhenIdleRef.current && performance.now() - lastFaceAtRef.current > 5000
        if (run === runRef.current) timerRef.current = window.setTimeout(() => void tick(), idle ? 500 : 90)
      }
      void tick()
      return true
    } catch (startError) {
      if (run !== runRef.current) return false
      feedRef.current?.stop()
      feedRef.current = null
      setPhase('off')
      setError(
        startError instanceof DOMException
          ? describeMediaError(startError, 'camera')
          : `Recognition could not start: ${startError instanceof Error ? startError.message : 'unknown error'}`,
      )
      return false
    }
  }, [draw, flushFrameStats, keepApproach])

  // Leaving the lab lets go of the camera, whatever state it was in.
  useEffect(
    () => () => {
      runRef.current += 1
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      feedRef.current?.stop()
      feedRef.current = null
    },
    [],
  )

  const setThresholds = useCallback((change: Partial<MatchThresholds>) => {
    setThresholdsState((current) => {
      const next = { ...current, ...change }
      writeStored(storageKeys.thresholds, next)
      return next
    })
  }, [])

  /** The descriptor of the one face in view, or the reason it cannot be used. */
  const capture = useCallback((): { descriptor: number[] } | { problem: string } => {
    const faces = latestFacesRef.current
    const problem = enrollmentProblem(faces)
    if (problem) return { problem }
    const descriptor = faces[0].descriptor
    if (!descriptor) return { problem: 'The camera sees a face but could not measure it. Hold still and try again.' }
    return { descriptor: roundDescriptor(descriptor) }
  }, [])

  const saveProfile = useCallback((name: string, captures: number[][]) => {
    setProfiles((current) => {
      const next = [...current.filter((profile) => profile.name !== name), { name, createdAt: new Date().toISOString(), captures }]
      writeStored(storageKeys.faces, next)
      return next
    })
    setWithheld((current) => current.filter((entry) => entry !== name))
  }, [])

  /**
   * Keeps one more descriptor of someone already enrolled, as they look now
   * (faceLearning.ts decides when). Nothing happens for a name that is not
   * enrolled, and it does not put off the day the profile expires.
   */
  const learnSample = useCallback((name: string, descriptor: readonly number[]) => {
    setProfiles((current) => {
      if (!current.some((profile) => profile.name === name)) return current
      const next = current.map((profile) => (profile.name === name ? addLearnedSample(profile, descriptor, new Date().toISOString()) : profile))
      writeStored(storageKeys.faces, next)
      return next
    })
  }, [])

  const forgetProfile = useCallback((name: string) => {
    setProfiles((current) => {
      const next = current.filter((profile) => profile.name !== name)
      writeStored(storageKeys.faces, next)
      return next
    })
    setWithheld((current) => current.filter((entry) => entry !== name))
  }, [])

  const toggleWithheld = useCallback((name: string) => {
    setWithheld((current) => (current.includes(name) ? current.filter((entry) => entry !== name) : [...current, name]))
  }, [])

  /** Hands a listener every analysed frame, and null when the camera stops. Returns the way to stop listening. */
  const onFrame = useCallback((listener: (report: FrameReport) => void) => {
    frameListeners.current.add(listener)
    return () => {
      frameListeners.current.delete(listener)
    }
  }, [])

  const setSlowWhenIdle = useCallback((slow: boolean) => {
    slowWhenIdleRef.current = slow
  }, [])

  /** The latest steady answer, for the conversation test. Read at the moment a turn starts. */
  const snapshot = useCallback((): RecognitionSnapshot => snapshotRef.current, [])

  // The refs travel separately from the values, so reading a value in render is never mistaken for reading a ref.
  const recognition = {
    phase,
    cameraOn: phase !== 'off',
    error,
    engineInfo,
    simulated,
    profiles,
    withheld,
    thresholds,
    counting,
    readout,
    openApproach,
    start,
    stop,
    setCounting,
    setThresholds,
    capture,
    saveProfile,
    learnSample,
    forgetProfile,
    toggleWithheld,
    snapshot,
    onFrame,
    setSlowWhenIdle,
  }
  return { recognition, videoRef, canvasRef }
}
