# Review — SIM-108

## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format." exit 0.
- `pnpm typecheck` — "Types generated successfully", tsc clean, exit 0.
- `pnpm check:layers` — "check-layers: 1334 files, no violations", exit 0.
- `pnpm test` — Test Files 518 passed | 1 skipped (519); Tests 5140 passed | 7 skipped (5147). Exit 0. Matches impl-log.
- `pnpm build` — "Compiled successfully", exit 0.
- `pnpm test:db` (local Postgres, `DATABASE_URL` inline) — Test Files 32 passed (32); Tests 515 passed (515). Exit 0. Matches impl-log.
- Extra, reviewer one-off (scratch Vitest file outside the repo): for an untouched Standard view, `savePayload(initEditor(view)).ok === true`, and the payload with `seatShapes` (default set id) deep-equals the one without. This confirms the AC5 equality, which the committed test can pass vacuously (see Issue 1).

### Acceptance criteria
- [x] Each visible set appears once in the palette with its preview; hidden sets do not. Evidence: `palette.test.ts › seatSetPalette: visible sets only, default first then by name, one entry per id, bad shape dropped, empty is null`, `› paletteEntryKey and toolPaletteKey`. `LayoutEditorViews.test.tsx › palette lists the seat group first, then the catalog fixture groups (no seat catalog row)`, `› seat set entries: one button per set named '<name>, <mode>', pressed by seat:<id>, preview aria-hidden…`, `› palette search finds a seat set by name`. Code: `Palette.tsx:38-63` (`SeatPreview`, `aria-hidden` span, one `ItemSwatch` per desk/chair part), `LayoutEditor.tsx` groups = `seatSetPalette(...)` first, then `catalogPalette` (fixtures only).
- [x] Placing a set creates a seat with a code (ROO-02) and the chosen set, using the set's footprint for overlap and bounds. Evidence: `seat-sets.test.ts › tryPlace per mode`, `› placeSeat desk only: … out of bounds`, `› placeSeat chair only: corners ok, … a blocker is an overlap`, `› placementPreview: chair-only ghost is 1x1, desk modes 2x1`, `› createGroups: interleaved sets …`, `› two sets: one add per set with its id; the PUT carries every created id`, `› place a chair-only set, then savePayload is ok (shapes reach the dry run)`. Server: `seats.test.ts › with a set: org-scoped key share read after the room lock, before the counter; insert carries the id`; `seats.db.test.ts › seatSetId: absent gives the org default, a visible set is stored, audit carries it` (codes `C302-02`, `C302-03` continue the room counter; `seat_set_id` = `[def, set, set]`). Route: `seats-routes.test.ts › POST seats passes seatSetId; a bad one is 400 before the service`. Client: `seats-api.test.ts › add: seatSetId goes in the body only when it is a string`.
- [x] A chair-only seat is placed, moved, rotated and removed by its chair tile; removal keeps the SEA-01 guard. Evidence: `seat-sets.test.ts › chair-only seat: move, rotate through 4 turns, delete keeps {id, code, set} in removed`, `› tiles: a chair-only seat is hit and boxed by its one tile`, `› placeFromTray restores the ref's set and uses its anchor sprite`, `› a refused DELETE of a chair-only seat restores it with its set (map, else tray)`, `› reachability with shapes: a chair-only seat beside a door is reachable`; `LayoutEditorViews.test.tsx › inspector names a chair-only seat Seat <code> and a new one New seat`. The delete path (`seat_not_empty` → restore) is the existing SEA-01 code, unchanged.
- [x] Save of a hidden set placed anew is refused (422) and shown in the editor warnings. Evidence: server `seats.ts:377-383` (room lock, then `select hidden from seat_sets where org_id = $1 and id = $2 for key share`, no row or hidden → 422 before any write); `seats.test.ts › hidden or missing set: 422 layout_item_hidden, no counter update, insert or audit`; `seats.db.test.ts › hidden, unknown or other-org set: 422 layout_item_hidden, nothing written` (0 seats, `seat_counter` 0). Client: `editor-state.ts:145-147`; `seat-sets.test.ts › hiddenNewSeatSets: new or stored-unplaced seats of a hidden set count; placed seats do not`, `› a new seat of a hidden set is refused with layout_item_hidden; saveBlock is invalid` (`canSave` false), `› a refused second group keeps the first group's seats (progress, reset)`; `EditorWarnings.test.tsx › hiddenSets renders a role=alert block naming the sets, even without other warnings`; `LayoutEditor.tsx:196` reloads the sets after a server `layout_item_hidden`.
- [x] Existing rooms open and save unchanged. Evidence: every pre-existing test file in the plan's AC5 list is green and unedited except the A6 edits (`palette.test.ts` two cases, `LayoutEditorViews.test.tsx` palette case, `seats-routes.test.ts` `[ID, 2, null]`). `seat-sets.test.ts › a Standard view with seatShapes is not dirty and saves like one without` (`isDirty` false, `editorFlags.dirty` false), plus the reviewer one-off above showing the payloads are equal and `ok`. `› Standard-only save: seatSetId null on every add`; `seats.test.ts` (no `seat_sets` read and insert value null without an id). `draftFromLayout` without shapes leaves items/tray with no `set` key (`› draftFromLayout keeps seatShapes … a missing entry means Standard`). `rg '"desk\.single|"chair\.office' src/lib/layout-editor src/ui/roomlayout --glob '!**/*.test.*'` and `rg SEAT_SPRITES src` return nothing.
- Manual test plan (dev server, seeded room): not run by the reviewer. The automated evidence above covers the same three steps at unit/DB level.

### Grouped create and seq mapping (asked by the orchestrator)
- `save-run.ts:97-111`: `createGroups` runs once on the pre-create draft. Each group is chunked at 50 and each `add` result is mapped by `assignCreatedSeats(draft, keys, r.value)` onto that call's own keys only, so seq order never mixes across sets. Later groups' keys are still the original `n:<k>` keys, because assigning group 1 only rewrites group 1's items. `created` counts across groups; a refusal mid-way returns progress with the earlier groups' ids (tested). The dry run gets `draftShapes(draft)` after ids are assigned, so the shapes are keyed by real ids.
- Codes follow group order, not placement order across sets (plan A7). This is accepted in the plan and listed as a follow-up.

### Test layout deviations
- `src/lib/layout-editor/seat-sets.test.ts` is listed in the plan's Files table (row "seat-sets.test.ts (new)"), so it is not out-of-plan. Moving the draft/tiles/place-tool/save-plan/save-run/editor-state/reachability cases into it leaves the existing test files untouched, which is stricter for AC5. Accepted.
- Palette component cases in `LayoutEditorViews.test.tsx` instead of `Palette.test.tsx`: it renders `Palette` directly, so it is the same component test. Accepted, with the coverage gap in Issue 2.
- Most planned test rows have a matching case. Rows that are missing or only partly covered are listed in Issue 2. None of them leaves an AC without evidence.

### Issues
#### Issue 1 — 🟡 should-fix — test strength (AC5)
- **Where**: `src/lib/layout-editor/seat-sets.test.ts:356-358`
- **Expected**: the test fails if `savePayload` returns `ok: false` for both views.
- **Actual**: `expect(a.ok && b.ok && b.value).toEqual(a.ok && a.value)` is `false === false` when both fail, so it passes vacuously. (The reviewer checked by hand that both are `ok` today.)
- **Fix instruction**: assert `expect(a.ok).toBe(true)` and then `expect(b).toEqual(a)`.

#### Issue 2 — 🟡 should-fix — test names claim more than they assert
- **Where**: `seat-sets.test.ts:137-140`, `:142-154`, `:190-200`, `:214-224`, `:313-319`; `LayoutEditorViews.test.tsx` "seat set entries" case.
- **Expected** (plan Tests rows): desk-only spot under a blocking fixture → `layout_overlap`; chair-only placement never `layout_fixture_on_desk`; `seat_limit` still counts all seats and the tray with a set tool; `nextTool` keeps a set tool; Standard-only PUT body equals today's; preview has 2 slots for `desk_chair` and 1 each for desk/chair.
- **Actual**: the desk-only case asserts out-of-bounds only, and the chair-only case has no `fixture_on_desk` assertion, although both test names mention them. `seat_limit` and `nextTool` with a set tool are not tested. The Standard-only save checks the seat count only. The palette test has no `desk_chair` entry and checks only that one preview span exists per entry, not the number of slots.
- **Fix instruction**: add the missing assertions (or trim the test names to what they assert). These are a few lines each, in the same tests.

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` clean; only `src/app/api/rooms/[id]/seats/route.ts` imports `@/server/seats`; lib imports lib only.
- R2: no schema change. The POST field is additive and optional, so the previous image and `AddSeatsDialog` keep working.
- R6: the set read is `orgQuery` with `org_id = $1`. A set from another org is refused like a hidden one, with one code, so its existence does not leak (DB test).
- R7: the 422 is thrown inside the tx after the room lock and before the counter update, insert or audit (unit + DB tests); no new 401/403.
- R3: no config. R4: changed product files match the plan's Files table; no set switching, map wiring or per-set art. R5: new logic has tests (gaps above are 🟡).
- D36: new copy in `src/ui/copy/roomlayout.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/roomlayout/EditorCanvas.tsx:3`: the new `@/lib/layout-editor/seat-sets` import sits above the `react` import, unlike the file's other imports.
- `seats.ts` audit meta writes `seatSetId: null` for default-set seats created without an id. Recording the resolved set id would make the audit more useful.
- If the seat-sets list fails to load, the palette shows the error state and no seat can be placed until Retry works (fixtures as well, since the status is merged). This is as the plan intends, but worth knowing.

### Follow-ups (out of scope)
- Seat codes follow set groups, not placement order across sets (plan A7).
- Per-set art in the palette preview (SIM-111).
