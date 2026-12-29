# Architecture

Family Chores is a single-household, shared-screen application.

```text
Shared React + Vite SPA
        |
        | HTTPS
        v
Cloudflare Worker API
        |
        | DB binding
        v
Cloudflare D1
```

## Product surfaces

The frontend intentionally has three routes:

- `/aquarium`: always-on home screen and aquarium interaction
- `/record`: choose the family member, choose the chore, confirm, and return home
- `/parent`: PIN gate for reports and setup

Unknown and retired routes return to `/aquarium`. The application does not identify or remember the current person; a person is selected only while recording a completion.

Parent reports show recent completion totals, contribution breakdowns, common chores, and detailed activity. Parent setup also manages members, chore assignments, aquarium tuning, and exports.

## API

The shared flow uses:

- `GET /api/members`
- `GET /api/members/:id/chores`
- `POST /api/completions`
- `GET /api/aquarium`
- `GET /api/settings`

There are no session-selection or login endpoints. A completion accepts the member and chore being recorded; the Worker creates any internal audit metadata itself.

All `/api/admin/*` routes require `X-Parent-Pin`, including the completion history used by reports. The Worker fails closed when `PARENT_PIN` is missing.

Household settings are rows of `app_settings`, changed with `PUT /api/admin/settings`: test mode, a booked cat paw, and when the tank may say it is hungry (`hungry_lines`: lines a day, a time window and the gap between lines; see `docs/features/TANK_SOUNDS.md`). The last two also ride down with `GET /api/aquarium`, read together by primary key.

## Talking fish lab

A Parent-only debug page (**Parent → Talking fish lab**) for a trial on the kitchen tablet: can the adults tell the fish apart by ear, does the tablet know who is there, and is a short chat fun and fast. It is a test bench, not part of the tank; nothing in the shared flow depends on it. The plan, tablet protocol and test notes are in `docs/handoff/open/talking_fish_test_plan.md`.

- The page (`frontend/src/components/fishtalk/`) is loaded only when a parent opens it, so its face library stays out of the tank's bundle.
- Six tank residents talk: Benny, Pufferfish, Gus the turtle, Sheldon the snail, the crab and the jellyfish. Each one's manner is in `fishCharacters` in `worker/src/fishTalk.ts` and its voices in `fishVoices.ts` on the page; the two id lists must match. Hands-free they take turns unless one is named.
- Face recognition runs entirely in the browser. No camera frame, and no number taken from one, is sent to the Worker. Face descriptors are kept in the tablet's `localStorage`. At the talking tank a face that has been named is followed from frame to frame and keeps its name (`fishtalk/faceTracks.ts`), and the tablet adds a few more descriptors of the faces it is sure of over time (`fishtalk/faceLearning.ts`).
- The Worker routes are under `/api/admin/fish-talk/` (`worker/src/fishTalk.ts`), so the parent PIN gate covers them: `status`, `speak` (cloud voice), `transcribe`, `reply` and `results`. The three that cost money go through the Workers AI binding `AI`, or through OpenAI once an `OPENAI_API_KEY` Worker secret exists (`worker/src/fishTalkOpenAi.ts`), and stop at 200 calls a UTC day either way. An OpenAI voice is streamed: the Worker passes OpenAI's event stream to the page untouched, and `reply` with `spoken` has the voice model write the reply and say it in that one call.
- It adds no tables. Two rows of the existing `app_settings` table hold the day's call count (`fish_talk_usage`) and the trial's scorecard (`fish_talk_results`), which contains scores, timings and notes but never what was said.
- Recognition is only a hint for the lab's own conversation test. It never unlocks Parent, selects a chore recipient or changes household records.
- **The talking tank** (`worker/src/tankTalk.ts`, `frontend/src/components/fishtalk/TalkingTank.tsx`) is the lab's hands-free mode running on the tank itself, on a tablet a parent has switched on. That tablet holds a key (only its hash is stored, in `app_settings`), and `/api/tank-talk/` takes the key in place of the PIN for four calls: hear, spoken reply, greeting, and adding an entry to the record of what was said (`tank_talk_log`, kept 30 days; the key cannot read it, and reading or clearing it is behind the PIN). The Worker enforces the talking hours and a daily spending cap there (an open house, which a parent starts for up to 72 hours, lifts the hours and doubles the cap until it ends). The fish never speak first: a character swims to the middle of the tank when someone is recognised, and answers if spoken to (`docs/features/TANK_CAST_AND_STAGE.md`). It is the one exception to "no per-device sessions", and the key reaches no household records. The engine and the face library load only on a tablet that has a key.
- Anyone can be enrolled: every family member, child or adult, and people added by name on the device. A child's enrolment is a parent's decision, and the characters are told when the speaker is a child (`child` on the `reply` route).

## Deployment

- Cloudflare Pages hosts the static frontend.
- A Cloudflare Worker serves the API.
- D1 stores household data.
- Workers AI (the `AI` binding) serves the talking fish lab's voice, transcription and replies. It needs no key; the account's free daily allowance applies. With an optional `OPENAI_API_KEY` secret the lab can use OpenAI for all three instead.
- Secrets belong in Worker secrets or local `.dev.vars`, never committed files.

This remains a single-household hobby app. Multi-tenant identity, OAuth, personal-device sessions, and enterprise infrastructure are explicit non-goals.
