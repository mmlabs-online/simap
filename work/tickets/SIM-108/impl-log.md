# Impl log — SIM-108

## Attempt 1 — 2026-12-03

Single cycle (no 108a/108b split): the diff stayed near the plan's estimate.

### Files touched
| File | Required because |
|---|---|
| `src/lib/layout-editor/types.ts` | `EditorItem.set`, `SeatRef.set` |
| `src/lib/layout-editor/seat-sets.ts` (new) | `STANDARD_REF`, `seatSetOf`, `toShapeRef`, `draftShapes`, `hiddenNewSeatSets` |
| `src/lib/layout-editor/draft.ts` | `placeSeat`, set kept on items/tray/removed, `rulesInput` shapes, no `SEAT_SPRITES` |
| `src/lib/layout-editor/place-tool.ts` | desk tool carries a set; `sameTool`, `tryPlace`, preview, `reconcileTool(visibleSetIds)`, fixture guard via `FIXTURE_GROUPS` |
| `src/lib/layout-editor/palette.ts` | `seatSetPalette`, `paletteEntryKey`, `toolPaletteKey`; catalog palette lists fixtures only |
| `src/lib/layout-editor/save-plan.ts` | `createGroups` |
| `src/lib/layout-editor/save-run.ts` | one create call per set; dry run gets shapes |
| `src/lib/layout-editor/editor-state.ts` | `seatSets` state/action, hidden refusal in `savePayload`, shapes in the dry run |
| `src/lib/layout-editor/reachability.ts` | pass shapes to `walkGrid` |
| `src/lib/validate/layout.ts` | `validateLayoutSave(body, lookup, shapes?)`; `SEAT_SPRITES` export removed (unused now) |
| `src/lib/map-items/library.ts` | local `DESK_ITEMS` instead of `SEAT_SPRITES` |
| `src/lib/validate/seat.ts` | optional `seatSetId` in `validateSeatAdd` |
| `src/server/seats/seats.ts` | `addSeats(..., seatSetId)`: room lock, then org-scoped `seat_sets ... for key share`, hidden/unknown/other-org -> 422 `layout_item_hidden` before any write; insert stores `seat_set_id`; audit meta has it |
| `src/app/api/rooms/[id]/seats/route.ts` | pass `seatSetId` to `addSeats` |
| `src/ui/seats/seats-api.ts` | `add(roomId, count, seatSetId?)`, key only when a string |
| `src/ui/roomlayout/ItemSwatch.tsx` (new), `FloorPicker.tsx` | swatch moved unchanged, reused by the palette preview |
| `src/ui/roomlayout/Palette.tsx` | per-set entries: label, pressed by key, preview |
| `src/ui/roomlayout/LayoutEditor.tsx`, `LayoutEditorPage.tsx` | sets loader (`createSeatSetsApi` + `useList`), seat group first, armed key, hidden-set warning, reload on `layout_item_hidden` |
| `src/ui/roomlayout/EditorCanvas.tsx` | draw shapes |
| `src/ui/roomlayout/EditorWarnings.tsx` | `hiddenSets` `role="alert"` block |
| `src/ui/copy/roomlayout.ts` | seat group/mode/label copy, hidden-set copy, chair-only item names |

### Tests added / changed
- New `src/lib/layout-editor/seat-sets.test.ts` (one file for the lib cases the plan spreads over `seat-sets`, `draft`, `tiles`, `place-tool`, `save-plan`, `save-run`, `editor-state`, `reachability`): helpers, per-mode place/move/rotate/delete, tray restore, hit-test, set tools, `createGroups`, grouped save, partial progress on a refused group, Standard-only save, SEA-01 restore, Standard view not dirty, hidden-set refusal, `seatSets` action, chair-only reachability.
- `palette.test.ts`: `seatSetPalette`, keys; catalog seat row ignored (A6 edits to two existing cases).
- `LayoutEditorViews.test.tsx`: seat group first, set entries (label, pressed, preview), search by set name, chair-only names; existing palette case updated (A6).
- `EditorWarnings.test.tsx`: `hiddenSets`. `validate/layout.test.ts`: shapes. `validate/seat.test.ts`: `seatSetId`.
- `seats.test.ts` (SQL order, org scope, no write on refusal, no set read without id), `seats.db.test.ts` (stored set, audit meta, 422 for hidden/unknown/other-org with nothing written), `seats-routes.test.ts` (`[ID, 2, null]`, pass-through, bad id 400), `seats-api.test.ts` (body).
- The plan's separate `Palette.test.tsx` and `tiles.test.ts`/`save-run.test.ts`/etc. additions live in the files above (no new edits to those existing test files).

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: Types generated successfully (tsc clean).
- check:layers: 1334 files, no violations.
- test: Tests 5140 passed | 7 skipped (5147).
- build: exit 0.
- test:db (local Postgres, DATABASE_URL inline): Test Files 32 passed; Tests 515 passed.
- A token-guard failure (`gap-0.5`) was found by `pnpm test` and fixed (`gap-1`).

### Out-of-plan files
- `src/lib/layout-editor/seat-sets.test.ts` is new (consolidated tests, see above). No other out-of-plan files.

### Follow-ups (noticed, not done)
- Per-set art in the palette preview is SIM-111 (preview uses the desk/chair item art).
- Codes of new seats follow set groups, not strict placement order across sets (plan A7).

### Scope self-check
- Could the diff be smaller? No; the server part is the plan's small slice, the rest is the editor wiring.
- Diff size: see `git diff --stat` of the commit.
