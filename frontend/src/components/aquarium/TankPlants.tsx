import { useEffect, useId, useImperativeHandle, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import type { AquariumMood } from './CreatureArt'
import {
  bladeCenterline,
  bladeOutline,
  buildTankPlants,
  pokePlants,
  smoothPath,
  stemLeafTransform,
  stepPlants,
  type Blade,
  type Plant,
  type PlantLayer,
  type WaterState,
} from './plantPhysics.ts'

export type TankPlantsHandle = {
  /** A tap at tank-local (x, y). Returns true when it landed on a plant. */
  poke: (x: number, y: number) => boolean
}

type TankPlantsProps = {
  width: number
  height: number
  mood: AquariumMood
  raving: boolean
  /** Rendered between the back and mid plant layers (the rocks). */
  children?: ReactNode
  ref?: Ref<TankPlantsHandle>
}

type PlantBubble = { id: number; x: number; y: number; r: number; drift: number; delay: number }

const frameMs = 1000 / 40

// Render pose. The animation loop owns the live pose; React always renders this
// one so a re-render never writes a stale frame over the running animation.
const restWater: WaterState = { t: 0, mood: 'content', raving: false }

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    return false
  }
}

/** Keys into the per-layer gradient defs. Anything else is used as a flat colour. */
function paintFor(paint: string, gradientId: string) {
  return paint.startsWith('#') ? paint : `url(#${gradientId}-${paint})`
}

type Nodes = {
  blade: Map<Blade, SVGPathElement>
  rib: Map<Blade, SVGPathElement>
  leaves: Map<Blade, SVGPathElement[]>
  ball: Map<Plant, SVGGElement>
}

