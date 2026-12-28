// The divers' camera: draws the live tank to an offscreen canvas and hands
// back a JPEG data URL for the Worker to text out as MMS.
//
// It deliberately does not screenshot the DOM (no html2canvas): it repaints
// the water and sand itself, then draws every `.aquarium-creature` from its
// own serialized inline SVG at its tank-relative rect, flipped the way the
// fish is facing. CreatureArt uses inline fills and gradient defs, so the
// serialized markup survives on its own. Anything going wrong (tainted
// canvas, a stuck image, an ancient browser) resolves to `null` and the
// Worker sends the caption with its fallback poster instead.

import type { AquariumMood } from './CreatureArt'

export type TankPhotoOptions = {
  mood: AquariumMood
  tapped: boolean
  now?: Date
  // Canvas width in px; the height follows the tank's aspect ratio.
  width?: number
  // Per-image load timeout so one stuck sprite cannot hang the snap.
  imageTimeoutMs?: number
}

export const tankPhotoWidth = 960
export const tankPhotoQuality = 0.82
export const tankPhotoFallbackQuality = 0.6
// The Worker rejects base64 payloads over 400 KB; stay under it.
export const tankPhotoMaxBase64Bytes = 400 * 1024
export const tankPhotoImageTimeoutMs = 2_000

// Water and sand colours per mood, matching the `.aquarium-tank` and
// `.aquarium-sand` gradients in App.css closely enough for a snapshot.
const waterStops: Record<AquariumMood, [string, string, string]> = {
  happy: ['#8ff0f4', '#2cc5dc', '#087da5'],
  content: ['#8bdcf3', '#41afd2', '#126b91'],
  peckish: ['#86cfe6', '#3f9fbf', '#146281'],
  hungry: ['#7fc2d8', '#3b8fae', '#145a75'],
  very_hungry: ['#77b3c9', '#367f9c', '#124e66'],
  sad: ['#6f9fb3', '#356c85', '#123f54'],
}

const sandStops: [string, string, string] = ['#f6d98b', '#e6b95e', '#c98b3a']

function base64Length(dataUrl: string) {
  const comma = dataUrl.indexOf(',')
  return comma >= 0 ? dataUrl.length - comma - 1 : dataUrl.length
}

function loadImage(url: string, timeoutMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    let settled = false
    const finish = (value: HTMLImageElement | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      resolve(value)
    }
    const timer = window.setTimeout(() => finish(null), timeoutMs)
    image.onload = () => finish(image)
    image.onerror = () => finish(null)
    image.decoding = 'async'
    image.src = url
  })
}

// Serialize a live inline <svg> so it can be loaded as a standalone image:
// clone it, pin explicit width/height (Firefox refuses to draw an SVG image
// without them), make sure the namespace is declared, and blob it.
function serializeSvg(svg: SVGSVGElement, width: number, height: number) {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', String(Math.max(1, Math.round(width))))
  clone.setAttribute('height', String(Math.max(1, Math.round(height))))
  clone.removeAttribute('class')
  clone.style.removeProperty('transform')
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  let markup = new XMLSerializer().serializeToString(clone)
  if (!/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(markup)) {
    markup = markup.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"')
  }
  return markup
}

function isFacingLeft(element: Element | null) {
  if (!element) return false
  try {
    const transform = window.getComputedStyle(element).transform
    if (!transform || transform === 'none') return false
    if (typeof DOMMatrix === 'function') {
      return new DOMMatrix(transform).a < 0
    }
    const match = /matrix\(([^,]+),/.exec(transform)
    return match ? Number.parseFloat(match[1]) < 0 : false
  } catch {
    return false
  }
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + r, y)
  context.lineTo(x + width - r, y)
  context.quadraticCurveTo(x + width, y, x + width, y + r)
  context.lineTo(x + width, y + height - r)
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  context.lineTo(x + r, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - r)
  context.lineTo(x, y + r)
  context.quadraticCurveTo(x, y, x + r, y)
  context.closePath()
}

