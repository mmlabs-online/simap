## Attempt 1 — 2026-12-29

SIM-304 changed none of the plan's files; the plan's line references still held.

### Files touched
| File | Required because |
|---|---|
| `src/lib/find-colleague.ts` | `readsOutcome`; `seatRows` takes the failed reads; `checkedIn` can be `null` |
| `src/ui/checkin/useFindColleague.ts` | The fix: keep successful reads, return `incomplete`, no reads when no member matches |
| `src/ui/checkin/FindColleague.tsx` | Notice, "Check-in unknown" badge, no empty line when incomplete, status live region |
| `src/ui/copy/find-colleague.ts` | `partial`, `checkInUnknown` |
| `src/ui/checkin/useFindColleague.test.ts` (new) | Regression and hook tests |
| `src/lib/find-colleague.test.ts` | Pure rule tests |
| `src/ui/checkin/FindColleague.test.tsx` | View tests |
| `work/tickets/BUG-041/screenshots/partial-results-390.png` | UI PR rule |

### Regression test before the fix
`src/ui/checkin/useFindColleague.test.ts` was run against the unfixed code: 9 of 9 failed. T1
("one failed lobby read keeps the seat rows and marks the result incomplete") failed with
`AssertionError: expected 'error' to be 'ready'`. Some of the other failures were only the missing `incomplete`
field; T2 and T3 failed with the same message as T1, and T5 because the lobby read was sent with no matching member.

### Tests added / changed
- `useFindColleague.test.ts`: T1-T6 (T4 also for `forbidden` and `unauthenticated` on a seat search and a lobby
  read), and `incomplete` is false while loading and after the box is cleared
- `find-colleague.test.ts`: L1-L5
- `FindColleague.test.tsx`: V1, V2

### Checks (actual output summary, on the final code)
- format:check: exit 0, all matched files use the correct format
- typecheck: exit 0
- check:layers: exit 0, 3046 files, no violations
- build: exit 0
- check:dev-bundle: exit 0, no dev-token strings in `.next/static`
- test (run alone): 1200 files passed, 1 skipped; 13326 tests passed, 7 skipped
- test:db: not run (not needed, no server or schema change)

### Browser check
Temporary page `/dev/bug041` with faked reads under `next dev`, Playwright Chromium, `deviceScaleFactor` 2, at 390 px
and 1280 px, same result at both widths; no page errors and no horizontal overflow.

| Case | List | `role="status"` |
|---|---|---|
| Lobby read fails | notice, 2 rows, one "Checked in today", one "Check-in unknown" | the notice |
| One seat search fails | notice, the other member's row | the notice |
| Only presence reads fail | notice, 2 rows, both "Check-in unknown" | the notice |
| All reads fail | "Could not search. Try again." | empty |
| Auth refusal (`forbidden`) on the lobby read | "Could not search. Try again." | empty |
| Newer search overtakes a slow failing one | the newer result only, no notice | empty |

The page was removed before the commit and the dev server was stopped. Screenshot
`screenshots/partial-results-390.png` (lobby case) was looked at; the round "N" at the bottom is the Next.js dev
indicator.

### Not verified
- Nothing against the real API, database or sign-in; all reads were faked.
- Not run inside the check-in page, only the search box on its own.
- No real screen reader; only the live region's text was read.
- Picking a result by keyboard or pointer while the notice shows was not exercised in the browser.
- Dark theme not looked at.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- The "Could not search" error line is not announced to screen readers.
- Two matched members whose names overlap (for example "An" and "An Binh") can get the same seat hit twice:
  hits from the per-member searches are not de-duplicated.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: source +107 / -21; tests +100 in two existing files and one new hook test file.
