# Talking fish on the kitchen tablet: test plan

**Follows** `aquarium_ai_debug_page.md` · **Written** 2026-12-27, updated 2026-12-29 · **Status** deployed and checked on a desktop browser; the tablet trial is still to run (see "Where it stands" at the end)

Jeremy asked for the plan and then for the build to follow it straight through, so this document is both: the decisions taken, the protocol for running the trial on the tablet, and the targets that turn the results into Proceed / Revise / Drop.

## The three bets, and the smallest experiment for each

Everything lives in one plain panel, **Parent → Talking fish lab**, behind the existing PIN. Each test starts and fails on its own.

| Bet | Smallest experiment | Needs |
| --- | --- | --- |
| 1. Voices: can both adults tell the fish apart by ear and enjoy them? | Play the same line as Benny and as Pufferfish, in the tablet's own speech and in one cloud voice. Blind, shuffled plays from across the kitchen. Ratings from each adult. | Speaker only. No camera, mic or language model. |
| 2. Recognition: does the tablet know which adult is there, and admit when it doesn't? | Enroll each adult from several angles, then count one result per fresh walk-up against who it really was. | Camera only. Nothing leaves the tablet. |
| 3. Conversation: is a short chat fun, fast and correctly remembered? | Push-to-talk (or typed) turns with each fish, manual choice of who is speaking, a made-up fact to test memory. | Mic, cloud transcription, a reply model, a voice. |

## Decisions taken

- **Cloud voice: Deepgram Aura-2 through Cloudflare Workers AI** (`@cf/deepgram/aura-2-en`). It runs on the existing Cloudflare account through a Worker binding, so there is no new account or key. Forty voices; starting picks are `helena` for Benny (friendly, raspy) and `draco` for Pufferfish (British baritone), both played at 1.32 on the speed-and-pitch slider.
- **Both fish are pitched high, because they are small animals** (Jeremy, 2026-12-28, after the first trial scored the natural voices 2 of 5 for naturalness and personality with the note "must be more cartoonish"). Jeremy recorded himself reading a Benny script; measured locally, his Benny sits about ten semitones above his normal speaking voice, with wider pitch swings and a slightly slower pace. The first pick, `aries`, was roughly an octave below that; `helena` is in range, and 1.32 was chosen by ear. The slider moves speed with pitch, so a high Pufferfish is also a quicker one on the cloud engine. Raising pitch without speed needs an effect on the audio, which is not built.
- Saved voice settings from before this change are discarded (the storage key moved to `fishtalk.voices.v2`), so every device starts from the new defaults.
- **Tablet voice: the browser's speech synthesis**, or Fully Kiosk's `fully.textToSpeech` when the page runs inside Fully. Android WebView does not expose `speechSynthesis` at all, so which one applies depends on the kiosk app (first item on the tablet checklist).
- **Transcription: Deepgram Nova-3 through Workers AI** (`@cf/deepgram/nova-3`). Same binding. The tablet sends a 16 kHz mono WAV as plain bytes. It was Whisper large v3 turbo at first; timed on the same three-second clip on 2026-12-28, Nova-3 answered in about 0.3 s every time while Whisper took anything from 0.7 to 5 s, and transcription was the largest and least predictable part of the delay. Whisper is still there: it is tried once if Nova-3 fails, and `FISH_TALK_TRANSCRIPTION = "whisper"` makes it the default again.
- **Conversation: Llama 3.3 70B through Workers AI** (`@cf/meta/llama-3.3-70b-instruct-fp8-fast`). Jeremy chose "Workers AI only" so that nothing needs an API key: the same binding that does the voice and the transcription also writes the replies. Each fish's instructions carry three example lines in its voice, which holds the character better than adjectives alone on a model this size.
- **Claude is optional, for comparison.** The Worker also has a Claude path (`claude-haiku-5-5` by default, `FISH_TALK_MODEL` changes it). It stays dormant until `ANTHROPIC_API_KEY` is added as a Worker secret; then the Conversation section shows a "Replies written by" choice. Try it if the Llama characters feel flat.
- **Replies are spoken as they arrive.** The cloud voice is generated at about the speed it is spoken, so waiting for the whole clip added its full length (2.5 to 6 seconds) to the delay. Conversation replies now start playing after about half a second. Audition clips are still fetched whole, because loudness matching needs the whole clip.
- **Recognition: `@vladmandic/human` (MIT) in the browser.** One library covers detection, alignment and a 1,024-number face descriptor, which is the "additional work" a detector such as MediaPipe leaves undone. Its three model files (9 MB) are copied from `node_modules` into the build, so nothing is fetched from a third party at run time. MediaPipe plus ONNX Runtime Web with an ArcFace-class model is the fallback if accuracy or speed disappoints.
- **Recognition is only ever a hint for the conversation test.** The lab makes no household API calls that write anything.

## One debug screen under Parent

- A strip at the top shows **Camera on/off**, **Mic on/off**, **Speaking**, what is being sent right now, and a red **Stop all**. Under it, "What has left the tablet this sitting" lists every call made.
- Leaving the lab, the Parent idle timeout, or going back to the tank releases the camera and mic, stops speech and clears transcripts and conversation memory.
- The Parent idle timeout stays at three minutes. While the camera, mic or a voice is active the lab holds the session open for up to ten minutes after the last touch, then lets the timeout fire.
- **Tablet** section: browser or kiosk host, secure context, camera and mic permission, speaker test tone, voice count, GPU, and live lux or "Unavailable".
- **A blocked camera or microphone says where the switch is.** A browser that has a device blocked refuses at once without asking, so pressing "Try the camera" used to look as if it did nothing. Each Try button now shows its result under it with the time, and a blocked device shows the steps for whatever is showing the page: Fully Kiosk's Web Content Settings, Chrome's site permissions on Android, or Site settings in Chrome or Edge on a computer. A browser built into another app (a preview pane, for one) never allows either, and the page cannot tell that apart from an ordinary block, so the computer wording says to open the page in Chrome or Edge itself.
- **Cloud check** (in the Tablet section): one tap that speaks a line with the cloud voice, feeds that audio straight to transcription, compares what came back, and asks a fish for a reply. It needs no microphone or speaker, so a pass means any trouble in the conversation test is the mic or the room. Run it first on the tablet. It uses 3 of the day's calls.
- **Who is taking part** (in the Tablet section): everyone in Family members, adults and children, each with a box for the name the fish should use, plus anyone else added there by name (see "Anyone can be enrolled"). If the chore list says "Dad", put "Jeremy" here before enrolling or scoring anything, because results are filed under these names.

## 1. Voices

1. Open **Voices**. Pick tablet or cloud. Play Benny and Play Pufferfish speak the same line ("Judy, did you hear that? I think someone just opened the fish food."), or any custom text. Cloud clips are loudness-matched to each other and cached, so replays cost nothing.
2. Swap voices and the speed-and-pitch slider until each fish sounds right. Mark the engine to keep for each fish.
3. **Blind round:** one adult stands across the kitchen. The lab plays a hidden, shuffled character; the listener calls out who it was; the operator taps the answer. Twelve plays per adult: two of each of the six characters (it was ten when there were two fish).
4. **Ten in a row:** ten different lines per fish, back to back. Then each adult rates clarity, naturalness and personality from 1 to 5 and says whether it got annoying.

**Targets.** Each adult names the character correctly in at least 9 in 10 blind plays (11 of the 12). The kept voice averages at least 4 for clarity and 3.5 for naturalness and personality. Neither adult calls it annoying after ten replies. If neither engine is enjoyable, stop here and revisit voices.

## 2. Recognition

1. **Enroll** each adult, with their own tap to consent: six captures (straight on, slightly left, right, chin up, chin down, one step back). Only the descriptors are kept; frames are never stored or sent.
2. **Start recognition.** The preview shows face count, best match, similarity and time to a stable result. States are **No face**, **Unknown**, **Uncertain**, **Multiple people** and a name. A name needs a similarity over the match threshold and a clear margin over the other profile; both are sliders.
3. Walk up fresh at least ten times per adult: side angles, glasses, backlight from the window, evening light, normal kitchen distances. Try both adults together at least four times. For unknowns, use a consenting adult who is not enrolled, or tick **Withhold** on one profile (at least six approaches).
4. After each approach, tap who it really was. The lab scores one result per approach from the first stable answer: correct, wrong name, missed, unknown given a name, or correctly unknown.

**Targets.** No confident wrong names at all: not one adult called the other, and no unknown visitor given a name. Correct name on at least 80% of single-adult approaches. Typical time to a stable result at most 2 seconds, worst at most 4. Both adults together always reads as "Multiple people". Average analysis time under 300 ms a frame with no slowdown of the tank afterwards. A single confident wrong name means keeping manual selection.

## 3. Conversation

