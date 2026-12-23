Verdict: PASS

## Attempt 1 — 2026-12-23

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2778 files.
- `pnpm typecheck && pnpm check:layers` — exit 0, 2632 files, no violations.
- `pnpm test` — exit 0; 1039 files passed, 1 skipped; 11257 tests passed, 7 skipped.
- `pnpm build` — exit 0. `pnpm check:dev-bundle` — no dev-token strings.
- `pnpm test:db` — exit 0; 98 files, 1691 tests passed.
- `pnpm schema:check` — `schema check ok`, including "11 SIM-255.1 tet items on pre-existing orgs". `pnpm migrate:smoke` — `migrate smoke ok`.
- All results match impl-log.md.

### Independent verification
- **Atlas:** a separate script compared the raw pixels of every frame with `origin/main`'s atlas. All 741 old frames have the same pixels and the same metadata (only x/y moved); exactly the 11 planned keys were added (752). The fixture's 741 digests match `origin/main`'s atlas.
- **Art files:** all 15 `decor.tet.*` exports are byte-equal to the output of `tet.mjs` and pixel-equal to their atlas frames. Both floors equal `floors.mjs`. `tet-sheet-2.png` is byte-equal to `previewSheet2()`, and the SIM-255 sheet is still byte-equal to `previewSheet()`.
- **Migration:** a diff of the `map_items_seed` body against `20261223120000_pet_battles.sql` shows five added rows and nothing else; `arena.pet` is kept. The file has no DDL, update or delete on existing rows. No later migration exists on `origin/main` (4671f252).
- **Snapshots:** the three `.snap` diffs have 0 removed lines.
- **Dev page:** I rendered `/dev/tet-decor` in `next dev`; the walled room is pixel-equal to `dev-tet-walled-room.png`, with no page errors.

### Acceptance criteria
- [x] 1 Atlas holds the new keys, existing frames unchanged — pixel comparison above; `committed-atlas.test.ts` › "every pre-SIM-255.1 frame is unchanged" and "the SIM-255.1 frames ..." pass.
- [x] 2 Five rows for existing and new orgs, forward-only, expand-only — seed diff above; `sql-sync.test.ts`, `map-items.db.test.ts` (new org, backfill twice, name clash), `schema:check`.
- [x] 3 Place, move and save; four walls with the right anchor — `layout.db.test.ts`, `layout.test.ts`, `placement.test.ts` and `palette.test.ts` (SIM-255.1 cases); dev-page render. The signed-in editor was not exercised (no Identity sign-in here).
- [x] 4 Bánh chưng blocks, wall items and floors do not — `item-spec.test.ts`, `layout.test.ts`, atlas `blocks` test.
- [x] 5 AI generator never places the five — `brief.test.ts` › "the five SIM-255.1 items are never offered ...".
- [x] 6 Review sheet ready — byte-equal, see above. The PR body must show it.
- [x] 7 No readable characters — `tet.test.ts` › "câu đối marks ..."; on the 3x view the marks are separate slanted flicks.

**Ming verification (carry in the PR):**
- Before merge: approve the art sheet (OQ-339).
- Before the production migration: back up and run the name-clash query from the migration **header**; it must return no row.
- After deploy: place a lantern and a câu đối on each wall and paint one Tết floor.

### Out-of-plan change: `MAP_ITEM_LIMITS.list` 400 to 500 — justified
- **Needed:** the existing test `library.test.ts` › "L2 list limit covers library + customMax + headroom" requires at least 101 + 200 + 100 = 401. Raising the limit is the right fix; the alternative is weakening the guard.
- **Safe:** its only non-test use is the `limit` in `src/server/map-items/map-items.ts:132`, a compile-time constant in an org-scoped query. The designed maximum is 301 rows, so no list was cut at 400 and responses do not grow.

### Art departures from the plan — acceptable
The plan calls its pixel positions a starting point and fixes only the palette, the wall edges and "no writing". All three hold and are tested. I looked at each departure at 3x and in the room:
- Bánh chưng without the bow, darker leaf, `#` strings: reads as bánh chưng and differs from the one on the mâm (Q2).
- Lantern side view with a whole far lantern: reads as a pair, and touches the wall.
- Câu đối side view with longer strips and gold borders: stays inside the tile and against the wall.
- Blossom floor with three oval petals: sparse, joins at the tile edges.

The look itself is Ming's decision on the sheet. The PR should name these four departures.

### Issues
#### Issue 1 — 🟡 should-fix (not blocking) — docs
- **Where**: `db/migrations/README.md`, SIM-255.1 entry (security-review.md F1).
- **Expected**: a pre-check query that works when copied.
- **Actual**: line wrapping splits string literals (`'decor tet⏎  banhchung'` and others). Copied from the raw file, those literals never match, so the query can miss a clash. The migration header query is correct, and a missed clash only aborts the deploy. The SIM-255 entry has the same flaw.
- **Fix instruction**: replace the inline query with "run the pre-check query in the migration header".

### Rules (CLAUDE.md)
No violations found (R1 to R7). `work/ming-todo.md` (M-260) is not in the plan's list; it is the plan-approval record, not implementation scope.

### Blockers from review agents
None. `security-review.md`: no 🔴, one 🟡 (Issue 1).

### Nits (do not block)
- `scripts/sprites/tet.mjs:1`: the "Second set" paragraph stands above the paragraph on the first set; swap them.
- `scripts/sprites/floors.mjs:2`: the header line is much longer than its neighbours.

### Follow-ups (out of scope)
- `work/ming-todo.md`: M-259 does not name this migration. Add its name-clash query to M-259, or add a new item if it ships in another release (plan, *Ming verification*).
- Re-check the migration version against `origin/main` and open PRs just before opening the PR; I checked `origin/main` only.
- Fix the same split literals in the SIM-255 README entry.
- `customMax` (200) has no non-test use under `src/server` (security-review.md F4). Check whether the cap is enforced where custom items are created.
