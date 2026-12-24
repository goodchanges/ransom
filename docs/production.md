# Production checks

## The 90-second playthrough

On a cold development load in Chrome, two sample proof buttons were still
blank when they became clickable on both phone and desktop. A 360×740
player also had to scroll past the toy picker to discover Telegram. The
first Telegram pass used a simulated clock and mocked transport, following
the same messages as the player. These are the five changes from that pass.

| What slowed the player down | What changed |
|---|---|
| The Telegram option was below the first phone screen. The pitch sounded like a real cleaning deadline. | Put Telegram in the header and say the demo uses a sample photo. |
| Loading the three original desk images took about 791 kB while the clock ran. | Build 256-pixel previews into the app. Leave the original samples and observations intact. |
| The two tidy pictures looked alike. The verdict started with an inventory. | Label the desk and spoon differences. Give the short verdict first and keep the observation in the case history. |
| “Ignore them” hid the consequence. | Name the next tape on the skip button. After tape 3 the button says “Let them join”. |
| The bot's tape link said only the owner could play, including for the player who opened it. The choices disappeared in a long conversation. | Explain where to reply and link back to the bot without a case credential. Show the numbered choices again at membership. |

Direct DEMO first sends the game's normal privacy and STOP notice. The
90-second clock starts after picture preparation and the introduction
wait. The caption carries the ransom note, link and three choices. Each
ordering wait has a ten-second limit measured from its original start.
A late event cannot replace a newer one. Photon controls delivery once a
message reaches its outbox.

## Local audit

Before launch a local pattern and entropy scan covered tracked files, build
outputs and all 31 existing local commits, including 272 historical blobs.
It found no likely credentials. Only printable strings were checked in
binaries. The ignored local environment file was excluded. This heuristic
cannot rule out all secrets. No unused direct dependencies or production
debug routes were found. The development tape lab is excluded from the
release bundle.

Reviewed all 15 public Convex functions. Anonymous creation, invitations
and photo checks have server-side limits. The upload counter now runs
before JPEG inspection. Updates to existing cases require the owner's
credential. Case links are read-only, papers have a separate capability,
and the opt-in board returns limited fields. The bot return link includes
no chat identifier. New group refusals store only a digest in the app.
Photon retains its own message records. The signed webhook precedes
static hosting.

## Deploy and switch the bot

From the project root in PowerShell, enter each secret in the CLI prompt.
The production signing secret belongs to the production destination.
Do not reuse the development signing secret.

```powershell
npx convex env set --prod PHOTON_PROJECT_ID
npx convex env set --prod PHOTON_API_KEY
npx convex env set --prod PHOTON_WEBHOOK_SECRET
npx convex env set --prod GROQ_API_KEY
npx convex env set --deployment dev GROQ_DAILY_LIMIT 10
npx convex env set --prod GROQ_DAILY_LIMIT 85
```

These separate daily counters leave five requests of the shared 100 unused.
The defaults are three requests per rolling minute and 15 per visitor or
chat per UTC day. To explicitly configure them, enter 3 and 15 respectively.

```powershell
npx convex env set --prod GROQ_MINUTE_LIMIT
npx convex env set --prod GROQ_VISITOR_DAILY_LIMIT
```

1. Use the same Photon project and Telegram bot. In Webhooks add
   `ransom-production`, described as `Ransom production Telegram bot`.
   Set the URL to `https://mild-civet-131.convex.site/photon/webhook`,
   version `2026-07-01`, and select only `message.received`. Create it
   disabled. If that is unavailable, disable development before creating
   the new destination, disable the new one immediately and restore
   development until cutover. Keep the bot quiet during the switch.
2. After configuring the settings and receiving launch approval, use
   `npx @convex-dev/static-hosting deploy`. It builds with the production
   Convex URL, deploys the backend and uploads the website.
3. Verify the site, the production WebSocket, the bundled teddy and a
   401 response to an unsigned POST. End any development cases that
   could still send scheduled reminders before switching the bot.
4. Disable the development destination first. Enable production only
   after development is disabled. Send one STATUS and expect one
   response. Confirm the bot's case links open the production site.
5. To roll back delivery, disable production first, then re-enable
   development. The deployments have separate case histories. A switch
   does not migrate cases or cancel jobs already scheduled.

See [Photon destinations](https://photon.codes/docs/beta/cli/projects/webhooks)
and the [Photon Convex integration](https://photon.codes/docs/beta/integrations/convex).
