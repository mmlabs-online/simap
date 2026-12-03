## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/server/rooms/rooms.ts` | Appended `for update of q` to the `dropped` query in `deleteRoom` (the fix). |
| `src/server/rooms/rooms.db.test.ts` | Added the race test (`it.each(["cancelled","rejected"])`) in the delete describe. |
| `work/tickets/SIM-124/impl-log.md` | This log. |

### Tests added / changed
- `src/server/rooms/rooms.db.test.ts` › case 4: delete › `delete vs request race: a request %s while forced room delete waits is not notified` (cancelled, rejected). Asserts `waited === true`, `r.ok`, room gone, 0 `seat_request_rejected` rows for member A, exactly 1 for member B.
- Fails without the lock, passes with it: with the `for update of q` line removed, `pnpm test:db` failed exactly these 2 cases (`AssertionError: expected 1 to be +0`, "2 failed | 545 passed"). With the lock restored they pass (547 passed). (`-t` did not narrow the run here, so the whole DB suite ran each time.)

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck + check:layers: exit 0, "check-layers: 1350 files, no violations"
- test: exit 0, Test Files 526 passed | 1 skipped; Tests 5259 passed | 7 skipped
- build: exit 0
- test:db (throwaway Postgres 16 cluster in a `mktemp -d /var/tmp/sim124-XXXX` dir, port 55432, stopped and deleted afterwards): exit 0, Test Files 33 passed; Tests 547 passed

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: rooms.ts +2 / -1 (the query gains one line); rooms.db.test.ts +42 / -0.
