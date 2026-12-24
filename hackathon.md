# Hackathon log

- **Project:** Ransom
- **Event:** Build Break
- **What it does:** A chore game where a toy joins a gang if time runs out and can still be won back with proof.
- **Live app:** https://mild-civet-131.convex.site
- **Repo:** https://github.com/goodchanges/ransom
- **Frontend:** Convex static hosting
- **Convex deployment:** https://mild-civet-131.convex.cloud
- **Components:** @photon-ai/convex, @convex-dev/static-hosting
- **Partner stack:** convex, photon
- **Convex features:** schema, indexes, live queries, mutations, scheduled functions, file storage, HTTP actions, actions, internal actions, React client, static hosting, registered components
- **Auth:** Other
- **AI models:** qwen/qwen3.8-27b
- **Started:** 2026-12-23T15:01:35Z
- **Last updated:** 2026-12-24T08:24:02Z

## Partner evidence

- **Convex:** The production site serves case links and uses indexed live queries, atomic mutations, scheduled story changes and file storage (`convex/http.ts`, `convex/cases.ts`, `convex/schedule.ts`).
- **Photon:** Production delivers the Telegram demo and scheduled pictures. A private development game received photos, sent captioned toy pictures and delivered scheduled notes through the component outbox (`convex/photon.ts`, `convex/agent.ts`, `convex/lib/photonUpload.ts`, `convex/telegramDelivery.ts`).

## Log

### 2026-12-23 - 11ae4a3

Implemented tape timing, loyalty, proof decisions, joining the gang and winning a toy back in `convex/lib/story.ts`.
An on-time photo keeps its place if the check finishes late. Two rejected proofs unlock an honour release. Safety refusals and service errors do not count.
Wrote six seeded variants for each of 21 events in `convex/lib/lines.ts`.
All 58 tests passed. The Vite placeholder rendered in Chrome and the Convex development check passed.
Case storage, photo checks and scheduled jobs are still to come.

### 2026-12-23 - e2cb302

The case rules now expire stalled photo checks after 60 seconds without using a try. Kevin gets one aside and one warning (`convex/lib/story.ts`).
Reworked the Boss's chore wording, varied repeat messages and expanded all six tape stories (`convex/lib/lines.ts`).
Converted six AI-generated samples to 1280 × 720 JPEGs under 300 KB each, keeping the watermarks visible (`public/samples/`).
All 94 tests passed. A separate check exercised 200,000 timed events across 40,000 case durations in the pure engine.

### 2026-12-23 - a01f84a

Fixed the Boss's wording for unfamiliar verbs and noun phrases. The four regression examples passed in every line that uses the chore.

### 2026-12-23 - e068bb2

Verified the Telegram echo, start link and two real photo downloads through Photon on Convex development.
Both images were stored, read back and deleted. The caption arrived in the attachment metadata.
Photon recorded the scheduled send about a minute after the echo. The tester received a tappable link without a preview and described it as appearing immediately.
Removed temporary structure logging and updated development. All 104 tests passed. Retry behaviour was tested locally (`docs/photon-findings.md`, `tests/agent.test.ts`).

### 2026-12-23 - a8b8d4a

Animated a cut-out chin from the toy photo and timed the captions to its words (`src/components/TapePlayer.tsx`, `src/components/tapeTiming.ts`).
The development lab edits all three sample toys. The production build excludes it (`src/TapeLab.tsx`, `src/samples.ts`).
Played all nine sample tapes in Chrome at 1366px and 360px. Each finished in 7.26 to 8.42 seconds and replayed.
Checked reduced motion, off-screen pausing, browser speech and video fallback with a local test clip. All 113 tests passed.

### 2026-12-23 - 91f961e

The three tapes tell the story silently with a cold HOSTAGE sign, buttered toast and a warm GUEST welcome (`src/components/PaperProps.tsx`, `src/components/tapeScene.ts`).
Widened the teddy's mouth and deepened the drop. Playback waits until half the picture is visible. Both buttons are at least 44 pixels square, and speech uses an available English voice.
All 121 tests passed. Played all nine tapes in Chrome at 1366px and 360px, checking caption clearance, the final frame and replay.
Verified that paper props stay still with reduced motion and stay off the video.

