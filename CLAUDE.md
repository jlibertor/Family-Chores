# Family Chores

A single-household chores tracker presented as a shared aquarium. It stays open on one communal screen: someone records a chore, the tank reacts (fish mood, food, eggs, random tank events), and the app returns to the tank. Benny the fish also texts family members (Twilio SMS/MMS) about hunger, thanks and an "evening edition". There are no logins; the only protected area is Parent setup, behind a PIN.

Explicit non-goals: multi-tenant identity, OAuth, per-device sessions, enterprise infrastructure.

## Stack and layout

npm workspaces (`frontend`, `worker`), TypeScript throughout, deployed on Cloudflare.

| Path | What it is |
| --- | --- |
| `frontend/` | React 19 + Vite SPA (Cloudflare Pages). Routes: `/aquarium`, `/record`, `/parent`; anything else falls back to `/aquarium`. |
| `frontend/src/App.tsx`, `App.css` | App shell, record flow, parent setup. Large files. |
| `frontend/src/components/aquarium/` | The tank. `AquariumView.tsx` is the (very large) view; each behaviour lives in its own pure-logic module beside it (`pleco.ts`, `congaLine.ts`, `tankMood.ts`, `eggHatch.ts`, ...). |
| `frontend/src/components/story/`, `bugs/` | Story engine and Bug Box. |
| `frontend/src/components/fishtalk/` | Talking fish lab (Parent): voice audition, on-device face recognition and push-to-talk chat, for a trial on the kitchen tablet. Loaded lazily. Also `TalkingTank.tsx`, the same engine running beside the tank on a tablet a parent has switched on. |
| `frontend/public/sounds/fish/` | Tank sound clips, named `kebab-name-N.mp3`. |
| `frontend/test/` | `node:test` unit tests (`*.test.mjs`) for the pure-logic modules. |
| `worker/src/index.ts` | The whole Cloudflare Worker API, cron handlers and mood math (~6,900 lines). |
| `worker/src/*.ts` | Small pure modules pulled out of `index.ts` (`eggWindow.ts`, `eveningEdition.ts`, `workdayQuiet.ts`, ...). `fishTalk.ts` and `fishTalkStore.ts` are the talking fish lab's routes (`/api/admin/fish-talk/`); `fishTalkOpenAi.ts` is its optional OpenAI client. `tankTalk.ts` is the talking tank: `/api/tank-talk/`, which takes a tablet's key instead of the PIN; `tankTalkLog.ts` is its table of what was said. |
| `worker/test/` | `node:test` unit tests for those modules. |
| `worker/wrangler.toml` | Worker config: D1 binding `DB`, Workers AI binding `AI`, cron triggers, non-secret vars. |
| `database/migrations/` | D1 SQL migrations, `NNNN_description.sql`, applied in order. |
| `scripts/` | `smoke-test.mjs`, `deploy-prod.mjs`, plus PowerShell/Python helpers. |
| `scripts.config.json` | Machine-readable index of the npm scripts (used by an external launcher). |
| `docs/` | See "Documentation" below. |

## Commands

Run from the repo root.

```bash
npm install
npm run dev:worker      # wrangler dev, local, http://127.0.0.1:8787
npm run dev:frontend    # Vite; proxies /api to 127.0.0.1:8787
```

Local D1 migrations:

```bash
npx wrangler d1 migrations apply family-chores --local --config worker/wrangler.toml
```

Checks:

```bash
npm run build                    # frontend: tsc -b && vite build; worker: wrangler deploy --dry-run
npm run lint                     # frontend: eslint; worker: tsc --noEmit
npm --workspace frontend test    # node --test test/*.test.mjs
npm --workspace worker test      # node --test test/*.test.mjs
npm run smoke                    # API smoke test; needs the local Worker running
```

`npm run smoke` targets `http://127.0.0.1:8787` unless `API_BASE_URL` is set, and writes disposable rows, so do not point it at production casually.

The frontend's `predev` and `prebuild` hooks run `scripts/copy-face-models.mjs`, which copies the talking fish lab's face-model files from `node_modules` into `frontend/public/models/` (git-ignored).

`.claude/launch.json` has `worker-lab-test` (the Worker with a throwaway local PIN, so no real PIN is needed to test Parent pages) and `frontend-lab-test` (Vite on port 5180). `worker-lab-local` is the same Worker with `--local`: it starts without a Cloudflare sign-in and has no Workers AI, which is enough to test the lab's OpenAI calls. Workers AI has no local emulation: calls made through a local Worker are real and count against the account's daily allowance. That allowance (10,000 neurons a day on the free plan, reset at 00:00 UTC) is shared with production, and when it runs out the lab's cloud calls fail for everyone until the reset. The cloud voice is the cost: about 2.7 neurons a character. When testing, keep spoken lines short, reuse lines so cached clips are replayed, and do not ask the reply model for long answers.

