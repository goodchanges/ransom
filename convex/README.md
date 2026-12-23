# Ransom development

Run `npm ci` from the project root. On a new checkout, use `npx convex dev`
to select the development project and generate local types. Keep that process
running for backend changes. In another PowerShell window, run `npm run dev`
for Vite. The placeholder also renders without a configured Convex URL.

Use `npm run typecheck`, `npm test` and `npm run build` from the root.

## Pure case rules

- `lib/story.ts` takes millisecond timestamps and a draw in [0, 1). Start with
  `createCase`. Pass its state to `applyAction` and use the returned state and
  ordered events. The caller chooses when to request warnings.
- Use a unique ID for each photo. Submit once per ID and pass the same ID to
  the judgment. Only one check runs at a time. While it runs, a second photo
  or an honour release cannot replace it.
- A photo sent strictly before the deadline can earn an on-time release even
  if the result comes later. A photo sent at the deadline counts as late.
- Pass each event, the case details and the same integer case seed to
  `lineFor` in `lib/lines.ts` to keep the three tapes in sequence.

The rules run in memory. No case storage, scheduled jobs or photo checks are
wired up yet. The tests in `tests/` supply the inputs directly.
