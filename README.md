# Ransom

**[Play in your browser](https://mild-civet-131.convex.site) · [Play on Telegram](https://t.me/vitinisin_bot)**

Two useless kidnappers have your teddy. Their price is one clean desk. They want a spoon in the photo as proof. You have 90 seconds before Mr. Buttons decides he likes it there.

![Ransom home page with Mr. Buttons on tape beside a cut-out ransom note. A teddy, robot and soldier each cost one clean desk.](docs/screenshots/home.jpg)

## Try it in 90 seconds

**On the site**, choose **Take Mr. Buttons**. Turn on sound if you like. Captions are always on.

1. Send `desk.jpg`, then `desk final.jpg`. Read the Boss's objections, then dismiss the verdict with **×**.
2. Let each tape finish. Choose **Skip to tape 2**, **Skip to tape 3**, then **Let them join**. Or just let the clock run out.
3. When you see the membership card, try `desk final FINAL.jpg`. Choose **Share release papers** for a printable receipt. **End case** expires the links.

**On Telegram**, play a separate game in a private chat with the bot.

1. Tap **Start** if prompted and send `DEMO`. Reply `1` or `2` for a recorded verdict.
2. Leave the chat alone. Kevin texts you. Two more tapes arrive around 45 and 77 seconds.
3. Open the link when Mr. Buttons joins at 90 seconds. Return to the chat and send `3` to win him back. Send `STOP` to end the game.

Neither demo needs your photos. The three desk photos replay [recorded observations](src/samples.ts) without calling Groq. Win early and look for **Kevin kept filming** to see the tapes you missed.

<img src="docs/screenshots/membership.png" width="480" alt="Mr. Buttons, gang member 003. Full biscuit privileges. Signed by Kevin. Valid until won back.">

## How the game works

The browser and the bot share one [game engine](convex/lib/story.ts). If you send proof in time, the engine holds your place while the check runs. A check that takes 60 seconds expires without costing a try.

| Part | What to look for |
| --- | --- |
| Convex | [Cases](convex/cases.ts) store changes and expose live queries to the [case screen](src/CasePage.tsx). The [scheduler](convex/schedule.ts) delivers tapes, Kevin's messages, deadlines and cleanup even when the tab is closed. |
| Photon | The [component](convex/convex.config.ts) handles signed Telegram messages at the [webhook](convex/http.ts) before static hosting serves the site. [Photon](convex/photon.ts) passes each turn to the [chat handler](convex/agent.ts). [Delivery](convex/telegramDelivery.ts) sends captions, pictures and read-only tape links through the outbox. |
| Talking toys | The [player](src/components/TapePlayer.tsx) animates the mouth from a still photo, times captions to [handwritten scenes](convex/lib/lines.ts) and uses available browser voices. |
| Real photos | Choose **Use my toy** or send a toy photo in chat. [Photo checks](convex/vision.ts) ask Groq what is visible. The game requires both a finished chore and the requested object. For a real deadline the Boss picks an object at random and asks for a fresh photo. The checker cannot tell when it was taken. |

## Privacy and limits

- The sample toy and desk pictures are **AI-made**. For your own photos, send toys and objects only. No people, pets or private papers. Groq gets the photo and, for proof, the chore and requested object. Telegram photos also pass through Telegram and Photon.
- Ransom deletes photos immediately if a check fails or a photo is refused. It removes unused approved toys after 15 minutes, web proofs within 24 hours, and demo cases and toys after 24 hours. Telegram proof photos stay out of Ransom's file storage. Real cases and toys expire 30 days after the deadline.
- Choose **End case** or send **STOP** to delete your case and its photos early. **Photon's component keeps message records after STOP**, including text, display names and handles when present.
- Anyone with a case link can see the toy and story. Keep it private. The browser stores owner access locally. Clearing site data can leave you without those controls. Release papers use a separate link showing the toy name and result.
- Photo checks can be wrong. Production allows up to 85 checks a day across all players, with up to 15 per visitor address or chat. Service failures and safety refusals use no try. Two rejected proofs unlock release on honour. Browser voices and message delivery times vary. [Live Telegram tests](docs/photon-findings.md) covered recorded wins. Acceptance of a fresh camera proof in Telegram remains unverified.

## Run it locally

Use Node.js with npm. These checks ran on Node.js 25.2.1 and npm 11.6.2. From the project root in PowerShell, install the locked dependencies. The tests and the tape preview work without service credentials.

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

Open the Vite URL with `/lab` appended for the development-only tape player. For the full game, stop Vite and follow the steps below.

1. Run `npx convex dev`. Sign in and select your own cloud development project. The CLI configures `VITE_CONVEX_URL`. The [app configuration](convex/convex.config.ts) requires three Photon settings. If the first sync reports missing values, finish setup below and rerun it.
2. Connect your own Telegram bot to a Photon Beta project. Set `TELEGRAM_BOT_USERNAME` in [telegramLines.ts](convex/lib/telegramLines.ts) to its username without the `@`. Add a Photon webhook for your development deployment at `https://<deployment>.convex.site/photon/webhook`, API version `2026-07-01`, event `message.received` only. Enable just one destination for the bot.
3. In another PowerShell window, run each command from the root and enter the value at the prompt.

   ```powershell
   npx convex env set PHOTON_PROJECT_ID
   npx convex env set PHOTON_API_KEY
   npx convex env set PHOTON_WEBHOOK_SECRET
   ```

4. For real photo checks, optionally run `npx convex env set GROQ_API_KEY`. Keep keys on the server. Leave `npx convex dev` running and restart `npm run dev` in the other window. Open the printed Vite URL.
5. To test Telegram pictures and links on your own deployment, run `npx @convex-dev/static-hosting upload --build` for development after the backend syncs. The bot fetches the bundled teddy from that hosted site.

See the [backend guide](convex/README.md) for limits and the [phone checklist](docs/telegram-test.md) for a walkthrough.

## Credits

AI coding tools helped build and test Ransom. The [build log](hackathon.md) records the work and checks.

The site serves [Archivo](public/archivo-license.txt) locally. The [cut-out headline](public/note.svg) uses outlines from [Alfa Slab One](https://raw.githubusercontent.com/google/fonts/main/ofl/alfaslabone/OFL.txt), [Anton](https://raw.githubusercontent.com/google/fonts/main/ofl/anton/OFL.txt), [Lobster](https://raw.githubusercontent.com/google/fonts/main/ofl/lobster/OFL.txt), [Abril Fatface](https://raw.githubusercontent.com/google/fonts/main/ofl/abrilfatface/OFL.txt), [Bowlby One](https://raw.githubusercontent.com/google/fonts/main/ofl/bowlbyone/OFL.txt), [Chango](https://raw.githubusercontent.com/google/fonts/main/ofl/chango/OFL.txt) and [Playfair Display Black Italic](https://raw.githubusercontent.com/google/fonts/main/ofl/playfairdisplay/OFL.txt). All eight typefaces use the SIL Open Font License 1.1.