1. Pick a character under **Who is talking to whom** (Benny, Pufferfish, Gus, Sheldon, Crab or Jellyfish). Pick who is speaking by hand. Hold **Talk**, speak, release. Typed input isolates microphone problems.
2. Each turn shows what was heard, the reply, the voice used, and the time from releasing Talk to the first word, split into transcription, reply and voice.
3. At least five exchanges per fish per adult. Ask both fish the same question. Try a follow-up, a correction, kitchen noise, and pressing Talk while the fish is still speaking (it cuts the fish off, so the mic never hears its own reply).
4. **Memory test:** Jeremy tells Benny his pretend boat is called Pickle. Switch to Judy and ask Benny what her boat is called; he should say he doesn't know. Switch back to Jeremy and check Benny remembers. Repeat with Pufferfish. Memory is separate per person and per fish, lives only in the open lab session, and has a **Clear memory** button.
5. Once recognition has passed on its own, turn on **Use recognized identity**. With one known face the lab uses that name. With no face, an unknown or uncertain face it asks who is speaking. With more than one face it asks and also pauses personal memory.

**Targets.** Typical delay from releasing Talk to the first word at most 2.5 seconds, worst at most 5, over at least 20 turns. At least 9 in 10 turns understood without repeating. No memory mix-ups. Both adults agree the two fish read as different characters and would use it again. Cost at most 5 cents per ten turns.

**Measured on a desktop browser on 2026-12-28** (home broadband, not the tablet): typed turns reached the first word in 1.5 to 2.2 seconds (reply 0.7 to 1.8 s, voice 0.5 s). A spoken turn with a simulated microphone took 3.6 seconds (transcription 1.3 s, reply 1.8 s, voice 0.5 s). The reply model's time varies the most. Expect the tablet over Wi-Fi to be a little slower.

## Hands-free mode (added 2026-12-28)

After the first trial Jeremy asked for the fish to respond to who is there instead of to a button. It is a mode on the Conversation tab, **Start hands-free**, and it is still a lab experiment behind the parent PIN.

- **Only enrolled people.** The fish do nothing until the camera recognises someone who is enrolled. That was adults only at first; since 2026-12-28 anyone can be enrolled, children included. Faces that are not enrolled never start anything; they only count as company.
- **Greeting.** An enrolled adult who faces the tank for about three seconds gets a hello from Benny by name, once per visit and not again for ten minutes. It can be switched off.
- **Listening.** While that adult is in view the microphone is open and the tablet finds sentences by itself. A sentence is sent for a reply only if the adult faced the tablet as it began; otherwise it is dropped on the tablet and nothing is sent. The tolerance (28° by default) is a slider.
- **Which character.** One that is named answers ("Pufferfish, …"). Otherwise they take turns, going round the tank from whoever spoke last (see "Six characters").
- **Company.** With other people in view the fish still answer, but do not presume who spoke: no personal memory used or added. A short thread of the group's own talk is kept, apart from anyone's memory, so a follow-up makes sense. Since 2026-12-29 the character is told who is at the glass, so it can talk to them together and by name; see "Several people at the glass".
- **Leaving.** About 2.5 seconds after the adult is out of view the microphone closes.
- **Having the fish's attention (2026-12-29).** The two rules above are for someone only passing. Facing the tablet for a second and a half in one look, or being answered, gives that person the fish's attention for the rest of the visit: they may then be out of view for 8 seconds before the visit ends, and speech counts if they faced the tablet within the 6 seconds before it began. Time a character spends answering is not counted against either. The numbers are in `defaultHandsFreeConfig` (`fishtalk/handsFree.ts`). See "A look away no longer ends the visit".
- **Turn-taking.** The microphone hears nothing while a fish is speaking, so the fish never answer themselves. There is no talking over the fish in this mode.
- **Noise.** The speech finder learns the room: the room level is the quietest moment of the last three seconds, so a steady noise (fan, dishwasher) becomes the room within a few seconds. Anything with no rise and fall in loudness is treated as a machine and dropped. Fewer than two words back from transcription is ignored.
- **Time limit.** It holds the Parent session open for up to two hours, then stops by itself, which lets the usual idle timeout release the camera.

**What changes compared with push-to-talk.** The camera is on the whole time and the microphone is open whenever an enrolled adult is in view, so whoever is talking beside them, children included, can be transcribed. Pictures still never leave the tablet. A child who resembles an enrolled adult could be taken for them, and recognition accuracy has not yet been measured on real faces: run a marked recognition round, with the children as "Someone else", before trusting this.

**Decisions (Jeremy, 2026-12-28).** Run it in the lab for now, not in the tank. Respond while the adult faces the tablet, with no wake word. In company, keep answering with nothing personal.

**Not built.** Talking over the fish. Running in the tank itself was not built here, in the lab; it has since been built on top of this mode: see "The talking tank".

## Six characters (added 2026-12-28)

Once the OpenAI voices sounded right for Benny and Pufferfish, Jeremy asked for more. He picked four tank residents, so there are six talking characters. The code still calls them "fish".

| Character | In the tank | Manner | OpenAI voice | Cloudflare voice |
| --- | --- | --- | --- | --- |
| Benny | the little fish | eager, easily distracted | coral | helena |
| Pufferfish | the pufferfish | dry, unimpressed | ash | draco |
| Gus | the turtle, always partway across | ancient, slow, calm, a little wry | cedar | zeus |
| Sheldon | the snail who washes the glass | sleepy, soft-spoken | sage | odysseus |
| Crab | the crab | bossy foreman with a soft heart | verse | apollo |
| Jellyfish | the happy jellyfish | dreamy, blissful | shimmer | pandora |

