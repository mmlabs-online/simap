# Consult — api-platform-engineer (SIM-105)

## Findings (SIM-105 consult, read-only)

**Current contracts**
- GET /api/rooms/{id}/layout (`LayoutResponse`, `src/lib/sprites/layout.ts`) returns seats as `{id, code, sprite, x, y, rotation}`. It has no set field. `items` holds only catalog rows for sprites the layout uses, plus a hardcoded `"chair.office"` whenever any seat exists (`src/server/layout/layout.ts:200`). The seat query (l.78-89) does not select `seat_set_id`. The key list at l.115/117 hardcodes `desk.single` and `chair.office`.
- PUT save body is strict: `hasExactKeys(["baseVersion","w","h","floors","seats","fixtures"])` (`src/lib/validate/layout.ts:277`). Seats are `Placement` (id, sprite, x, y, rotation) and there is no set id. The save UPDATE writes `sprite_key` and never touches `seat_set_id`.
- `spriteOk("seat")` uses `SEAT_SPRITES = ["desk.single"]`. `checkLayoutRules` is pure, takes only a footprint lookup, and calls `chairFor` for every seat (l.229). That is why it cannot see a set.
- `save.ts:121` exempts `desk.single` from the hidden filter. The `refuseNewHidden` doc says "desks are exempt (seats are never created here)". It only checks fixtures and floors, so it has no seat branch yet.
- SIM-104 schema: `seat_sets.mode` is `desk_chair|desk|chair`. `desk_key` is non-null iff mode is not chair, and `chair_key` is non-null iff mode is not desk (`seat_sets_keys_check`). `seats.seat_set_id` is nullable, with a default-set insert trigger and a backfill. `SeatSetDto` is in `src/lib/seat-sets/types.ts`.
- All the call sites in the ticket are confirmed: `placement.ts:390-391`, `resolve-layout.ts:96,140-144`, `walk-path.ts:69`, `item-art.ts:115`, `validate/layout.ts:229`. `resolve-layout.ts:140` also hardcodes `desk.single` in the default auto-layout. `draft.ts`, `place-tool.ts`, `LayoutEditor.tsx` and `library.ts` also use `desk.single` or `SEAT_SPRITES`. The editor and library are SIM-107/108, so leave them, but this means AC5's "no literals" cannot be literally true repo-wide.

## Recommendations

1. **Read contract (additive only).**
   - Add `seatSets` (or a per-seat `setId`) to `LayoutResponse`. The recommended shape is `seats[i].setId` plus a top-level `seatSets: {id, mode, deskKey, chairKey}[]` for the sets in use. Do not put `name`, `hidden` or `isDefault` there; the layout response never exposes `hidden` for items (D67 2).
   - Chair-only and desk-only keys must still appear in `items`. The key query should be built from the sets' `desk_key` and `chair_key` instead of the literals, which also replaces the `used.add("chair.office")` fallback (l.200). For a Standard-only room, `items` must be identical to today's output. Check that the unconditional `desk.single`, `floor.wood` and `chair.office` keys in the query list (l.115-117) do not change the output. Only `used` filters the output, so the output is unchanged.
   - Left-join `seat_sets` in the seat SELECT. Treat a null `seat_set_id` (the column is nullable) as the org's default set. Resolve this server-side so the lib helper always gets a set.

2. **Save contract (no body change).**
   - Keep the strict body keys. The set stays server-owned and a save never changes `seat_set_id` (D107 (7) switching is a later ticket).
   - For each submitted seat, load its stored set under the same `for key share` and lock as the catalog read. The submitted `sprite` must match the set's visible art key (desk key, or chair key for chair-only). Otherwise refuse 422 `layout_unknown_sprite`.
   - Decide what `sprite` means for a chair-only seat. The least disruptive choice is `sprite = set.chair_key` (also stored in `seats.sprite_key`). `spriteOk("seat")` must then accept the set's key instead of `SEAT_SPRITES`. A chair key as a seat sprite needs `rotationAllowed`/`directional` checks to work for chair keys (`resolveFrameKey` and `REGISTRY` entries for chairs).
   - Pass the set into `checkLayoutRules`, either as a new `seatSetOf(seatId)` argument or by putting a resolved `{mode, deskKey, chairKey}` on each rules-input seat. It must stay pure and in `lib`. The default (Standard) must reproduce today's behaviour exactly.