### 2026-12-23 - d7a8a78

Uploaded toys fill the tape when the photo has room around the face. A tight crop becomes a tilted, white-bordered print taped to a paper wall (`src/components/tapeScene.ts`, `src/components/drawTape.ts`).
Added landscape, portrait and left-edge crops of the teddy to the development lab without preset framing (`src/labCrops.ts`).
Played all nine combinations in Chrome at 1366px and 360px. All 18 comparison screenshots of the original toys matched byte for byte.
All 132 tests, type checking and the production build passed.

### 2026-12-23 - 8273c9e

Stored cases, event histories and opt-in board entries in Convex. Owner checks protect changes, and release papers have separate read access (`convex/schema.ts`, `convex/cases.ts`).
Scheduled story events, proof timeouts and file cleanup. Added atomic usage reservations and request limits (`convex/schedule.ts`, `convex/usage.ts`).
A private 90-second demo on Convex development reached joined at 90.006 seconds with all seven events in order. Also verified an uploaded toy and an on-time sample release. Removed the test cases.
Proof outcomes are temporary desk-photo fixtures. No AI ran. All 158 tests, type checking and the production build passed.

### 2026-12-23 - f290cd7

The Boss and Kevin interrupt the toy in nine scenes. Convex stores each tape as ordered dialogue from the same seeded set throughout a case (`convex/lib/lines.ts`, `convex/schedule.ts`). The updated schema passed on development.
The toy shuts its mouth when someone else speaks and holds a silent stare before the last line. The player adds speaker labels, separate voices, Kevin's camera bump and paper pancakes (`src/components/TapePlayer.tsx`, `src/components/tapeTiming.ts`).
The lab edits dialogue by speaker. All 36 Chrome playbacks passed at 1366px and 360px, silent and with sound. The longest took 9.79 seconds including voice startup.
All 161 tests, type checking and the production build passed.

### 2026-12-23 - 2e6e008

Pick a toy to start a 90-second case. The site follows live Convex events, protects each punchline and remembers sound across tapes (`src/Home.tsx`, `src/CasePage.tsx`).
A server clock keeps the countdown and loyalty meter in sync (`convex/clock.ts`, `src/useCaseClock.ts`). A missed deadline earns a membership card. Win the toy back, share release papers or print them (`src/Endings.tsx`).
Chrome at 1366px and 360px passed both two-minute clock offsets, two-window updates, two rejections followed by release, and joining then winning back. The three sample verdicts are still scripted fixtures.
All 168 tests, type checking and the production build passed. The built site was checked locally.

### 2026-12-23 - 2787150

Demo owners can choose “Ignore them” after each tape. Convex delivers Kevin’s messages in order, shifts the remaining jobs and keeps cleanup tied to creation (`convex/lib/story.ts`, `convex/schedule.ts`).
Early winners can play missed tapes under “Kevin kept filming” without changing the case (`src/Endings.tsx`). The home page plays pancakes. Phones show the latest message above the job.
Chrome at 1366×768 and 360×740 passed early release with both missed tapes, skipping to membership and winning back, and two rejections. All three photos stayed visible with the verdict for every toy.
All 192 tests, type checking and the production build passed. A separate Chrome check confirmed that speech ending without starting falls back to silent playback at normal speed.

### 2026-12-23 - 63eb101

Visitors can upload a toy, adjust its mouth and choose a deadline. Convex strips photo metadata and requires a single-use approval before starting an uploaded case (`convex/cases.ts`, `src/OwnToy.tsx`).
Groq reports visible evidence under daily, visitor and minute limits. The story decides the outcome. Sample proofs replay the final three desk reports without using Groq (`convex/vision.ts`, `src/samples.ts`).
Development used one model lookup and 14 photo requests, including two failed checks. Three early chore readings were wrong. After clarifying the task criteria, all four proof checks matched the pictures. The reports were saved without hand edits.
Chrome played all three uploaded teddy tapes in 26.4 seconds. All three toy checks passed, but the mouth estimates were inaccurate. All pictures were AI-generated samples. Real phone photos have not been tested yet.
All 244 tests, type checking and the production build passed. Safety, instruction injection and timeout tests used mocked responses.

