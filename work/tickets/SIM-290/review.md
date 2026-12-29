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

## Attempt 1b — 2026-12-29
Verdict: PASS

Scope: commit `7b9c2e1e` only (`tug_plays` refuses delete and truncate; finding 1 of `security-review.md` and the nit of
attempt 1). Database: PostgreSQL 16.16, UTF8, own scratch databases; production and CI use 17.

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0
- typecheck / layers: `pnpm typecheck` exit 0; `pnpm check:layers` exit 0, no violations
- test: `pnpm test` — exit 0; 11944 passed, 7 skipped
- build: `pnpm build` — exit 0, compiled successfully
- `pnpm migrate` + `pnpm schema:check` — exit 0; 785 pass, 0 FAIL
- db integration: `pnpm test:db` — exit 0; 108 files, 1871 passed (one new test)
- `pnpm migrate:smoke` — not re-run; it passed in attempt 1 and in impl-log 1b

### Finding 1 closed (probe on a freshly migrated scratch database)
- [x] Delete refused — evidence: won, lost, unfinished and running plays, and an unfiltered delete, each 55000 `tug_plays_fixed`
- [x] Truncate refused — evidence: `truncate tug_plays`, also with `cascade`: 55000 `tug_plays_fixed`
- [x] `truncate members cascade` refused — evidence: `points_ledger_append_only` refuses it first. With every other no-truncate trigger disabled in a rolled-back transaction, `tug_plays_fixed` refuses it.
- [x] Normal use still works — evidence: start, then won (paid), lost and unfinished updates accepted
- [x] Setup and ended plays still fixed — evidence: probe of `fee`, `seed`, `opponent` and a change after the end, each 55000; `schema.db.test.ts` › "guard" covers every setup column
- [x] The rule it protects holds — evidence: after the refused deletes, a second paid win for the same opponent and week gives 23505 `tug_plays_org_member_week_paid_key`
- [x] Matches the existing guards (`lottery_tickets`, `points_ledger`, `kudos`) — evidence: refuses both operations with 55000, separate `before truncate` statement trigger, org purge note. The delete and truncate branch comes first, so `old` and `new` are not read for TRUNCATE. The row trigger is `after`, not `before`; the refusal still rolls the statement back.

The acceptance criteria of attempt 1 still hold: the seed, backfill and ledger sections are untouched. The upgrade and previous-build runs were not repeated, because the commit only adds refusals on a table the previous image never uses.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: the file is edited before it is applied to any shared database (it is not on `main`). R4: the commit goes beyond the SQL in the approved plan, but it is a security-review fix in planned files.

### Blockers from review agents
None recorded by this reviewer; see `security-review.md`.

### Nits (do not block)
- 💭 `db/migrations/README.md`: the edited `tug_plays` line is much longer than its neighbours and the last lines break early; re-wrap when next touched.

### Follow-ups (out of scope)
- `xidach_rounds` and `xidach_hands` have no delete or truncate guard either; consider a later migration before xì dách is switched on (also in `security-review.md`).
- PR body: say that the delete and truncate guard was added after Ming approved the plan (High path).

## Attempt 1c — 2026-12-29
Verdict: PASS

Scope: merge commit `74e03f7a` only (`main` at `c60b9aeb`, SIM-281, into the branch; atlas re-packed). PR #607 was merged
to `main` as `da7259a7` during this review; its tree is identical to `74e03f7a`.

### Checks (run by reviewer)
- format: `pnpm format:check` — exit 0
- typecheck / layers: `pnpm typecheck` exit 0; `pnpm check:layers` exit 0
- sprite, announcement and map item tests (`vitest run` on `scripts/sprites`, `src/lib/sprites`, `src/ui/announcements`, `src/lib/map-items`, `sql-sync.test.ts`) — exit 0; 103 files, 1741 tests passed
- Not run here, as asked: full `pnpm test`, build, `schema:check`, `test:db`. Impl-log 1c reports them green; the CI result on Postgres 17 was not checked.

### What was verified
- [x] The atlas is `main`'s plus exactly `machine.tug` — evidence: own pixel comparison with `c60b9aeb`: 887 → 888 frames, one added, none removed; no pixel or metadata difference in the other 887 (position excluded). In `meta`, only the version and the `machine.tug` source entry differ. No frames overlap or leave the image. `machine.tug` equals its attempt 1 frame.
- [x] SIM-281 kept — evidence: its `drawXidachTable` pixel test, the pre-SIM-281 fixture test and `table.xidach` as `export` are all present and pass
- [x] SIM-290 kept — evidence: `SIM_290_KEYS` is in `LATER_KEYS` and in the same four filters as attempt 1
- [x] Leaving `machine.tug` out of the pre-SIM-281 test is narrow enough — evidence: it filters one exact key from the key list only. The rest must still equal the 887 fixture keys, and each frame except `table.xidach` is still compared by size, anchor, tiles, source and digest. `machine.tug` is not in the fixture, so no comparison is skipped; its size and anchor are pinned in `placeholders.test.ts`.
- [x] `officeScene.ts` — evidence: against `main` only the version and three x positions differ; its tests against `office.json` pass
- [x] Migration unchanged since `7b9c2e1e` — evidence: no diff under `db/`; it was still the newest version when merged
- [x] Nothing else came in — evidence: the merge itself changes only the atlas pair, `committed-atlas.test.ts`, `officeScene.ts` and `impl-log.md`

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None recorded by this reviewer; see `security-review.md`.

### Nits (do not block)
None.

### Follow-ups (out of scope)
None new.