function PlantDefs({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={`${id}-vallis`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#174a2e" />
        <stop offset="0.45" stopColor="#2f8a46" />
        <stop offset="1" stopColor="#86d466" stopOpacity="0.88" />
      </linearGradient>
      <linearGradient id={`${id}-vallisFar`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#1c4f55" />
        <stop offset="1" stopColor="#5fae8e" stopOpacity="0.8" />
      </linearGradient>
      <linearGradient id={`${id}-sword`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#1d6430" />
        <stop offset="0.55" stopColor="#47a640" />
        <stop offset="1" stopColor="#92d86a" />
      </linearGradient>
      <linearGradient id={`${id}-fern`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#1a4428" />
        <stop offset="0.6" stopColor="#34793c" />
        <stop offset="1" stopColor="#62a24a" />
      </linearGradient>
      <linearGradient id={`${id}-crypt`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#35502a" />
        <stop offset="0.55" stopColor="#6a8036" />
        <stop offset="1" stopColor="#b08a4a" />
      </linearGradient>
      <radialGradient id={`${id}-marimo`} cx="0.38" cy="0.32" r="0.75">
        <stop offset="0" stopColor="#8fd46a" />
        <stop offset="0.55" stopColor="#3f8f3c" />
        <stop offset="1" stopColor="#1f5a2a" />
      </radialGradient>
    </defs>
  )
}

function Marimo({ plant, gradientId, nodes }: { plant: Plant; gradientId: string; nodes: Nodes }) {
  const ball = plant.ball
  const fuzz = useMemo(() => {
    if (!ball) return []
    const strands: string[] = []
    const count = Math.round(ball.r * 2.4)
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + (i % 3) * 0.13
      const r0 = ball.r * 0.86
      const r1 = ball.r * (1.02 + ((i * 37) % 7) * 0.018)
      strands.push(
        `M${(Math.cos(a) * r0).toFixed(1)} ${(Math.sin(a) * r0).toFixed(1)}L${(Math.cos(a + 0.06) * r1).toFixed(1)} ${(Math.sin(a + 0.06) * r1).toFixed(1)}`,
      )
    }
    return strands
  }, [ball])
  if (!ball) return null
  return (
    <g
      ref={(el) => {
        if (el) nodes.ball.set(plant, el)
        else nodes.ball.delete(plant)
      }}
      transform={`translate(${ball.x} ${ball.y})`}
    >
      <ellipse cx={0} cy={ball.r * 0.92} rx={ball.r * 0.9} ry={ball.r * 0.22} fill="rgb(40 30 10 / 0.22)" />
      <g className="tank-plant-marimo-body">
        <circle r={ball.r} fill={`url(#${gradientId}-marimo)`} />
        <path d={fuzz.join('')} stroke="#2f7a35" strokeWidth={1.1} strokeLinecap="round" opacity={0.75} />
        <circle r={ball.r * 0.3} cx={-ball.r * 0.35} cy={-ball.r * 0.4} fill="#c8f0a0" opacity={0.28} />
      </g>
    </g>
  )
}

function PlantLayerSvg({
  layer,
  plants,
  width,
  height,
  water,
  nodes,
  bubbles,
}: {
  layer: PlantLayer
  plants: Plant[]
  width: number
  height: number
  water: WaterState
  nodes: Nodes
  bubbles: PlantBubble[]
}) {
  const gradientId = `plants-${layer}-${useId().replace(/:/g, '')}`
  const mine = plants.filter((p) => p.layer === layer)
  return (
    <svg
      className={`tank-plants tank-plants-${layer}`}
      viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <PlantDefs id={gradientId} />
      {mine.map((plant) => {
        if (plant.ball) return <Marimo key={plant.id} plant={plant} gradientId={gradientId} nodes={nodes} />
        return (
          <g key={plant.id} className={`tank-plant tank-plant-${plant.kind}`}>
            {plant.blades.map((blade, bi) => {
              const pts = bladeCenterline(blade, plant, water)
              if (blade.shape === 'hair' || blade.shape === 'stem') {
                return (
                  <g key={bi}>
                    <path
                      ref={(el) => {
                        if (el) nodes.blade.set(blade, el)
                        else nodes.blade.delete(blade)
                      }}
                      d={smoothPath(pts)}
                      fill="none"
                      stroke={blade.paint}
                      strokeWidth={blade.width}
                      strokeLinecap="round"
                    />
                    {blade.leaves.map((leaf, li) => (
                      <path
                        key={li}
                        ref={(el) => {
                          const list = nodes.leaves.get(blade) ?? []
                          if (el) list[li] = el
                          nodes.leaves.set(blade, list)
                        }}
                        d={`M0 0Q${(leaf.length * 0.45).toFixed(1)} ${(-leaf.width).toFixed(1)} ${leaf.length.toFixed(1)} 0Q${(leaf.length * 0.45).toFixed(1)} ${leaf.width.toFixed(1)} 0 0Z`}
                        transform={stemLeafTransform(leaf, pts, 0, 0, blade.phase)}
                        fill={leaf.color}
                        stroke="rgb(20 40 10 / 0.25)"
                        strokeWidth={0.5}
                      />
                    ))}
                  </g>
                )
              }
              return (
                <g key={bi}>
                  <path
                    ref={(el) => {
                      if (el) nodes.blade.set(blade, el)
                      else nodes.blade.delete(blade)
                    }}
                    d={bladeOutline(blade, pts, 0)}
                    fill={paintFor(blade.paint, gradientId)}
                    stroke="rgb(10 40 20 / 0.28)"
                    strokeWidth={0.6}
                  />
                  {blade.rib && (
                    <path
                      ref={(el) => {
                        if (el) nodes.rib.set(blade, el)
                        else nodes.rib.delete(blade)
                      }}
                      d={smoothPath(pts.slice(0, -1))}
                      fill="none"
                      stroke={blade.rib}
                      strokeWidth={blade.shape === 'ribbon' ? 0.8 : 1}
                      strokeLinecap="round"
                      opacity={blade.shape === 'ribbon' ? 0.32 : 0.4}
                    />
                  )}
                </g>
              )
            })}
          </g>
        )
      })}
      {layer === 'mid' &&
        bubbles.map((b) => (
          <circle
            key={b.id}
            className="tank-plant-bubble"
            cx={b.x}
            cy={b.y}
            r={b.r}
            style={{ '--bubble-drift': `${b.drift}px`, animationDelay: `${b.delay}ms` } as CSSProperties}
          />
        ))}
    </svg>
  )
}

/**
 * The planted tank: ribbon grass, a red stem plant, an Amazon sword, a java
 * fern on the rock, crypts, hairgrass carpet and two moss balls. They sway on
 * their own and react when tapped (see plantPhysics.ts for the physics).
 */
export function TankPlants({ width, height, mood, raving, children, ref }: TankPlantsProps) {
  const plants = useMemo(() => buildTankPlants(width, height), [width, height])
  const [nodes] = useState<Nodes>(() => ({ blade: new Map(), rib: new Map(), leaves: new Map(), ball: new Map() }))
  const waterRef = useRef<WaterState>({ t: 0, mood, raving })
  const [bubbles, setBubbles] = useState<PlantBubble[]>([])
  const bubbleIdRef = useRef(0)
  const reducedMotion = useMemo(() => prefersReducedMotion(), [])
  const squishRef = useRef(new Map<Plant, { v: number; x: number; roll: number; rollV: number }>())

  useEffect(() => {
    waterRef.current.mood = mood
    waterRef.current.raving = raving
  }, [mood, raving])

  useImperativeHandle(
    ref,
    () => ({
      poke: (x: number, y: number) => {
        if (reducedMotion) return false
        const hit = pokePlants(plants, x, y, width)
        for (const p of plants) {
          if (!p.ball) continue
          const s = squishRef.current.get(p) ?? { v: 0, x: 0, roll: 0, rollV: 0 }
          const d = Math.hypot(x - p.ball.x, y - p.ball.y)
          if (hit?.plant === p) {
            s.v += 3.2
            s.rollV += (p.ball.x >= x ? 1 : -1) * 2.4
          } else if (d < 140) {
            s.rollV += (p.ball.x >= x ? 1 : -1) * 0.6 * (1 - d / 140)
          }
          squishRef.current.set(p, s)
        }
        if (hit) {
          const base = bubbleIdRef.current
          const count = hit.plant.kind === 'marimo' ? 4 : 3
          const fresh: PlantBubble[] = Array.from({ length: count }, (_, i) => ({
            id: base + i,
            x: hit.x + (Math.random() - 0.5) * 10,
            y: hit.y - Math.random() * 8,
            r: 2.4 + Math.random() * 2.8,
            drift: (Math.random() - 0.5) * 18,
            delay: i * 140,
          }))
          bubbleIdRef.current += count
          setBubbles((current) => [...current.slice(-12), ...fresh])
          window.setTimeout(() => {
            setBubbles((current) => current.filter((b) => b.id < base || b.id >= base + count))
          }, 2600)
        }
        return hit !== null
      },
    }),
    [plants, reducedMotion, width],
  )

  useEffect(() => {
    if (reducedMotion || plants.length === 0) return undefined
    let raf = 0
    let last = performance.now()
    let lastDraw = 0
    const start = last

    const draw = (now: number) => {
      raf = window.requestAnimationFrame(draw)
      if (now - lastDraw < frameMs) return
      const dt = (now - last) / 1000
      last = now
      lastDraw = now
      const water = waterRef.current
      water.t = (now - start) / 1000
      stepPlants(plants, dt)

      for (const plant of plants) {
        if (plant.ball) {
          const s = squishRef.current.get(plant)
          const g = nodes.ball.get(plant)
          if (!g) continue
          let squash = 0
          let roll = 0
          if (s) {
            const step = Math.min(0.05, dt)
            s.v += (-60 * s.x - 5 * s.v) * step
            s.x += s.v * step
            s.rollV += (-6 * s.roll - 2.2 * s.rollV) * step
            s.roll += s.rollV * step
            squash = Math.max(-0.25, Math.min(0.25, s.x * 0.12))
            roll = s.roll
          }
          const bob = Math.sin(water.t * 0.7 + plant.ball.x) * 0.6
          const body = g.lastElementChild as SVGGElement | null
          g.setAttribute('transform', `translate(${(plant.ball.x + roll * plant.ball.r * 0.25).toFixed(1)} ${(plant.ball.y + bob).toFixed(1)})`)
          body?.setAttribute(
            'transform',
            `translate(0 ${(plant.ball.r * squash).toFixed(2)}) scale(${(1 + squash * 0.6).toFixed(3)} ${(1 - squash).toFixed(3)}) rotate(${(roll * 40).toFixed(1)})`,
          )
          continue
        }
        for (const blade of plant.blades) {
          const pts = bladeCenterline(blade, plant, water)
          blade.points = pts
          const el = nodes.blade.get(blade)
          if (!el) continue
          if (blade.shape === 'hair' || blade.shape === 'stem') {
            el.setAttribute('d', smoothPath(pts))
            const leaves = nodes.leaves.get(blade)
            if (leaves) {
              blade.leaves.forEach((leaf, i) => {
                leaves[i]?.setAttribute('transform', stemLeafTransform(leaf, pts, plant.flutter, water.t, blade.phase))
              })
            }
          } else {
            el.setAttribute('d', bladeOutline(blade, pts, water.t))
            nodes.rib.get(blade)?.setAttribute('d', smoothPath(pts.slice(0, -1)))
          }
        }
      }
    }
    raf = window.requestAnimationFrame(draw)
    return () => window.cancelAnimationFrame(raf)
  }, [plants, nodes, reducedMotion])

  const moodClass = mood === 'sad' || mood === 'very_hungry' ? ' tank-plants-wilted' : ''
  return (
    <>
      <div className={`tank-plants-wrap tank-plants-wrap-back${moodClass}`}>
        <PlantLayerSvg layer="back" plants={plants} width={width} height={height} water={restWater} nodes={nodes} bubbles={bubbles} />
      </div>
      {children}
      <div className={`tank-plants-wrap tank-plants-wrap-mid${moodClass}`}>
        <PlantLayerSvg layer="mid" plants={plants} width={width} height={height} water={restWater} nodes={nodes} bubbles={bubbles} />
      </div>
    </>
  )
}
