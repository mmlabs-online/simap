# Review — SIM-112

## Attempt 1
Verdict: PASS

Date: 2026-12-03. Diff `origin/main...HEAD` (commit 61aa5916), work/backlog.md, work/batches/ and other tickets' files ignored.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit).
- `pnpm check:layers` — exit 0, "check-layers: 1350 files, no violations".
- `pnpm test` — exit 0, "Test Files 526 passed | 1 skipped (527)", "Tests 5246 passed | 7 skipped (5253)".
- `pnpm build` — exit 0.
- `pnpm test:db` (local postgres, `DATABASE_URL` inline) — exit 0, "Test Files 33 passed (33)", "Tests 540 passed (540)".
- These match impl-log.md exactly.

### Acceptance criteria
- [x] Selecting a seat offers the other visible sets. Evidence: `palette.ts:110` `switchOptions` (palette order, own set left out, hidden ones left out); `EditorInspector.tsx` select is shown only for one selected seat with at least one target. Tests pass: `palette.test.ts › switchOptions …` and `EditorInspector.test.tsx` (3 tests: current set first and marked current with the Vietnamese name "Bàn đứng"; a hidden current set is never offered; no select for a fixture, for several items, or when there are no targets; disabled when disabled).
- [x] When the new footprint fits, save keeps the seat id, code, occupant and devices and stores the new set. Evidence: `draft.ts:236` `switchSeatSet`; `save.ts:209` separate `update seats set seat_set_id` that runs only when a seat switched; `layout.db.test.ts › switch: id, code, occupant and devices are kept and seat_set_id is the target …` passes in test:db.
- [x] When it does not fit, the editor warns and the save is refused (422). Evidence: the reducer refusal gives `notice: refused` with history and dirty state unchanged (seat-sets.test.ts reducer tests). The server checks fit against the effective shapes (`save.ts:166-170`) and refuses unknown, other-org or hidden targets with 422 `layout_item_hidden` (`save.ts:130`). DB tests: `switch that does not fit gives 422 and the snapshot is unchanged` and `hidden target and other-org target give 422 layout_item_hidden`.
- [x] The change is audited. Evidence: one `seat.set_change` row per switched seat (`save.ts:268`) with meta `{code, room, from, to}` (ids and codes only), and `setSwitched` added to the `room.layout_save` meta only when n > 0 (`save.ts:262`). Test: DB `switch writes exactly one seat.set_change audit row …; a no-op seatSetId writes none`.
- [x] Standard room unchanged (ticket test plan). See the specific checks below.

### Specific checks requested
- **Standard room's PUT body is byte-identical.** `save-plan.ts:98-105`: `seatSetId` is added through a conditional spread only when the draft set is non-null, the seat is in the baseline, and its set differs from the baseline set. Otherwise the object has the same five keys in the same order as before (`id, sprite, x, y, rotation`), so `JSON.stringify` gives the same bytes. Seats created in this save are not in the baseline and never carry the key. The test `Standard-only save … not.toHaveProperty("seatSetId")` passes. On the server side, the existing seat UPDATE text and values are unchanged (the original `save.test.ts` order and update-values tests still pass), and the seat-set update and audit rows only run when `switches.length > 0`.
- **Parser backward compatibility.** `validate/layout.ts:353-369` accepts either exactly the 5 old keys or the 5 plus `seatSetId`. With 5 keys the output has no `seatSetId` key. Null, a number, a non-canonical uuid, or any 7th key gives 400 `seats`. Old clients are unaffected.
- **A1 anchor rule and round trip.** `draft.ts:253` picks the first allowed rotation whose spot faces the old spot's direction, trying the seat's current rotation first. The position is `old.spot − origin.spot`. For each anchor, the rotation→spot-direction mapping is one-to-one, so A→B→A always selects the original rotation and gives back the same x and y. `seat-sets.test.ts › round trip A → B → A …` asserts x, y, rotation and sprite, plus `isDirty(base, back) === false`. Per-rotation tests cover desk+chair→chair-only and chair-only→desk+chair at 0/90/180/270.
- **isDirty exactness.** When the baseline seat already has the target set, `editor-state.ts:264-265` reuses the baseline's own `set` object. A seat loaded with NULL `seat_set_id` still carries the resolved default id (`server/layout/layout.ts:110-114`), so switching back to the default reuses the baseline object and stays clean. Undo goes through `commit`/`undo`, and the reducer test verifies that sprite, x, y, rotation and set are restored.
- **Edits to existing tests.**
  - `seat-sets.test.ts` `hiddenNewSeatSets`: the old baseline `base` had the placed seat without a set while the draft gave it `CHAIR`. Under the new rule, that difference is exactly what a switch looks like. The new `stored` baseline has the same set as the draft, which matches what a real load produces, and the test's intent ("a placed seat of a hidden set keeps working; new / tray seats count") is unchanged. Justified.
  - `LayoutEditorViews.test.tsx`: the two required `EditorInspector` props (`seatSets={[]}`, `onSwitchSet={noop}`) were added at the three render sites. This is needed for typecheck and changes no behaviour. The `"Seat set changed."` assertion was in the plan. Justified.
- **Extra rule: "a seat with no set counts as in the default set".** This is consistent with the server. The server's set read resolves NULL `seat_set_id` to the default through `coalesce(s.seat_set_id, default)` (`save.ts:104-105`), so `seatSetId` = default on a NULL seat is a no-op. The DB test `a seat with NULL seat_set_id and seatSetId = the default stays NULL` passes. `updateSeatSet`'s in-use count also treats NULL as default (`server/seat-sets/edit.ts:179`). On the client, `palette.ts:115` and `editor-state.ts:262` only stop the UI from offering or sending a no-op.
- **src/server/README.md lock line.** The layout-save line (`README.md:11`: "room → seats → catalog marker → map_items") has not mentioned the `seat_sets for share` step since SIM-105, and SIM-111 did not update it. SIM-112 does not change the order (it adds rows to the existing seat_sets statement, still one statement, `ss.id` order, after the seats and before the catalog). The comment in `save.ts:46-50` is correct. The plan (A7) explicitly left the README alone, so this is not a blocker for this ticket. It should become a follow-up (below) or a `/solo` doc fix.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: lib stays pure; the UI imports only lib and copy; check:layers is clean.
- R2: no schema change.
- R6: every new statement uses `org_id = $1`, and an other-org target gets the same 422 as a hidden one.
- R7: the new refusals are 422s inside the transaction, before any seat write. Auth is unchanged.
- D36: the copy is in `src/ui/copy/roomlayout.ts`.
- R4: every file is in the plan.
- R5: new logic has tests.

### Blockers from review agents
None (security-review.md attempt 1: PASS, no blockers).

### Nits (do not block)
- `EditorInspector.tsx` current label: in the rare case where a seat's stored set has an invalid shape, the server sends `setId: null`, and the select then labels the seat's current set with the default set's name. This is cosmetic only, because the server still resolves the real set.
- The round-trip test covers only BOTH(90) → CHAIR → BOTH. A loop over modes and rotations would cover A1 more fully. The reasoning above shows it holds.

### Follow-ups (out of scope)
- Update `src/server/README.md:11` so the layout-save lock order reads room `for update` → seats `for update` → `seat_sets` (in use + switch targets) `for share` in id order → catalog marker → `map_items` `for key share`. The line has been stale since SIM-105.
