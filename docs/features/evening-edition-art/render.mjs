import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire('/opt/npm-tools/node_modules/')
const { chromium } = require('playwright')
const sharp = require('sharp')
const { scenes } = await import('./scenes.mjs')

const only = process.argv.slice(2)
const out = new URL('./out/', import.meta.url).pathname
mkdirSync(out, { recursive: true })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 512, height: 512 }, deviceScaleFactor: 1 })
for (const [name, html] of Object.entries(scenes)) {
  if (only.length && !only.some((o) => name.includes(o))) continue
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const raw = await page.screenshot({ type: 'png' })
  const png = await sharp(raw).png({ palette: true, colours: 128, effort: 10, dither: 0.6 }).toBuffer()
  writeFileSync(`${out}${name}.png`, png)
  console.log(name, png.length)
}
await browser.close()
