## Attempt 1 — 2026-12-03
Verdict: PASS

Reviewed: branch `claude/amazing-faraday-pm9e1x`, implementer commit ec353a21, `git diff origin/main...HEAD`. I ignored the `work/` changes that belong to other tickets in the batch (SIM-106 to SIM-109, SIM-121).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. "All matched files use the correct format."
- `pnpm typecheck`: exit 0.
- `pnpm check:layers`: exit 0. "check-layers: 1313 files, no violations"
- `pnpm test`: exit 0. "Test Files 509 passed | 1 skipped (510)", "Tests 5039 passed | 7 skipped (5046)". This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db` (local Postgres 16, inline `DATABASE_URL`):
  - First run: exit 1, 1 failed / 499 passed. The failing test was `src/server/members/manage.db.test.ts > members (db): device visibility > getMember as user …` at :504, a paging id-list mismatch. That file and the members code are not in this diff. The run overlapped with my `pnpm build`.
  - Two re-runs: exit 0 both times. "Test Files 31 passed (31)", "Tests 500 passed (500)". This matches impl-log.
  - I count it as a pre-existing flake, not caused by SIM-105 (see Follow-ups).

### Acceptance criteria
- [x] **AC1: Standard output is identical.**
  - `git diff origin/main...HEAD -- 'src/**/*.test.ts*'` removes no lines (614 insertions, 0 deletions).
  - In `save.test.ts`, the only edits to existing tests are the `"seat sets"` step in 3 call-sequence arrays and one `kinds()` regex, as A8 allows.
  - All existing tests are green, including the exact-match GET/PUT cases in `layout.db.test.ts`.
  - New identity tests are green: `placement.test.ts › explicit Standard shapes give the same draw list as no shapes`, `walk-path.test.ts › Standard spots equal the chair tiles`, `item-art.test.ts › explicit Standard shapes give the same entries`, `seat-parts.test.ts › chairFor … same keys …`.
  - Code check: for Standard, `facingView(OPPOSITE[deskDir])` gives the same view as `avatarView(chair.key)`. The GET `used` set still adds `chair.office` only when placed seats exist (`layout.ts:219-222`).
- [x] **AC2: a desk-only seat reserves the near-side chair tile and draws no chair.**
  - `validate/layout.test.ts › desk-only seat: spot off the grid is out of bounds; spot under a blocking fixture or another spot overlaps`
  - `seat-parts.test.ts › desk-only …`
  - `placement.test.ts › desk-only seat draws the desk and no chair frame …`
  - `walk-path.test.ts › desk-only: the spot is the goal and there is no chairs entry`
  - `resolve-layout.test.ts › a desk-only seat's spot still blocks a blocking fixture …`
  - Code: `validate/layout.ts:256` pushes `parts.spot` into `chairs` for every seat.
- [x] **AC3: a chair-only seat is the 1 × 1 chair tile, faces its rotation, and has no desk.**
  - `seat-parts.test.ts › chair-only at 0/90/180/270 …`
  - `validate/layout.test.ts › chair-only seat: ok at the corners; … never fixture on desk`
  - `placement.test.ts › chair-only seat draws one chair frame and no desk; no device ops …; seat box is 1x1` (asserts `["chair.office.e"]` at rotation 90, w/h 32)
  - `resolve-layout.test.ts › a waiting chair-only seat takes the first slot with the chair key at rotation 180 …`
  - DB: `layout.db.test.ts › chair-only seat: sprite chair.office, items include chair.office and not desk.single …`
  - Code: chair-only seats are never pushed into `placed` (`validate/layout.ts:253-255`) or walk-blocked (`walk-path.ts:79`).
- [x] **AC4: placing a hidden set anew gives 422; placed seats of a hidden set still save.**
  - Unit (`save.test.ts`):
    - `› hidden set on a stored-unplaced seat gives 422 layout_item_hidden with no seat update`
    - `› hidden set on a placed seat saves`
  - DB: `layout.db.test.ts › hidden seat set: placing a stored-unplaced seat gives 422 and the snapshot is unchanged; moving a placed seat saves` is green in my `pnpm test:db` re-runs.
  - Code: `save.ts:143` refuses inside the tx before `update seats`.
  - This follows Ming's Q2 default: an unplaced hidden-set seat blocks the save.
