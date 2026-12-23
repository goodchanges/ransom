# Ransom development

Run `npm ci` from the project root. On a new checkout, use `npx convex dev`
to select the development project and generate local types. Keep that process
running for backend changes. In another PowerShell window, run `npm run dev`
for Vite. The placeholder also renders without a configured Convex URL.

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
- Pass each event, the case details and the same integer case seed to
  `lineFor` in `lib/lines.ts`. Tapes follow the seed alone. Other dialogue
  rotates with the case's `tries` or an explicit fourth argument, the zero-based
  occurrence of the event. Use that argument for repeated refusals and failures.
  `SAMPLE_TAPE_SEED` selects the family, food and bedtime tapes.

The case rules still run in memory. The separate [Telegram experiment](../docs/photon-findings.md)
uses scheduled replies and temporary file storage without starting a case.
Its bot username is configured once in `photon.ts`.

## Sample images

The six JPEGs in `public/samples/` are AI-generated toys and desk scenes.
Each is 1280 × 720 with the original watermark visible. The source PNGs are
kept locally in the ignored `sample-originals/` directory outside `public/`.
