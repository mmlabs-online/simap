# Consult — api-platform-engineer (SIM-112)

SIM-112 consult (read-only). All file:line refs are in /home/user/simap.

## Findings

1. **The PUT is strict today.** `parseShape` (src/lib/validate/layout.ts:335) accepts a seat only with exactly `id, sprite, x, y, rotation`, via `hasExactKeys`. An extra `seatSetId` is a 400 on the **previous image**. The new server needs no change for old clients.
2. **Where a seat's set is read.** save.ts:82-103 reads each seat's current set and share-locks it (`for share of ss`, ordered by `ss.id`). A NULL `seat_set_id` resolves to the default set. save.ts:104-106 builds `shapes` from those rows, and save.ts:136 feeds them to `checkLayoutRules`. Both are the CURRENT set's shape.
3. **Fit logic already exists.** `checkLayoutRules` (layout.ts:219-284) handles shape, footprint, bounds, chair spot, overlap and fixture-on-desk. `spriteOk` with `shapeAnchor` (layout.ts:223) requires the seat sprite to match the shape's anchor key. `anchorKey` is in src/lib/seat-sets/shape.ts:20, so a chair-only seat stores its chair key as `sprite_key`.
   - A switch therefore needs the new set's shape in `shapes`, and the client must send `sprite = anchorKey(newShape)`. Otherwise the server answers 422 `layout_unknown_sprite`.
4. **The unplaced-and-hidden check is wrong for a switch.** save.ts:143 refuses `unplaced && hidden` using the current set, so it must use the effective (post-switch) set.
5. **The update statement** (save.ts:156-167) never touches `seat_set_id`. Seats are never created or deleted in the save, so the id, code, occupant and devices (`seats.id`) are kept. Only the set, sprite and tile change.
6. **Concurrency with set edits.**
   - `updateSeatSet` takes `for update` on the set row only (edit.ts:155).
   - Its in-use guard counts seats (edit.ts:171-180) and runs after that lock, so a save holding a `share` lock on the target set serializes against it.
   - A mode or desk change either waits for the switch commit and then gets 409 `item_in_use`, or commits first and the switch reads the new mode. No stale shape is possible if the save locks the TARGET set `for share` before computing shapes.
   - The seats POST uses `key share` (seats.ts:379). `for share` conflicts with `for update` only. Share locks do not conflict with each other.
