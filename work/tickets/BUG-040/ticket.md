# BUG-040: /dev/roommap returns 500: RoomMap needs an ApiFetchProvider

| Field | Value |
|---|---|
| Type | bug |
| State | IN_PROGRESS |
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
| Claimed by | claude@2026-12-29T15:10:35Z |
| PR | — |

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
- [ ] `/dev/roommap` renders in dev (wrapped in a stub `ApiFetchProvider`, as the lobby demo).
- [ ] The page stays dev-only (NODE_ENV guard, demo marker); its guard tests pass.

## Technical notes
- Files: `src/app/dev/roommap/RoomMapDemo.tsx`, `src/app/dev/roommap-lobby/LobbyDemo.tsx` (pattern)

## Test plan
- Regression test first (fails before the fix), at the level `loop.config.md` names for bugs.

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).
- Plan approved (2026-12-29, batch 2026-12-29-4). Merge approved (2026-12-29, batch 2026-12-29-4). Ming: "Duyệt hết, cho merge".

## Handoff