function drawWater(context: CanvasRenderingContext2D, width: number, height: number, mood: AquariumMood) {
  const [top, middle, bottom] = waterStops[mood] ?? waterStops.content
  const water = context.createLinearGradient(0, 0, 0, height)
  water.addColorStop(0, top)
  water.addColorStop(0.47, middle)
  water.addColorStop(1, bottom)
  context.fillStyle = water
  context.fillRect(0, 0, width, height)

  // Surface sheen and a soft highlight, like the tank's radial gradients.
  const sheen = context.createLinearGradient(0, 0, 0, height * 0.17)
  sheen.addColorStop(0, 'rgba(255,255,255,0.38)')
  sheen.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = sheen
  context.fillRect(0, 0, width, height * 0.17)

  const glow = context.createRadialGradient(width * 0.18, height * 0.05, 0, width * 0.18, height * 0.05, width * 0.29)
  glow.addColorStop(0, 'rgba(255,255,255,0.5)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = glow
  context.fillRect(0, 0, width, height)

  // A few light shafts.
  context.save()
  context.globalAlpha = 0.09
  context.fillStyle = '#ffffff'
  for (const shaft of [0.22, 0.4, 0.71]) {
    context.beginPath()
    context.moveTo(width * (shaft - 0.05), 0)
    context.lineTo(width * (shaft + 0.03), 0)
    context.lineTo(width * (shaft + 0.16), height)
    context.lineTo(width * (shaft + 0.02), height)
    context.closePath()
    context.fill()
  }
  context.restore()
}

function drawSand(context: CanvasRenderingContext2D, width: number, height: number) {
  const sandTop = height * 0.84
  const sand = context.createLinearGradient(0, sandTop, 0, height)
  sand.addColorStop(0, sandStops[0])
  sand.addColorStop(0.57, sandStops[1])
  sand.addColorStop(1, sandStops[2])
  context.fillStyle = sand
  context.beginPath()
  context.moveTo(-width * 0.03, height)
  context.ellipse(width / 2, height + height * 0.02, width * 0.56, height * 0.18, 0, Math.PI, 0)
  context.lineTo(width * 1.03, height)
  context.closePath()
  context.fill()

  // Speckles.
  const speckles: Array<[number, number, string, number]> = [
    [0.08, 0.38, '#f8d86c', 3], [0.18, 0.6, '#c98b3a', 2], [0.34, 0.28, '#fff0a8', 3],
    [0.48, 0.68, '#d99a44', 2], [0.66, 0.37, '#f8dd89', 4], [0.82, 0.62, '#c98935', 2.5], [0.93, 0.31, '#ffe9a0', 3],
  ]
  for (const [fx, fy, colour, radius] of speckles) {
    context.fillStyle = colour
    context.beginPath()
    context.arc(width * fx, sandTop + (height - sandTop) * fy, radius * (width / 960), 0, Math.PI * 2)
    context.fill()
  }
  return sandTop
}

// The photographer, in frame: the top of a yellow submarine at ~62% width
// with a diver on deck, camera up.
function drawSubmarineGlyph(context: CanvasRenderingContext2D, width: number, sandTop: number) {
  const scale = width / 960
  const centerX = width * 0.62
  const hullWidth = 150 * scale
  const hullHeight = 46 * scale
  const deckY = sandTop - hullHeight
  // Hull (rounded top, buried below the sand line).
  const hull = context.createLinearGradient(0, deckY, 0, sandTop)
  hull.addColorStop(0, '#ffe36b')
  hull.addColorStop(0.6, '#e5ab0f')
  hull.addColorStop(1, '#9a6a05')
  context.fillStyle = hull
  context.beginPath()
  context.moveTo(centerX - hullWidth / 2, sandTop)
  context.quadraticCurveTo(centerX - hullWidth / 2, deckY, centerX - hullWidth / 2 + 40 * scale, deckY)
  context.lineTo(centerX + hullWidth / 2 - 40 * scale, deckY)
  context.quadraticCurveTo(centerX + hullWidth / 2, deckY, centerX + hullWidth / 2, sandTop)
  context.closePath()
  context.fill()
  // Conning tower with a periscope stub.
  context.fillStyle = '#e0a808'
  roundRect(context, centerX - 14 * scale, deckY - 24 * scale, 28 * scale, 26 * scale, 5 * scale)
  context.fill()
  context.fillStyle = '#c9932c'
  context.fillRect(centerX - 2 * scale, deckY - 34 * scale, 4 * scale, 11 * scale)
  // Orange band and a porthole.
  context.strokeStyle = '#ff7a1a'
  context.lineWidth = 3 * scale
  context.beginPath()
  context.moveTo(centerX - hullWidth / 2 + 6 * scale, deckY + 22 * scale)
  context.lineTo(centerX + hullWidth / 2 - 6 * scale, deckY + 22 * scale)
  context.stroke()
  context.fillStyle = '#0f3d5c'
  context.beginPath()
  context.arc(centerX - 44 * scale, deckY + 12 * scale, 4.5 * scale, 0, Math.PI * 2)
  context.fill()
  // Diver on deck: helmet, suit, camera held out to the left.
  const diverX = centerX - 55 * scale
  const diverTop = deckY - 34 * scale
  context.fillStyle = '#6f8399'
  roundRect(context, diverX - 6 * scale, diverTop + 12 * scale, 12 * scale, 18 * scale, 4 * scale)
  context.fill()
  context.fillRect(diverX - 5 * scale, diverTop + 28 * scale, 4 * scale, 7 * scale)
  context.fillRect(diverX + 1 * scale, diverTop + 28 * scale, 4 * scale, 7 * scale)
  context.fillStyle = '#d9a441'
  context.beginPath()
  context.arc(diverX, diverTop + 7 * scale, 7 * scale, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#0f3d5c'
  context.beginPath()
  context.arc(diverX - 2.5 * scale, diverTop + 7 * scale, 3 * scale, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#2b2f3a'
  roundRect(context, diverX - 16 * scale, diverTop + 15 * scale, 9 * scale, 7 * scale, 1.5 * scale)
  context.fill()
  context.fillStyle = 'rgba(255,255,255,0.85)'
  context.beginPath()
  context.arc(diverX - 17 * scale, diverTop + 18.5 * scale, 2 * scale, 0, Math.PI * 2)
  context.fill()
}

function formatStamp(now: Date) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(now)
  } catch {
    return now.toLocaleString()
  }
}

// Brass "📷 Nemo-Cam · <date> <time>" plate in the bottom-left corner.
function drawPlate(context: CanvasRenderingContext2D, width: number, height: number, now: Date, tapped: boolean) {
  const scale = width / 960
  const label = `📷 Nemo-Cam · ${formatStamp(now)}${tapped ? ' · you pressed the button' : ''}`
  context.font = `700 ${Math.round(17 * scale)}px system-ui, -apple-system, "Segoe UI", sans-serif`
  const textWidth = context.measureText(label).width
  const padX = 14 * scale
  const plateHeight = 34 * scale
  const plateWidth = textWidth + padX * 2
  const x = 18 * scale
  const y = height - plateHeight - 18 * scale
  const brass = context.createLinearGradient(x, y, x, y + plateHeight)
  brass.addColorStop(0, '#f6d27a')
  brass.addColorStop(0.5, '#c9932c')
  brass.addColorStop(1, '#8a5a12')
  context.save()
  context.shadowColor = 'rgba(0,0,0,0.35)'
  context.shadowBlur = 8 * scale
  context.shadowOffsetY = 2 * scale
  context.fillStyle = brass
  roundRect(context, x, y, plateWidth, plateHeight, 8 * scale)
  context.fill()
  context.restore()
  context.strokeStyle = 'rgba(255,240,200,0.65)'
  context.lineWidth = 1 * scale
  roundRect(context, x + 2 * scale, y + 2 * scale, plateWidth - 4 * scale, plateHeight - 4 * scale, 6 * scale)
  context.stroke()
  context.fillStyle = '#2b1a05'
  context.textBaseline = 'middle'
  context.fillText(label, x + padX, y + plateHeight / 2 + 1 * scale)
  // Rivets.
  context.fillStyle = 'rgba(70,40,5,0.75)'
  for (const [rx, ry] of [[x + 6 * scale, y + 6 * scale], [x + plateWidth - 6 * scale, y + 6 * scale], [x + 6 * scale, y + plateHeight - 6 * scale], [x + plateWidth - 6 * scale, y + plateHeight - 6 * scale]]) {
    context.beginPath()
    context.arc(rx, ry, 1.6 * scale, 0, Math.PI * 2)
    context.fill()
  }
}

type CreatureShot = {
  x: number
  y: number
  width: number
  height: number
  facingLeft: boolean
  url: string
}

export async function captureTankPhoto(tankEl: HTMLElement, options: TankPhotoOptions): Promise<string | null> {
  const blobUrls: string[] = []
  try {
    if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') return null
    const tankRect = tankEl.getBoundingClientRect()
    if (tankRect.width < 40 || tankRect.height < 40) return null
    const width = options.width ?? tankPhotoWidth
    const scale = width / tankRect.width
    const height = Math.max(120, Math.round(tankRect.height * scale))
    const now = options.now ?? new Date()
    const imageTimeoutMs = options.imageTimeoutMs ?? tankPhotoImageTimeoutMs

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return null

    drawWater(context, width, height, options.mood)
    const sandTop = drawSand(context, width, height)
    drawSubmarineGlyph(context, width, sandTop)

    // Collect the creatures first, then load all their SVGs in parallel.
    const shots: CreatureShot[] = []
    const creatureNodes = tankEl.querySelectorAll<HTMLElement>('.aquarium-creature')
    for (const node of creatureNodes) {
      const svg = node.querySelector('svg')
      if (!(svg instanceof SVGSVGElement)) continue
      const rect = node.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      const x = (rect.left - tankRect.left) * scale
      const y = (rect.top - tankRect.top) * scale
      const w = rect.width * scale
      const h = rect.height * scale
      // Skip sprites fully outside the tank (parked / mid-exit).
      if (x + w < 0 || y + h < 0 || x > width || y > height) continue
      const facingLeft = isFacingLeft(node.querySelector('.aquarium-creature-art'))
      const markup = serializeSvg(svg, w, h)
      const blob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      blobUrls.push(url)
      shots.push({ x, y, width: w, height: h, facingLeft, url })
    }

    const images = await Promise.all(shots.map((shot) => loadImage(shot.url, imageTimeoutMs)))
    for (const [index, shot] of shots.entries()) {
      const image = images[index]
      if (!image) continue
      context.save()
      context.translate(shot.x + shot.width / 2, shot.y + shot.height / 2)
      if (shot.facingLeft) context.scale(-1, 1)
      try {
        context.drawImage(image, -shot.width / 2, -shot.height / 2, shot.width, shot.height)
      } catch {
        // One bad sprite should not spoil the whole photo.
      }
      context.restore()
    }

    // Glass edge vignette so it reads as "through the glass".
    const vignette = context.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.45, width / 2, height / 2, Math.max(width, height) * 0.75)
    vignette.addColorStop(0, 'rgba(2,52,76,0)')
    vignette.addColorStop(1, 'rgba(2,52,76,0.28)')
    context.fillStyle = vignette
    context.fillRect(0, 0, width, height)

    drawPlate(context, width, height, now, options.tapped)

    let dataUrl = canvas.toDataURL('image/jpeg', tankPhotoQuality)
    if (!dataUrl.startsWith('data:image/jpeg')) return null
    if (base64Length(dataUrl) > tankPhotoMaxBase64Bytes) {
      dataUrl = canvas.toDataURL('image/jpeg', tankPhotoFallbackQuality)
      if (base64Length(dataUrl) > tankPhotoMaxBase64Bytes) return null
    }
    return dataUrl
  } catch {
    return null
  } finally {
    for (const url of blobUrls) {
      try {
        URL.revokeObjectURL(url)
      } catch {
        // ignore
      }
    }
  }
}
