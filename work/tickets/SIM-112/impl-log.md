# Impl log — SIM-112

## Attempt 1

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/layout.ts` | `SeatPlacement` type; wire carries the optional `seatSetId` |
| `src/lib/validate/layout.ts` | parser accepts 5 keys or 5 + `seatSetId` (canonical uuid); `seatPartsOf` extracted from `checkLayoutRules` (behaviour-preserving) |
| `src/server/layout/save.ts` | one `for share of ss` read of current + target sets (id order, never `for update`); 422 `layout_item_hidden` for unknown/other-org/hidden target; same set = no-op; effective shapes into the rules; `update seats set seat_set_id` only when switching; `seat.set_change` rows and `setSwitched` in `room.layout_save` meta only when > 0 |
| `src/lib/layout-editor/save-plan.ts` | `buildSavePayload(draft, baseVersion, baseline?)` sends `seatSetId` only for seats whose set changed vs the baseline |
| `src/lib/layout-editor/save-run.ts` | passes the running `baseline` |
| `src/lib/layout-editor/draft.ts` | `switchSeatSet` (keep the person's spot and facing; rotation not allowed falls back to 0) |
| `src/lib/layout-editor/seat-sets.ts` | `hiddenNewSeatSets` also reports a placed seat switched to a hidden set |
| `src/lib/layout-editor/palette.ts` | `switchOptions` (a seat with no set counts as being in the default set) |
| `src/lib/layout-editor/editor-state.ts` | `switchSet` action, `switched` notice, baseline passed to `buildSavePayload` |
| `src/ui/roomlayout/EditorInspector.tsx`, `LayoutEditor.tsx` | Seat set select, wiring |
| `src/ui/copy/roomlayout.ts` | D36 copy |
| Tests: `validate/layout.test.ts`, `server/layout/save.test.ts`, `server/layout/layout.db.test.ts`, `layout-editor/{save-plan,seat-sets,palette}.test.ts`, `layout-editor/switch-rotation.test.ts` (new), `ui/roomlayout/EditorInspector.test.tsx` (new), `ui/roomlayout/LayoutEditorViews.test.tsx` | R5; the Views test also gained the two new required `EditorInspector` props |

### Tests added / changed
- validate/layout.test.ts: seatSetId accepted (canonical uuid) and kept; null/number/non-uuid/7th key gives 400 `seats`; body unchanged without it; `seatPartsOf` spots.
- save.test.ts: fake updated (`from seat_sets ss`, `set_id`, `code`); one-statement read ($3 sorted distinct targets, order by ss.id, for share of ss); seat set update after seat update; same-set no-op; unknown/hidden target 422 with no write; no-fit 422; stored-unplaced hidden set switched saves; audit rows and `setSwitched`; no-switch audit unchanged.
- layout.db.test.ts: record kept (id, code, occupant, device, set, anchor), no-fit 422 + unchanged snapshot, hidden/other-org/unknown 422, one `seat.set_change` row and no-op writes none, NULL stays NULL, `updateSeatSet` then gives `item_in_use`.
- seat-sets.test.ts: switch per mode and rotation, round trip not dirty, refusals, freed desk tiles, same set / fixture, new desk + createGroups, reducer (ok, ignored cases, refused fit), `savePayload` seatSetId only on the switched seat, `hiddenNewSeatSets`. Existing `hiddenNewSeatSets` test: baseline now carries the same stored set (its old setup differed from the draft only by test construction); `not.toHaveProperty("seatSetId")` added to the Standard-only save test.
- switch-rotation.test.ts (mocked `rotationAllowed`): A2 fallback to 0.
- save-plan.test.ts, palette.test.ts, EditorInspector.test.tsx, LayoutEditorViews.test.tsx: as in the plan.

### Checks (actual output summary)
- format:check: `All matched files use the correct format.`
- typecheck: exit 0
- check:layers: `check-layers: 1350 files, no violations`
- test: `Test Files 526 passed | 1 skipped (527)`, `Tests 5246 passed | 7 skipped (5253)`
- build: exit 0
- test:db (local postgres, `DATABASE_URL` inline): `Test Files 33 passed (33)`, `Tests 540 passed (540)`

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `src/server/README.md` layout-save lock line still omits seat_sets (left to SIM-111, per plan A7).
- Reducer/palette treat "no set" as the org default set so a Standard seat is never offered the default as a target; the server also treats it as a no-op.

### Scope self-check
- Could the diff be smaller? No; each hunk is required by a plan row.
- Diff size: see `git diff --shortstat` of the commit.
