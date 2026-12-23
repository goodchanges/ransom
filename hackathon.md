# Hackathon log

- **Project:** Ransom
- **Event:** Build Break
- **What it does:** A chore game where a toy joins a gang if time runs out and can still be won back with proof.
- **Live app:** not deployed
- **Repo:** none
- **Frontend:** not deployed
- **Convex deployment:** unknown
- **Components:** none
- **Partner stack:** convex
- **Convex features:** React client and provider
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-23T15:01:35Z
- **Last updated:** 2026-12-23T15:19:57Z

## Partner evidence

- **Convex:** The React entry point sets up the Convex client and provider when a development URL is configured (`src/main.tsx`).

## Log

### 2026-12-23 - 1d6f849

Implemented tape timing, loyalty, proof decisions, joining the gang and winning a toy back in `convex/lib/story.ts`.
An on-time photo keeps its place if the check finishes late. Two rejected proofs unlock an honour release. Safety refusals and service errors do not count.
Wrote six seeded variants for each of 21 events in `convex/lib/lines.ts`.
All 58 tests passed. The Vite placeholder rendered in Chrome and the Convex development check passed.
Case storage, photo checks and scheduled jobs are still to come.

### 2026-12-23 - 292434b

The case rules now expire stalled photo checks after 60 seconds without using a try. Kevin gets one aside and one warning (`convex/lib/story.ts`).
Reworked the Boss's chore wording, varied repeat messages and expanded all six tape stories (`convex/lib/lines.ts`).
Converted six AI-generated samples to 1280 × 720 JPEGs under 300 KB each, keeping the watermarks visible (`public/samples/`).
All 94 tests passed. A separate check exercised 200,000 timed events across 40,000 case durations in the pure engine.
