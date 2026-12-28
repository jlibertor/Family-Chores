// Copies the three face-model files the Talking fish lab needs out of
// node_modules into frontend/public, so the lab loads them from the site
// itself and never from a third party. Runs before `vite` and `vite build`.
// The copies are git-ignored: the package is the source of truth.

import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(join(root, 'frontend', 'package.json'))
// The package only exports its entry points, so find `models` beside `dist`.
const source = join(dirname(require.resolve('@vladmandic/human')), '..', 'models')
const target = join(root, 'frontend', 'public', 'models', 'human')

// Detection, alignment and the face descriptor. Nothing else is switched on.
const models = ['blazeface', 'facemesh', 'faceres']

mkdirSync(target, { recursive: true })
let copied = 0
for (const model of models) {
  for (const extension of ['json', 'bin']) {
    const from = join(source, `${model}.${extension}`)
    const to = join(target, `${model}.${extension}`)
    if (!existsSync(from)) {
      console.error(`Missing face model file: ${from}. Run npm install.`)
      process.exit(1)
    }
    if (existsSync(to) && statSync(to).size === statSync(from).size) continue
    copyFileSync(from, to)
    copied += 1
  }
}
console.log(copied > 0 ? `Copied ${copied} face model files to frontend/public/models/human.` : 'Face model files are up to date.')
