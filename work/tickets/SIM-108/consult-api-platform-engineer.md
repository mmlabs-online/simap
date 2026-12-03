# Consult — api-platform-engineer (SIM-108)

**SIM-108 consult: how the layout save API carries a seat's set (API platform view)**

I read the ticket, the SIM-105 and SIM-106 tickets, the LAY-07 phase 2 spec text, `save.ts`, `save-plan.ts`, `save-run.ts`, `seats.ts` (`addSeats`) and the SIM-104 migration. Nothing was changed.

## Findings

1. **The layout PUT never creates seats.** `save.ts` requires the submitted seat ids to equal the room's locked seats, otherwise 409 `layout_seats_changed`. New seats are created earlier, in the `create` stage of `save-run.ts`, by `api.add(roomId, count)`, which calls `addSeats` in `src/server/seats/seats.ts`. The order is: DELETE removed seats, then POST add (batches of at most `SEAT_LIMITS.addMax`, 50), then PUT. New seats are mapped back to draft items by ascending `seq` in `assignCreatedSeats`.
2. **Today a new seat gets its set from the default.** `addSeats` inserts only `(org_id, room_id, seq, code)`. The SIM-104 trigger `seats_default_seat_set_trg` fills `seat_set_id` with the org default when it is null. An explicit value is never overwritten.
3. **So "layout save stores `seat_set_id` for new seats" cannot literally be done in the PUT without a design choice.** At PUT time the seat already exists, with the default set. Writing the set in the PUT would turn it into "switch a placed seat's set", which is SIM-112 and out of scope.
4. **The PUT seat shape is `{id, sprite, x, y, rotation}`** (`buildSavePayload`, `LayoutSaveValue`). It has no set. `refuseNewHidden` exempts desks ("seats are never created here") and hard-codes `desk.single`.
5. **Client dry run:** `validateLayoutSave(built.value, input.footprints)` and `withPlaceholderSeatIds` check the rules before any seat exists. The dry run needs each item's set (or its footprint) to apply set footprints for overlap and bounds, as SIM-105 will.
6. **Dirty check:** `isDirty` compares `normalised(draft)` over the items. A new `seatSetId` on a draft item is therefore compared automatically.

## Recommendations

**A. Carry the set at creation. This is the main one.**
- Extend `POST /api/rooms/{id}/seats` (`addSeats`, validator in `src/lib/validate/seat.ts`) with an optional `seatSetId` (uuid).
- Absent means today's behaviour: the trigger default applies, so the previous image and `AddSeatsDialog` keep working. The change is additive and not breaking.
- Present: inside the same transaction, after `lockRoom`, read the set with `select … from seat_sets where org_id=$1 and id=$2 for key share`. Scope it by org (R6). Write `seat_set_id` in the insert.
- A set that is unknown or belongs to another org gives 404 or 422 with the same code (no cross-org existence leak). A hidden set gives 422 `layout_item_hidden`, or a new `seat_set_hidden` code (see Open questions). The refusal comes from the handler's domain check, before the insert (R7).
- Add `seat_set_id` to the audit meta of `seat.create`.
- In `save-run.ts`, group `createKeys` by set, in add order, and call `add` once per set and 50-seat batch. `assignCreatedSeats` must then map per group by `seq`, not over one flat list. Keep add order inside each group, and check `created.length` per group.
- `SavePlan.createKeys` should become entries like `{key, seatSetId}` or `{setId, keys[]}`.

**B. Keep the PUT contract free of a client-trusted set.**
- Do not make the client send `seatSetId` in the PUT body. The server reads each seat's `seat_set_id` and the set's desk and chair keys in the locked transaction. It uses them for the footprint rules, as SIM-105 plans. The client then cannot spoof a footprint, and no new mismatch error is needed.
- Use `seatSetId` on the draft item and place-tool only as a client field for the dry run and the palette. Treat it like the placeholder ids: never sent.
- If you prefer an optional echo field in the PUT, make it an assertion only. A mismatch with the stored set returns 409/422. Do not write it. I do not recommend this: it adds a code to `save-errors.ts` and gains nothing.

