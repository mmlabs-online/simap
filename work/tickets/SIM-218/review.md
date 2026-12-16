# Review — SIM-218

## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
Run in `/home/user/wt-SIM-218` at 63d4a638 (working tree clean), local DB.
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2489 files)
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 2373 files, no violations"
- `pnpm test` — exit 0, Test Files 942 passed | 1 skipped; Tests 9776 passed | 7 skipped
- `pnpm build` — exit 0, "Compiled successfully"
- `pnpm test:db` — exit 0, Test Files 83 passed; Tests 1323 passed (first try, no interference)
- `pnpm schema:check` — exit 0, "schema check ok"

### Acceptance criteria
Ticket:
- [x] Placing a kiosk in a second room is refused with 422 `kiosk_limit` and a clear message in the editor. Evidence:
  `src/server/layout/save.ts:46` maps the error, which reaches the catch only after `withTx` has run `rollback`
  (`src/server/db/tx.ts:17-23`); `layout.db.test.ts › one kiosk per org (db) › a kiosk in room A saves; a kiosk in room B …`
  (room B's version, fixtures and audit rows unchanged); route pass-through `route.test.ts › PUT where saveRoomLayout answers kiosk_limit gives 422`;
  banner copy `src/ui/copy/api.ts:34-35`, `saveErrorKind` invalid (`save-errors.ts:11`, `save-errors.test.ts › kiosk_limit is invalid`).
- [x] Moving the kiosk within its room or to another room (after removing it) works. Evidence: `layout.db.test.ts › moving the kiosk within room A …`,
  `› removing the kiosk from room A, then placing it in room B works`; `place-tool.test.ts › kiosk placement (SIM-218)`.
- [x] LAY-08 AI output never contains a kiosk (test). Evidence: `src/lib/layout-ai/brief.ts:28` (`itemRole` returns null for `KIOSK_KEY` before group checks);
  `brief.test.ts › kiosk.lottery is never offered, even when shown in the palette`; `compile.test.ts › compilePlan: kiosk (SIM-218)` (plan in furniture and
  decor → `not_in_palette`, no kiosk fixture); `compile-gate.ts:70` `kiosk_limit: "limit"` + `ruleCode` test.

Plan table:
1. [x] Library item: `keys.json:3191-3198`, `item-spec.ts:50` (`games` in `FIXTURE_GROUPS`), `library.ts:19` (fixed size); `library.test.ts` (85 / 61 fixtures, full `toEqual`), `palette.test.ts › the games group lists kiosk.lottery`.
2. [x] Atlas: `placeholders.test.ts` row (32×48, `[0,-16]`); `committed-atlas.test.ts` green, including the byte-for-byte `--keep-atlas` repack and every "pre-X frames unchanged" digest test; office.json diff adds only the `kiosk.lottery` frame/source, changes the version hash, and moves the x/y of existing frames (the digest tests show their pixels are unchanged).
3. [x] SIM-214 exemptions removed: `grep -rn "SEEDED_AHEAD\|seeded ahead\|ahead of the registry\|SIM-218 removes" src scripts db` finds nothing; `sql-sync.test.ts` latest seed `toEqual(libraryRows)` with no filter; backfill row compared with the `LIBRARY_ITEMS` row; `kiosk.lottery` added to `later`; `layout.db.test.ts:570` and `custom-items.db.test.ts:451` back to exact counts; `map-items.db.test.ts` back to `LIBRARY_ITEMS.length`. test:db green.
4. [x] Per-room validator rule `src/lib/validate/layout.ts:174`; `layout.test.ts › kiosk limit (SIM-218)`; `route.test.ts › PUT with two kiosks gives 422 kiosk_limit, saveRoomLayout not called`; place-tool refusal; copy `roomlayout.ts:121`.
5. [x] 23505 mapping limited to code `23505` and constraint `layout_fixtures_org_kiosk_lottery_key` (`src/server/layout/pg-error.ts:6-9`); other errors rethrown (`save.ts:47`). `save.test.ts › kiosk_limit (SIM-218)`: sequence ends `fixture insert, rollback`, no room update, no audit; a 23505 on another constraint and a plain Error reject with the same error after a rollback.
6. [x] Concurrency: `layout.db.test.ts › a save waiting on another room's uncommitted kiosk gets 422 kiosk_limit after it commits` (held tx + `waitForLockWait`).
7. [x] Move / remove-then-place / other org: the three db cases above plus `› another org places its own kiosk while this org has one`.
8. [x] Editor message: `saveErrorKind("kiosk_limit") === "invalid"`; typecheck forces `apiCopy.errors.kiosk_limit` and `refused.kiosk_limit`.
9. [x] AI: see ticket criterion 3.
10. [x] `sql-sync.test.ts › the kiosk unique index in the SIM-214 migration matches KIOSK_KEY and KIOSK_UNIQUE_INDEX` (matches `db/migrations/20261216110000_lottery_schema.sql:310`).
11. [x] All checks green (above).

Ming verification after merge (not checked by the reviewer, for the PR body):
- After deploy (SIM-214's migration already live), as an Admin: the palette shows the "games" group with `kiosk lottery` as a placeholder box; place it and save. Place a kiosk in a second room and save: the banner shows the `kiosk_limit` message and nothing is saved. Remove the kiosk from the first room, save, then place it in the second room and save: it works.
- On the Map items page the kiosk shows "fixed size" (size fields disabled).

### Focus points
- R7: `kiosk_limit` is a 422 domain refusal. It is returned from `inTx` only after `withTx` has rolled back and released the client. No 401/403 path was changed. `stopJukebox` (`save.ts:277`) runs only when the save succeeds, so a refused save has no side effect outside the transaction. The index is not deferrable, so the 23505 is raised by the fixture insert (`save.ts:223`) and never by the commit. `save.ts` is the only code that writes `layout_fixtures`.
- Moving the kiosk inside one room works because `save.ts` deletes the room's old fixtures and inserts the new ones in the same transaction, and a non-deferred unique index checks each row when it is written. The db test confirms this.
- Out-of-plan `src/ui/announcements/officeScene.ts:20-23`: **justified**. The 4 frames' x offsets are updated to the new office.json positions. The existing `officeScene.test.ts › match public/sprites/office.json and the atlas width` requires it, and the repack moved those frames. The y/w/h values and the other props are unchanged. It is recorded in impl-log under Out-of-plan files.
- Placeholder art: `placeholders.mjs` `games` drawer, using colours already in the file, 16 px overhang (within LAY-07's 32 px). This is acceptable until SIM-220.
- R1: `pg-error.ts` starts with `import "server-only"`. `sql-sync.test.ts` (under `src/server`) imports it and mocks `server-only`. The lib files import only `@/lib/sprites/kiosk`. check:layers passes.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R2: no migration. R6: no new query; the db test covers a second org. R4: only plan files plus the one justified out-of-plan file.

### Blockers from review agents
None.

### Nits (do not block)
- impl-log reports `pnpm test` as 9756 passed. The reviewer's run at the same commit gives 9776 passed. Both runs are green, so only the count in impl-log is stale.
- The plan's place-tool case "moving the placed kiosk to another tile in the room works" was not added (`place-tool.test.ts:237-249` has only the second-kiosk case). The db move case covers the behaviour.
- The optional hidden-kiosk db case was skipped. The plan marked it optional, and impl-log says so.

### Follow-ups (out of scope)
- SIM-220: when the real art re-cuts the atlas, re-sync the hard-coded frame offsets in `src/ui/announcements/officeScene.ts`. A later change could derive them from office.json so that repacks stop touching this file.
