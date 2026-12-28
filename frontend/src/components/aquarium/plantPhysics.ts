// The planted tank.
//
// Every plant is a handful of flexible blades rooted in the sand. A blade is a
// chain of equal-length segments whose bend angle grows toward the tip, so it
// never stretches: it curls the way a real leaf does. Three things bend it:
//
//   - the water: a slow wave that travels up each blade, plus a shared current
//     that leans the whole tank together every twenty seconds or so,
//   - a spring per plant, kicked when someone taps it (or the water near it),
//   - a flutter that shivers the leaves for a second after a direct tap.
//
// This module is DOM-free (geometry + physics only) so it can be tested with
// `node --test`; TankPlants.tsx turns the numbers into SVG.

import type { AquariumMood } from './CreatureArt'
import { createSeededRandom } from './windowWasher.ts'

export type PlantKind = 'vallisneria' | 'ludwigia' | 'sword' | 'javaFern' | 'crypt' | 'hairgrass' | 'marimo'
export type PlantLayer = 'back' | 'mid'
export type BladeShape = 'ribbon' | 'lance' | 'fern' | 'crypt' | 'hair' | 'stem'

export type StemLeaf = {
  /** Where on the stem, 0 = root, 1 = tip. */
  at: number
  side: -1 | 1
  length: number
  width: number
  /** Degrees off the stem. */
  spread: number
  color: string
}

export type Blade = {
  x: number
  y: number
  length: number
  /** Half-width at the widest point, px. */
  width: number
  /** Radians; 0 = straight up, positive leans right. */
  lean: number
  /** Static bend over the full length, radians. */
  curl: number
  shape: BladeShape
  segments: number
  /** How much the water and taps move it (grass ~1, sword leaves ~0.5). */
  flex: number
  phase: number
  twist: number
  paint: string
  rib: string | null
  leaves: StemLeaf[]
  /** Latest centerline, refreshed by bladeCenterline(); used for hit tests. */
  points: Point[]
}

export type Point = { x: number; y: number }

export type Plant = {
  id: string
  kind: PlantKind
  layer: PlantLayer
  blades: Blade[]
  /** Marimo only. */
  ball: { x: number; y: number; r: number } | null
  /** Spring displacement + velocity (radians of extra bend at the tip). */
  push: number
  pushVel: number
  flutter: number
  /** Ambient sway amplitude, radians. */
  sway: number
  /** Ambient sway speed, rad/s. */
  speed: number
  /** How hard a tap kicks it. */
  kick: number
}

export type WaterState = {
  /** Seconds. */
  t: number
  mood: AquariumMood | string
  raving: boolean
}

// ---------------------------------------------------------------------------
// Layout

