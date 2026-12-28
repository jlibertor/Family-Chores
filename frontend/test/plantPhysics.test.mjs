import assert from 'node:assert/strict'
import test from 'node:test'

import {
  bladeCenterline,
  bladeOutline,
  buildTankPlants,
  pokePlants,
  sandSurfaceY,
  stepPlants,
  waterFeel,
} from '../src/components/aquarium/plantPhysics.ts'

const W = 932
const H = 600
const calm = { t: 0, mood: 'content', raving: false }

test('the tank grows the same plants every time, with more variety than before', () => {
  const a = buildTankPlants(W, H)
  const b = buildTankPlants(W, H)
  assert.deepEqual(a.map((p) => p.id), b.map((p) => p.id))
  const kinds = new Set(a.map((p) => p.kind))
  assert.ok(kinds.size >= 7, `expected at least 7 kinds, got ${[...kinds]}`)
  assert.equal(buildTankPlants(0, 0).length, 0)
})

test('every plant is rooted in the sand and stays inside the glass horizontally', () => {
  for (const p of buildTankPlants(W, H)) {
    for (const blade of p.blades) {
      if (p.kind === 'javaFern') continue // grows on the rock
      assert.ok(blade.y >= sandSurfaceY(blade.x, W, H), `${p.id} root above the sand`)
      assert.ok(blade.x >= 0 && blade.x <= W, `${p.id} root off the glass`)
    }
  }
})

test('blades bend but never stretch', () => {
  const [plant] = buildTankPlants(W, H)
  const blade = plant.blades[0]
  plant.push = 0.8
  const pts = bladeCenterline(blade, plant, { t: 7.3, mood: 'happy', raving: false })
  let length = 0
  for (let i = 1; i < pts.length; i += 1) length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
  assert.ok(Math.abs(length - blade.length) < 0.01)
  assert.ok(bladeOutline(blade, pts, 7.3).endsWith('Z'))
})

test('the water keeps plants moving on their own', () => {
  const [plant] = buildTankPlants(W, H)
  const blade = plant.blades[0]
  const tip = (t) => bladeCenterline(blade, plant, { ...calm, t }).at(-1).x
  const xs = [0, 1, 2, 3, 4, 5].map(tip)
  assert.ok(Math.max(...xs) - Math.min(...xs) > 4, 'the tip should drift several px over a few seconds')
})

test('tapping a plant shoves it away from the finger and it springs back', () => {
  const plants = buildTankPlants(W, H)
  const sword = plants.find((p) => p.kind === 'sword')
  const leaf = sword.blades.at(-1)
  const mid = leaf.points[Math.floor(leaf.points.length / 2)]
  const hit = pokePlants(plants, mid.x - 4, mid.y, W, () => 0.3)
  assert.equal(hit?.plant, sword)
  assert.ok(sword.pushVel > 0, 'tap from the left pushes right')
  assert.ok(sword.flutter > 0)
  for (let i = 0; i < 400; i += 1) stepPlants(plants, 1 / 40)
  assert.ok(Math.abs(sword.push) < 0.01, 'settles within ten seconds')
})

test('open water taps only ripple nearby plants', () => {
  const plants = buildTankPlants(W, H)
  const hit = pokePlants(plants, W * 0.45, H * 0.3, W)
  assert.equal(hit, null)
  const far = plants.find((p) => p.id === 'vallis-right')
  assert.equal(far.pushVel, 0)
})

test('sad tanks droop and slow down, raves dance', () => {
  assert.ok(waterFeel('sad', false).droop > 0)
  assert.ok(waterFeel('sad', false).speed < 1)
  assert.ok(waterFeel('content', true).beat > 0)
})
