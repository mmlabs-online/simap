# BUG-041: Find a colleague shows only an error when one room or lobby read fails

| Field | Value |
|---|---|
| Type | bug |
| State | MERGED |
| Severity | S3 |
| Priority | P2 |
| Size | XS |
| Areas | ui |
| Gate | none |
| Found in | main after SIM-229.1 (#526); SIM-229.1 review nit |
| Introduced in | SIM-229.1 (#526) for the lobby reads (the seat-room reads behaved the same before) |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/640 |

## Report
SIM-229.1 review (2026-12-17): find a colleague reads the presence of each open lobby; one failed read turns the whole search into an error and hides the seat rows that were found.

## Environment
- main (local dev / tests); not a production report.

## Steps to reproduce
1. Search a name in find a colleague while one lobby's presence read fails (e.g. 500 or network error).

## Expected
- Rows from the reads that succeeded are shown; the failure is reported without hiding them.

## Actual
- The status becomes "error" and no rows are shown.

## Root cause
**confirmed** by reading `src/ui/checkin/useFindColleague.ts:43-52`: any failed seat-room or lobby read calls `done("error")`.

## Scope
- Fix the cause above; nothing else.

## Acceptance criteria
- [x] A failed lobby or room read keeps the rows from the other reads and shows a short notice that some rooms could not be checked.
- [x] When every read fails the current error stays.
- [x] No lobby read is sent when no member matches the name (review nit 1).

## Technical notes
- Files: `src/ui/checkin/useFindColleague.ts`, `src/lib/find-colleague.ts`, `src/ui/checkin/FindColleague.tsx`, `src/ui/copy/find-colleague.ts`

## Test plan
- Regression test first (fails before the fix), at the level `loop.config.md` names for bugs.

## Notes / answers from Ming
- 2026-12-17 — Ming: "Create follow-up tickets" (lobby epic follow-ups).
- Plan approved (2026-12-29, batch 2026-12-29-4). Merge approved (2026-12-29, batch 2026-12-29-4). Ming: "Duyệt hết, cho merge". Question 1: default ("Check-in unknown" and the notice).

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3, tokens as reported: planner×1 sonnet 68k, implementer×1 83k, reviewer×1 (see the batch file)
- Done: partial results with a notice; review PASS on attempt 1.
- In progress / next: merge under the batch rule once CI is green.
- Gotchas: three follow-ups on existing behaviour are listed in the PR.