/** Height of the sand surface above the tank bottom at a given x (matches .aquarium-sand). */
export function sandSurfaceY(x: number, width: number, height: number) {
  const sandHeight = height * 0.18
  const sunk = 24
  const left = -width * 0.03
  const span = width * 1.06
  const u = Math.min(1, Math.abs((x - (left + span / 2)) / (span / 2)))
  const b = sandHeight / 2
  const drop = b - b * Math.sqrt(1 - u * u)
  const top = sandHeight - sunk - drop
  return height - Math.max(6, top)
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function hexToRgb(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function mixColor(a: string, b: string, t: number) {
  const ca = hexToRgb(a)
  const cb = hexToRgb(b)
  const c = ca.map((v, i) => Math.round(lerp(v, cb[i], t)))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

function blade(partial: Partial<Blade> & Pick<Blade, 'x' | 'y' | 'length' | 'width' | 'shape' | 'paint'>): Blade {
  return {
    lean: 0,
    curl: 0,
    segments: 12,
    flex: 1,
    phase: 0,
    twist: 0,
    rib: null,
    leaves: [],
    points: [],
    ...partial,
  }
}

function plant(id: string, kind: PlantKind, layer: PlantLayer, blades: Blade[], extra: Partial<Plant> = {}): Plant {
  return { id, kind, layer, blades, ball: null, push: 0, pushVel: 0, flutter: 0, sway: 0.1, speed: 0.9, kick: 1, ...extra }
}

/**
 * Build the planted scene for a tank of the given pixel size. Seeded, so the
 * same size always grows the same plants.
 */
export function buildTankPlants(width: number, height: number, seed = 'tank-plants-v2'): Plant[] {
  if (width <= 0 || height <= 0) return []
  const random = createSeededRandom(seed)
  const between = (a: number, b: number) => lerp(a, b, random())
  const plants: Plant[] = []
  const unit = Math.min(height, width * 0.9)
  const root = (x: number, depth = 8) => sandSurfaceY(x, width, height) + depth

  // Tall ribbon grass (Vallisneria) — the big swaying backdrop on each side.
  const vallis = (id: string, from: number, to: number, count: number, minLen: number, maxLen: number, paint: string, layer: PlantLayer) => {
    const blades: Blade[] = []
    const mid = (from + to) / 2
    for (let i = 0; i < count; i += 1) {
      const xf = lerp(from, to, (i + between(0.1, 0.9)) / count)
      const x = xf * width
      const side = (xf - mid) / Math.max(0.001, to - from)
      blades.push(
        blade({
          x,
          y: root(x, 10),
          length: unit * between(minLen, maxLen),
          width: Math.max(3, unit * between(0.009, 0.013)),
          lean: side * 0.28 + between(-0.08, 0.08),
          curl: between(-0.35, 0.35),
          shape: 'ribbon',
          segments: 16,
          flex: between(0.85, 1.15),
          phase: between(0, Math.PI * 2),
          twist: between(0, Math.PI * 2),
          paint,
          rib: layer === 'back' ? '#b8f0a0' : null,
        }),
      )
    }
    // shorter blades in front of taller ones
    blades.sort((a, b) => b.length - a.length)
    plants.push(plant(id, 'vallisneria', layer, blades, { sway: 0.16, speed: 0.95, kick: 1.1 }))
  }

  vallis('vallis-left', 0.005, 0.11, 11, 0.5, 0.78, 'vallis', 'back')
  vallis('vallis-right', 0.885, 0.995, 9, 0.44, 0.7, 'vallis', 'back')
  vallis('vallis-far', 0.53, 0.6, 6, 0.26, 0.4, 'vallisFar', 'back')

  // Red stem plant (Ludwigia) — green at the bottom, flame-orange at the top.
  {
    const blades: Blade[] = []
    const stems = 4
    for (let s = 0; s < stems; s += 1) {
      const x = width * lerp(0.235, 0.315, (s + between(0.2, 0.8)) / stems)
      const length = unit * between(0.28, 0.44)
      const leaves: StemLeaf[] = []
      const pairs = Math.max(8, Math.round(length / (unit * 0.026)))
      for (let p = 0; p < pairs; p += 1) {
        const at = 0.12 + (0.88 * (p + 0.5)) / pairs
        const top = at > 0.72
        const color = mixColor('#3f8f3a', at > 0.85 ? '#e8583a' : '#c9603a', Math.max(0, (at - 0.35) / 0.65))
        const len = unit * (top ? lerp(0.04, 0.026, (at - 0.72) / 0.28) : 0.044) * between(0.9, 1.1)
        for (const side of [-1, 1] as const) {
          leaves.push({ at, side, length: len, width: len * 0.5, spread: top ? 40 : 62, color })
        }
      }
      blades.push(
        blade({
          x,
          y: root(x, 8),
          length,
          width: Math.max(1.8, unit * 0.004),
          lean: between(-0.14, 0.14),
          curl: between(-0.2, 0.2),
          shape: 'stem',
          segments: 14,
          flex: between(0.55, 0.75),
          phase: between(0, Math.PI * 2),
          paint: '#5b3a26',
          leaves,
        }),
      )
    }
    plants.push(plant('ludwigia', 'ludwigia', 'back', blades, { sway: 0.12, speed: 0.8, kick: 1 }))
  }

  // Amazon sword — a broad rosette tucked behind the big right-hand rock.
  {
    const cx = width * 0.745
    const blades: Blade[] = []
    const count = 9
    for (let i = 0; i < count; i += 1) {
      const f = (i / (count - 1)) * 2 - 1
      blades.push(
        blade({
          x: cx + f * unit * 0.012,
          y: root(cx, 6),
          length: unit * between(0.24, 0.34) * (1 - Math.abs(f) * 0.22),
          width: unit * between(0.03, 0.038),
          lean: f * 0.55,
          curl: f * between(0.5, 0.8),
          shape: 'lance',
          segments: 18,
          flex: between(0.42, 0.55),
          phase: between(0, Math.PI * 2),
          paint: 'sword',
          rib: '#c6ee9e',
        }),
      )
    }
    blades.sort((a, b) => Math.abs(b.lean) - Math.abs(a.lean))
    plants.push(plant('sword', 'sword', 'back', blades, { sway: 0.11, speed: 0.75, kick: 1.2 }))
  }

  // Java fern growing on the left rock (.rock-one: left 11%, 92x56, bottom 9%).
  {
    const cx = width * 0.11 + 44
    const cy = height * 0.91 - 50
    const blades: Blade[] = []
    const count = 6
    for (let i = 0; i < count; i += 1) {
      const f = (i / (count - 1)) * 2 - 1
      blades.push(
        blade({
          x: cx + f * 8,
          y: cy + Math.abs(f) * 4,
          length: unit * between(0.15, 0.21) * (1 - Math.abs(f) * 0.15),
          width: unit * between(0.016, 0.02),
          lean: f * 0.6,
          curl: f * 0.9 + between(-0.15, 0.15),
          shape: 'fern',
          segments: 16,
          flex: 0.5,
          phase: between(0, Math.PI * 2),
          paint: 'fern',
          rib: '#9fd08a',
        }),
      )
    }
    plants.push(plant('java-fern', 'javaFern', 'mid', blades, { sway: 0.1, speed: 0.85, kick: 1.3 }))
  }

  // Dwarf hairgrass carpet patches.
  const hairgrass = (id: string, from: number, to: number, count: number) => {
    const blades: Blade[] = []
    const shades = ['#3a9d46', '#5bbb52', '#86d86a', '#48aa4a']
    for (let i = 0; i < count; i += 1) {
      const x = width * lerp(from, to, random())
      const edge = 1 - Math.abs((x / width - (from + to) / 2) / ((to - from) / 2))
      blades.push(
        blade({
          x,
          y: root(x, 5),
          length: unit * between(0.045, 0.1) * (0.5 + 0.5 * edge),
          width: Math.max(1.4, unit * 0.0028),
          lean: between(-0.35, 0.35),
          curl: between(-0.3, 0.3),
          shape: 'hair',
          segments: 5,
          flex: between(0.9, 1.3),
          phase: between(0, Math.PI * 2),
          paint: shades[i % shades.length],
        }),
      )
    }
    plants.push(plant(id, 'hairgrass', 'mid', blades, { sway: 0.2, speed: 1.3, kick: 1.4 }))
  }

  hairgrass('hairgrass-left', 0.15, 0.29, 40)
  hairgrass('hairgrass-right', 0.58, 0.7, 34)

  // Cryptocoryne — a low bronze clump in front of the right-hand grass.
  {
    const cx = width * 0.9
    const blades: Blade[] = []
    const count = 6
    for (let i = 0; i < count; i += 1) {
      const f = (i / (count - 1)) * 2 - 1
      blades.push(
        blade({
          x: cx + f * 5,
          y: root(cx, 6),
          length: unit * between(0.12, 0.17),
          width: unit * between(0.02, 0.025),
          lean: f * 0.6,
          curl: f * 0.55,
          shape: 'crypt',
          segments: 16,
          flex: 0.55,
          phase: between(0, Math.PI * 2),
          paint: 'crypt',
          rib: '#c9b27a',
        }),
      )
    }
    plants.push(plant('crypt', 'crypt', 'mid', blades, { sway: 0.1, speed: 0.8, kick: 1.2 }))
  }

  // Two marimo moss balls nestled in the left hairgrass.
  for (const [id, xf, size] of [
    ['marimo-big', 0.2, 0.03],
    ['marimo-small', 0.245, 0.02],
  ] as const) {
    const x = width * xf
    const r = Math.max(9, unit * size)
    plants.push(plant(id, 'marimo', 'mid', [], { ball: { x, y: root(x, 0) - r * 0.8, r }, kick: 1 }))
  }

  for (const p of plants) {
    for (const b of p.blades) b.points = bladeCenterline(b, p, { t: 0, mood: 'content', raving: false })
  }
  return plants
}

// ---------------------------------------------------------------------------
// Water + springs

export type WaterFeel = { amp: number; speed: number; droop: number; beat: number }

/** How the water moves for a mood: sad tanks hang limp and slow, rave tanks dance. */
export function waterFeel(mood: AquariumMood | string, raving: boolean): WaterFeel {
  if (raving) return { amp: 1.35, speed: 1.5, droop: 0, beat: 0.2 }
  switch (mood) {
    case 'happy':
      return { amp: 1.15, speed: 1.1, droop: 0, beat: 0 }
    case 'sad':
    case 'very_hungry':
      return { amp: 0.55, speed: 0.6, droop: 0.42, beat: 0 }
    case 'hungry':
      return { amp: 0.8, speed: 0.85, droop: 0.18, beat: 0 }
    default:
      return { amp: 1, speed: 1, droop: 0, beat: 0 }
  }
}

/** The shared current: the whole tank leans together, slowly. */
export function currentLean(t: number) {
  return 0.07 * Math.sin(t * 0.21) + 0.035 * Math.sin(t * 0.53 + 1.1)
}

const raveBeatHz = 128 / 60

/** Bend angle (radians from vertical) at fraction s along the blade. */
export function bendAngle(blade: Blade, plant: Plant, water: WaterState, s: number) {
  const feel = waterFeel(water.mood, water.raving)
  const t = water.t
  const w = plant.speed * feel.speed
  const wave =
    Math.sin(w * t + blade.phase - 2.4 * s) + 0.35 * Math.sin(2.3 * w * t + 1.7 * blade.phase - 4 * s)
  const ambient = plant.sway * feel.amp * wave + currentLean(t) * feel.amp
  const beat = feel.beat ? feel.beat * Math.sin(Math.PI * 2 * raveBeatHz * t) : 0
  const flutter = plant.flutter * 0.14 * Math.sin(15 * t + blade.phase * 3 - 7 * s) * s
  const drift = Math.pow(s, 1.4) * blade.flex * (ambient + plant.push + beat) + flutter * blade.flex
  const droopSign = blade.lean + blade.curl >= 0 ? 1 : -1
  const droop = feel.droop * s * s * droopSign * (blade.shape === 'hair' ? 0.4 : 1)
  return blade.lean + blade.curl * s + drift + droop
}

export function bladeCenterline(blade: Blade, plant: Plant, water: WaterState): Point[] {
  const n = blade.segments
  const ds = blade.length / n
  const pts: Point[] = [{ x: blade.x, y: blade.y }]
  let x = blade.x
  let y = blade.y
  for (let i = 0; i < n; i += 1) {
    const theta = bendAngle(blade, plant, water, (i + 0.5) / n)
    x += ds * Math.sin(theta)
    y -= ds * Math.cos(theta)
    pts.push({ x, y })
  }
  return pts
}

const springK = 13
const springDamping = 2.1

/** Advance every plant's spring and flutter by dt seconds. */
export function stepPlants(plants: Plant[], dt: number) {
  const step = Math.min(0.05, Math.max(0, dt))
  for (const p of plants) {
    const acc = -springK * p.push - springDamping * p.pushVel
    p.pushVel += acc * step
    p.push += p.pushVel * step
    p.flutter *= Math.exp(-step * 1.7)
    if (Math.abs(p.push) < 1e-4 && Math.abs(p.pushVel) < 1e-4) {
      p.push = 0
      p.pushVel = 0
    }
    if (p.flutter < 1e-3) p.flutter = 0
  }
}

function distanceToSegment(px: number, py: number, a: Point, b: Point) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / len2))
  return { d: Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy)), x: a.x + t * dx, y: a.y + t * dy }
}

