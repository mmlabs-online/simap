# Implementation log — SIM-293

## Attempt 1 — 2026-12-29

Plan approved by Ming with all five defaults (D261; the number D260 in the branch's `work/decisions.md` belongs to the
xì dách decision, main is already corrected).

The plan's order of locks, reads and writes is built as written; nothing in it proved wrong. One addition:
`checkKioskReach` (step 7) needs a clock for the work date before the machine lock exists, so it gets its own `dbNow`,
as xì dách does. The week, ladder, busy checks and stored times all use the `now` read after both locks (step 9).

### Files touched
| File | Required because |
|---|---|
| `src/lib/tug/play.ts`, `play.test.ts` | times, too-early rule, response types |
| `src/lib/validate/tug.ts`, `tug.test.ts` | input boundary |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | 8 new codes; `event_running` and `already_playing` made neutral |
| `src/lib/realtime/signal.ts`, `signal.test.ts`, `src/lib/validate/room-signal.test.ts` | `tug` signal kind |
| `src/server/tug/store.ts`, `plays.ts`, `read.ts`, `in-flight.ts` | service |
| `src/app/api/tug/{route.ts,me/route.ts,plays/route.ts,plays/[id]/result/route.ts}` | API |
| `src/app/api/tug/routes.test.ts`, `src/server/tug/{plays.test.ts,plays.db.test.ts,read.db.test.ts}`, `src/test/db/tug.ts` | tests and fixtures |
| `docs/spec-v1.md` | decision 3: `tug_rules_changed` in the GAM-20 409 list |
| `work/tickets/SIM-293/ticket.md` | approval number D260 -> D261 (coordinator's correction) |
| `src/ui/copy/no-literals.test.ts` | see Out-of-plan files |

No migration; `db/**` is unchanged.

### Tests added / changed
- `play.test.ts`, `validate/tug.test.ts`, `signal.test.ts` and `room-signal.test.ts` (tug), `routes.test.ts`,
  `plays.test.ts` (rerun on the three unique keys), `plays.db.test.ts` (29 tests), `read.db.test.ts`.
- `moneyOk` (each play one fee row, each paid play one reward row, no other tug row) ends the money tests.

### Checks (actual output summary)
- typecheck: exit 0 ("Types generated successfully", tsc silent)
- check:layers: exit 0, "check-layers: 2861 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- test: exit 0, "Test Files 1114 passed | 1 skipped (1115)", "Tests 12118 passed | 7 skipped (12125)"
- build: exit 0, "Compiled successfully"; `/api/tug`, `/api/tug/me`, `/api/tug/plays`, `/api/tug/plays/[id]/result` listed
- test:db: exit 0, "Test Files 116 passed (116)", "Tests 2050 passed (2050)"

`test:db` was run as `node scripts/test-db.mjs` with `DATABASE_URL` set (the local 5433 cluster): the same script as
`pnpm test:db`, without `--env-file-if-exists=.env.local`, so no env file was read.

### Tests shown to fail
Each line of `plays.ts` was broken once, `plays.db.test.ts` run, and the file restored (all 29 pass afterwards, in
the full run above).

| Broken | Result | Failing tests |
|---|---|---|
| no machine lock | 2 failed / 27 passed | two members on one machine; busy is read after the lock (both "no lock wait") |
| busy read in the same statement as the lock | 2 / 27 | the same two, on the outcome: a second play instead of `machine_busy` |
| `reward_paid` without the earlier-paid condition | 1 / 28 | second win of the week pays nothing |
| reward row written without checking `reward_paid` | 1 / 28 | second win of the week pays nothing |
| member row not locked | 6 / 23 | one member on two machines; start against a gift; start against an event hold; same result twice; result with a new start; two starts with one request id (all "no lock wait") |
| no too-early check | 1 / 28 | refused input |
| no balance check | 5 / 24 | exactly 50 / 49; gift; event hold; every refusal; refusal order |
| no result deadline | 1 / 28 | after the deadline |

### Out-of-plan files
`src/ui/copy/no-literals.test.ts` — it lists every allowed string containing "Xì dách" and fails when one is gone;
the two strings the plan makes neutral are removed from that list.

### Follow-ups (noticed, not done)
- Seeded plays that win need to be at least as old as their match. In the first seconds after Monday 00:00 UTC+7 the
  fixture's "this week" start is younger than that, so those DB tests can fail if run exactly then (the plan's fixture
  rule).
- Production code is about 900 lines, above the plan's estimate of 600.

### Scope self-check
- Could the diff be smaller? No: every file is in the plan's list except the one above; routes build their own
  `no-store` answers instead of adding a `respond.ts`.
- Diff size: see `git diff --stat` of the commit (production about +950, tests about +1500, docs +1 / -1).

## Attempt 1b — 2026-12-29

Three small fixes from the review of attempt 1 (PASS). No product logic changed.

### Files touched
| File | Required because |
|---|---|
| `src/test/db/tug.ts`, `src/server/tug/plays.db.test.ts`, `src/server/tug/read.db.test.ts` | review issue 1: `awayFromMonday` waits in `beforeAll` until the week is 20 s old; no wait at any other time (`hookTimeout` is 60 s). This closes the first follow-up of attempt 1 |
| `src/ui/copy/api.ts` | `event_running`: "This game is paused while the event ranking is on."; `opponent_locked`: "Beat the previous opponent this week first." |

No test pinned either text.

### Simulated first seconds of the week
The fixture's `WEEK_START` was replaced for the run by the moment the fixture loads (test code only, then restored).

| Run | `plays.db.test.ts` | `read.db.test.ts` |
|---|---|---|
| without the wait | 8 failed / 21 passed | 1 failed / 4 passed |
| with the wait | 29 passed (21.65 s) | 5 passed (20.72 s) |

### Checks (actual output summary)
- typecheck: exit 0
- check:layers: exit 0, "check-layers: 2861 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- `node scripts/test-db.mjs src/server/tug src/server/xidach`: exit 0, "Test Files 10 passed (10)", "Tests 203 passed (203)"
- test: exit 0, "Tests 12118 passed | 7 skipped (12125)"

### Out-of-plan files
None.

### Scope self-check
- Could the diff be smaller? No.