**C. Hidden check at save. This is AC 4: "Save of a hidden set placed anew is refused (422)".**
- Do the primary check at seat creation (A), so no seats are created in a hidden set.
- Keep a defence in `save.ts`, which SIM-105 replaces with the hidden-sets query. A seat is "placed anew" when its stored position is still null (verify the unplaced column or `sprite_key` state in `seats`) and its set is hidden. Placed seats of a hidden set must still save and move.
- Reuse `layout_item_hidden` so editor warnings and `save-errors.ts` need no new mapping.
- Remove the `r.builtin_key !== "desk.single"` literal. That belongs to SIM-105, so coordinate the merge.

**D. Read side: the layout GET.**
- Each seat in `LayoutResponse` needs its `seatSetId` (a SIM-105 deliverable) so existing seats open with the right set.
- The editor also needs the visible sets for the palette, from `GET /api/seat-sets` (SIM-106, any member). The response should include the set's desk and chair keys, so `palette.ts` can compute previews and footprints from the `catalogFootprints` map.
- Existing Standard rooms: every seat has the default set (backfilled), so the PUT payload, footprints and output are unchanged. This covers AC 5.

**E. Lock order in `save.ts`.**
- Keep room, then seats ascending, then catalog rows in key order. Read the `seat_sets` rows (for key share, ordered by id) after the seats and before the catalog. Do this in both `save.ts` and `addSeats` (room, then set), so there is no cycle with SIM-106 set edits.

**F. Tests.**
- Add one `addSeats` DB test for each of:
  - a default seat when the set is absent;
  - an explicit visible set;
  - a hidden set (422, no rows);
  - another org's set (refused).
- Add `save-run` tests for the grouped create and the `seq` mapping with two sets.
- Add `save-plan` tests for the `createKeys` shape.
- Update `route.test.ts` for the seats POST validator.

## Risks

- **Partial progress.** A refusal at POST add after the DELETE stage leaves earlier progress. `save-run` already handles this through `progress`, and the dry run validates before any write. Make the dry run also refuse a set the client already knows is hidden, and show it in the editor warnings.
- **Grouped create ordering.** Multiple `add` calls per save can break `seq`-order mapping if groups are interleaved. Map each group on its own.
- **Concurrent hide.** An Admin can hide a set between the palette load and the save. The 422 at POST add then occurs after earlier creates in the same run. The existing partial-progress handling covers it, but the message must say which set.
- **Dependency drift.** The `SEAT_SETS` and `LayoutResponse` field names depend on the SIM-105 and SIM-106 plans. Align the names (`seatSetId`) before building.
- **Chair-only seats.** `sprite` in the PUT seat is probably the desk key today. SIM-105 must decide what a chair-only seat's `sprite` is (the chair key, or the set's item). SIM-108 only echoes it.

## Open questions

1. Is creating the seat with the set (A) accepted as the meaning of "layout save stores `seat_set_id` for new seats"? The ticket wording implies the PUT. This reading keeps the PUT contract unchanged and keeps switching sets (SIM-112) out of scope. Please confirm, or amend the ticket text.
2. A new error code `seat_set_hidden`, or reuse `layout_item_hidden` for the POST? I recommend reusing it. The AC says "refused (422) and shown in the editor warnings", and `save-errors.ts` already maps it.
3. Should the server reject `count` with `seatSetId` above `addMax`? Keep the current limit and do the batching client-side, as now.
4. Verify which seat column marks "unplaced" for the C check. I did not confirm it in `seats` or `layout.ts`.

Files of interest:
- /home/user/simap/src/server/layout/save.ts
- /home/user/simap/src/server/seats/seats.ts (`addSeats`, line 363)
- /home/user/simap/src/lib/layout-editor/save-plan.ts
- /home/user/simap/src/lib/layout-editor/save-run.ts
- /home/user/simap/src/lib/validate/seat.ts
- /home/user/simap/db/migrations/20261203120000_seat_sets.sql