/** Closest point of a plant to (x, y), using its latest centerlines. */
export function plantDistance(plant: Plant, x: number, y: number) {
  if (plant.ball) {
    const d = Math.max(0, Math.hypot(x - plant.ball.x, y - plant.ball.y) - plant.ball.r)
    return { d, x: plant.ball.x, y: plant.ball.y - plant.ball.r * 0.6 }
  }
  let best = { d: Number.POSITIVE_INFINITY, x: 0, y: 0 }
  for (const b of plant.blades) {
    const pts = b.points
    for (let i = 1; i < pts.length; i += 1) {
      const hit = distanceToSegment(x, y, pts[i - 1], pts[i])
      // wide leaves are easier to hit
      const s = i / (pts.length - 1)
      hit.d = Math.max(0, hit.d - leafHalfWidth(b, s, 0))
      if (hit.d < best.d) best = hit
    }
  }
  return best
}

function plantCenterX(plant: Plant) {
  if (plant.ball) return plant.ball.x
  let sum = 0
  let n = 0
  for (const b of plant.blades) {
    for (const p of b.points) {
      sum += p.x
      n += 1
    }
  }
  return n ? sum / n : 0
}

export type PokeResult = { plant: Plant; x: number; y: number } | null

/**
 * A tap at (x, y). The plant under the finger gets a proper shove and a
 * shiver; everything else within reach feels the water move and sways a
 * little. Returns the plant that was actually touched, if any.
 */
