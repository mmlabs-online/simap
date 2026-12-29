# BUG-040: /dev/roommap returns 500: RoomMap needs an ApiFetchProvider

| Field | Value |
|---|---|
| Type | bug |
| State | DONE |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | main (found while building `/dev/roommap-lobby` in SIM-229.3) |
| Introduced in | unknown (when `RoomMap` started using `useWornSheets`) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/639 |

## Report
SIM-229.3 impl-log (2026-12-17): `/dev/roommap` (`RoomMapDemo`) returns 500 on `main`.

## Environment
- main (local dev / tests); not a production report.

## Steps to reproduce
1. `pnpm dev`.
2. Open `/dev/roommap`.

## Expected
- The dev demo renders the room map, as `/dev/roommap-lobby` does.

## Actual
- HTTP 500.

## Root cause
**suspected**: `RoomMap` calls `useWornSheets`, which needs an `ApiFetchProvider`; `src/app/dev/roommap/RoomMapDemo.tsx` renders `RoomMap` without one. `/dev/roommap-lobby` wraps it in a stub provider that answers 404.

## Scope
- Fix the cause above; nothing else.

## Acceptance criteria
- [x] `/dev/roommap` renders in dev (wrapped in a stub `ApiFetchProvider`, as the lobby demo).
- [x] The page stays dev-only (NODE_ENV guard, demo marker); its guard tests pass.

## Technical notes
- Files: `src/app/dev/roommap/RoomMapDemo.tsx`, `src/app/dev/roommap-lobby/LobbyDemo.tsx` (pattern)

## Test plan
- Regression test first (fails before the fix), at the level `loop.config.md` names for bugs.

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).
- Plan approved (2026-12-29, batch 2026-12-29-4). Merge approved (2026-12-29, batch 2026-12-29-4). Ming: "Duyệt hết, cho merge".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3, tokens as reported: planner×1 sonnet 47k, implementer×1 41k, reviewer×1 sonnet (not reported yet when written)
- Done: stub `ApiFetchProvider` on the demo page, regression test; review PASS on attempt 1.
- In progress / next: merge under the batch rule once CI is green.
- Gotchas: none.