### 2026-12-23 - f37059c

Visitors can preview a moving mouth, correct a missing guess and play a 90-second spoon case with an uploaded toy. Matching desk demos offer recorded proof alongside the camera (`src/OwnToy.tsx`, `src/CasePage.tsx`).
Convex derives the check image from the tape upload, strips multipart APP2 metadata and paces up to three Groq calls a minute. Waiting checks recheck the case and budget before sending (`convex/lib/checkImage.ts`, `convex/usage.ts`, `convex/vision.ts`).
All three toys and a portrait crop were within 0.026 per axis at displayed precision. We made 17 development photo calls, including one failed check. Real phone pictures remain untested.
In Chrome at 360 × 740, Groq rejected a messy desk and accepted a clean desk with a spoon. The teddy was free after 36.5 seconds. Timings and rate headers are in `convex/README.md`.
All 268 tests, type checking and the production build passed. Race, expiry and case-ending tests used simulated time and mocked responses.

### 2026-12-24 - 1359c7b

Private Telegram chats and the site use the same case engine. Ten-minute invitations work once. Real cases expire 30 days after the deadline. Chat quotas and message receipts protect concurrent photo checks (`convex/agent.ts`, `convex/usage.ts`, `convex/schedule.ts`).
Convex static hosting served the development site. Chrome checked the Telegram button and case route at 360×740 and 1366×768. The one-off picture sender was removed after the tester confirmed the captioned teddy.
Photon marked all 15 game messages sent. Kevin’s aside went out 224.764 seconds after opening and tape 2 at 450.495 seconds. The tester reported no duplicates. Phone receipt times and tape 1 playback remain unconfirmed (`docs/photon-findings.md`).
Both sample desk photos failed the banana requirement. HONOUR freed the toy. STOP closed the old link. Fresh camera photos and a release by photo remain untested on Telegram.
The phone test exposed a combined reply saved as a toy name. The bot now quotes the suggestion and asks again for a standalone confirmation or a name. All 307 tests, type checking and the production build passed. Only development was updated.

### 2026-12-24 - 38fd30d

Telegram players can send DEMO for a 90-second spoon case and reply 1, 2 or 3 for the site's recorded desk verdicts. The bot prepares the teddy before starting the clock and checks the previous Photon send to keep reminders in order (`convex/telegramDemo.ts`, `convex/telegramDelivery.ts`).
Punctuated commands work throughout setup and play. The bot handles conversational name replies, more deadline formats, Kevin labels and exhausted photo allowances (`convex/agent.ts`, `convex/lib/telegramTime.ts`).
Simulated games used zero Groq calls for the numbered choices. Tests covered slow uploads, out-of-order jobs, STOP, joining, winning back and 24-hour cleanup. All 350 tests, type checking and the build passed.
Development was updated. Chrome verified the hosted teddy, Telegram button and case route at 360×740 and 1366×768. Phone tests confirmed tape playback and a recorded release at 66.9 seconds.
In a separate quiet run Photon sent tape 3, membership and a recorded win-back at 76.217, 89.749 and 101.247 seconds after opening. The phone report agreed. STOP removed the case and the shared Groq counter stayed at three. Live acceptance of fresh Telegram photos remains untested (`docs/photon-findings.md`).

### 2026-12-24 - 6a55c21

A first Telegram DEMO sends the game and privacy notice before the short ransom caption. A stuck Photon send can hold the next message for at most ten seconds. Mocked tests covered first contact, ordering and late jobs (`convex/agent.ts`, `convex/telegramDelivery.ts`).
The site puts Telegram in the header, includes small desk previews, labels the proof choices and names each skip action. Chat players get a return link. The full recorded observations remain in the case history.
Chrome exercised the local launch build with a development backend. At 360×740 two rejected samples preceded an on-time release. At 1366×768 all tapes played and the joined toy was won back. Both read-only views passed and the test cases were deleted.
All 361 tests, type checking and the build passed. A local review covered public functions, dependencies and 31 earlier commits. The heuristic scan found no likely secrets. See `docs/production.md` for scope and limitations.

