## Attempt 1 — 2026-12-29

Commits: `29e06e53` (schema, sources, item, tests, snapshots), `5f8d0e24` (sprite pack only: `office.png`,
`office.json`, `officeScene.ts`, `committed-atlas.test.ts`; redo this one on a newer `main` if SIM-281 lands first).
`origin/main` was `bb8aef5d` with nothing newer than the branch; newest migration there is `20261229100000_xidach`.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229110000_tug.sql` | Settings, plays, guard, seed (103), backfill, ledger sources (AC 1, 2, 5) |
| `db/migrations/README.md` | Repo convention: one entry |
| `src/lib/points/sources.ts` | `tug_play`, `tug_reward` (AC 2, 3) |
| `src/server/points/ranking.ts` | Comment: `tug_reward` is not subtracted |
| `src/ui/copy/points.ts` | Two history labels |
| `src/lib/sprites/tug.ts`, `src/lib/sprites/keys.json` | Key constant; 2 x 1 blocking registry entry |
| `src/lib/map-items/library.ts` | Fixed size (AC 5) |
| `src/lib/layout-ai/brief.ts` | AI generator never places it (AC 5) |
| `public/sprites/office.png`, `public/sprites/office.json` | `pnpm sprites:pack --keep-atlas`: one added frame `machine.tug`, none removed |
| `src/ui/announcements/officeScene.ts` | Atlas version and three moved frame positions |
| `scripts/schema-check.mjs` | Item counts, key lists, section 53 |
| `scripts/sprites/committed-atlas.test.ts`, `scripts/sprites/placeholders.test.ts` | Atlas tests pin the frames |
| Three `*.golden.test.ts.snap` | 117 lines added, 0 removed; all belong to new `machine.tug` entries (multi-line entries include `seats`, `bounds` and similar lines) |
| Test files listed below | Plan tests and counts |

### Tests added / changed
- `src/server/tug/schema.db.test.ts` (new, 11 tests): unique rules, parallel starts, week, state, result and input, setup ranges, guard, request id / org / room, settings default
- `points.db.test.ts` › tug sources (db) (2); `ranking.db.test.ts` › tug-of-war rows on the boards; `reversals.db.test.ts` › tug rows -> 422 not_reversible
- `map-items.db.test.ts` › SIM-290 new org, SIM-290 backfill; floor backfill counts 85 / 103
- `sql-sync.test.ts` › SIM-290 backfill row; input limit equals `TUG_MAX_EVENTS`
- `sources.test.ts` › SIM-290 (spend list gains `tug_play`); `history-format.test.ts` › two labels
- `library`, `item-spec`, `walk-path`, `brief`, `compile`, `palette` tests: machine cases; counts 103 / 77 (also both golden count tests)

### Checks (actual output summary)
Database: local PostgreSQL 16.16, not 17 (production and CI). DB runs used a separate UTF8 (`C.UTF-8`) scratch cluster
on port 5434, started and removed by this run: the provided server on 5433 is `SQL_ASCII`, where `pnpm test:db` gave 16
failures in 7 files (1854 passed) and `schema:check` 3 `FAIL` lines (emoji and Vietnamese cases).

- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; `check-layers: 2773 files, no violations`
- format:check: exit 0; `All matched files use the correct format.`
- test: exit 0. The first run failed 6 snapshot tests (expected new entries); after `-u` on the three golden files, the full run passed
- build: `pnpm build` exit 0; `Compiled successfully`
- schema:check: exit 0; 785 `pass`, 0 `FAIL`, `schema check ok` (section 52: 8 pass, unedited; section 53: 8 pass)
- migrate:smoke: exit 0; `migrate smoke ok`
- test:db: `Test Files 108 passed (108)`, `Tests 1870 passed (1870)`

### AC 4: replaced bodies
`diff` of `20261229100000_xidach.sql` from `map_items_seed` to the end against the same part of the new file shows only:
the `machine.tug` seed row and backfill row, the renumbered section comments, the two sources in the source check, both
sign lists (`tug_play`) and the trigger's refused list. All SIM-280 DB tests pass unedited.

### Upgrade check (AC 4)
Scratch database migrated up to `20261229100000`, with an org, a live xì dách round, a hand, `xidach_hold` and
`xidach_return` rows; then the new file (`applied 20261229110000_tug`).
- `existing rows unchanged: true` (rounds, hands, ledger, map items other than `machine.tug`)
- further `xidach_hold` and `xidach_return` inserted
- reversing each: `23514 points_ledger_reversal_rule`
- org items: `{ n: 103, xidach: 1, tug: 1 }`

### Previous-build check (AC 6)
Latest release tag v0.7.6 predates SIM-280, so it was run for the tag and for `bb8aef5d`, each from `git archive` in the
scratchpad with its own database.
1. v0.7.6: install, `pnpm migrate`, `pnpm seed:dev`, `pnpm build`, `pnpm test:db` (1833 passed): all exit 0.
   `bb8aef5d`: install, `pnpm test:db` (1853 passed).
2. Ticket tree `pnpm migrate` on the v0.7.6 database: applied `20261229100000_xidach`, `20261229110000_tug`. Each seeded
   org then had 103 items, one `machine.tug`, one `table.xidach`.
3. Old v0.7.6 standalone server on it: `/api/readyz` 200, `/api/healthz` 200, `/` 200. No signed-in flows.
4. Old `pnpm test:db` with the new migrations copied in: v0.7.6 1827 passed, 6 failed; `bb8aef5d` 1847 passed, 6 failed.
   The same six in both, all map item counts: `custom-items.db.test.ts` › C11 list limit; `layout.db.test.ts` › a save in
   an org with no member seeds the catalog; `map-items.db.test.ts` › first visit seeds the catalog once, list returns only
   the caller's org rows, a row with a builtin_key not in the library is not listed, SIM-135 backfill adds the 18 floors.

### Screenshot (for the PR body)
None. The `src/ui/**` changes are two labels no row can use yet and atlas offsets; the machine is placeholder art until
SIM-291 and needs a signed-in editor to show.

### Deviations from the plan
- Guard test: `org_id` changed alone is refused by `tug_plays_member_fkey` (23503), which fires before the guard, so the
  test changes it together with a member of the other org. No SQL change; the rest of the plan's SQL behaved as written.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `pnpm test:db` and `schema:check` need a UTF8 database; neither says so when it is not.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: 34 files, +2157 / -928 with snapshots and atlas; without them 29 files, +1136 / -40 (of which tests and
  `schema-check.mjs` +811 / -29).

## Attempt 1b — 2026-12-29

Closes finding 1 of `security-review.md` (the review verdict was PASS, so this is not a rework). The migration is not
applied anywhere yet.

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261229110000_tug.sql` | `tug_plays_guard()` refuses `DELETE` and `TRUNCATE` (55000 `tug_plays_fixed`) before reading `old`/`new`; row trigger adds `delete`; new `tug_plays_no_truncate_trg`; header, guard comment and rollback wording |
| `db/migrations/README.md` | Entry names the guard and the org purge note |
| `src/server/tug/schema.db.test.ts` | Delete of a paid won play and of a running play refused; truncate refused in a rolled-back transaction |

`scripts/schema-check.mjs` is unchanged: section 53 lists constraints and indexes, not triggers.

### Delete paths checked first
No code, seed script, test cleanup or member/org deletion path deletes from or truncates `tug_plays`. It has no
`on delete cascade` and nothing references it; `room_id` has no FK, so deleting a room does not touch it. The only
`delete from members` is in `music/library.db.test.ts`, for its own org, which has no plays.

### Checks (actual output summary)
Local PostgreSQL 16 on port 5433, now UTF8 (production and CI use 17).

- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; `check-layers: 2773 files, no violations`
- format:check: first run exit 1 (`schema.db.test.ts`); after `oxfmt` on that file, `All matched files use the correct format.`
- test: `Test Files 1088 passed | 1 skipped (1089)`, `Tests 11944 passed | 7 skipped (11951)`
- schema:check: exit 0; 785 `pass`, 0 `FAIL`, `schema check ok`
- migrate:smoke: exit 0; `migrate smoke ok`
- test:db: `Test Files 108 passed (108)`, `Tests 1871 passed (1871)`; after formatting, `src/server/tug` re-run: 12 passed
- build: not run (no app source changed)

The upgrade and previous-build checks of attempt 1 were not re-run: the change only adds refusals on the new table.

### Out-of-plan files
None.

### Scope self-check
- Could the diff be smaller? No. +39 / -6 lines before this log.

## Attempt 1c — 2026-12-29

SIM-281 (#606) merged first and PR #607 conflicted. Merged `origin/main` (c60b9aeb) into the branch (no rebase: the commit
ids are cited in the reviews). No migration or behaviour change. Newest migration on `main` is still
`20261229100000_xidach.sql`.

### Conflicts
| File | Resolution |
|---|---|
| `public/sprites/office.png`, `office.json` | Took `main`'s, then `pnpm sprites:pack --keep-atlas` (888 frames: 332 export, 465 map, 91 placeholder) |
| `src/ui/announcements/officeScene.ts` | Took `main`'s, then version `3c4fec7c37b1` and the same three frame positions as attempt 1 |

`scripts/sprites/committed-atlas.test.ts` merged without conflict; the one further edit is that `main`'s "every
pre-SIM-281 frame except table.xidach is unchanged" now leaves `SIM_290_KEYS` out of its key list. SIM-281's and
SIM-290's keys, filters and the `atlas-before-sim-281.json` fixture all stay.

### Pixel check against `main`'s atlas
Scratch script, `frameDigest` of every frame plus its metadata (position excluded) and source.
- `main` 887 frames, branch 888; added `['machine.tug']`, removed none, differing none
- `table.xidach`: source `export`, pixels identical to `main`
- Playing cards are drawn from code (`src/lib/xidach/card-art.ts`), not from atlas frames; that file is `main`'s

### Checks (actual output summary)
Local PostgreSQL 16 on port 5433, UTF8 (production and CI use 17).

- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; `check-layers: 2780 files, no violations`
- format:check: exit 0; `All matched files use the correct format.`
- test: `Test Files 1092 passed | 1 skipped (1093)`, `Tests 11963 passed | 7 skipped (11970)`
- build: exit 0; `Compiled successfully`
- schema:check: exit 0; 785 `pass`, 0 `FAIL`, `schema check ok`
- test:db: `Test Files 108 passed (108)`, `Tests 1871 passed (1871)`

### Out-of-plan files
None.