- **Where a character lives in the code.** Its manner, sample lines and in-character refusal are in `fishCharacters` in `worker/src/fishTalk.ts`; its name, audition lines, voice direction and starting voices are in `frontend/src/components/fishtalk/fishVoices.ts`. The two lists of ids must match. Everything else (the Voices panels, the blind round, ratings, the memory test, the scorecard) reads the list, so adding a seventh is those two files and the name it is heard by in `handsFree.ts`.
- **Each one knows who else is in the tank**, and is told it may mention the others but speaks only for itself.
- **Hands-free, they take turns** (Jeremy's choice over "the selected one" and "always Benny"). A character that is named answers. With no name, the next one round the tank answers, counting from whoever spoke last; Benny's hello counts, so the first unnamed sentence after it goes to Pufferfish. By hand, with the Talk button or the typed box, the character chosen on the tab always answers.
- **One thread per person for the whole tank, hands-free only.** A follow-up ("why?") is often answered by a different character from the one before, so in hands-free the characters share one short thread per person (six exchanges), each reply marked with who gave it. The Worker hands a tank-mate's line to the answering character in brackets on the person's side, "(Benny answered: …)", never as that character's own words, so it follows the conversation without taking on the other one's manner. It is still one person's thread: what Jeremy said is never in what Judy sends. By hand, memory is separate per person and per character as before, which is what the memory test checks.
- **The catch with taking turns.** A follow-up aimed at whoever just spoke ("why do you say that?") goes to the next character, who answers for itself. Saying the name keeps it with the same one.
- **Slow characters are kept short.** Gus, Sheldon and Jellyfish speak slowly by design, and a slow voice costs more per word (the price follows the seconds of sound). Gus and Sheldon are told one short sentence is usually enough, and the first directions for Sheldon and Jellyfish were eased after they took over eight seconds on a twelve-word line.
- **A device that already uses the OpenAI voices puts the newcomers on them too.** A character with no saved settings starts on whatever engine Benny was left on.
- **The memory test** now needs two characters to pass, any two, with no mix-up on any: keeping people apart is the same code for every character.

Measured on 2026-12-28, each OpenAI voice reading the same twelve-word line with its starting direction (one or two takes each, and the pitch tracker is rough on breathy voices):

| Character | Typical pitch | Pitch range | Pace | Length |
| --- | --- | --- | --- | --- |
| Benny | 300 Hz | 9 semitones | 4.5 syllables a second | 3.7 s |
| Pufferfish | 95 Hz | 2 semitones | 3.4 | 4.8 s |
| Gus | 140 Hz | 4 semitones | 2.2 | 7.3 s |
| Sheldon | 150 to 220 Hz | 1 to 4 semitones | 2.8 | 6.4 s |
| Crab | 234 Hz | 7 semitones | 4.8 | 3.5 s |
| Jellyfish | 155 Hz | 11 semitones | 2.8 | 5.7 s |

They separate on pace and liveliness more than on pitch: two quick ones (Benny bouncy, Crab clipped), a flat low one, and three slow ones that differ in how much the voice moves. **Jeremy listened to the four new voices the same day and said they sound right**, as he had for Benny and Pufferfish, so all six starting voices and directions stand. Pufferfish measures low and flat for a direction that asks for "high but nasal"; he accepted how it sounds, so it is left alone.

**The tank itself now uses these voices**, for one thing: when it is hungry a character says a short recorded line where the fish used to cry. Recorded once from the lab's `speak` route, so the tank still makes no cloud calls; see `docs/features/TANK_SOUNDS.md`, "A hungry tank asks in words".

A hands-free style run with real replies (one person, one thread, six sentences, one of them naming Sheldon) went round Pufferfish, Gus, Sheldon, Crab, Jellyfish, Benny, each in its own manner and each following the thread. Turn-taking itself has not been run with a camera and microphone: the rule and the shared thread are unit-tested, and a typed turn with Gus was run in the browser (first word after 0.9 s).

## Anyone can be enrolled (added 2026-12-28)

The lab first offered enrolment only to family members marked as adults, which in this household meant two people. Jeremy asked to be able to add anyone the tablet should recognise, having also decided that the planned self-running tank should talk to the children.

- **Who is on the list.** Every active family member, adult or child, and anyone added by name under **Who is taking part** on the Tablet tab: a grandparent, a sitter, a friend. Each added person is marked adult or child. Up to twelve can be added; they are kept in that browser only (`fishtalk.extra-people.v1`), like the face profiles.
- **Everyone on the list can be enrolled and chosen as the speaker**, and hands-free mode reacts to any of them once enrolled.
- **Only adults score.** The blind round's listeners, the voice ratings, "How was it?" and the scorecard are still read against the adults (family adults and added adults).
- **A child's enrolment is a parent's decision.** The consent step says so and its button reads "I am <name>'s parent and I agree". What is stored is the same as for an adult: numbers describing the face, on that tablet only, for up to 30 days, deletable with Forget profile.
- **The characters are told when they are talking to a child.** The page sends `child: true` with the reply request for a speaker who is a child, and the Worker adds one rule to the character's instructions: simple words and short sentences, never ask where they live or go to school or anything else personal, never ask them to keep a secret, and if they sound worried, hurt or frightened, say kindly to tell a grown-up at home. The character itself does not change.
- **Removing an added person deletes their face profile too.**
- **Two people never share a name.** If a rename would give two people the same lab name, the first keeps it and the other is left off the list until one is renamed.

What this does not change: a child's spoken sentences go to OpenAI for hearing and the reply exactly as an adult's do. The lab saves nothing that is said; the talking tank, since 2026-12-29, keeps a record of it (see "The record of what was said"). OpenAI's current data-retention terms for the API have not been checked for this project. Recognition has still not been measured on real faces, and children are the harder case: siblings resemble each other and a child can resemble a parent. Run a marked recognition round with the children enrolled before trusting names in hands-free mode.

Checked in a desktop browser: the family's children appeared on the list, a grandparent and a child were added by name, a duplicate name was refused, all of them were offered for enrolment and as speakers, the ratings stayed with the adults, and a typed turn from a child carried `child: true` and got a simple answer from Benny. Not checked: enrolling a real child's face.

## The talking tank (stage 1, built 2026-12-28)

Jeremy asked what it would take for the tank to "run autonomously": someone who is enrolled walks by, the tank sees their face and talks with them, with no PIN and no button. After a plan and a round of decisions he said to start building. This is stage 1: it works on a tablet a parent has switched on.

**His decisions.** Enrolled adults and children. Children greeted by name. A recorded hello for guests, microphone closed. At most $3 of OpenAI a day, then recorded lines only. 7 am to 9 pm. The day's talk with children kept on the tablet, behind the PIN, wiped nightly. He chose to start building before a tablet trial; the trial is still the biggest unknown (below). Two later decisions of his change this list (2026-12-29): what is said to the tank is now also kept on the server for 30 days, with who was at the tank ("The record of what was said"), and the tablet goes on learning the faces it is sure of ("Holding on to a face, and learning it").

**Switching it on.** Parent, Talking fish lab, **Talking tank** tab, on the tablet itself: *Switch the talking tank on for this tablet*. The Worker makes a key for that tablet, keeps only its hash, and hands the key over once; it lives in that browser (`tank.talk.device.v1`). From then on the tank, on that tablet only, loads a small engine beside itself. Other screens showing the tank load nothing. The same tab sets the hours and the cap, lists the tablets it is on for with a *Switch off* for each (which stops that key working at once), shows the day's spend, and shows the day's talk with children.

**What the tank does.**

- **Someone enrolled on that tablet** who faces the tank for about three seconds gets a hello from Benny by name (once per visit, not again for ten minutes). While they are in view and facing it, what they say is answered: the character that is named, otherwise the next one round the tank. Children get the child rule (see "Anyone can be enrolled").
- **Anyone else**, a guest or a family member the camera failed to recognise, gets a recorded hello after about five seconds facing the tank, at most once every ten minutes. The microphone stays closed for them, so nothing they say is heard or sent.
- **A mark in the bottom right corner** says what it is doing: Watching, Hi Max, Listening, Talking, Asleep until 7 AM, Hellos only today. Its dot is grey with nothing on, amber with the camera on, red with the microphone open too. Tapping it pauses everything for an hour (camera released); tapping again wakes it.
- **The words being said** show as a caption while they are spoken.

**The limits, kept by the Worker** (`worker/src/tankTalk.ts`), not by the page:

- **Hours.** Outside them every paid call is refused, and the page lets go of the camera and microphone.
- **The cap.** Each streamed answer says what it used in its last event; the Worker reads only the tail of the stream as it passes through, prices it, and adds it to the day's spend. Hearing is priced from the recording's length. At the cap, paid calls are refused and the page drops to recorded hellos with the microphone closed. An answer that ends without saying what it used is charged a cent.
- **The key.** The tank's routes (`/api/tank-talk/`) take the tablet's key in place of the PIN and can do only three things: hear a recording, ask for a spoken reply, and have a greeting read aloud. They cannot read or change household records. This is one deliberate exception to "no per-device sessions": a single-purpose key for one tablet, revocable.
- The lab's own 200-calls-a-day limit does not apply to the tank; the spending cap replaces it.

**What leaves the tablet.** Camera pictures and face data never do. For someone enrolled: the sentence they said (as a recording, to OpenAI for hearing), its text with the short thread of the conversation, and the reply. OpenAI's terms as read on 2026-12-28 (https://developers.openai.com/api/docs/guides/your-data): API data is not used for training; a transcription keeps nothing; a chat call's prompt and response sit in abuse-monitoring logs for up to 30 days and generated audio for up to 24 hours. Every chat call now sends `store: false` so nothing is saved beyond that. On the tablet: the day's talk with children only.

**Reused from the lab.** The camera loop, the hands-free engine (now able to run all day, greet guests and go quiet), the voices and directions saved on that tablet (always the OpenAI voice: the tank has no other), the list of who is taking part and who is a child. `frontend/src/components/fishtalk/TalkingTank.tsx` is the component; `tankTalk.ts` and `tankApi.ts` are its logic and client; `TankTalkSection.tsx` is the tab.

**Checked.** Unit tests on both sides (keys and hashing, hours, cap, pricing, the stream tail, the routes over real SQLite; modes, the mark, the children's log, the guest watch). Real calls through a local Worker: a tablet switched on, a spoken reply and a greeting through the tank's routes, the spend recorded, the key refused after being switched off. In a desktop browser with a pretend camera and microphone: recognised an enrolled face in under two seconds, greeted by name three seconds later, answered a spoken sentence about 1.7 seconds after it ended (a different character, taking its turn), said a recorded hello to an unenrolled face without opening the microphone, paused and woke on a tap with the camera released in between, and loaded nothing at all on a tank with no key.

**Not checked, and it matters.** Nothing has run on the kitchen tablet. Recognition has never been measured on real faces, least of all children's: siblings resemble each other and a child can resemble a parent, and the tank now uses names. Run the Recognition tab's marked round with the children enrolled before trusting it. Also unknown on the tablet: whether the camera and microphone stay allowed across restarts in the kiosk app, whether sound may start without a touch after a reload (the mark says "Tap the tank once" when it may not), the chip's speed and heat with the camera on fourteen hours a day, and microphone pick-up across a kitchen. The child log was not exercised end to end, because no child is enrolled in the test browser.

**Not built (later stages).** The characters knowing the tank's state (hunger, who did chores today). A live speech-to-speech session. Per-child limits beyond the shared cap. Greeting clips kept between visits, so a hello by name is a paid call the first time each line is said in a sitting.

### Changed the same evening: the fish do not speak first, and they move (2026-12-28)

Jeremy tried it on the tablet ("working really well") and asked for three changes. Where this differs from the account above, this is how it works now.

- **Nothing is said first.** No hello by name and no recorded hello. When the tank recognises someone enrolled, one of the characters that can get there (Benny, Pufferfish, the crab, the jellyfish, whichever live in the tank), picked at random and not the same one twice running, swims to the middle of the glass and waits. Speak to it and it answers; say nothing and it says nothing. It stays while the person stays and drifts off when they leave. `tankSpeaksFirst` in `fishtalk/tankTalk.ts` is the switch; set true, the greeting and the hellos come back.
- **Who answers.** The character at the glass, for the whole visit. Naming another one ("Gus, …") switches to that one, which then is the one being talked to. This replaces "they take turns" at the tank; the lab's hands-free mode still takes turns.
- **Guests** got the same silent visit that first evening. Taken out later the same night; see "A character at the glass means it is listening" below.
- **Over the day's cap** the tank stops listening until the next day (the mark says so), and the camera is let go.
- **The characters move.** Whoever is talking, or being talked to, floats to the middle; the others back away. See `docs/features/TANK_CAST_AND_STAGE.md`, which also covers the thinned-out tank and the danio school.
- **Cost.** With the greeting gone, the only paid calls are the two per sentence someone speaks: hearing it, and the spoken reply (about a cent, nearly all of it the reply).

### A character at the glass means it is listening (2026-12-28, late)

Jeremy, at about 11 pm: in the lab everything works, and at the tank one fish comes forward when a person is recognised, but nothing happens when you talk.

**What was found.** The build was not broken: the same night, with the tank asleep, a local tank with a pretend camera and microphone heard and answered. The live spend counter showed the tablet had last sent a sentence at 10:21 pm and none since, and about 10 cents of the $6 cap used. So the tablet was either not recognising him or not opening its microphone, and the tank gave no way to tell which, because of two faults in how it showed itself:

- **A face the camera could not name got the same visit as a recognised one.** A character came up and stayed, with the microphone closed. In a dark kitchen (the sleeping tank lights a face far less than a white Parent page does) that is what a failed recognition looks like: a fish that comes up and ignores you.
- **A microphone that did not open said nothing.** On a page nobody had touched since it loaded, asking the browser to start sound could wait for ever; the microphone was only asked for after that, so it was never asked for, and the "tap the tank once" hint depended on the same wait and never showed.

Which of the two it was on the tablet is not known. Both are fixed, and the tank now says which it is.

**How it works now.**

- **A character comes up only when the microphone is open for a recognised person.** That is the whole meaning of a character at the glass. Nobody the camera cannot name is visited (`tankGuestVisits` in `fishtalk/tankTalk.ts` is off; the code for it is still there).
- **The mark says why the tank is not listening.** *Someone is here, but I can't tell who* (a face, not recognised). *Hi, Dad. One moment…* (recognised, microphone opening). *Hi, Dad. Tap the tank once so the fish can hear you* (the browser will not start sound until the page is touched). *Hi, Dad. Allow the microphone on this tablet* (the browser's question has gone unanswered for five seconds). *Talking: the microphone is blocked on this tablet*. *Hi, Dad. Listening* is the only one that comes with a character.
- **Something said that went nowhere gets a few words on the mark** for five seconds: *Didn't catch that. Say it again*, *Look at the tank when you talk to it* (speech dropped because nobody enrolled was facing it), *Couldn't answer just then. Try again*.
- **The microphone is asked for first, and sound second**, because a browser that will not start sound on an untouched page often will once the page is recording. Nothing waits for ever: a try that fails lets the microphone go and is made again every four seconds while the person is still there (every twenty after a refusal), and at once when the tank is tapped.
- **Over the day's cap the camera is off**, since there is nothing left for it to do.

**Checked.** Unit tests (the mark's wording, the watch rule, when the microphone is tried again). In the local tank, asleep, with a pretend camera and microphone: recognised and listening, a character came up, a sentence was heard and answered; an unrecognised face got the "can't tell who" mark, no character, and the microphone was never asked for; with sound held back, the mark asked for a tap, no character came, and a tap opened the microphone and brought one up; a refused microphone and an unanswered one each gave their own mark and no character.

**Not checked.** The kitchen tablet. Whether the dark is what stops it recognising him there: if the mark says "can't tell who" at night, the next step is light (the tank brightening when it sees a face), not thresholds.

**That guess was wrong.** Jeremy, straight after: the tablet did recognise him. The mark said "Hi, Dad", then "Talking" when an answer was due, and nothing was heard. The tank's other sounds (squeaks, effects) played, and the lab's conversation worked perfectly on the same tablet. So the changes above fixed real faults but not his.

### Heard, answered, and silent (2026-12-28, late)

**What is known.** The tablet took a sentence and showed "Talking", so recognition, the microphone and the turn all worked. The same build produced sound in a local tank (measured at the output, since nobody can listen there). The silence could not be reproduced. Two things about how the tank speaks differed from the lab conversation that works on that tablet, and both are gone:

- **Recorded answers had their own way of making sound.** A hello or a how-are-you (what anyone says first) was answered by the tank's shared sound player, the one the hungry lines use. That player never says whether it made a sound; when it does not, the mark showed "Talking" for up to twelve seconds with nothing to hear and no other answer. Recorded answers are now played by the voice player, the way a live answer is (`VoicePlayer.playRecording`), and if the line does not begin the live voice answers instead.
- **The microphone stayed open while a character spoke.** The lab's push-to-talk lets the microphone go before the reply plays. The tank kept it open and ignored it. A device with a microphone held open may play sound as a phone call, with its own volume and route. The tank now lets the microphone go the moment a sentence is taken, before the answer is asked for, and takes it back when the character has finished (`releaseMicToSpeak` in `fishtalk/handsFreeController.ts`; the lab's hands-free mode is unchanged).
- **The shared sound player is started on every touch until that has worked once.** Before, a spoken line asked for ahead of the first touch could leave it locked for good on a browser that unlocks each player separately. This matters for the hungry lines, which still use it.

Which of these, if either, was the tablet's trouble is not known.

**Checked.** Unit tests. In the local tank, asleep, with a pretend camera and microphone and real OpenAI calls, watching the microphone and measuring the sound reaching the output: a hello was heard, the microphone was let go, a recorded line played (mean level 0.09), the microphone came back and the same character was still at the glass; a question was then heard, the microphone let go, the live reply played (0.15 on a voice's first line of a session, which is always a little hot, 0.10 after), and the microphone came back. With recorded lines made to fail, the live voice answered the hello instead.

**Not checked.** The kitchen tablet. Sound actually leaving a speaker: the measurement is of what the page hands to the device.

### A look away no longer ends the visit, and the mark is a letter and a picture (2026-12-29)

Jeremy, the next morning: still silent; then "it just works spontaneously"; then, once it was talking, two things. Looking away for half a second and back made the tank register him as gone and then back, which interrupted the whole conversation: once someone has its attention, a look away of some seconds should be forgiven, and only sustained looking away should end it. And the mark in the bottom right had gone; he asked for something subtle and slightly cryptic there: the first letter of whoever is recognised, and small pictures for listening, talking, waiting.

**What was found.**

- **The mark was underneath the full-screen tank.** The talking tank's layer sat at `z-index` 40 and the full-screen tank ("Full tank", how the kitchen tablet runs) at 500, so in full screen neither the mark nor the words being said could be seen. The night before he had seen the mark because the tank was not in full screen.
- **That most likely explains the silent morning.** After a reload the tank waits for one touch before the browser lets it use sound, and says so on the mark: "Tap the tank once so the fish can hear you". In full screen that was invisible. The live counters show no sentence reaching the server that morning until 9:51, and two within eight seconds then. So the tank was probably waiting for a touch, and got one. This is the reading that fits; it was not watched happening.
- **A visit ended after 2.5 seconds out of view, and each new visit brought a different character.** With a real face, a turned head is often not recognised at all, so a look away is the same as walking off. The character at the glass drifted away, the microphone closed, and on the look back a new character came up (the picker avoids the one that came last) and the microphone was opened afresh.

**How it works now.**

- **Attention.** As under "Hands-free mode": a look of a second and a half, or being answered, earns 8 seconds of being out of view and 6 seconds of talking without looking, not counting the time a character is answering. Someone only passing is let go after 2.5 seconds as before. The lab's hands-free mode follows the same rules.
- **The same character comes back.** If its person returns within 45 seconds of going (`tankSameFishMs`), the character that was at the glass, or the one last talked to, comes up again, not a new one.
- **The layer is above the full-screen tank** (`z-index` 510), so the mark and the words being said show there too.
- **The mark is a dot, a letter and a small picture** (`tankMark` in `fishtalk/tankTalk.ts`; the pictures are drawn in `TankMarkIcon.tsx`). The words are spelled out only when somebody has to do something or the tank is not running; they are always the button's label and tooltip.

| On the mark | Meaning |
| --- | --- |
| dot | grey: camera and microphone off. Amber: camera on. Red: microphone open. |
| letter | first letter of whoever is recognised (D for Dad). `?` is a face the tank cannot name. Faint: that person is not facing the tank now and is being held on to. With several people there is a letter for each, the one who leads first (see "Several people at the glass"). |
| eye | watching; nobody known in view |
| microphone | listening to its person |
| microphone, pulsing red | speech is coming in now |
| three dots | working on an answer (or, for a moment after one, taking the microphone back) |
| speaker | a character is talking |
| clock | waiting: the microphone is opening, or the tank is starting |
| question mark | did not catch that |
| eye, struck through | speech ignored because nobody known was looking at the tank |
| cross | could not answer |
| moon | outside the talking hours |
| spelled out, amber | needs doing: tap the tank once; allow the microphone; microphone or camera blocked; cannot reach the server; switched off |
| spelled out | paused by a tap on the mark ("Paused. Tap to wake"); over the day's cap |

**Checked.** Unit tests (attention through a look away, two short looks not adding up, talking while looking away, time spent answering, the mark's letter and pictures, the returning character). In the local tank in full screen, with a pretend camera that can be turned away and a pretend microphone, and real OpenAI calls: the mark showed and was the top element in its corner; five seconds out of view left the letter faint, the microphone open and the same character at the glass; eleven seconds ended the visit at eight; a sentence begun three seconds into a look away was heard and answered, with sound measured at the output, and the mark went microphone, pulsing microphone, dots, speaker, microphone.

**Tried by Jeremy (2026-12-29).** After a reload he reported "Holds on now": a look away no longer interrupts the conversation.

**Not checked.** Jeremy has not said whether the mark shows above the full-screen tank on the kitchen tablet, or whether he reads its letter and pictures easily. Whether 8 and 6 seconds are the right lengths for a real kitchen over several days: longer holds mean more answers to things not said to the tank.

### Several people at the glass (2026-12-29)

Jeremy asked what the tank can do when two people show up: tell him who they are; hold on to the first person and not lose them when somebody else arrives; and, if it could be done without anything extreme, understand two different people and talk to both.

**What it did before.** It already stayed with whoever came first. But a second face made it stop using anyone's name (the character was told it did not know who it was talking with), the second person was not shown anywhere, and three things went wrong with two enrolled people:

- **The second person was ignored when the first stepped away.** For up to 8 seconds the tank went on holding the first person, and anything the second said was answered as if the first had said it, under the first person's name and memory.
- **A child beside an adult was spoken to as an adult,** and nothing went into the day's log, because with company nobody was taken to be the speaker.
- **Only the first person's look counted.** If they turned away while the other faced the tank and spoke, the sentence was dropped.

**How it works now** (`stepAttention`, `companionsOf` and `judgeUtterance` in `fishtalk/handsFree.ts`).

- **One person leads, and keeps the visit.** Whoever came first, or the nearer of two who arrive together. Someone else arriving never takes the visit from them.
- **Others the tank can name are at the glass with them.** Once recognised for 0.6 seconds (one odd frame is not a person), and for 8 seconds after they were last seen, so a turned head does not make them come and go. Time a character spends answering is not counted.
- **If the one who leads steps away, someone who was with them carries the visit on.** After 2.5 seconds out of view, if one of the others is in view. The microphone stays open and the same character stays at the glass. The one who stepped away is still counted as there for 8 seconds, and is with the others again when they come back.
- **Either of them looking at the tank is enough** for a sentence to be answered.
- **The character is told who is there.** The page sends the names with the sentence (`present`, and `strangers` when a face it cannot name is there too); the Worker builds the instruction (`buildFishSystemPrompt` in `worker/src/fishTalk.ts`): these people are at the glass together, you cannot tell which of them spoke, talk to them together and use only these names. With one known person beside someone unknown, it may use the known name and must not guess the other.
- **It still cannot tell which of them spoke.** There is one microphone. So personal memory stays out of it, as decided on 2026-12-28: a group shares one short thread, apart from anyone's own.
- **Any child at the glass** makes the character speak as to a child, and the exchange goes into the day's log on the tablet, filed as "Quinn (with Dad)" because the words may be either's (`kidLogLabel`).
- **A face with no name counts as someone else only in a frame that also has the lead person's own face in it.** By itself it may be that person with a turned head.
- **The mark shows a letter for each.** `DQ` is Dad with Quinn, `D?` is Dad with someone the tank cannot name. The first letter is whoever leads. Each letter is faint while its person is looking away or out of view.

The lab's hands-free mode follows the same rules and names who is in view in its readout.

**Checked.** Unit tests on both sides (who is at the glass, one odd frame, the hold, handing the visit on and not on a glance, the returning person, someone only passing behind, either one facing, a nameless face, the mark's letters, the log label, the instruction for two, three, one-with-a-stranger and a child, and names kept to names). In the local tank in full screen, with a pretend camera showing one or two faces, a pretend microphone and real OpenAI calls:

- Two enrolled faces: the mark read `DM`, the reply request named both, and the character answered "…How do the dishes look, Mom and Dad?", with sound measured at the output.
- The second person left for a second and a half: their letter went faint and came back.
- The one who led left: the other's letter moved to the front after about 2.5 seconds and the first went faint, then away at 8 seconds. The microphone was not asked for again and the mark never fell back to "watching".
- An enrolled face beside one nobody is enrolled as: the mark read `D?`, and the reply request carried the one name and said someone else was there.

**Tried by Jeremy (2026-12-29).** After a reload he reported "Shows both": with two people at the tank the mark shows a letter for each.

**Not checked.** He has not said how the rest behaves with real people: whether the character names them both, whether the visit passes on when the first person steps away, or whether the holds (0.6, 2.5 and 8 seconds, a first guess) feel right. Two people at different distances, a child's face low in the frame, and family members who look alike are the cases to watch. A child at the glass was tested by unit test only; no child is enrolled in the local browser.

**Not done.** Telling which of two people spoke. That needs either watching whose mouth moves or telling voices apart, and neither was tried.

### Holding on to a face, and learning it (2026-12-29)

Jeremy, after a day of the family using it: everything can work, but it is "highly temperamental". Recognition "works great for me as dad" and "for other people it just doesn't really lock in". Quinn has the hardest time: sitting in front of it unrecognised; then, after being enrolled again, recognised and not answered; then, later, talking with it happily. He asked whether recognition could be made more capable, and whether children and parents are handled differently.

**Children and adults are not handled differently until the fish answers.** Finding a face, naming it, enrolment (the same six pictures and the same bar for each), the microphone, the facing rule and the two-word rule are the same code for everyone. The differences come afterwards: the child rule in the reply, the day's log, and the consent wording. So the gap is not a rule. The likely causes, none of them measured on his tablet:

- the face model was built mostly from adult faces, so a child scores lower against their own enrolment;
- a child who looks like a sibling fails the rule that the best match must be clear of the next (0.06);
- every frame was judged alone, so a turned head or a grin was a miss, and a sentence counted only if a frame that both named them and saw them facing came within 1.5 seconds before it. That is what "recognised and not answered" looks like;
- a child is lower in the picture, smaller and at more of an angle;
- one word ("Benny!") was dropped as noise;
- six pictures in one light.

**What changed.**

- **A face is followed from frame to frame** by where it is in the picture, and what the frames say is added up (`fishtalk/faceTracks.ts`). One clear frame names it, as before. So do four or more frames that each fall a little short, when their running average is within 0.06 of the line (0.56 with the default 0.62) and clear of the next person. Once named, the face keeps its name for as long as it stays in view, however the later frames come out, unless five frames in a row look clearly more like somebody else. A face out of view for 1.5 seconds starts again from nothing; the 8-second hold on the visit (above) still covers that.
- **The tablet learns faces** (`fishtalk/faceLearning.ts`; his decision, 2026-12-29). When a face that is alone in view has held its name for two seconds, it may keep one more descriptor of that face as it looks now: at most one every 30 seconds for a person, eight kept, the oldest replaced. Only from a good, roughly straight-on view; only if it still looks like the enrolment itself, counting nothing learned since (similarity 0.5 or more), so what is learned cannot wander far from what a parent enrolled; not if it looks nearly as much like anybody else; and not if it is already much like something known (over 0.8). Numbers only, on the tablet only, stored with the profile (`learned` in `fishtalk.faces.v1`) and gone with it: enrolling again, **Forget profile**, or the 30 days running out, which learning does not put off. The lab's Recognition tab shows how many have been learned. The lab's own hands-free mode does not learn: it measures recognition as enrolled.
- The enrolment consent text says so.

**The risk in learning** is that a wrong match teaches itself. Enrolling that person again clears what was learned.

**Checked.** Unit tests (`fishtalk-facetracks.test.mjs`, `fishtalk-facelearning.test.mjs`). In the local tank, with the match line raised to 0.9 in the test browser so that altered pictures of an enrolled face were found but not named:

- A picture tilted 35 degrees and one darkened to 15% were each unnamed when shown cold (`?` on the mark).
- Shown after two and a half seconds of the clear picture, each kept the name for the full 14 seconds it was left up, past the 8 seconds a visit used to be held for.
- One descriptor was learned from the tilted picture (1,024 numbers; the enrolment date unchanged).
- After that, both pictures were named when shown cold.

**Not checked.** A real face, a child's above all. The adult stock face used here was named in every darkened and blurred version at the default line; it took the raised line to make it fail, so this says the mechanism works and nothing about how much it helps Quinn. Whether learning drifts over days. Look-alike siblings and a child's height are not addressed.

**If it is still poor for someone,** the next step is to measure rather than guess: a tally on the tablet of how each person's frames come out (named, held, just short, blocked by a look-alike, too small, not facing). Not built.

### Calling a character by name (2026-12-29)

Jeremy: if Quinn is talking to the crab and says "Hey, pufferfish, what's happening?", the pufferfish should come over and take over. That already worked for a sentence with a name in it; it was run in the local tank to be sure, and three gaps were closed.

- **A name in a sentence switches** to that character, which comes to the middle and is the one being talked to from then on (`whoAnswersAtTank`). Unchanged.
- **A name and nothing else is a call** ("Pufferfish!", "Um, Benny?"). It used to be dropped as too short to be a sentence. Now the character comes over and answers with one of its recorded hellos (`isJustACall` in `aquarium/tankSmallTalk.ts`).
- **A character that is not in the tank cannot come.** Calling one used to hand it the stage with nobody on it. Now whoever is at the glass answers, and is told to say that the other is not in the tank just now (`askedForAbsent`; the Worker writes the instruction from one of the six names, never from words the page sent). Gus is in the tank only while he is crossing or has arrived.
- **More spellings of the names** as transcription writes them ("puffer-fish", "Benney", "crabs", "Sheldin").

**Checked.** Unit tests on both sides. In the local tank with a pretend camera and microphone, the heard words typed in for the test, and real replies: with the jellyfish at the glass, "Hey crab, what's happening?" put the crab in the middle and the crab answered; a follow-up with no name was answered by the crab; "Benny!" brought Benny over with a recorded hello and no reply was asked of the AI; "Pufferfish, are you there?" (no pufferfish in the local tank) was answered by Benny, who said Pufferfish was not there.

**Not checked.** The kitchen tablet. How a child's "pufferfish" comes out of transcription: the words were typed in for this test.

### The record of what was said (2026-12-29)

Jeremy: "I would like to save the questions that are asked. That way we can review them later and see if we should enhance the intelligence." Asked where and for how long, he chose: on the server, for 30 days, with who was at the tank.

**This replaces an earlier rule.** Until now nothing said to the fish was kept on the server; the only record was the day's talk with children, on the tablet. That tablet log is still kept as it was.

- **What is kept** (table `tank_talk_log`, migration 0035): the time, which tablet, who it recognised at the tank ("Quinn", "Dad and Quinn", "Dad and someone else"), whether any of them is a child, which character answered, what was heard, what was answered, and how it ended: `answered` (live), `recorded` (a recorded small-talk line), `no_words` (one word that was neither a hello nor a name, so dropped) or `failed`. Speech that was ignored because nobody known was facing the tank is not in it: that is never sent anywhere.
- **Who can do what.** A tablet adds an entry with its tank key (`POST /api/tank-talk/log`) and can do nothing else with the record. Reading and clearing are Parent setup's, behind the PIN (`GET` and `DELETE /api/admin/tank-talk/log`): **Parent, Talking fish lab, Talking tank, What was said to the fish**, with **Copy what is shown** to take it elsewhere and **Clear the record**.
- **Limits.** Entries older than 30 days are removed as new ones arrive. At most 1,000 entries a day. Names are kept to letters, the character to one of the six, and text to 600 characters, so the record cannot hold anything a page dresses up as something else.
- **Cost.** One small insert per sentence, and a read only when a parent opens the tab. Nothing on the `/api/aquarium` poll path.

**Checked.** Unit tests, with the table created from the migration file itself and the SQL run against SQLite. In the local tank: five sentences (two live answers, a recorded hello, an answer for an absent character, and a dropped word) were each added; the Parent page listed them, newest first, with the right character and outcome; the same request without the PIN was refused.

**Not checked.** The live database: the migration is applied by the deploy. Thirty days of real use.

### The open house (2026-12-28)

Jeremy, that evening: for the next 48 hours no time restrictions, and double the cost limits, so everyone can play with it a lot.

- **What it is.** Until an open house ends, the talking hours do not apply (the tank talks at any hour) and the daily cap is doubled ($6 on the $3 setting). The lab's 200-calls-a-day limit is doubled as well. When it ends, the saved hours and cap apply again; nothing has to be undone. The settings themselves are never changed by it.
- **The first one is built in** (`firstOpenHouseUntil` in `worker/src/tankTalk.ts`): it began with the deploy and ends at 8 pm Pacific on Wednesday 30 December 2026. After that the constant does nothing and can be deleted.
- **A parent can end it or start another** on the Talking tank tab: *End the open house now*, or *Start a 48-hour open house*. The Worker takes 1 to 72 hours (`PUT /api/admin/tank-talk/open-house`); what a parent stores replaces the built-in one. It is kept in `app_settings` as `tank_talk_open_house`.
- **At night the tank still looks asleep.** The fish sleep after dusk as always; the one that is spoken to wakes, comes to the middle, answers, and goes back to bed.

**Checked (2026-12-28).** Unit tests on both sides. In a desktop browser with a pretend camera and microphone against a local Worker making real OpenAI calls: an enrolled face was recognised, no call was made, and Benny came to the middle and waited; a spoken sentence was heard and answered by Benny, who wobbled while the answer played and then waited again; pausing on the mark cleared the stage; an unrecognised face brought the crab up, with no call and the microphone never opened. The local Worker reported the open house (ends 2026-12-31 04:00 UTC, cap $6).

**Not checked.** None of this on the kitchen tablet. The open house through a real night. Whether leaving the tank is noticed promptly on real hardware (the pretend camera never walks away).

### Small talk from recordings (2026-12-28)

Jeremy asked how the cost could come down: hellos and how-are-yous should not need the AI at all.

- **Where the money goes.** Nothing the fish say unprompted costs anything (the hungry lines are recordings, and the greeting is gone). A sentence someone speaks costs two calls: hearing it (a small fraction of a cent) and the spoken reply (about a cent).
- **What changed.** After a sentence is heard, the tablet checks whether all of it is small talk: a hello, how are you, what's your name, what are you doing, thank you, I love you, goodbye. If so, the character that would have answered plays one of its own recorded lines and no reply is asked for. Anything else goes to the AI as before. The rule and the 96 lines are in `frontend/src/components/aquarium/tankSmallTalk.ts`; `docs/features/TANK_SOUNDS.md` has the detail. `tankRecordedSmallTalk` in `fishtalk/tankTalk.ts` switches it off.
- **Still paid:** hearing every sentence, because that is how the tablet finds out what was said. Recognising speech on the tablet itself would remove that too; it was not tried, since it is unreliable in kiosk browsers and the saving is small.
- **A lone "Hi"** is answered now; before, a one-word sentence was dropped as noise.
- **The lab is unchanged:** its hands-free mode still sends everything to the AI, so voices and replies can be judged there.

**Recording them** cost about $1.17 of OpenAI credit, once. Of the 96, 92 were heard back word for word at the first pass; two differed only in how a word is written ("anytime"); two were reworded and recorded again (Gus had read his stage direction aloud in one, and the crab's "Busy!" was heard as something else).

**Checked (2026-12-28).** Unit tests for the rule (what is and is not small talk) and for every line having its clip. In a desktop browser with a pretend camera and microphone against a local Worker: "Hi! How are you?" was heard, no reply was asked for, and the character at the glass (the crab that time) played its recorded answer 1.3 seconds after the sentence ended, wobbling while it played; a real question straight afterwards went to the AI and was answered live by the same character.

**Not checked.** Nobody has listened to the 96 clips. Their loudness next to the live voice is set by calculation, not by ear. None of it has run on the kitchen tablet.

## OpenAI as a second cloud (added 2026-12-28)

Jeremy has unused OpenAI API credit and asked whether the fish could run on it, after the Cloudflare allowance ran out on the first day. The Worker now has an OpenAI path for all three paid calls (`worker/src/fishTalkOpenAi.ts`). It is dormant until an `OPENAI_API_KEY` Worker secret exists. The secret was added to production on 2026-12-28, and every call below was then run against OpenAI itself (see "Measured against OpenAI").

| Call | OpenAI model | How |
| --- | --- | --- |
| Hearing | `gpt-transcribe` | `POST /v1/audio/transcriptions`, the same WAV the page already sends |
| Replies | `gpt-6-luna` | `POST /v1/chat/completions`, reasoning off, same character instructions |
| Voice | `gpt-audio-1.5` | `POST /v1/chat/completions` with audio output: the model reads the line aloud |
| Reply and voice in one | `gpt-audio-1.5` | The same endpoint, streamed, with the fish's character instructions: the model writes the reply and says it |

- **Why the voice is not OpenAI's text-to-speech endpoint.** Every model behind `/v1/audio/speech` (`tts-1`, `tts-1-hd`, `gpt-4o-mini-tts`) shuts down on 2027-01-06, nine days after this was built ([deprecations](https://developers.openai.com/api/docs/deprecations), read 2026-12-28). OpenAI's stated replacement is the Realtime API. The audio chat model is the route that is a plain request, survives the shutdown, and fits a Worker.
- **The voice takes a written direction.** Each fish has a "How it should sound" box on the Voices tab (400 characters). The starting directions ask for small, high cartoon voices, from the first trial's note ("must be more cartoonish") and Jeremy's own Benny recording. This is the first voice in the lab that can be told how to act, which is what the Cloudflare voices could not do.
- **It is a model reading a line, so it can stray.** OpenAI says speech made this way "may not match your text word for word". The Worker returns the words actually spoken with each clip, and the Voices tab shows a warning when they differ from the line.
- **Once the key exists, everything defaults to OpenAI.** Adding the key is how the household says "use this". Hearing and replies switch on the Worker; the Conversation tab has "Speech heard by" and "Replies written by" choices to switch either back to Cloudflare, and `FISH_TALK_REPLY_PROVIDER` / `FISH_TALK_TRANSCRIPTION` set the default. The voice is chosen per fish on the Voices tab (Tablet, Cloudflare or OpenAI) and kept on each device, so the first time a device sees that OpenAI is set up it moves the fish that were on the Cloudflare voice to their OpenAI voice, once, and says so. The Cloudflare settings (helena and draco at 1.32) are kept for switching back.
- **Where the data goes changes with it.** With OpenAI chosen, the recording of what was said, the conversation text and the line to speak go to OpenAI instead of Cloudflare. Camera pictures and face data still never leave the tablet.
- **The OpenAI voice is streamed, and can answer for itself.** Fetched whole, a clip took 1.5 to 2.9 seconds to arrive, on top of about a second each for hearing and the reply: roughly five seconds before the fish spoke. Two changes fixed that. First, the voice is streamed: OpenAI sends raw samples (16-bit, 24 kHz, the only audio it will stream) and the page queues them back to back through Web Audio as they arrive (`openAiStream.ts`, `VoicePlayer.playSpoken`). The Worker passes OpenAI's event stream through untouched, so it spends no processor time on the audio. Second, the Conversation tab's **Let an OpenAI voice answer for itself** (on by default) sends what was heard, the conversation so far, the fish's character rules and its voice direction to the voice model in one streamed call, and the reply is heard while the rest is still being made. No reply model is asked on those turns, so "Replies written by" does not apply to a fish with an OpenAI voice until the box is unticked.
- **What the one-call reply gives up.** The words are spoken as the model produces them, so the Worker cannot tidy them first (the two-step path strips stage directions and clips an over-long reply). The character rules still ask for one or two short sentences, and the call is capped at 700 tokens, about twenty seconds of speech. The transcript shown on the page is OpenAI's own account of what was said.
- **The same daily cap applies** (200 lab calls a UTC day), and OpenAI use is shown apart from Workers AI neurons in the Results write-up.
- **Models can be renamed without code**: `FISH_TALK_OPENAI_VOICE_MODEL`, `FISH_TALK_OPENAI_TRANSCRIPTION_MODEL`, `FISH_TALK_OPENAI_REPLY_MODEL`. OpenAI retired or renamed most of its audio models during 2026, so this will be needed again.
- **Not built: a live speech-to-speech session.** OpenAI's own recommendation for a new talking app is GPT-Live over WebRTC, where the browser streams the microphone and the model listens and answers by itself. That would replace hearing, replies and voice with one connection and should cut the delay sharply, but it is a different design from this lab's three measured steps, so it is left as a possible next experiment.

List prices on 2026-12-28: `gpt-transcribe` $0.0045 per audio minute; `gpt-6-luna` $0.10 in and $0.50 out per million tokens; `gpt-audio-1.5` $2.50 in and $10 out per million text tokens, $32 in and $64 out per million audio tokens. The lab prices each line from the token counts OpenAI returns.

### Measured against OpenAI (2026-12-28)

Real calls through a local Worker on Jeremy's PC, with the same code that is deployed. Small samples (one to three calls each), a desktop on home broadband, so read them as a first look, not a benchmark.

| Step | Time | Notes |
| --- | --- | --- |
| Hearing (`gpt-transcribe`, a 2.4 s clip) | 0.4 to 1.2 s | Word for word on the test line |
| Reply (`gpt-6-luna`) | 1.0 to 1.5 s | Stays in character; uses only the name it was given |
| Voice, whole clip | 1.5 to 2.9 s | A 6.7 s clip is generated in about 2.3 s, so faster than it is spoken |
| Voice, streamed: first sound | about 0.5 s | |
| Reply and voice in one, streamed: first sound | about 0.9 s | |

- **A typed turn in the browser, send to first word:** 1.0 s with the voice answering for itself, 1.5 s with a reply model and a streamed voice. A spoken turn adds hearing (about a second) and, hands-free, the pause that ends the sentence, so the 2.5 s target is in reach where the two-step, whole-clip route measured about five.
- **Cost.** A second of speech is about 20 to 26 audio tokens. A short line read aloud (27 characters) cost 0.4 cent; a twenty-word reply about 1.0 to 1.2 cents either way it is made. Hearing and a `gpt-6-luna` reply add well under a tenth of a cent. That is about **10 to 12 cents per ten turns, above the 5-cent target**, and about three times the Cloudflare voice.
- **Pitch.** With Benny's starting direction ("tiny, excitable … high, bright and squeaky"), the coral voice measured a typical pitch of 276 Hz on a reply and 340 to 450 Hz on short excited lines, with swings of 8 to 18 semitones. Jeremy's own Benny recording is 194 Hz with 13 semitones; helena is 236 Hz and aries, the first Benny, was 106 Hz. So the direction is followed, and may overshoot: it is a text box, so "a little lower" is an edit, not a code change. Whether it sounds right is for the family's ears; Jeremy's answer the same day was that both fish sound right.
- **Nothing in the request shapes needed changing.** The voice names, `reasoning_effort: "none"`, `max_completion_tokens`, the multipart transcription upload and the streamed `pcm16` audio were all accepted as built from the documentation.

## What it costs

| Item | List price | Per ten turns |
| --- | --- | --- |
| Cloud voice (Aura-2) | $0.030 per 1,000 characters | about 3.3 cents |
| Transcription (Nova-3) | $0.0052 per audio minute | about 0.3 cent |
| Replies (Llama 3.3 70B) | $0.293 in, $2.253 out per million tokens | about 0.2 cent |

- **The allowance is shared by everything on the account, testing included.** On 2026-12-28 the first laptop trial plus the development testing for hands-free used all 10,000 neurons by about 1:30 am Pacific, and the lab's cloud calls then failed until the 4 pm reset. Long replies are the expensive part: a fifteen-second spoken answer is about 1,100 neurons.
- The Cloudflare account is on the free plan, which gives 10,000 Workers AI "neurons" a day and then returns errors until 00:00 UTC (4 pm Pacific in winter). Aura-2 costs about 2.7 neurons a character, so a day covers roughly 3,600 characters of cloud voice: around 33 short replies. The whole trial is about 13,000 neurons, so **run voices one day and conversation another**, or move to Workers Paid ($5 a month, where the whole trial costs a few cents).
- The Results section shows an estimate of neurons used today and the running cost per ten turns.
- Caps: 400 characters per spoken line, 20 seconds per recording, 600 characters per message, 12 exchanges of history, and **200 lab calls a UTC day**. The count is one row in the `app_settings` table, taken with a single atomic statement, so it holds across Worker restarts and across two devices. `FISH_TALK_DAILY_LIMIT` changes it. A conversation turn is up to three calls, or two when an OpenAI voice answers for itself.

## Data handling

| Data | Where it goes | Kept |
| --- | --- | --- |
| Camera frames | Nowhere. Analysed in the browser. | Never |
| Face descriptors, enrolled and learned at the tank | `localStorage` on the tablet | Until **Forget**, or 30 days from enrolment |
| What was said to the talking tank, who was there, and what was answered | The household database (`tank_talk_log`) | 30 days, or until **Clear the record** |
| Voice recordings | Worker → Cloudflare Workers AI (Whisper) | Not stored by the app |
| What was said, and replies | Worker → Cloudflare Workers AI (reply model and voice) | Lab session only |
| Scores, ratings, timings, notes | `localStorage` on the tablet, and one `app_settings` row in the household database | Until **Reset trial data** |

The scorecard is saved with the household a few seconds after each change so the results of a trial run on the kitchen tablet can be read from any device: **Parent → Talking fish lab → Results → Show the saved results**. It holds tallies, ratings, timings and typed notes only. No transcript, recording, picture or face descriptor is ever in it; a test asserts that a turn record has no field that could hold words.

The lab itself makes no schema changes and keeps no personal history: it uses two rows of the existing `app_settings` table (`fish_talk_usage`, `fish_talk_results`). The talking tank is the exception since 2026-12-29: it keeps what was said to it in its own table for 30 days (see "The record of what was said"). Children were not enrolled at first. Since 2026-12-28 they can be, at a parent's decision: see "Anyone can be enrolled".

## To check on the actual tablet

0. **Run the Cloud check first** (Tablet section). If it fails, nothing else about the cloud will work; the failing step says which service.
1. **Which kiosk app shows the tank.** Chrome gives `speechSynthesis`; Fully Kiosk (a WebView) does not, and needs PLUS with "Enable JavaScript Interface", "Enable Webcam Access" and "Enable Microphone Access".
2. Camera and mic permission prompts appear and stick in kiosk mode.
3. Whether choosing a different tablet voice actually changes what is heard, and whether pitch and speed are honoured.
4. Speaker loudness from across the kitchen, and whether a reply plays without a fresh tap. Pressing Talk or Send "primes" the player so a reply may start by itself; if the kiosk app still refuses, the lab falls back to playing the whole clip, which works but adds the clip's length to the delay. In Fully Kiosk, "Autoplay Videos" / "Autoplay Audio" in Web Content Settings is the switch to look for.
5. The front camera's view from the tablet's usual spot, and backlight from windows.
6. Analysis time per frame and heat after ten minutes of recognition (Snapdragon 695 class, 4 or 8 GB).
7. Lux. Published specs list no ambient light sensor for the Tab A9+, so expect "Unavailable"; the lab logs camera brightness per approach instead.
8. Reply delay over the home Wi-Fi.

## Time

Two sittings of 30 to 40 minutes: voices and daylight recognition, then evening recognition and conversation. Both adults are needed for the blind rounds, the two-person approaches and the memory test.

## Deferred

Continuous listening, automatic greetings, persistent personal histories, D1 changes, native Android work, and putting any of this in the tank itself.

## How this was tested

| Layer | What | How to run |
| --- | --- | --- |
| Worker logic | Routes with a stand-in AI binding: validation before any paid call, the daily limit, Workers AI and Claude reply paths, allowance errors, saved results. | `npm --workspace worker test` |
| The daily cap | The limit's SQL run against real SQLite (D1 is SQLite): stops at the limit, restarts on a new UTC day, never over-counts with 25 calls at once. | same |
| Page logic | Blind-round shuffling, loudness matching, WAV encoding, recognition decisions and approach scoring, memory isolation, who-is-speaking, targets, cost, the write-up, host detection. | `npm --workspace frontend test` |
| Holding on to a face | Following a face between frames, naming it from one clear frame or several near ones, keeping and taking back a name, and when a face is learned from. | same (`fishtalk-facetracks.test.mjs`, `fishtalk-facelearning.test.mjs`) |
| The record of what was said | What an entry may hold, adding with a tank key, reading and clearing behind the PIN, paging, the 30 days and the daily limit, against the table as the migration creates it. | `npm --workspace worker test` (`tankTalk.test.mjs`) |
| Hands-free logic | Who is attended to, lingering and greeting, leaving, company, several people at the glass, the facing rule, which fish was named, and the speech finder against quiet rooms, sentences, coughs, a dishwasher and a blender. | same (`fishtalk-handsfree.test.mjs`) |
| Real cloud calls | Voice → transcription round trip (word-perfect), character and memory conversations, the cap counting in D1. | The **Cloud check** button, or the page itself against a local Worker |
| OpenAI, real calls | Hearing, a reply, a whole clip, a streamed line and a streamed one-call reply, through a local Worker with the real key: request shapes, timings, token counts and pitch. Then a typed turn each way in the browser. | Needs `OPENAI_API_KEY` in `worker/.dev.vars`; see "Measured against OpenAI" |
| OpenAI stream logic | OpenAI's event stream read from pieces of any size, samples split across events, errors inside the stream, and the piece-by-piece resampler against resampling all at once. | `npm --workspace frontend test` (`fishtalk-openai-stream.test.mjs`) |
| The page, in a browser | Every section driven end to end on a desktop: cloud check, both voices, typed and spoken turns, the memory test, saved results, enrollment, match / unknown / uncertain / several / no face, approach scoring, the recognition hint, Stop all. | See below |

Hands-free was run end to end in a desktop browser on 2026-12-28 with both aids below: recognised in under a second, greeted after three, answered a spoken question, ignored (and did not send) speech from someone looking away, answered without a name in company, closed the microphone on leaving, and released the camera on stop. The last run, timing a hands-free turn with Nova-3, could not be done because the day's allowance ran out; Nova-3 itself was checked through the Cloud check (0.5 s, word for word).

Two aids make the page testable without the tablet's hardware:

- **A pretend camera** (development builds only): add `?labCamera=<image url>` and optionally `&labCrop=x,y,w,h` (fractions of the image) to the address. A still image stands in for the camera, and changing the crop in the address bar "moves" it, so match, unknown, several-people and walk-away cases can all be staged. It is compiled out of production builds.
- **A pretend microphone**: in the browser console, replace `navigator.mediaDevices.getUserMedia` with one that returns a Web Audio stream playing a known clip (the cloud voice saying a question works well), then hold Talk. The recording, WAV conversion and transcription all run for real. Hand back a fresh `stream.clone()` on every call, as a real microphone would: the page stops the tracks it is given.

Local setup for that: `.claude/launch.json` has a `worker-lab-test` entry that runs the Worker with a throwaway PIN, and `frontend-lab-test` that serves the page on port 5180. Workers AI has no local emulation, so local calls are real and count against the allowance. `worker-lab-local` is the same Worker with `--local`: no Workers AI and no Cloudflare sign-in needed, which is enough to test the OpenAI path.

What a desktop cannot show, and the tablet trial must: the real camera and microphone, kiosk permissions, speech synthesis on the tablet, speaker loudness, recognition accuracy on real faces (the pretend camera only proves the plumbing), frame time on the tablet's chip, and reply delay over the kitchen Wi-Fi.

## Where it stands

- Built: Worker routes under `/api/admin/fish-talk/` (`worker/src/fishTalk.ts`, `fishTalkStore.ts`), the lab under `frontend/src/components/fishtalk/`, unit tests for both, and the browser run described above.
- Deployed to production on 2026-12-28 (Worker and Pages). Checked afterwards without the PIN: the existing API answers as before, the lab's routes refuse a request with no PIN, and the site serves the lab, the face library and the three model files. The cloud calls were not run in production, because that needs the real parent PIN.
- Needs Jeremy: the trial on the tablet, starting with the Cloud check. No key or secret is needed.
- Optional: `ANTHROPIC_API_KEY` as a Worker secret to compare Claude as the reply writer.
- OpenAI path: the key is in production and in `worker/.dev.vars`, and all of it was run against OpenAI on 2026-12-28 through a local Worker (see "Measured against OpenAI"). **Not run in production by Claude**, because that needs the real parent PIN: the first production run is Jeremy's, and the Cloud check on the Tablet tab is the quickest. **Heard by Jeremy on 2026-12-28**, who said the OpenAI voices sound right for Benny and Pufferfish. Which device he listened on, and whether he changed the starting voices or directions first, is not recorded here. Not run by Claude with a real microphone or hands-free; only typed turns and a clip played back into hearing.

Sources: [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [Aura-2 on Workers AI](https://developers.cloudflare.com/workers-ai/models/aura-2-en/), [Aura-2 voices](https://developers.deepgram.com/docs/tts-models), [Whisper large v3 turbo](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/), [Fully Kiosk JavaScript interface](https://www.fully-kiosk.com/docs/en/api/javascript), [Fully web content settings](https://www.fully-kiosk.com/docs/en/configuration/web-content), [Human face descriptors](https://github.com/vladmandic/human/wiki/Embedding), [speech synthesis support](https://caniuse.com/speech-synthesis), [Galaxy Tab A9+ specs](https://m.gsmarena.com/samsung_galaxy_tab_a9+-12617.php).