7. **A seats-POST-style refusal already exists for sets.** seats.ts:383 returns 422 `layout_item_hidden` for an unknown, other-org OR hidden set, so there is no existence leak (R6). Reuse that exact behavior.
8. **Audit shape.** `seat.create` writes one row per seat with `meta {code, room, seatSetId}` (seats.ts:403-409). `room.layout_save` meta is small counts (save.ts:205-217).
9. **Risk tier.** Nothing planned matches `.github/risk-tiers.yml:6-30`.
   - The touched files are src/server/layout/save.ts, src/lib/validate/layout.ts, the layout route, src/lib/layout-editor/**, src/ui/roomlayout/** and tests.
   - src/server/http/** is not touched, and no `*.sql` is needed because `seats.seat_set_id` already exists.
   - The tier is therefore Medium (default) with no plan gate, but Ming still approves the PR.

## Recommendations

**A. Carry the switch as an optional per-seat `seatSetId` on the existing PUT, not a separate endpoint.** (AC2, AC3)
- Atomicity: the move or rotation and the set change must be validated against the whole draft (overlap with other seats and fixtures) and committed under the room's `layout_version`. A separate endpoint would need its own stale check and version bump, and would fit-check against the stored layout instead of the draft. It would also give two orderings of save calls that can half-apply.
- Wire format: a seat may carry `seatSetId` as a canonical uuid. Absent means "keep". Reject `null`, a non-uuid and a non-string with 400. This avoids ambiguity with the NULL-means-default storage.
- Parser: replace the exact-key check for seats with "5 keys, or 6 including `seatSetId`", and add `seatSetId?: string` to `Placement`. Keep it out of the fixture shape.
- Client (`save-run.ts`, `save-plan.ts`): send `seatSetId` ONLY for seats whose set changed in the draft, and omit it otherwise. This keeps the Standard-only body byte-identical (the "check Standard room is unchanged" manual test, and the existing seat-sets.test.ts:313 style test) and keeps old-server/new-client rolling deploys from getting a 400 on untouched saves.

**B. Server steps in save.ts** (keep the lock order room → seats for update → seat_sets for share → map_items):
1. After the seats lock, collect the distinct submitted `seatSetId`s. Lock the union of current sets and targets in ONE `for share` statement ordered by `ss.id`, so locking order stays consistent. Read `id, mode, desk_key, chair_key, hidden`, scoped by `org_id` (R6, orgQuery).
2. Per submitted seat:
   - The effective set is the target if it was sent, else the current set (NULL resolves to the default).
   - A target that is missing from the lock result (unknown or other org) or `hidden` gives 422 `layout_item_hidden`. A target equal to the current effective set is a no-op: no write, no audit, and no hidden refusal (a seat may stay in a hidden set, as LAY-07 allows).
   - Build `shapes` from the effective set. Run the unplaced-and-hidden check (save.ts:143) on the effective set.
3. `checkLayoutRules` then gives the 422 fit result: `layout_overlap`, `layout_out_of_bounds`, `layout_unknown_sprite` or `layout_bad_rotation`. No new code is needed. The UI maps these to the warning (AC3).
4. Update statement: add a `uuid[]` parameter, and set `seat_set_id = case when v.sid is null then s.seat_set_id else v.sid end`. A non-switched seat with NULL stays NULL, so there is no backfill and no behavior change.
   - Pitfall: do not write the default's id for untouched seats. A hidden default is impossible, but this keeps old-image rows byte-identical.
5. Audit:
   - Per switched seat, one row `seat.set_change` (entity `seat`, `entityId` = seat id) with `meta {code, room, from, to}`. Resolve a NULL `from` to the default set's id. Select `code` in the locked-seats query. Rows are bounded by LAYOUT_LIMITS.seats.
   - Add only a count to the `room.layout_save` meta, e.g. `setSwitched: n`, to respect SYS-03's small meta. Add the count only when n > 0 so existing audit meta is unchanged.
   - Audit rows are written in the same tx, after the writes (AC4).
6. R7: all new refusals are 409/422 `Abort`s inside the tx, before any write. 401/403 stay in `withAuth` (`tier: "admin"`, route.ts:41). Nothing new is raised after a side effect.

**C. R2 and compatibility.** No migration is needed. The previous image already reads `seat_set_id` (layout.ts:93), and the new columns of the PUT body are additive, so the previous image keeps working against the same DB. This is backward-compatible for old clients, and the only breakage is new-client-to-old-server when a switch is sent, which is a normal rolling-deploy window. Say so in the plan.

**D. Tests.**
- Unit:
  - Parser accepts optional `seatSetId`, and 400 for null/bad uuid/extra keys.
  - Draft swap computes the correct anchor sprite per mode.
  - The client sends `seatSetId` only for changed seats.
- DB (`layout.db.test.ts` around line 1139 has the seat-set pattern):
  - Id, code, occupant and devices are kept after a switch.
  - Switching to a set that does not fit gives 422 and rolls back (nothing changes).
  - A hidden or other-org set gives 422 `layout_item_hidden`.
  - An audit row exists.
  - A concurrent `updateSeatSet` mode change gives 409 `item_in_use` after the switch commits.

## Risks

- Lock-order deadlock: locking targets in a second statement, separate from the existing current-set lock, risks inconsistent order if another multi-set locker ever appears. Use the single ordered union.
- Chair-only conversions: for a chair-only set the tile is the chair spot (layout.ts:251-255) and a desk-chair to chair switch changes what the tile means. The fit check handles it, but the editor must send the anchor sprite and recompute the footprint, or it will get 422 on every switch.
- Other callers of `LayoutSaveValue` and the PUT: SIM-120 (AI layout) is also touching the save path (ticket mentions `saveRoomLayout`). Make sure the optional field does not break its payload builders.
- Existing audit on seat codes uses `meta.seatSetId`. Use `from`/`to` for the switch, but check the audit-viewer filters for a `seat.*` action allow-list.
- Seat limit: up to LAYOUT_LIMITS.seats audit rows in one save in the worst case; acceptable, but note it.

## Open questions

1. Is `seat.set_change` acceptable as the audit action name, or does an audit-action allow-list or enum need an update? (I did not read src/server/audit/write.ts.)
2. Does `GET /layout` already return each seat's set id (and mode) for the editor? If not, that read needs the addition in layout.ts:93's query, and the UI needs it to offer "other visible sets".
3. Should an explicit `seatSetId` equal to the current set be a silent no-op (recommended) or a 400?
4. Does `checkOrgItems` in edit.ts take any lock stronger than `key share` on `map_items`? Please confirm it cannot conflict with the save's `for key share` (save.ts:131) while holding the set lock.
