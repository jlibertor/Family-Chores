# Evening Edition art source

The 16 MMS pictures in `worker/src/eveningArt.ts` are rendered from here.

1. `creatures.tsx` renders every creature/mood from `frontend/src/components/aquarium/CreatureArt.tsx`
   to SVG strings (`creatures.json`). Bundle it with esbuild (`--platform=node --format=cjs --jsx=automatic`)
   next to a copy of `CreatureArt.tsx`, then run it with the output path.
2. `scenes.mjs` composes each 512x512 scene in HTML around those creatures.
3. `render.mjs` screenshots each scene with Playwright (Chromium) and quantizes to a 128-color PNG with sharp
   into `out/`. It was last run in Claude's cloud container, which is why it loads playwright/sharp from
   `/opt/npm-tools`; point that line at wherever they are installed. Fonts used: Bitter, Lora, Gelasio, Montserrat.
4. Base64 each `out/<series>-<good|bad>-<n>.png` into `eveningArt.ts` under the key `evening-<same name>`.

To add a picture: add a scene, bump `eveningArtVariantCount` in `eveningEdition.ts`, re-render.