Deploy (production; never run without the user asking):

```bash
npm run deploy:prod       # checks Worker secrets, applies remote D1 migrations, deploys Worker, builds and deploys Pages
npm run deploy:worker     # wrangler deploy only
npm run deploy:frontend   # wrangler pages deploy dist only (no build)
```

`scripts/deploy-frontend.ps1` is an alternative Pages deploy with `-Rebuild`, `-Worker` and `-Commit` switches.

## Secrets and configuration

- The Worker fails closed: without `PARENT_PIN`, every `/api/admin/*` route returns 401. All admin routes require the `X-Parent-Pin` header.
- One exception to "no per-device sessions": the talking tank. A parent switches it on for a tablet behind the PIN; that tablet then holds a key (`X-Tank-Key`) good only for `/api/tank-talk/`, inside set hours and a daily spending cap (an "open house", started by a parent for up to 72 hours, lifts the hours and doubles the cap until it ends). The key can also add to the record of what was said to the tank (`tank_talk_log`), and cannot read it: reading and clearing are behind the PIN. Do not widen what that key can reach.
- Local secrets live in `worker/.dev.vars` (git-ignored). Production secrets are Cloudflare Worker secrets (`PARENT_PIN`, Twilio credentials, and optionally `OPENAI_API_KEY` for the talking fish lab). Never read, print or commit these, and do not read `.wrangler/`.
- `deploy-prod.mjs` deploys with `--keep-vars` because `TWILIO_ACCOUNT_SID` is managed in the Cloudflare dashboard.
- The frontend uses relative `/api` paths locally and `VITE_API_BASE_URL` in production builds.

## Documentation

- `docs/architecture/ARCHITECTURE.md`, `DATA_MODEL.md`: system shape and schema.
- `docs/features/`: one doc per feature. Start with `AQUARIUM_MOOD.md` (chore to mood math), `TANK_EVENTS.md` (canonical backlog of tank events, with `TANK_EVENTS_DESIGN_*.md` design sheets), `EGG_HATCH_WINDOW.md`, `EVENING_EDITION.md`, `TANK_SOUNDS.md`, `TANK_CAST_AND_STAGE.md` (which fish are in view, the danio school, and the talking character coming to the middle), `STORY_ENGINE.md`, `D1_READ_BUDGET.md`.
- `docs/operations/`: `SETUP.md`, `TESTING.md`, `DEPLOYMENT.md`.
- `docs/handoff/open/` and `completed/`: implementation handoffs; move a file from `open` to `completed` when accepted, never duplicate. `open/talking_fish_test_plan.md` is the plan, tablet protocol and test notes for the talking fish lab and the talking tank.
- `docs/history/` and the older copies directly under `docs/` are historical, not the current product contract.

## Conventions

- **Docs follow the code.** Feature docs carry a "Last verified against the code" date; when behaviour changes, update the doc and that date. If they disagree, the code wins.
- **Pure logic in small modules, with tests.** New tank behaviour goes in its own `.ts` file with no React or DOM dependencies and a matching `test/<name>.test.mjs` that imports the `.ts` source directly. Keep additions to `AquariumView.tsx` and `worker/src/index.ts` to wiring.
- **The server is authoritative** for anything with consequences (mood, hook captures, egg hatching). The client reports; the Worker validates and rolls.
- **Mood shapes events, it does not gate them.** Headline tank events fire at every mood on the same clock (see `TANK_EVENTS.md`).
- **D1 bills rows scanned, not rows returned,** and `/api/aquarium` is polled every 20 seconds from every open screen. Any query on that path needs an index-backed plan (`EXPLAIN QUERY PLAN`); see `D1_READ_BUDGET.md` and `worker/test/readCost.test.mjs`.
- **Migrations are additive and numbered.** Add the next `NNNN_` file; never edit one that has been applied remotely. (There are two historical `0015_` files; leave them.)
- **Household time is US Pacific.** Cron schedules in `wrangler.toml` are UTC and chosen to cover both PDT and PST.
- **Test mode** (Parent setup) exposes tank QA controls and the `?tankMood=` preview override; it is ignored when Test mode is off.
- Retired files are parked in `_to_delete/` folders rather than deleted outright; do not import from them.
- Dev-server output goes to `*.log` files in the root and workspaces; they are git-ignored.
