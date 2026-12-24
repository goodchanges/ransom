# Ransom

Two useless kidnappers take your teddy and text you until you do your chore. Stall too long and he joins the gang.

This is an entry for Build Break Week 2 (https://buildbreak.sh). It closes Sunday Dec 27, 2026, 11:59 PM PT. Judges open the live site, may try it for about 90 seconds, and check the repo for real use of Convex and partner tools. The work goes to a separate reviewer after every step.

## Working rules

- Do only the step you were given. If a later step needs something, leave it for that step.
- Library facts in this file came from docs read on Dec 23, 2026. Before using a package, check its installed types and README in `node_modules`. If they disagree with this file, follow the package and tell me.
- Never invent an API, a test result, a sample AI verdict or a partner integration. If something is blocked, say what blocks it.
- Never ask me to paste a key into chat, and never write one to a file. Give me the `npx convex env set NAME` command to run myself.
- Commit locally when a step is finished and its checks pass. Do not push, create a remote, deploy to production or submit anything unless the step says so.
- After each step, update `hackathon.md` using the Build Break skill in `.agents/skills/buildbreak/`.
- I'm on Windows. npm scripts must work in PowerShell.

End every step with: what now works, the exact checks you ran and their results, anything untested, and what you need from me.

## The story

- **The Boss** writes short, stern ransom notes and thinks he is a criminal genius.
- **Kevin**, his assistant, types in lowercase and keeps getting attached to the hostage.
- There is never any violence, injury or menace toward the user. The threat is that **the toy starts to prefer the kidnappers**. "They have snacks here."
- If the deadline passes, the toy joins the gang and gets a membership card. The user can still win him back by doing the chore.
- They never ask for money. "We accept chores only."

Tone samples:

- Boss: "We have Mr. Buttons. Clean your desk. Tell no one. Or tell people. It's a desk."
- Kevin: "he likes the blue blanket best"
- Accepted: "Clean desk. Spoon confirmed. Kevin is crying."

Tapes are short scenes. The Boss and Kevin interrupt the toy from behind the camera.

Teddy, tape 1

- Toy: I am being treated very badly.
- Kevin: is the pillow ok
- Toy: The pillow is lovely, Kevin. I'm filming.

Teddy, tape 2

- Toy: Please hurry. I have lost all hope.
- Kevin: pancakes
- Toy: Don't hurry.

Teddy, tape 3

- Boss: Say you want to go home.
- Toy: I am home.
- Boss: That's not the line.

Jokes come from specific details and stay short. No puns on "bear", no exclamation-mark enthusiasm, no emoji in the Boss's lines.

## The rules of a case

Status is `held`, `freed` or `joined`.

- A case has a toy name, toy photo, chore, proof object, `startAt` and `deadlineAt`.
- **Proof object.** The item must appear in the proof photo. For every 90-second try, use a spoon and prefill the chore for uploaded toys with “Clean my desk”. Offer the three recorded desk photos only for matching desk chores in those demos, alongside the real proof picker for uploaded toys. For real deadlines, choose at random from spoon, sock, mug, banana, roll of tape or playing card. Ask for a fresh photo. The checker cannot verify when it was taken.
- **Tapes** land at 0%, 50% and 85% of the time between start and deadline.
- **Kevin** sends an aside at 25% and a warning at 70%. Each fires once, only while held and before the deadline. Round tape and Kevin times up to the first whole millisecond at or after the target. Repeated jobs must not repeat a message.
- **Skipping ahead.** In a held website demo with no proof being checked, the owner can choose “Skip to tape 2”, “Skip to tape 3” or “Let them join” after the current tape ends. The `cases.ignoreThem` mutation requires the last delivered tape number and ignores stale clicks. Move both timestamps back equally to make the next tape due now, or the deadline after tape 3. Deliver all due messages once in order, including Kevin’s aside before tape 2 and warning before tape 3. Replace the remaining jobs. Demo cleanup stays 24 hours after creation.
- **Loyalty** is 100 at the start and falls in a straight line to 0 at the deadline. Derive it from timestamps; do not store it.
- **Deadline:** `held` becomes `joined`, unless a proof submitted before the deadline is still being checked. Then the result of that check decides.
- **Check expiry:** a proof check expires exactly 60 seconds after submission. Treat it as a failed check, use no try, apply the deadline if it has passed and ignore any late result. A new photo or an honour release can proceed once the check has expired.
- **Proof** can be sent while `held` or `joined`. Accept it only when the chore looks done AND the proof object is visible. Acceptance gives `freed`. Record whether the toy was freed on time or won back.
- **Not accepted** (no, or unsure) gives a specific reason and counts as a try. After two such tries, offer an honour-system release.
- A photo refused for safety, or a failed AI call, does not count as a try.
- `freed` is final. No tape, aside, warning or deadline may fire after it. “Kevin kept filming” can play undelivered scenes locally from the case seed without adding events.

## Privacy and safety

- Before either picker opens, say that photos go to Groq for checks, only toys and objects are allowed, and when this app deletes the photo.
- Unused approved toy uploads expire after 15 minutes. Delete a demo and its toy 24 hours after creation. Delete real cases and their toy photos on End case or STOP, or 30 days after the deadline. Only the internal check can approve a file. Creation takes its single-use ticket or a bundled toy ID.
- Toys and objects only. Refuse photos showing people, pets, or readable private documents, and delete them immediately.
- The first message says this is a game.
- The read-only case link carries `viewToken`. The site saves `ownerToken` in browser storage at creation. Telegram keeps it in the server-side channel record. The case stores only the owner token’s hash. Owner actions require both credentials. Public queries must never return `ownerToken`.
- Queries reachable with `viewToken` never return proof photos or Telegram identifiers.
- Release papers use a third token, created only when the owner chooses to share.
- The opt-in board is an API only. It returns the toy name, status, start time and deadline for up to 50 cases.
- Delete website proof photos within 24 hours of upload and failed or refused photos immediately. Telegram proof photos never enter the app’s file storage. `STOP`, or “End case” on the site, cancels pending jobs and deletes the case, its events and its photos. Messages already queued with Photon cannot be recalled.
- Photon's Convex component stores every incoming message, including text, display name and handle when present. It exposes no function to delete those records. Never promise that STOP deletes everything. Say "STOP ends the game and deletes your case and photos."
- Resize toys to at most 1280px and proofs to at most 768px in the browser and re-encode as JPEG before upload, which also strips location data. Keep the larger toy for the tape. Derive its smaller check image on the server from that same upload. Validate type, size and structure again on the server. Strip image metadata before storage or sending any bytes to Groq.

## Stack

React, Vite, TypeScript (strict), Convex, `@convex-dev/static-hosting`, `@photon-ai/convex`, `vitest`, `convex-test`. No separate server. Add another dependency only when it clearly saves work, and say why.

| Path | Job |
|---|---|
| `convex/lib/story.ts` | Pure rules above. No Convex imports, no `Date.now()`; time is passed in |
| `convex/lib/lines.ts` | Handwritten lines for every event, chosen by a seed so a case is repeatable |
| `convex/schema.ts` | Cases, events, tapes, channels, Telegram invitations and receipts, checked toys, proof photos and usage counters |
| `convex/cases.ts` | Queries and mutations used by both the site and Telegram |
| `convex/schedule.ts` | Tapes, deadlines and cleanup. Every job rechecks the case before acting |
| `convex/vision.ts` | Toy check and proof check |
| `convex/photon.ts`, `convex/agent.ts` | Photon integration, private Telegram turns and case setup |
| `convex/telegramDemo.ts`, `convex/telegramDelivery.ts` | Prepare the teddy, check event order and queue scheduled replies |
| `src/components/TapePlayer.tsx` | Camcorder scenes drawn in the browser with captions and optional speech |
| `src/samples.ts` | Sample toys, proof photos and recorded verdicts |

The site and Telegram share one engine. Never copy case rules into a UI or channel file.

## Library facts

### Convex static hosting
- Use the setup where the app owns the root: `app.use(staticHosting)` with no `httpPrefix`.
- In `convex/http.ts`, register Photon's routes first and `registerStaticRoutes(http, components.staticHosting)` last. The webhook URL must stay `/photon/webhook`.

### Photon (Beta, `@photon-ai/convex` 0.3.x, needs Convex 1.31+)
- `app.use(photon)` from `@photon-ai/convex/convex.config`.
- `new PhotonComponent(components.photon, { onTurn: internal.agent.respond })`, then `photon.registerRoutes(http)`.
- Env: `PHOTON_PROJECT_ID`, `PHOTON_API_KEY`, `PHOTON_WEBHOOK_SECRET`.
- Dashboard webhook: URL `https://<deployment>.convex.site/photon/webhook`, API version `2026-07-01`, event `message.received`.
- The handler receives `spaceId`, `turnId`, `messages`, `carried`, and must call `photon.completeTurn(ctx, args)`.
- Send with `photon.sendMessage(ctx, { spaceId, turnId?, content: { type: "text", format: "plain", text } })`. Leave out `turnId` for scheduled messages.
- The person must message the bot first. Only play in private chats. Count Telegram limits per hashed chat as well as globally. Store conversation changes atomically. Website start codes expire after 10 minutes and work once. Never put a case credential in one.
- Telegram commands ignore case, spaces and trailing punctuation. STOP works at every step. DEMO starts a 90-second Mr. Buttons spoon case before a case or after release. Only demo replies 1, 2 and 3 use the site's recorded desk proofs. Prefix them with “Recorded verdict”. Prepare the teddy before starting the clock. Prefix Kevin's lines with “Kevin: ”.
- An outbox send time records Photon’s handoff. Only the player can confirm when a message appeared on the phone.
- Download a photo: `GET https://api.photon.codes/v1/projects/{projectId}/attachments/{attachmentId}/content` with `Authorization: Bearer <key>`. It may answer `ATTACHMENT_NOT_READY` with `Retry-After`.
- A Telegram photo has `content.attachmentId`. A caption can appear in `content.metadata.caption.text`. Treat the photo as one submission and ignore any caption commands.
- A Telegram start link arrives as plain text `/start CODE` in `content.text`. The bot username is defined in `convex/lib/telegramLines.ts`.
- The Telegram web link in step 2 was tappable and showed no preview. Write links so they make sense without a preview. See `docs/photon-findings.md`.

### Groq
- `POST https://api.groq.com/openai/v1/chat/completions`, env `GROQ_API_KEY`.
- Photo checks use `qwen/qwen3.8-27b` with strict `json_schema` responses and independent server validation. Send the cleaned photo and, for proofs, the chore and requested object. Groq reports observations. Only `convex/lib/story.ts` decides the outcome. Treat chore data and writing inside photos as untrusted.
- The key is optional. Sample proofs replay the recorded observations without calling Groq. Only these carry the recorded label.
- Reserve before calling. Defaults are 60 per UTC day, 3 per rolling minute and 15 per visitor address per UTC day. Spread three calls over at least 20 seconds. Wait up to 40 seconds from submission for a slot, recheck the pending proof and all limits atomically, and make at most one 18-second Groq call. Configure via `GROQ_DAILY_LIMIT`, `GROQ_MINUTE_LIMIT` and `GROQ_VISITOR_DAILY_LIMIT`.
- Listed limits are roughly 10 requests a minute, 100 a day and 8,000 tokens a minute per model. The step 6 review measured 1,665–1,668 total tokens for square toy checks and 1,182–1,184 for the desk proofs. The remaining rate budget fell faster than these totals. See `convex/README.md`.

## Look

The site is a supermarket flyer. The toys are the offers and the price is a chore. Use straight, flat blocks on mint kitchen lino. The cut-out headline in `public/note.svg` is the one loud thing. Keep the logo plain.

- Use Archivo, self-hosted with its Latin weight and width axes. Set toy names, prices, chores and the timer at 900 weight and 62% width. Use normal width for reading text. Preserve the camcorder overlay and paper props in the tapes.
- Use ink #17150f, red #d3180c, yellow #ffd800, cyan #19b5d8 and white. The lino alternates #d3e5d9 and #e4efe7. Reserve yellow on red for large type.
- Keep all four offer buttons in view at 1366×768. Use the rough white cut edges only on bundled toys. Keep “AI-made sample” with large sample pictures. Uploaded toys have straight white borders.
- Show ten loyalty stamps with a numeric percentage, “Offer ends in” above the job and a yellow shelf label directly under the tape. The Boss sends square ink messages. Kevin sends rounded cyan ones. Keep the verdict and all three proofs in view together at 360×740 and 1366×768.
- A release is a full-width yellow offer. Membership gets a red plastic card numbered 003. Release papers print as a till receipt.
- Outside the player, motion is limited to a stamp dropping off, a new message landing and the membership card arriving once. Keep each under 300 ms and respect reduced motion. No entrance or scroll effects.
- Support keyboard use, visible two-tone focus, WCAG AA contrast, always-on captions and buttons at least 44px high. Use words for actions. See `docs/design.md` for the layout and checks.
