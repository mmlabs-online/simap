## Attempt 1 — 2026-12-29

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229100000_xidach.sql` (new) | Four tables, two guard triggers, `map_items_seed` (102 rows), backfill, ledger sources (AC 1-3, 5) |
| `db/migrations/README.md` | Repo convention: previous image, rollback, later widenings |
| `src/lib/points/sources.ts`, `src/ui/copy/points.ts` | Two sources and their labels (AC 4) |
| `src/lib/sprites/xidach.ts` (new), `src/lib/sprites/keys.json`, `src/lib/map-items/library.ts`, `src/lib/layout-ai/brief.ts` | Key, registry entry, fixed size, never offered by the AI generator (AC 5) |
| `public/sprites/office.png`, `office.json`, `src/ui/announcements/officeScene.ts` | `pnpm sprites:pack --keep-atlas` (887 frames, placeholder table 96 x 80); atlas version and x/y |
| `scripts/schema-check.mjs` | Counts 101 -> 102, key lists, new section 52 |
| `src/ui/copy/no-literals.test.ts` | Not in the plan, see below |
| Test and snapshot files | Tests and counts of the plan; snapshot diffs are `table.xidach` additions only |

No `origin/main` commit newer than the branch base, so the migration version and the 101-row seed body are current.
Open PRs were not checked; do it again before the PR.

### Tests added / changed
- `src/server/xidach/schema.db.test.ts` (new, 12 tests)
- `points.db.test.ts` › xidach sources (db); `ranking.db.test.ts` › xì dách rows on the boards;
  `reversals.db.test.ts` › xidach rows -> 422 not_reversible
- `map-items.db.test.ts` › SIM-280 new org, SIM-280 backfill, SIM-135 counts 84 / 102
- `sql-sync.test.ts` › backfill row; both 52-card literals equal `newDeck()`
- `sources`, `history-format`, `library`, `item-spec`, `walk-path`, `brief`, `compile`, `palette`, golden,
  `committed-atlas` (`SIM_280_KEYS`) and `placeholders` cases

### Checks (actual output summary)
- format:check: "All matched files use the correct format." (2912 files)
- typecheck: exit 0; check:layers: "2762 files, no violations"
- test: "Test Files 1084 passed | 1 skipped", "Tests 11876 passed | 7 skipped"
- build: exit 0
- schema:check: "schema check ok"
- migrate:smoke: "migrate smoke ok"
- test:db: "Test Files 107 passed", "Tests 1851 passed (1851)"

### Previous-build check (criterion 1), tag v0.7.6
Copy from `git archive v0.7.6` in the scratchpad, own database `simap_prev` (dropped afterwards). The only migration
newer than the tag is this one.
1. Old tree: install, `pnpm migrate`, `pnpm seed:dev`, `pnpm build`, `pnpm test:db` (baseline 1833 passed): all exit 0.
2. Ticket tree `pnpm migrate`: applied `20261229100000_xidach`. Each seeded org then had 102 map items, one
   `table.xidach`.
3. Old standalone server on the migrated database: `/api/readyz` 200, `/api/healthz` 200, `/` 200. Signed-in flows
   were not run (no Identity sign-in here).
4. Old `pnpm test:db` with the new migration copied in: 1827 passed, 6 failed, all map item counts:
   `map-items.db.test.ts` › first visit seeds the library catalog once; list returns only the caller's org rows; a row
   with a builtin_key not in the library is not listed; the SIM-135 backfill adds the 18 floors once;
   `layout.db.test.ts` › a save in an org with no member seeds the catalog; `custom-items.db.test.ts` › C11 list limit.

### Screenshot
None. `src/ui/**` changes are two labels (no row can exist yet) and atlas offsets; the table itself is placeholder art
until SIM-281 and needs a signed-in editor to show.

### Deviations from the plan
- `no-literals.test.ts` refuses Vietnamese diacritics in `src/ui/copy`, but the plan and GAM-17 *History* spell the
  labels "Xì dách held" / "Xì dách returned". Added an exemption for exactly these two strings, only in `points.ts`
  (same shape as the D226 one). Needs the reviewer's / Ming's agreement; the alternative is "Xi dach".
- Tests only: org-scope refusals surface the row's own FK (`banker_fkey`, `hands_member_fkey`, `hands_round_fkey`), and
  clearing a set deck fails on `state_check` (checks run before the after-row trigger). The SQL is as planned.

### Out-of-plan files
`src/ui/copy/no-literals.test.ts` — reason above.

### Follow-ups (noticed, not done)
- SIM-281 to SIM-288: any other copy with "Xì dách" needs the same exemption widened.
- SIM-290 or any later seed or ledger change must start from this migration (102-row body, both ledger checks and
  the trigger body).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --shortstat`; much of it is `office.json` and the snapshots.

## Attempt 1b — 2026-12-29
Hardenings from security-review.md (findings 1, 3 and 6) and the review.md nits, before the migration is ever applied
outside scratch databases (the local `simap` database had none of these tables).

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229100000_xidach.sql` | (1) The rounds guard refuses a `bet_total` change at trigger depth 1 (`xidach_rounds_fixed`); an insert must have 0. (2) Function `xidach_cards_shape`: one-dimensional, from index 1, no repeated card; used by the new `xidach_rounds_banker_cards_check` and by `xidach_hands_cards_check`. The deck check also requires index 1. (3) Header: the server log prints the failing row |
| `src/server/xidach/schema.db.test.ts` | `bet_total` cases (insert, direct writes, cancel with `bet_total = 0`); card array cases |
| `src/ui/copy/no-literals.test.ts` | The exemption cannot go stale |
| `scripts/schema-check.mjs` | New constraint name in section 52 |

### Checks (actual output summary)
- format:check: "All matched files use the correct format." (2912 files)
- typecheck: exit 0; check:layers: "2762 files, no violations"
- test: "Test Files 1084 passed | 1 skipped", "Tests 11877 passed | 7 skipped"
- build: exit 0
- schema:check: "schema check ok"
- migrate:smoke: "migrate smoke ok"
- test:db: "Test Files 107 passed", "Tests 1853 passed (1853)"

The previous-build check was not re-run: these changes only tighten the new tables.

### Deviations from the plan
- One extra function and one extra constraint; a `bet_total` guard the plan did not have. SIM-283 tests can no longer
  insert a round with `bet_total > 0`: they open, bet, deal and finish.
- The same card in two hands (or a hand and the banker's cards) is still left to SIM-284.

### Out-of-plan files
None new.
