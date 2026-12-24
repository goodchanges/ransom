# Ransom development

Run `npm ci` from the project root. Use `npx convex dev` to select your
development project and generate local types. On a new deployment, configure
the three required Photon settings [below](#telegram-game) before expecting
the backend to sync. Keep `npx convex dev` running for backend changes.
In another PowerShell window, run `npm run dev` for Vite.

Use `npm run typecheck`, `npm test` and `npm run build` from the root.

## Pure case rules

- `lib/story.ts` takes millisecond timestamps and a draw in [0, 1). Start with
  `createCase`. Pass its state to `applyAction` and use the returned state and
  ordered events. `tapeTimes` and `kevinTimes` return whole milliseconds, rounded
  up. Kevin's aside is due at 25% and his warning at 70%.
- Use a unique ID for each photo. Submit once per ID and pass the same ID to
  the judgment. Only one check runs at a time. While it runs, a second photo
  or an honour release cannot replace it. Schedule `{ type: "expireProof", id }`
  at `proofExpiresAt(submittedAt)`. At 60 seconds the check fails without
  using a try, even if a verdict arrives before a delayed expiry job.
- A photo sent strictly before the deadline can earn an on-time release even
  if the result comes later. A photo sent at the deadline counts as late.
- `tapeScene(seed, tape)` in `lib/lines.ts` returns an ordered array of
  `{ speaker, text }` lines. Keep the same case seed for all three tapes.
  The sets are teddy (0, `SAMPLE_TAPE_SEED`), robot (1) and soldier (2).
  Use `sceneText(scene)` to include speaker names in plain text.
- For all other events, pass the event, case details and case seed to
  `lineFor`. Dialogue rotates with the case's `tries` or the zero-based
  occurrence supplied as a fourth argument for repeated refusals and failures.

## Stored cases

`cases.create` is an anonymous Convex mutation. It returns a new pair of
credentials for each case. The case row holds the owner credential’s hash.
The website saves the credential in the creator’s browser. For Telegram,
the bot keeps it in a private channel row. Never include the owner credential
in a read-only link or a log.

```ts
const { viewToken, ownerToken } = await client.mutation(api.cases.create, {
  toy: { sample: "toy-2" },
  toyName: "Mr. Buttons",
  chore: "Clean my desk",
  demo: true,
});
```

Sample IDs are `toy-1`, `toy-2` and `toy-3`. Only samples set a frame width.
For uploads call `vision.checkToy({ jpeg })` with a JPEG ArrayBuffer.
The browser re-encodes toys up to 1280 pixels and proofs up to 768 pixels.
The server checks JPEG structure, size (1 MiB) and both dimensions and strips
metadata, including multipart APP2 profiles. Convex uses `jpeg-js` with decode
limits to derive a square check copy from the same cleaned JPEG it keeps for
the tape. A separate check image cannot be supplied by the client.
Groq checks the subject and suggests a name and mouth. The server capitalises
the name and marks fallback positions with `mouthFallback`. The visitor can
preview, move and resize the mouth before creation. Use `toy: { ticket, mouth: { x, y, width } }`.
Only the internal approval path can store a toy. Its random ticket is valid
once for 15 minutes. Claiming it and creating the case are atomic. Raw bytes,
URLs and existing file IDs are invalid for `cases.create`.

Set `demo: true` for 90 seconds with a spoon. Uploaded toys start with
“Clean my desk” in the editable chore field. Real cases draw a random
proof item. For a real case use `demo: false` and
`durationMs` from 900000 to 604800000 inclusive. Names are limited to 48
characters and chores to 160. The board is API-only and off by default.
Pass `onBoard: true` to opt in. Creation, uploads and proof submissions allow
10, 4 and 12 requests respectively per UTC minute per caller address.
Missing addresses share one allowance. Temporary counters use a digest
of the address and expire at the minute boundary.

| Public function | Access and result |
|---|---|
| `agent.startLink` | Anonymous. Shares the case creation limit and returns a single-use Telegram invitation valid for ten minutes. |
| `clock.now` | Anonymous. Returns the current server time in milliseconds for the case clock. |
| `vision.checkToy` | Anonymous, validated JPEG and reserved allowance. Returns a one-use approval with the proposed name and mouth, or a refusal. |
| `vision.checkProof` | Both credentials, validated JPEG and reserved allowance. The server reads the chore and object from the case. |
| `cases.create` | Validated inputs and request limits. Returns the credentials once. |
| `cases.get` | `viewToken`. Story and playback fields only. Derive loyalty from the two timestamps with `loyaltyAt`. |
| `cases.events` | `viewToken`. Latest 100 events in chronological order. Tapes have a `scene`. Other events have `speaker` and `text`. Pass the oldest sequence as `before` to read an earlier page. |
| `cases.board` | Public. Up to 50 opted-in toys with name, status and timestamps only. |
| `cases.setBoard` | Both credentials and `onBoard`. |
| `cases.submitProof` | Both credentials and a recorded `sample` for a 90-second desk chore with a spoon. One pending check at a time. |
| `cases.ignoreThem` | Both credentials and `seenTape` (1–3). Only advances a held demo with that latest tape and no active proof check. Replaces future timers while retaining cleanup at creation plus 24 hours. |
| `cases.honour` | Both credentials. The story engine decides eligibility. |
| `cases.sharePapers` | Both credentials on a freed case. Issues a separate share credential on first use. |
| `cases.papers` | `shareToken` only. Returns the toy name and release outcome. |
| `cases.end` | Both credentials. Revokes access, cancels jobs and removes associated records and files. Long histories are deleted in batches. |

## Groq photo checks

Use `npx convex env set GROQ_API_KEY` in the project root and enter the value
at the prompt. It is optional and server-only. With no key, the sample game
still works. The three proof IDs `proof-messy`, `proof-no-spoon` and `proof-clean`
replay reports in `src/samples.ts` for a clean desk and a spoon. Only those
events are marked as recorded.

`vision.ts` sends one cleaned JPEG to Groq per check. Proof checks also send
the chore and requested object. Only toys and objects are allowed. People,
pets, readable private documents and attempts to direct the checker lead to
refusal when detected. The server treats the task as untrusted data and
validates [strict JSON output](https://console.groq.com/docs/structured-outputs)
again. It uses a safety flag for visible commands and blocks explicit control
phrases. These safeguards depend on the model recognizing the image content.
A missed detection is possible. The checker cannot establish when a photo
was taken. The model supplies observations. Only `lib/story.ts` decides the
outcome. A timeout, malformed response or
exhausted allowance costs no try. Groq requests time out after 18 seconds.
The case also expires lost checks at 60 seconds. A request can wait up to
40 seconds from submission for a slot. The third of three quick reservations
must be at least 20 seconds after the first. The reservation mutation checks
the pending proof ID and budgets again on wake, even after the case deadline.
The action calls Groq at most once. A failed reservation costs no try.

Before opening a picker the site discloses the Groq transfer and deletion
schedule. The app deletes failed or refused photos immediately, abandoned
approvals after 15 minutes, proofs within 24 hours, and demos after 24 hours.
Real cases and toys are deleted 30 days after the deadline or earlier
when the owner ends the case. Do not send sensitive pictures.

`internal.usage.reserveVision` reserves all three limits in one transaction.
Set each optional value with `npx convex env set NAME`. Zero or invalid
settings turn off external checks. The daily limits reset at midnight UTC.

| Setting | Default | Maximum |
|---|---:|---:|
| `GROQ_DAILY_LIMIT` | 60 | 99 |
| `GROQ_MINUTE_LIMIT` | 3 | 3 per rolling 60 seconds |
| `GROQ_VISITOR_DAILY_LIMIT` | 15 | 99 as a setting. Effective cap is at most the daily allowance minus one, or one if that allowance is one. |

The visitor counter uses a daily hash of the address from Convex request
metadata and expires at midnight UTC. Shared networks share a budget, as
do web requests without an address. Telegram uses a hash of the chat instead.
A shared Telegram cap of 60 submissions per minute covers case creation,
photo uploads and recorded replies. A fresh proof counts once under the
four uploads per chat per minute. A numbered demo reply counts once under
the 12 recorded proofs per chat per minute. A denied reservation spends no
Groq slots.

Before another limited call, an internal caller reserves one slot with
`internal.usage.reserveDaily` using a stable `service` name and `limit`.
Proceed only on `true`. The check and increment are atomic and reset at
midnight UTC.

## Telegram game

Use the [phone test](../docs/telegram-test.md) with the bot connected to
the deployment under test. The site creates a random invitation on demand.
The invitation table holds its hash. It works once within ten minutes and
grants no case access. Photon stores the incoming start message separately.
A private /start also works. HELP and STATUS return the current step.
Commands ignore case, spaces and trailing punctuation. STOP works even
while the bot is preparing a picture or checking proof. YES, OK, yeah,
yep, okay and sure accept a name. Replying NO prompts for a new name. NEW replaces
a finished case. STOP ends the game and deletes the case and photos,
including unfinished toy setup. Photon retains separate message records.

DEMO starts a 90-second game with Mr. Buttons, a desk and a spoon. It
replaces unfinished setup or a freed case. A held or joined toy stays
in its current case. Demos expire after 24 hours. Reply 1, 2 or 3 for
the same recorded desk proof choices as the site. The response starts
with “Recorded verdict”. Neither DEMO nor these replies spends a Groq
slot. Real photos still take the normal check path.

When DEMO starts a fresh chat, the bot queues the game, privacy and STOP
notice before the opening. It prepares one bundled teddy attachment before
starting the clock. A 15-second fallback starts a playable text game if
preparation stalls. STOP invalidates unfinished preparation. Demo reminders
reuse the attachment. The bot waits up to ten seconds for earlier story
events or a pending Photon send. Retries share the original time budget.
Kevin’s lines carry his name. The Boss writes without a label.

Each incoming message claims a receipt and changes the chat in a single
mutation. Photon also deduplicates webhook deliveries. The bot treats a
captioned photo as one attachment. It ignores caption commands. A setup
or proof request gets an ID before download. Retries require the same
live request and are limited to three attempts. The worker checks the
same request again before spending a Groq slot. A proof can still win
on time if it was submitted before the deadline. Proof bytes never
enter case storage on Telegram.

The [observed Telegram photos](../docs/photon-findings.md) were JPEGs
under 150 kB. The download limit is 8 MiB, 8,192 pixels per side and
12,582,912 pixels total. JPEG and non-interlaced PNG are decoded with
size checks, resized to 1,280 pixels for toys or 768 for proofs, then
re-encoded as metadata-free JPEG up to 1 MiB. The server derives the
smaller toy check image from that same JPEG. PNG decoding uses pngjs.

Relative durations like “half an hour”, “an hour” and “2 days” need no
time zone. Days here are 24-hour periods. “By 6pm” uses local time.
Tonight ends at the next local midnight and tomorrow at the following one.
A bare clock time means its next occurrence. A time that falls in a daylight
saving gap or overlap prompts for a different time. Named zones such
as America/New_York and UTC offsets are supported. IST means India.
The same 15-minute to 7-day bounds apply on the web and in Telegram.
The web form offers 1 hour, Tonight and Tomorrow for real cases.

The shared scheduler queues Telegram events only for linked cases.
The opening covers tape 1. Tapes 2 and 3, membership and release also
use a toy still and a plain caption with a read-only link. A failed
upload falls back to text. After any upload, the dispatch mutation
rechecks the case and channel, consumes the event's send permission and
writes to Photon's outbox atomically. Photon controls delivery and
retries after that point. An already queued message cannot be recalled.

For an independent deployment, use your own Photon project and Telegram bot.
Set `TELEGRAM_BOT_USERNAME` in [lib/telegramLines.ts](lib/telegramLines.ts)
to that bot’s username without the leading @. Register `message.received`
for API version `2026-07-01` at your development Convex site’s
`/photon/webhook` path. Enable only one destination per bot. The hook
precedes static hosting. Enter each value at the CLI prompt.

```powershell
npx convex env set PHOTON_PROJECT_ID
npx convex env set PHOTON_API_KEY
npx convex env set PHOTON_WEBHOOK_SECRET
```

After the backend has synced, `npx @convex-dev/static-hosting upload --build`
publishes the development UI and bundled teddy on the same site as the
case links. The [production notes](../docs/production.md) cover the original
cutover.

## Sample images

The six JPEGs in `public/samples/` are AI-generated toys and desk scenes.
Each is 1280 × 720. The build derives the three smaller desk previews from
the bundled JPEGs in [vite.config.ts](../vite.config.ts).

## Original step 6 check on 23 December 2026 UTC

Only the AI-generated samples above went through the live model in this run.
This test used no real phone photos. People, pets, private
documents and prompt injection were tested with mocked responses.

All three toy checks passed. The mouth suggestions were inaccurate on all
three, so use the marker to correct them. The home page samples retain their
hand-placed mouths. In Chrome at 360 × 740 the uploaded teddy played all three
tapes in 26.4 seconds using the original skip button. A proof upload for that case
showed the requested mug on a messy desk and was rejected.

The initial JSON mode produced two unusable checks, including string safety
flags. The first strict run misclassified the two tidy desks and the unrelated
robot. After clarifying what counts as an orderly space and sufficient task
context, we ran the full set again. No model answers were manually corrected.

| Proof for clean desk with spoon | First strict run, chore / spoon | Final run, chore / spoon |
|---|---|---|
| `proof-messy.jpg` | no / yes | no / yes |
| `proof-no-spoon.jpg` | no / no | yes / no |
| `proof-clean.jpg` | no / yes | yes / yes |
| `toy-1.jpg` | yes / no | no / no |

The run used 14 live photo requests including retries and the additional
browser proof, plus one model-list request. The demo replays only the final
three desk reports. These checks cover the development samples only.

## Step 6 review on 23 December 2026 UTC

We made 17 live Groq photo requests on development, including one failed check.
We used the same bundled pictures as above and one off-centre portrait crop.
These numbers describe this run. They do not predict latency or accuracy on a new toy.

### Image size and mouth placement

Chrome re-encoded the same teddy at 1280 × 720 and 768 × 432. With the same
box prompt, both used 1,066 prompt tokens and 79 completion tokens. The smaller
JPEG was about 68 kB versus 175 kB before metadata removal. The mouth
centre estimates were (0.525, 0.375) on the smaller copy and (0.500, 0.220) on
the larger one. On the original prompt, scaling y by the aspect ratio moved
0.210 to 0.373. But on a 480 × 720 portrait, scaling x moved 0.450 to 0.675,
still 0.058 off the mark. The unpadded box missed x too, at 0.475.

For the final toy checks we kept the top edge, padded to a square and asked
for the mouth box on a 0–1000 scale. Centring the landscape vertically had
put the soldier at y = 0.216. Keeping the top edge improved it to 0.267.
The server removes the padding from the coordinates. The tape keeps its
original dimensions and the visitor can correct any estimate. Unusable boxes
trigger a visible request to position the mouth.

| Toy | Estimated x, y | Hand-marked x, y | Prompt + completion | Total tokens |
|---|---|---|---:|---:|
| Robot | 0.500, 0.298 | 0.500, 0.324 | 1,586 + 79 | 1,665 |
| Teddy | 0.500, 0.409 | 0.500, 0.385 | 1,586 + 79 | 1,665 |
| Soldier | 0.510, 0.267 | 0.500, 0.284 | 1,586 + 82 | 1,668 |
| Teddy crop, x = 344 through 823 | 0.598, 0.370 | 0.617, 0.385 | 1,586 + 79 | 1,665 |

All three 768 × 432 proofs agreed with the recorded chore and spoon observations.
The clean desk without a spoon used 1,124 + 58 = 1,182 tokens. The two remaining
desk pictures went through the real file picker in the browser run below.

### Browser retest

The first unpaced run left 2,400 tokens in the header after the first proof.
The second proof failed without a usable response. Its Convex action took
0.782 s. The browser harness waited for a hidden duplicate panel until Kevin
spoke. That made it look like an 18 s timeout. The HTTP status for that
failure was not captured, so its cause is unconfirmed.

We added a 20 s minimum span for three requests. The retest in Chrome at
360 × 740 freed the teddy on time, 36.5 s after upload began. The slot
column includes the reservation transaction. Groq time runs from dispatch
through reading and validating the response. The queue time is from Groq.

| Upload | Slot | Groq | Queue | HTTP | Prompt + completion | Result |
|---|---:|---:|---:|---:|---:|---|
| Teddy | 0.120 s | 0.642 s | 0.254 s | 200 | 1,586 + 79 | Toy approved |
| Messy desk with spoon | 0.157 s | 0.642 s | 0.238 s | 200 | 1,124 + 59 | Chore incomplete |
| Clean desk with spoon | 10.923 s | 14.984 s | 14.312 s | 200 | 1,124 + 60 | Accepted |

| Groq response header | Teddy | Messy | Clean |
|---|---:|---:|---:|
| `x-ratelimit-limit-requests` | 100 | 100 | 100 |
| `x-ratelimit-remaining-requests` | 70 | 69 | 68 |
| `x-ratelimit-reset-requests` | 7h12m0s | 7h26m24s | 7h40m48s |
| `x-ratelimit-limit-tokens` | 8000 | 8000 | 8000 |
| `x-ratelimit-remaining-tokens` | 5547 | 2532 | 1061 |
| `x-ratelimit-reset-tokens` | 18.397s | 45.625s | 58.971s |
| `retry-after` | absent | absent | absent |

The [Groq headers](https://console.groq.com/docs/rate-limits) describe daily
requests and tokens per minute. Their remaining budget fell faster than the
reported final token usage. The last check left 1,061 of 8,000 tokens. We
kept the cap at three with pacing. The test case was ended. We removed
the temporary development visitor override and confirmed the original unset
state. Timing instrumentation was removed. No production deployment was used.