export function pokePlants(plants: Plant[], x: number, y: number, width: number, random: () => number = Math.random): PokeResult {
  const touchSlop = Math.max(16, width * 0.018)
  const reach = Math.max(120, width * 0.16)
  const distances = plants.map((p) => plantDistance(p, x, y))
  let touchedIndex = -1
  for (let i = 0; i < plants.length; i += 1) {
    if (distances[i].d <= touchSlop && (touchedIndex < 0 || distances[i].d < distances[touchedIndex].d)) touchedIndex = i
  }

  for (let i = 0; i < plants.length; i += 1) {
    const p = plants[i]
    const hit = distances[i]
    const direct = i === touchedIndex
    if (!direct && hit.d > reach) continue
    const away = Math.sign(plantCenterX(p) - x) || (random() < 0.5 ? -1 : 1)
    const strength = direct ? 2.4 : 0.9 * (1 - hit.d / reach)
    p.pushVel += away * strength * p.kick
    if (direct) p.flutter = Math.max(p.flutter, 1)
  }

  if (touchedIndex < 0) return null
  return { plant: plants[touchedIndex], x: distances[touchedIndex].x, y: distances[touchedIndex].y }
}

// ---------------------------------------------------------------------------
// Shapes

/** Half-width of a blade at fraction s (0 root → 1 tip). */
export function leafHalfWidth(blade: Blade, s: number, t: number) {
  const W = blade.width
  switch (blade.shape) {
    case 'ribbon': {
      const taper = s > 0.84 ? Math.sqrt(Math.max(0, (1 - s) / 0.16)) : 1
      const twist = 0.5 + 0.5 * Math.abs(Math.cos(blade.twist + 3 * s + 0.45 * Math.sin(0.6 * t + blade.phase)))
      return W * (0.8 + 0.2 * (1 - s)) * taper * twist
    }
    case 'lance':
    case 'fern':
    case 'crypt': {
      const stalk = blade.shape === 'lance' ? 0.24 : blade.shape === 'crypt' ? 0.3 : 0.08
      if (s <= stalk) return W * 0.1
      const u = (s - stalk) / (1 - stalk)
      const body = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, u), 0.78)), 0.8)
      const wavy = blade.shape === 'lance' ? 1 : 1 + (blade.shape === 'crypt' ? 0.09 : 0.07) * Math.sin(u * 19 + blade.phase)
      return Math.max(W * 0.1, W * body * wavy)
    }
    default:
      return blade.width / 2
  }
}

