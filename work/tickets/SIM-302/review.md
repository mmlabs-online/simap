Verdict: PASS

## Attempt 1 — 2026-12-29
Reviewed at `cde4dc08` (SIM-302 with SIM-295 and SIM-298 from `main` merged in).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 3165 files
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, 2997 files, no violations
- `pnpm test` — exit 0, 1178 files passed, 1 skipped; 13044 tests passed, 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db` (local Postgres) — exit 0, 117 files, 2099 tests passed
- `pnpm schema:check` — exit 0, "schema check ok", no FAIL line

The impl-log counts are lower (12826 and 2091) because they predate the merge with `main`. No mismatch.

### Acceptance criteria
- [x] 1 Seed in every org, size limit kept — `map-items.db.test.ts`, `sql-sync.test.ts`, `schema:check`. Own run of the migration on a database with seven orgs (plain, old table renamed, old table hidden, name clash, "(built-in)" name already taken, a 4 x 4 item, a deleted item): one 7 x 5 row each, all other `map_items` rows unchanged. Applied a second time (migrator, then raw SQL): no change. New org: 106 rows. 7 x 5 for `table.xidach`, 5 x 4 and 4 x 5 for `rug`, 5 x 7 and 4 x 4 for the large key: 23514. The seed list differs from SIM-300 by one row only.
- [x] 2 Chairs, blocking, open floor — `xidach.test.ts`, `walk-path.test.ts`, `layout.test.ts`. Own sweep: every placeable fixture, every rotation and tile, both stored orders: 5042 overlapping placements all refused, 19932 beside the set all accepted. No desk or its chair fits on the set. All 13 open tiles can be reached.
- [x] 3 One table, swap is a move — `layout.db.test.ts`. Own DB test through the real save, in both directions, at betting without a bet, betting with a bet, players, banker and reveal: the round and hands rows are identical, the round finishes and pays 210 / 90. Removal: without a bet the round is cancelled and the bank returned; with a bet it finishes and the cookies add up.
- [x] 4 Old table — its numbers and tests are unchanged. The palette, the save and the hint are tested in both states. As the approved plan says (choice 1), the shipped state still offers the old table and shows no hint until SIM-304.
- [x] 5 Banker warning — `reachability.test.ts`, `EditorWarnings.test.tsx`, `editor-warning.png`. Own comparison with a flood fill, at every position in four room sizes with every mix of blockers above the set: 1344 cases, no mismatch.
- [x] 6 Full round from 2 tiles away — `play.db.test.ts`, `rounds.db.test.ts` (2 tiles accepted, 3 refused), `large-round.png`.
- [x] 7 Previous image — migration header read. Own run of `origin/main`'s code: the read drops only the set and keeps the rug, plant and door. An old tab that holds the set refuses its own save (`layout_unknown_sprite`), so it does not drop the table silently.

### Flipped state (`OFFERED_XIDACH_TABLE` = large, in a copy)
Unit tests under `src/lib`, `src/ui`, `src/server` and `scripts`, and the DB tests of layout, xidach and map-items. Only tests of the shipped state fail because of the flip; see Follow-ups. Two other failures are not from this change: `check-tokens.test.ts` also fails in an unflipped copy (it passes in the checkout), and `tug/runner.test.ts` failed once under load and passes alone.
The AI brief leaves out both keys in either state. The set takes no custom art, and its 7 x 5 frame does not fit any custom item (4 x 4 at most).

### Scope
- Out-of-plan files are justified: `officeScene.ts` holds only new atlas positions and the version; `GamingDemo.tsx` and `BusyRoomDemo.tsx` hold only the new required field and prop; `src/test/db/xidach.ts` is a test helper.
- Golden snapshots: no line removed.
- Atlas compared with `origin/main`'s: all 895 frames are identical in pixels and metadata, one frame added.
- High paths changed: the migration and `db/migrations/README.md`, both named in the plan.

### Issues
None.

### Rules (CLAUDE.md)
No violations found (R1 to R7 checked).

### Blockers from review agents
None (`security-review.md`: three notes, no blocker).

### Nits (do not block)
- `src/server/layout/save.ts:290`: the comment line is much longer than the rest of the file.
- `src/lib/layout-editor/palette.ts:15`: the new import stands apart from the other `@/lib/sprites` imports.

### Not checked
- The browser: screenshots were read (`editor-warning`, `large-round`, `large-round-390`, `old-table`), no page was opened.
- The old image was not run as a whole, only its layout read and editor save code.
- The production name-clash query. Whoever deploys runs it.

### Follow-ups (out of scope)
- SIM-304, when it flips the constant, must update five tests, not only those that name SIM-304: `xidach.test.ts` (offered table), `palette.test.ts`, `XidachSection.test.tsx`, and in `layout.db.test.ts` "SIM-302: by default the large set cannot be placed yet" and "SIM-282: two xì dách tables in one room" (it places new old tables through the default save).
- After any layout save, a member's stored position is dropped (existing rule), so someone at the table may have to walk again before betting. Rounds are not affected. SIM-303 and SIM-304 should take this into account for people on chairs.
- On the placeholder at 390 px, a name tag can cover cards (SIM-302.1).
