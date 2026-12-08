# Review — SIM-111.3

## Attempt 1 — 2026-12-08
Verdict: PASS

Reviewed implementation commit 682db168 (diff `origin/main...HEAD`, `src/**` only; the `work/` board and batch bookkeeping is out of this review).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0 (next typegen + tsc, no errors)
- `pnpm check:layers`: exit 0, "check-layers: 1687 files, no violations"
- `pnpm test`: exit 0, "Test Files 671 passed | 1 skipped (672)", "Tests 6949 passed | 7 skipped (6956)". This matches impl-log.
- `pnpm build`: exit 0
- `pnpm test:db`: not run (no Postgres in this sandbox; CI runs it). I judged it by reading: the new test `layout.db.test.ts:1279-1305` is well formed. The statement-count test (`layout.db.test.ts:453-462`, 7 statements) uses a room with no seats, and `loadSetArt` returns early on an empty id list (`src/server/seat-sets/seat-sets.ts:42`), so no extra query runs and the count still holds.

### Acceptance criteria
- [x] Maps draw set art first, then the item's art, then the existing fallback. Evidence:
  - `item-art.test.ts › resolveItemArt with set art › a fitting set image wins over the item image, sprite and library frame` and `› without a set image the item chain is unchanged`.
  - `placement.test.ts › set art (SIM-111.3) › desk_chair seat: desk and chair ops use the set images, for rotations 0/90/180/270`, `› chair-only seat: the anchor uses the chair role` and `› desk-only set: chair art is ignored`.
  - Server: `layout.db.test.ts › seatSetArt: …` covers the default set through a NULL seat_set_id, a hidden set, a set with no rows (absent) and the other org (never returned). This runs in CI.
  - Parse: `map-view.test.ts › toMapView seatSetArt` (2 tests).
  - Wiring: `RoomMap.tsx:337-354`, `RoomMapSection.tsx:109`, `CheckinPage.tsx:137-147`, `EditorCanvas.tsx:98-114` and `LayoutEditor.tsx:113-143`. `useCatalogImages.ts:35-42` branches on `set:` ids before the item and device-type branches.
  - The image GET route is `tier: "user"` (`src/app/api/seat-sets/[id]/art/[role]/[dir]/image/route.ts:107`), so members see set art on check-in.
- [x] A wrong-size or missing set image falls through to the item's art. Evidence:
  - `item-art.test.ts › a wrong-size set image falls through to the item image`, `› a set image not decoded yet (size null) falls through to the item image, then the library frame` and `› a desk set image at rotation 90 fits only as 32 x 64 (up to 32 x 96)`.
  - `placement.test.ts › a wrong-size set desk image draws the item art`.
  - A failed load returns null in `useCatalogImages.ts:42`, which gives size null and so the same fallthrough.
- [x] A Standard room with no set art draws exactly as before. Evidence:
  - `placement.test.ts › Standard seats with no seatArt, an empty seatArt, and a Standard set whose art has no image give a toEqual draw list` and `› the setImage callback is never called when no set has an image`.
  - `item-art.test.ts › no set images gives the same entries as before`.
  - All existing placement, item-art, map-view and catalog-images tests pass unchanged.
  - The manual `pnpm dev` comparison was not done in the sandbox. It is covered by the automated toEqual regression and Ming's post-merge check.

Ming verification after merge (from plan.md):
- Upload a desk and a chair image per direction for a non-Standard set in Map items.
- Open a room with seats of that set, in the check-in map and in the editor, and rotate a seat. The set art should show in every direction, and the palette swatch should show it too.
- Remove one image: that direction should show the item art again.
- A Standard room with no Standard art should look unchanged.
- This needs the hosted Google Drive.

### Scope
Every changed `src/` file is in plan.md's file list. `seat-sets-api.ts` was not touched because SIM-111.2 already added `getArtImage`, as the plan's Assumptions allowed and impl-log records. There are no out-of-plan files and no High paths: no migration, auth, config or deploy files changed.

### Rules (CLAUDE.md)
No violations found.
- R1: the new helpers are in `lib` with type-only imports in `item-art.ts`, and check:layers is green.
- R6: `loadSetArt` is scoped by `org_id = $1` through `orgQuery`.
- R7: no new refusal path.
- R2: no schema change.
- R5: new logic has tests.

### Blockers from review agents
None. `security-review.md` (Attempt 1) is a PASS with no red or yellow findings.

### Nits (do not block)
- `placedArtEntries` preloads a seat's set art even when the seat's sprite has no library frame (`libraryOf` fails), and `buildDrawList` skips such seats. Existing item entries already behave this way, so the only cost is a possibly wasted fetch.
- `toMapView` builds `seatSetArt` as a plain `{}` keyed by server UUIDs. `Object.create(null)` would be stricter (this repeats the security-review suggestion).

### Follow-ups (out of scope)
- None.
<<<<<<< HEAD

### Blockers from CI (added by the orchestrator after PR #350)
- 🔴 PR #350 CI `ci` job failed in `pnpm test:db` (run 47974350229): `src/server/layout/layout.db.test.ts › seat sets in the layout (db) › seatSetArt: …` throws 23514 `seat_set_art_image_check` on its fixture insert. Failing row: `(…, desk, s, file-1, 4, …)`. The fixture breaks the table's CHECK constraint. This turns the PASS into REWORK.

## Attempt 2

Verdict: PASS

Scope: rework of "Blockers from CI" only (fix commit fae3d3a5).

- Fix verified: `src/server/layout/layout.db.test.ts:1275` now inserts `drive_file_id 'file-0123456789'` (15 chars, `[A-Za-z0-9_-]`), which satisfies `seat_set_art_image_check` (`^[A-Za-z0-9_-]{10,200}$`, `db/migrations/20261203200000_seat_set_art.sql:18`). It is the only `drive_file_id` literal in the test file. Role `desk`/`chair`, dir `n/e/s/w` and `image_version >= 0` also fit their checks.
- Scope: the commit changes one test line plus impl-log; no out-of-plan files, no High path touched.
- Checks: not re-run in full; the diff since attempt 1 is one fixture string in a DB-only test, and impl-log reports format, typecheck, layers, unit tests and build green. `pnpm test:db` cannot run here (no Postgres).
- CI: the check-runs API returned no runs for the pushed commit when I looked, so `test:db` on PR #350 is not yet confirmed. Merge should wait for the `ci` job to go green.

Ming verification after merge: unchanged from attempt 1 (see the list above).

Nits: none. Follow-ups: none.
=======
>>>>>>> origin/main
