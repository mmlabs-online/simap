## Attempt 1 — 2026-12-29
Verdict: PASS

Reviewed at `4c970f88` against `origin/main` `bb8aef5d` (nothing newer on `main`). Database: PostgreSQL 16.16, UTF8, own
scratch databases. Production and CI use 17; CI runs `pnpm test:db` there.

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0, all files formatted
- typecheck / layers: `pnpm typecheck` exit 0; `pnpm check:layers` exit 0, 2773 files, no violations
- test: `pnpm test` — exit 0; 1088 files passed, 1 skipped; 11944 tests passed, 7 skipped
- build: `pnpm build` — exit 0, compiled successfully
- db integration: `pnpm test:db` — exit 0; 108 files, 1870 tests passed (same as impl-log)
- `pnpm migrate` + `pnpm schema:check` — exit 0; 785 pass, 0 FAIL (same as impl-log)
- `pnpm migrate:smoke` — exit 0, `migrate smoke ok`

### Acceptance criteria
- [x] Second paid win and second running play refused — evidence: `src/server/tug/schema.db.test.ts` › "one paid win per member, opponent and week", "one running play per member", "parallel starts of one member"; `schema:check` section 53
- [x] `tug_play` negative, `tug_reward` positive, neither reversible — evidence: `points.db.test.ts` › "tug sources (db)"; `reversals.db.test.ts` › "tug rows -> 422 not_reversible"; `sources.test.ts` › SIM-290; section 53
- [x] Not earned, not in Top Hoa Hậu; fee in Kẻ hủy diệt cookie, reward not subtracted — evidence: `ranking.db.test.ts` › "tug-of-war rows on the boards" (richest 110, spenders 50, earners empty; both event boards); `points.db.test.ts` › "spend changes, earned does not"
- [x] SIM-280 sources and item still work — evidence:
  - Section 52 passes and is unedited, as are the SIM-280 DB tests.
  - Own diff of the replaced bodies against `20261229100000_xidach.sql`: only the new seed and backfill row, the two sources in the source check, `tug_play` in both sign lists, both in the refused reversal list, and comments.
  - Own upgrade run from `20261229100000` with a live round, a hand and both xì dách ledger rows: rounds, hands, ledger and the 102 items unchanged; further hold and return rows accepted; reversing each gives 23514 `points_ledger_reversal_rule`; 103 items with one `table.xidach` and one `machine.tug`.
- [x] `machine.tug` 2 × 1, blocking, "games", in every org, never placed by the AI — evidence: `map-items.db.test.ts` › both SIM-290 tests; `sql-sync`, `library`, `item-spec`, `walk-path`, `palette`, `brief` and `compile` tests
- [x] Previous image works on the new schema — evidence:
  - The migration is expand-only (read in full).
  - Own run of the `bb8aef5d` code's DB tests with the new migration: 1847 passed, 6 failed. They are the six map item count tests listed in impl-log.
  - The v0.7.6 run (migrate, server `/api/readyz` 200, DB tests) is taken from impl-log; not repeated here.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: one new forward-only file, newest version, no applied migration edited. R6: `org_id` leads every key, index and foreign key. R4: all changed files are in the plan; the other `work/` files are the orchestrator's. The guard-test deviation (`org_id` changed together with the member) is justified.

Sprite atlas: `machine.tug` is the only added frame, none removed; the other 887 frames have identical pixels and metadata apart from position. The snapshot diffs remove no lines.

### Blockers from review agents
None recorded by this reviewer; see `security-review.md`.

### Nits (do not block)
- 💭 `tug_plays_guard()` covers insert and update, not delete, as for `xidach_rounds`. Deleting a paid play would let that week's win be paid again. No code deletes plays; SIM-293 should not add any.

### Follow-ups (out of scope)
- `pnpm test:db` and `schema:check` need a UTF8 database and do not say so when it is not (from impl-log).
- SIM-293: carry over the machine lock contract from the migration header, and test parallel starts on one machine.

### Ming verification after merge
- Before the production deploy: take the pre-release backup and run the name-clash query from the migration header (expected: no org listed). Deploy at a quiet time.
- Confirm the release order (D258): SIM-290 and SIM-293 are live one release before SIM-296.
