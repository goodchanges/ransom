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
- `tapeScene(seed, tape)` in `lib/lines.ts` returns an ordered array of
  `{ speaker, text }` lines. Keep the same case seed for all three tapes.
  The sets are teddy (0, `SAMPLE_TAPE_SEED`), robot (1) and soldier (2).
  Use `sceneText(scene)` to include speaker names in plain text.
- For all other events, pass the event, case details and case seed to
  `lineFor`. Dialogue rotates with the case's `tries` or the zero-based
  occurrence supplied as a fourth argument for repeated refusals and failures.

## Stored cases

`cases.create` is an anonymous Convex mutation. Use a unique pair of returned
credentials for each case. Only the creator gets the owner credential, and
only its hash is stored. Never include it in a read-only link or a log.

```ts
const { viewToken, ownerToken } = await client.mutation(api.cases.create, {
  toy: { sample: "toy-2" },
  toyName: "Mr. Buttons",
  chore: "Clean my desk",
  demo: true,
});
```

Sample IDs are `toy-1`, `toy-2` and `toy-3`. Alternatively pass
`toy: { jpeg, mouth: { x, y, width } }` with JPEG bytes as an ArrayBuffer.
The server checks JPEG structure, size (1 MiB maximum), dimensions (up to
1280 on each side) and fractional lip endpoints before storing a new file
in the creation transaction. It accepts no existing file IDs or arbitrary
URLs. Only samples have a preset frame width. Image content screening is
still pending step 6. Use toy fixtures for development.

Set `demo: true` for 90 seconds. For a real case use `demo: false` and
`durationMs` from 900000 to 604800000 inclusive. Names are limited to 48
characters and chores to 160. The board is off by default. Pass
`onBoard: true` to opt in. Creation, uploads and proof submissions allow
10, 4 and 12 requests respectively per UTC minute per caller address.
Missing addresses share one allowance. Temporary counters use a digest
of the address and expire at the minute boundary.

| Public function | Access and result |
|---|---|
| `cases.create` | Validated inputs and request limits. Returns the credentials once. |
| `cases.get` | `viewToken`. Story and playback fields only. Derive loyalty from the two timestamps with `loyaltyAt`. |
| `cases.events` | `viewToken`. Latest 100 events in chronological order. Tapes have a `scene`. Other events have `speaker` and `text`. Pass the oldest sequence as `before` to read an earlier page. |
| `cases.board` | Public. Up to 50 opted-in toys with name, status and timestamps only. |
| `cases.setBoard` | Both credentials and `onBoard`. |
| `cases.submitProof` | Both credentials and one bundled `sample`. One pending check at a time. |
| `cases.ignoreThem` | Both credentials and `seenTape` (1–3). Only advances a held demo with that latest tape and no active proof check. Replaces future timers while retaining cleanup at creation plus 24 hours. |
| `cases.honour` | Both credentials. The story engine decides eligibility. |
| `cases.sharePapers` | Both credentials on a freed case. Issues a separate share credential on first use. |
| `cases.papers` | `shareToken` only. Returns the toy name and release outcome. |
| `cases.end` | Both credentials. Revokes access, cancels jobs and removes associated records and files. Long histories are deleted in batches. |

The three sample proof IDs are `proof-messy`, `proof-no-spoon` and
`proof-clean`. Their results in `src/samples.ts` are placeholders for a
sample toy and a clean-desk chore. No model ran. Only internal functions
can start a stored proof check or supply a verdict. Refused proof files
are removed immediately. Other proofs and demo cases expire after 24 hours.

Before a limited call, an internal caller reserves one slot with
`internal.usage.reserveDaily` using a stable `service` name and `limit`.
Proceed only on `true`. The check and increment are atomic and reset at
midnight UTC.

The separate [Telegram experiment](../docs/photon-findings.md) still
runs independently. No case job sends a Telegram message.

## Sample images

The six JPEGs in `public/samples/` are AI-generated toys and desk scenes.
Each is 1280 × 720 with the original watermark visible. The source PNGs are
kept locally in the ignored `sample-originals/` directory outside `public/`.