Production launched through `npx @convex-dev/static-hosting deploy`. The public script matched the build. Chrome used the production Convex connection at 360×740 and 1366×768. Both runs verified the Telegram button and the read-only case view. The phone run freed the toy after two rejections. The desktop run watched all three tapes, skipped ahead to membership and won the toy back. Both test cases and their events were gone after End case.
The hosted teddy matched the bundled file. An unsigned POST to `/photon/webhook` returned HTTP 401. Daily photo budgets were set to 10 on development and 85 on production.
Only the production Photon destination was enabled. The phone tester confirmed that the introduction and pictures arrived in order without duplicates, tape 1 played, and STOP expired the link. The outbox showed one reply to one STATUS, membership at 90 seconds and a recorded win-back after reply 3. All six case links used the live site. Development received and sent nothing during the test. Production used zero Groq checks. A fresh camera photo still needs a live acceptance test. See `docs/photon-findings.md` for timings.

### 2026-12-24 - 8a7b48c

Restored the three desk filenames and kept their screen-reader descriptions. Chrome verified the live proof buttons at seven widths from 320 to 1366 pixels. At 360 pixels the longest filename wrapped onto two lines without clipping.
One live check of the bundled teddy exercised the uploaded-toy setup. The skip hint appeared only in the 90-second game. Both tape skips and “Let them join” worked. The test games were ended.
The homepage now serves Open Graph and Twitter metadata before JavaScript runs. The 1200×630 card uses the actual logo and a frame from tape 2. Requests with Twitter, Facebook and Telegram crawler user agents returned the published JPEG and matching tags. Type checking, all 362 tests and the build passed. Convex static hosting published the frontend update.

### 2026-12-24 - 2208200

Step 9b gave the game a supermarket flyer layout. The offers use the original toy photos, rough polygon cuts and a single local Archivo font. The case shows ten loyalty stamps and a shelf label below the real tape. Membership uses a red club card, release uses a yellow offer and the papers print as a till receipt. The design notes are in `docs/design.md`.

Published the frontend to development only. The hosted bundle, font, headline and 1200×630 link image matched the build. Chrome checks covered 1366×768, 1920×1080, 768×1024 and 360×740, including names of two and 48 characters and a 160-character chore. Both rejections kept the verdict and all three photos in view on the phone and laptop. Keyboard, reduced motion, delayed font load and one-page print checks passed. The Telegram read-only layout used a local fixture.

Three development photo checks covered an uploaded teddy and two desk proofs. The first long chore was rejected. A different 160-character chore matched the photo and won the toy back. No test cases remained. Type checking, all 362 tests and the build passed. Production was left unchanged.

### 2026-12-24 - 7468c82

Published the approved Step 9b frontend to production with `npx @convex-dev/static-hosting upload --build --prod`. The working tree was clean before deployment. Type checking, all 362 tests in 19 files, the build and `git diff --check` passed. Environment settings and Photon destinations stayed unchanged.

Chrome at 1366×768 and 360×740 loaded the live home page and connected only to the production Convex backend. At both sizes, two recorded proofs were rejected. The tape skips led to membership card 003, then the third proof won Mr. Buttons back. The release papers showed “Won back” and hid the controls for printing. Both test cases were ended and their case and paper links expired.

The hosted files matched the production build. Open Graph and Twitter pointed to the same 1200×630 image, which loaded at both sizes. An unsigned POST to `/photon/webhook` returned HTTP 401. The tests used no Groq checks and the daily counter stayed unchanged.

### 2026-12-24 - 048840c

Played the live Mr. Buttons demo in Chrome. After two recorded rejections and all three tapes, he joined the gang. The third proof won him back. The release papers showed the win and both links expired after cleanup. This run used no Groq checks.
Captured the home page and membership card for the [walkthrough](README.md). Checked all 32 README links and images. The [75-second video plan](docs/demo-script.md) includes captions for the phone recording. The video has yet to be recorded.
Type checking, all 362 tests and the build passed. The development tape lab played without credentials. A local privacy scan covered the tracked files and reachable Git history before publication.
