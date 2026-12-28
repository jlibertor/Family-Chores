import { renderToStaticMarkup } from 'react-dom/server'
import { writeFileSync } from 'node:fs'
import { CreatureArt, aquariumSpeciesIds } from './CreatureArt'
const moods = ['happy','content','peckish','hungry','very_hungry','sad'] as const
const out: Record<string, string> = {}
for (const s of aquariumSpeciesIds) for (const m of moods) out[`${s}:${m}`] = renderToStaticMarkup(<CreatureArt speciesId={s} mood={m} />)
writeFileSync(process.argv[2], JSON.stringify(out))
