# Talking fish on the kitchen tablet

**Planning handoff · High-level proof of concept · No implementation yet**

The next step is to refine this into a small technical test plan for Jeremy to review. Leave the app and deployment unchanged during planning.

**Decision to make:** On the Samsung Galaxy Tab A9+ in its usual kitchen position, can Jeremy and Judy tell the fish apart by ear, enjoy a short conversation, and trust the tablet to know which of them is there? Test those bets independently before investing in aquarium integration.

## One debug screen under Parent

- Use a plain panel inside the existing PIN-protected `/parent` area. Big buttons, text, live readings and a scorecard are enough. Skip artwork and animation.
- Show the browser or kiosk host, camera and mic permissions, audio output test, and available voices. Show live lux if accessible and “Unavailable” otherwise. Try switching the kitchen lights on and off.
- Make each test work independently. A missing light sensor must not block voice testing. A failed face match must not block a conversation.
- Show when the camera or mic is active, what leaves the tablet, and a prominent **Stop all** button. Release devices and clear private content on exit, parent timeout or return to the tank.

## 1. Audition the fish first

- **Play Benny** and **Play Pufferfish** speak the same line at matched volume. Try “Judy, did you hear that? I think someone just opened the fish food.” Also allow custom text to test names, jokes and longer sentences.
- Compare built-in tablet speech with one cloud voice option. Let the tester swap voices and replay samples without involving the language model. Keep the best choice for each fish during the test.
- Try Benny as eager and distractible, Pufferfish as dry and unflappable. Hide the label and shuffle playback. Can both adults identify the speaker from across the kitchen?
- Rate clarity, naturalness, personality and whether the voice gets annoying after ten replies. If neither option is enjoyable, stop and revisit voices before building more.

## 2. Test recognition independently

- **Enroll Jeremy**, **Enroll Judy**, **Start recognition**, **Forget profile**. With each adult’s consent, capture several angles and keep the resulting face templates on the tablet for the test. Discard raw frames.
- Show a small live preview, face count, best match, similarity score and time to a stable result. Distinguish **No face**, **Unknown**, **Uncertain** and **Multiple people**. Avoid forcing a name.
- Test fresh walk-ups after enrollment, including side angles, glasses, backlighting, evening light and normal kitchen distances. Try both adults together. Test unknowns with a consenting unenrolled adult or by withholding one profile.
- Let the tester mark the actual person independently. Count correct matches, wrong names, missed matches and unknown visitors given a name. Count one result per approach, not one per frame.
- Recognition is a conversational hint only. Never let it unlock Parent, select a chore recipient or change household records.

## 3. Have a real conversation

- Offer **Converse with Benny** and **Converse with Pufferfish**. Start with manual identity selection and push-to-talk. Add a switch to try the recognized identity once both independent tests work.
- Show what the tablet heard, the reply text, the selected voice and elapsed time from releasing Talk to hearing the first word. Allow typed input to isolate microphone problems. Include **Stop speaking**, **Switch fish** and **End conversation**.
- Hold five or more exchanges per fish. Ask both the same question. Do they sound like different characters even in text? Try a follow-up, a correction, kitchen noise and talking again while the fish is speaking. Check for the mic picking up its own reply.
- Test memory with a made-up fact. Jeremy tells Benny his pretend boat is called Pickle. Switch to Judy and ask what her boat is called. Benny should say he doesn't know. Switch back to Jeremy and check recall. Try Pufferfish too. Start with separate memory per person and fish.
- Keep test memory in the current debug session. Show whose memory is active and provide **Clear memory**. Ask who is speaking when ambiguous. Seeing two faces does not establish who spoke. Avoid personal recall with bystanders present.

## Candidate technology to evaluate

- **UI and hardware** — Existing React/Vite frontend, HTTPS camera and mic access through `getUserMedia`, browser speech synthesis for the baseline. Confirm the installed kiosk browser. If Fully Kiosk PLUS is available, evaluate its trusted-site JavaScript sensor bridge for lux.
- **Recognition** — Compare a browser face detector such as MediaPipe with the additional work needed for identification. A detector locates faces. A separate embedding model, potentially via ONNX Runtime Web, compares them with enrolled profiles. Check model licensing, speed and heat on the actual tablet.
- **Conversation** — Start with cloud transcription, a small conversational model and cloud text-to-speech through the existing Cloudflare Worker. Keep credentials in Worker secrets, protect paid calls with the existing admin checks and cap test usage. No local LLM required.
- **Storage** — Use temporary test state. Defer D1 changes, persistent personal histories, continuous listening, automatic greetings, native Android development and production aquarium integration.

## What should come out of the trial?

- Record a separate **Proceed / Revise / Drop** for voices, recognition and conversation. Include each adult’s ratings, wrong-name examples, typical and worst reply delay, approximate cost per ten turns and any tablet slowdowns.
- Suggested first pass: ten fresh approaches per adult plus several unknown and two-person trials. Treat a confident wrong name or a memory mix-up as a reason to keep manual selection. A small household trial cannot establish production accuracy.
- If voices and conversation succeed but recognition disappoints, keep the tap-to-talk experience with manual names. If only the cloud voice passes, estimate ongoing cost before committing.

**For the next planning pass:** Propose the smallest experiment for each decision, a short list of providers and models, measurable acceptance targets, data handling and a time/cost estimate. Identify what must be checked on the actual tablet. Start from `docs/architecture/ARCHITECTURE.md`, `frontend/src/App.tsx`, `frontend/src/components/aquarium/AquariumView.tsx` and `worker/src/index.ts`. Return the plan for review before writing code.