3. **Hidden sets (AC4).**
   - In `refuseNewHidden`, add a seat branch. A seat whose stored `sprite_key` or tile is null is being placed anew. If its set is hidden, refuse 422 `layout_item_hidden`. A seat already placed (stored placement non-null) saves as before, including moves.
   - Define "anew" as stored `sprite_key is null`, which is what `placementOf` already uses. Re-placing an already-placed seat is not new.
   - Remove the `r.builtin_key !== "desk.single"` special case. Hidden sets, not hidden desk items, drive this (the desk catalog row can be hidden while a set uses it).
   - Keep the existing order: 404, 409, 409 seats changed, then 422 rules, then hidden. A hidden-set refusal is a domain 422, which is fine under R7 (it comes after no write; all checks run before the UPDATE).

4. **Helper `seatParts(seat, set)` in `src/lib/sprites/`.** It returns `{ desk|null, chair|null, tile (sit or standing), box, dir }`.
   - desk_chair: today's `chairFor` result (l.62-78 of `placement.ts`).
   - desk: same near-side chair tile, reserved as a standing spot, no chair art.
   - chair: footprint 1×1 at the seat tile, direction from rotation, no desk.
   - Keep `chairFor` exported only inside the helper's module so a test can assert Standard identity.

5. **Validator rules.**
   - desk-only: the chair tile counts for bounds and overlap (it is reserved).
   - chair-only: footprint 1×1. Does the chair block (`REGISTRY[key].blocks`)? Check it. The seat box and overlap use the chair tile.
   - `fixturesOnDesks`: for desk-only, the reserved chair tile arguably stays free (fixtures there would break the standing spot), but today fixtures may sit on a chair tile and are only blocked on desk tiles. Keep today's rule unless the spec says otherwise. A chair-only seat has no desk, so no `layout_fixture_on_desk` for its own tile (the chair tile is the seat). Confirm against LAY-07 phase 2.

6. **Tests.** Table-driven Standard-identity fixtures (validator, resolve-layout, walk-path, item-art, draw list), plus desk-only and chair-only cases for bounds at each rotation edge, overlap with a fixture, and walk path. Add a DB test for the hidden set 422 and for a placed hidden-set seat saving.

## Risks
- A required key in `items` is missing for a non-default set's art. `LayoutItem` exposes `w/h`, so the client footprint lookup (`catalogFootprints`) must also include chair-only keys. Without that the seat resolves as unplaced or `layout_unknown_sprite`.
- `catalogFootprints` is called without the registry fallback on save, so a set with a deleted or missing catalog row would 422 the whole save. The `seat_sets` FK to `map_items` (on delete restrict) prevents this, but it needs a test.
- `resolveLayout`'s auto default (l.140) places `desk.single` for unplaced seats. For a seat of another set it must use the set's key, or an unplaced chair-only seat will be mis-drawn. The ticket does not mention this call site, so add it to the plan.
- A client on an older bundle ignores `setId` and keeps working, since the change is additive. If the sprite-match rule in item 2 is too strict, it breaks saves for old clients that send `desk.single` for a non-Standard seat. That only matters once SIM-107/108 let seats leave Standard, so it is low risk now, but write the rule so Standard seats accept `desk.single` exactly.
- AC5's "no literals" must exclude `src/lib/layout-editor/*`, `LayoutEditor.tsx`, `signin-scene.ts`, `small-world-scenes.ts`, `dev/roommap/fixture.ts`, `default-layout.ts` and test files. State the exclusion list in the plan, or the reviewer will fail it.

## Open questions
1. Does a chair-only seat store `seats.sprite_key = chair key` and is that what the save/read `sprite` field carries? (Recommended yes.)
2. Does the chair block movement in chair-only mode (`blocks`) for walk-path and overlap?
3. `default-layout.ts` and `resolve-layout.ts:140`: in scope for this ticket (set-aware default) or limited to Standard with a follow-up?
4. Should the layout response expose `seatSets` for the sets in use, or only `setId` plus `items`? The client needs mode and keys either way.

Files: /home/user/simap/src/server/layout/layout.ts, /home/user/simap/src/server/layout/save.ts, /home/user/simap/src/lib/validate/layout.ts, /home/user/simap/src/lib/sprites/layout.ts, /home/user/simap/src/lib/sprites/placement.ts, /home/user/simap/src/lib/sprites/resolve-layout.ts, /home/user/simap/src/lib/seat-sets/types.ts, /home/user/simap/db/migrations/20261203120000_seat_sets.sql
