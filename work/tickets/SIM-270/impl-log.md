## Attempt 1 — 2026-12-23

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261223170000_pet_battles_indexes.sql` (new) | AC 4 and the cheap count of the limit |
| `db/migrations/README.md` | Repo convention: one entry per migration |
| `scripts/schema-check.mjs` | The check compares the exact list of names |
| `src/lib/pet-battle/gates.ts` | `OPEN_LIMIT`, `openWaitS` (pure rule) |
| `src/server/pet-battle/challenge.ts` | `RECENT_OPENS_SQL`, the check (last before the insert), 429 refusal type |
| `src/server/pet-battle/read.ts` | History query moved unchanged into `ROOM_RECENT_SQL`, so EXPLAIN tests the real SQL |
| `src/server/pet-battle/respond.ts` | `Retry-After` |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | `too_many_challenges` and its generic message |
| `src/ui/copy/pet-battle.ts` | Refusal message with the wait |
| `src/ui/pet-battle/battle-api.ts` | Reads `Retry-After` |
| `src/app/dev/pet-battle/PetBattleDemo.tsx`, `page.tsx` | Demo state `limited` for the screenshot |
| `docs/spec-v1.md` | GAM-09: *Opening limit* (D244) and *Refusals* |
| `src/test/db/pet-battle.ts` | `ageOpens`, `addOpens` |
| `work/tickets/SIM-270/screenshots/` | `limited-desktop.png`, `limited-390.png` (UI PR rule) |

`battle-flow.ts` (BUG-047) and `work/decisions.md` are not touched.

### Tests added / changed
- `gates.test.ts › openWaitS` (T1, 4 cases)
- `routes.test.ts › a limited opening is 429 with Retry-After` (T2)
- `schema-check.mjs`: the two index names (T3)
- `challenge.db.test.ts › open limit (db)`: five tests (T4 to T8)
- `indexes.db.test.ts › EXPLAIN (db)` (new, T9, with the drop-index control)
- `battle-api.test.ts › reads Retry-After` (T10)
- `pet-battle.test.ts › the opening limit says how long` (T11)
- Existing tests that now reopen within 3 s: `challenge.db.test.ts` calls `ageOpens` in the same places as the plan's
  table, and `finishedMatch` stores `opened_at` one minute before `startedAt`; `history.db.test.ts` ages each turn of
  the paging loop.

### Fails without the change (each file restored afterwards, `git diff` hash unchanged)
| Removed | Result |
|---|---|
| `if (limited) return limited;` in `challenge.ts` | all 5 `open limit (db)` tests fail |
| `Retry-After` line in `respond.ts` | T2 fails (1 of 8) |
| header read in `battle-api.ts` | T10 fails (1 of 7) |
| the migration file | T9 fails: `indexes: [], sorted: true` |

Before the existing tests were adjusted, 5 of them failed with 429, as the plan predicted.

### Checks (actual output summary)
- format:check: exit 0, "All matched files use the correct format."
- typecheck + check:layers + build: exit 0.
- test: first run, in parallel with five other jobs on 4 cores: 1 failed, `routes-guarded.test.ts` "Test timed out in
  5000ms" (11677 passed). Alone: exit 0, 1076 files passed, 1 skipped; 11678 tests passed, 7 skipped.
- test:db: run twice, both exit 0, 105 files, 1820 tests passed.
- EXPLAIN test (T9): also 6 runs alone, all passed.
- migrate + schema:check: exit 0, "schema check ok". migrate:smoke: exit 0, "migrate smoke ok".
- Upgrade on data: a throwaway database migrated up to `20261223160000`, one `pet_battles` row in each of the five
  statuses, then the new migration (18 ms). Counts and an md5 of all rows are the same before and after; both
  indexes exist. The database was dropped.
- Migration order: nothing in `db/migrations`, here or on `origin/main` (fetched), sorts after the new file.
  `origin/main` has D244 as its last decision row.
- Screenshots: `/dev/pet-battle?state=limited` at 1280x800 and 390x844, scale 2, viewed; the message wraps cleanly and
  the Challenge button stays enabled.

### Not tested
- A real 429 in a browser against a real server and database (the screenshot uses the demo's stub).
- The migration on a large `pet_battles` table, or its 5 s lock timeout.
- The previous image running against the migrated database.
- Two parallel openings by one member against the limit (the plan leaves this out; the second is `already_in_battle`).
- Open PR branches were not checked for a later migration version.

### Out-of-plan files
None. (`gates.test.ts`, `indexes.db.test.ts` and the screenshots are the plan's tests and PR screenshot.)

### Follow-ups (noticed, not done)
- `readMyBattle` (`read.ts`) reads a member's whole match history (already in the plan).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: 22 files changed, 427 insertions(+), 23 deletions(-) (without `work/`)