- [x] **AC5 (judged against A1): no `"desk.single"` / `"chair.office"` literals outside the allowed places.**
  - I ran `rg -n '"desk\.single|"chair\.office' src --glob '!**/*.test.*'`. Every hit is on the A1 exclusion list:
    - `seat-sets/shape.ts:15-16` (the seed mirror)
    - `sprites/keys.json` and `map-items/library.ts:16` (the library)
    - `layout-editor/{draft,place-tool}.ts`, `ui/roomlayout/{Palette,LayoutEditor}.tsx` (owned by SIM-108)
    - `sprites/signin-scene.ts`, `sprites/small-world-scenes.ts`, `app/dev/roommap/fixture.ts` (demo data)
  - None of the hits is in a file that AC5 names.
  - `shape.test.ts › STANDARD_SEAT_SHAPE matches the migration seed` ties the mirror to the migration.
- [x] **Manual check: a Standard room is unchanged.** I did not do the browser check (no browser in the review environment).
  - Automated evidence covers it: all existing exact-match draw-list, resolve, walk, item-art and GET/PUT DB tests are unchanged and green, plus the identity tests above.
  - The post-merge item below carries the visual confirmation.

Ming verification after merge (from plan.md, for the PR):
- After deploy, open one existing production room map (including the presence view) and its editor, then save once. Both must look and behave exactly as before; all prod seats are Standard.

### Issues
None.

### Scope
- Every changed `src/` file is in the plan's file table. impl-log lists no out-of-plan files, and I found none.
- No High path is touched: no `.sql`, migration, auth, `src/server/http/**` or config change.

### Rules (CLAUDE.md)
No violations found.
- **R1:** `check:layers` is clean. New lib files import only lib. Server files keep `import "server-only"`.
- **R2:** no schema change.
- **R6:** the GET join uses `ss.org_id = s.org_id`, and the default-set subquery uses `d.org_id = $1` (`layout.ts:90-94`). The save read does the same (`save.ts:92-101`) and is checked by `save.test.ts › the seat-sets read is scoped by org_id = $1 …`.
- **R7:** the new refusal is a domain 422 inside the tx, before any seat write. No 401/403 is added.
- **R3:** no config or secrets.
- **R4:** no UI wiring; it is left to SIM-108/SIM-109 per A2/A3.
- **R5:** checks are green and the new logic has tests.

### Blockers from review agents
To be filled in by the orchestrator from `security-review.md` (triggered by the `src/server/` change).

### Nits (do not block)
- `walk-path.ts:137`: `pathFromDoor` still returns reason `"no_chair"` when a seat has no spot. For a desk-only seat this now means "no spot". It could be renamed when SIM-110 touches walk.
- `walk.ts:117`: the local helper `chair` now returns `grid.spots[seat]`. `spot` would read better.
- `placement.ts:391`: `SeatItem.footprint` is now the seat box (1×1 for chair-only), but plan step 5 said the SeatItem keeps the anchor footprint. Desk modes are unaffected, and the overlay `seats[].w/h` use the box as planned. SIM-109 should confirm the overlay anchoring.
- `save.ts:136`: `shapes.get(s.id) ?? undefined` maps `null` (a malformed set row) to Standard silently. This is acceptable because the DB check constraint prevents such rows.

### Follow-ups (out of scope)
- `src/server/members/manage.db.test.ts:504` (`getMember as user … paging`) failed once in a full `pnpm test:db` run and passed on two re-runs. It looks like an ordering or timing flake in members paging and is unrelated to SIM-105. Worth a BUG ticket if CI shows it again.
- SIM-108/SIM-109 must pass `seatShapes` into the editor, `RoomMap`, `CheckinPage` and `reachability`. Until then the UI draws Standard, which is correct today (A3).