function fmt(n: number) {
  return Math.round(n * 10) / 10
}

/** Smooth open polyline through points (quadratic midpoints). */
export function smoothPath(pts: Point[], move = true) {
  if (pts.length === 0) return ''
  let d = move ? `M${fmt(pts[0].x)} ${fmt(pts[0].y)}` : `L${fmt(pts[0].x)} ${fmt(pts[0].y)}`
  for (let i = 1; i < pts.length - 1; i += 1) {
    const mx = (pts[i].x + pts[i + 1].x) / 2
    const my = (pts[i].y + pts[i + 1].y) / 2
    d += `Q${fmt(pts[i].x)} ${fmt(pts[i].y)} ${fmt(mx)} ${fmt(my)}`
  }
  const last = pts[pts.length - 1]
  d += `L${fmt(last.x)} ${fmt(last.y)}`
  return d
}

/** Closed outline of a leaf/ribbon around its centerline. */
export function bladeOutline(blade: Blade, pts: Point[], t: number) {
  const n = pts.length - 1
  const left: Point[] = []
  const right: Point[] = []
  for (let i = 0; i <= n; i += 1) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[Math.min(n, i + 1)]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const w = i === n ? 0 : leafHalfWidth(blade, i / n, t)
    left.push({ x: pts[i].x + nx * w, y: pts[i].y + ny * w })
    right.push({ x: pts[i].x - nx * w, y: pts[i].y - ny * w })
  }
  right.reverse()
  return `${smoothPath(left)}${smoothPath(right.slice(1), false)}Z`
}

/** SVG transform for a stem leaf at the current stem pose. */
export function stemLeafTransform(leaf: StemLeaf, pts: Point[], flutter: number, t: number, phase: number) {
  const n = pts.length - 1
  const f = leaf.at * n
  const i = Math.min(n - 1, Math.floor(f))
  const k = f - i
  const a = pts[i]
  const b = pts[i + 1]
  const x = lerp(a.x, b.x, k)
  const y = lerp(a.y, b.y, k)
  const dir = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI
  const shiver = flutter * 16 * Math.sin(16 * t + phase + leaf.at * 9 + leaf.side)
  const idle = 4 * Math.sin(1.3 * t + phase + leaf.at * 5)
  return `translate(${fmt(x)} ${fmt(y)}) rotate(${fmt(dir + leaf.side * leaf.spread + shiver + idle)})`
}
