Status: READY

# Plan — SIM-112: Switch a placed seat to another seat set in the editor

## Scope summary
- `docs/spec-v1.md:664-666` (LAY-07 phase 2): "**Switching a placed seat's set** (later ticket, P3): in the editor the
  Admin picks another set for a placed seat; the seat record (code, occupant, devices) is kept when the new footprint
  fits without overlap, else the save is refused (422). Until then the Admin removes and re-places the seat (SEA-01 guard)."
- `docs/spec-v1.md:645-646`: "hiding removes a set from the editor palette, placed seats of a hidden set keep drawing
  and working, and a save that places a hidden set anew is refused (422)."
- `docs/spec-v1.md:655-658`: desk-only seat keeps the chair tile reserved as its standing spot; chair-only seat: "The
  seat's anchor and footprint is the 1 × 1 chair tile, rotation = the way the chair faces".
- `docs/spec-v1.md:667-669`: "one placed set = one seat record (...) auth refusals only from the auth wrapper, domain
  refusals 409/422 (R7); schema changes expand-only (R2)."
- `docs/spec-v1.md:642`: "Every change is audited (SYS-03) and org-scoped (R6)."
- `work/decisions.md` D107 (7): "Switching a placed seat's set keeps the seat when it fits (later ticket)."
- `work/decisions.md` D124: "every path that creates, deletes, fills or empties a seat writes per-seat `seat.*` audit
  rows" (used for the audit shape, see Assumptions A4).
- Ticket out of scope: bulk switching.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Selecting a seat offers the other visible sets. | `palette.test.ts › switchOptions: visible sets except the seat's own, palette order; hidden and invalid sets left out`; `EditorInspector.test.tsx › one selected seat shows the Seat set select with the current set first and the other visible sets`; `› no select for a fixture, for several items, or when no other visible set exists`. Local run: `pnpm dev`, open a room editor in an org with ≥2 visible sets, select one seat. |
| 2 | When the new set's footprint fits without overlap, save keeps the seat id, code, occupant and devices and stores the new set. | `seat-sets.test.ts › switchSeatSet …` cases (fits, keeps key/seatId/code, anchor sprite); `save-plan.test.ts › buildSavePayload sends seatSetId only for seats whose set changed`; `save.test.ts › a switched seat: one seat-set update with the target id after the seat update`; DB: `layout.db.test.ts › switch: id, code, occupant and devices are kept and seat_set_id is the target` (`pnpm test:db`, CI). |
| 3 | When it does not fit, the editor warns and the save is refused (422). | `seat-sets.test.ts › switchSeatSet refuses out of bounds / overlap / chair spot taken; reducer leaves history, dirty and selection unchanged and sets a refused notice`; `save.test.ts › a switched seat that overlaps gives 422 layout_overlap with no write`; `› unknown, other-org or hidden target gives 422 layout_item_hidden with no write`; DB: `layout.db.test.ts › switch that does not fit gives 422 and the snapshot is unchanged`, `› hidden or other-org target gives 422 layout_item_hidden`. |
| 4 | The change is audited. | `save.test.ts › a switched seat writes one seat.set_change row (code, room, from, to) and setSwitched in room.layout_save`; `› no switch: audit meta unchanged` (existing test `audit meta holds counts and versions only` stays green unchanged); DB: `layout.db.test.ts › switch writes one seat.set_change audit row`. |
| — | Standard room unchanged (ticket Test plan). | `seat-sets.test.ts › Standard-only save: … the PUT body is the usual one` extended with `not.toHaveProperty("seatSetId")`; `save.test.ts` existing order / update-values tests stay green unchanged; `EditorInspector.test.tsx › no select when no other visible set exists`. Manual (reviewer, local): Standard-only org, move a seat and save; DevTools PUT body has no `seatSetId`. |

## Ming verification after merge
- None beyond the usual: optional manual check on the deployed image that a Standard-only room's editor looks and
  saves as before.

## Files to create / modify
Slice tag: **S** = server/wire, **E** = editor (see Split proposal).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/layout.ts` (S) | `:25-32` `LayoutSaveValue.seats` becomes `SeatPlacement[]` with new `export type SeatPlacement = Placement & { seatSetId?: string }`. `Placement` (`:11`) unchanged (RoomLayout keeps it). | Wire carries the optional target set. | No |
| `src/lib/validate/layout.ts` (S) | `parseShape` seats (`:334-344`): accept exactly the 5 keys, or the 5 + `seatSetId`; `seatSetId` must pass `isCanonicalUuid` (null, non-string, non-uuid → 400 `seats`); output carries `seatSetId` only when sent. Extract `seatPartsOf(item, shape, lookup)` (the `resolveFrameKey`/`footprintAt`/`REGISTRY[key].dir ?? ROTATION_TO_DIR` block of `:234-246`) as an export and use it inside `checkLayoutRules` (behaviour-preserving). | Parser is strict today (`hasExactKeys`); the draft op needs the same spot math the rules use. | No |
| `src/server/layout/save.ts` (S) | See Approach S1-S6: room select adds `code` (`:59-64`); replace the seat-set read (`:81-106`) with one `for share of ss` statement that locks current ∪ target sets; resolve targets (422 `layout_item_hidden`, same-set no-op); effective shapes into `checkLayoutRules` (`:135-138`); unplaced-hidden check on the effective set (`:143`); new `update seats set seat_set_id` statement only when a seat switched (after `:152-168`); per-seat `seat.set_change` audit + `setSwitched` in `room.layout_save` meta only when > 0 (`:205-217`); header comment `:46-50`. | AC2, AC3 (server backstop), AC4; the server derives shapes from the DB today, so a UI-only switch would 422. | No (imports `src/server/http/org-scope` but does not edit it) |
| `src/lib/layout-editor/save-plan.ts` (S/E) | `buildSavePayload(draft, baseVersion, baseline?)` (`:79-103`): push `seatSetId: i.set.setId` only when the seat has a non-null draft `setId` and its baseline entry (items, else tray, by `seatId`) has a different `seatSetOf(...).setId`. Seats absent from the baseline (created in this save) never carry it. | Byte-identical PUT for unchanged seats (Standard room unchanged; old server tolerates untouched saves). | No |
| `src/lib/layout-editor/save-run.ts` (E) | `:113` pass the running `baseline` to `buildSavePayload`. | As above. | No |
| `src/lib/layout-editor/draft.ts` (E) | New `switchSeatSet(draft, key, set, lookup)` after `rotateItems` (`:207-226`), anchor rule in Approach E1. | AC2/AC3 draft op through `checked()` (`:100-105`). | No |
| `src/lib/layout-editor/seat-sets.ts` (E) | `hiddenNewSeatSets` (`:36-51`): a placed baseline seat is skipped only while its draft `setId` equals its baseline `setId`; a switched seat whose target became hidden is reported. | Stale list: a switch to a set hidden meanwhile must warn and block save (LAY-07 `:645-646`). | No |
| `src/lib/layout-editor/palette.ts` (E) | New `switchOptions(sets, item)` after `seatSetPalette` (`:73-107`): reuses `seatSetPalette(sets, "")` order, drops the item's own `setId`, returns `{ id, name, mode, ref }[]`. | AC1 list in palette order (default first, name, id). | No |
| `src/lib/layout-editor/editor-state.ts` (E) | `EditorNotice` done `what` (`:38`) and `applyEdit` union (`:180`) gain `"switched"`; `EditorAction` (`:65-83`) gains `{ type: "switchSet"; setId: string }`; reducer case next to `rotate` (`:241-243`), Approach E2; `savePayload` (`:149`) passes `state.baseline` to `buildSavePayload`. | AC1-AC3 wiring, undo for free via `commit`. | No |
| `src/ui/roomlayout/EditorInspector.tsx` (E) | New props `seatSets: readonly SeatSetDto[]`, `onSwitchSet: (setId: string) => void`; under the single-selection block (`:65-73`), when exactly one seat is selected and `switchOptions` is non-empty, a labelled native `<select>` (current set first, marked current, then targets as `seatEntryLabel(name, seatModes[mode])`), `disabled={disabled}`, change → `onSwitchSet`. | AC1 control. | No |
| `src/ui/roomlayout/LayoutEditor.tsx` (E) | `:300-313` pass `seatSets={state.seatSets}` and `onSwitchSet={(setId) => dispatch({ type: "switchSet", setId })}`. | Wiring. | No |
| `src/ui/copy/roomlayout.ts` (E) | `editor.done` (`:116-125`) add `switched: "Seat set changed."`; `editor.inspector` (`:162-184`) add `seatSet: "Seat set"`, `seatSetCurrent: (label: string) => \`${label} (current)\``, `seatSetNote: "The seat keeps its code, occupant and devices."`. | D36 copy rule. | No |
| `src/lib/validate/layout.test.ts` (S) | Parser tests (Tests table). | R5. | No |
| `src/server/layout/save.test.ts` (S) | Fake: sets matcher `/join seat_sets/` → `/from seat_sets ss/`, `set()` helper gains `set_id`, target-only rows; `kinds` adds `"seat set update"`; new tests. | R5; the read statement text changes. | No |
| `src/server/layout/layout.db.test.ts` (S) | New tests in `describe("seat sets in the layout (db)")` (`:1104-1211`), reusing `setRoom`, `newSet`, `useSet`, `place`, `snapshotOf`, `addMember`, `addDevice`. | Ticket test plan "DB test that the seat record is kept". | No |
| `src/lib/layout-editor/save-plan.test.ts` (S/E) | `buildSavePayload` seatSetId tests. | R5. | No |
| `src/lib/layout-editor/seat-sets.test.ts` (E) | New `describe("switching a placed seat's set (SIM-112)")`; extend `:313-319`. | R5, ticket "draft swap tests". | No |
| `src/lib/layout-editor/palette.test.ts` (E) | `switchOptions` tests. | R5. | No |
| `src/ui/roomlayout/EditorInspector.test.tsx` (E, new) | `renderToStaticMarkup` tests of the select. | R5, AC1. | No |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx` (E) | One assertion: `EditorStatusLine` shows `"Seat set changed."` for `{kind:"done", what:"switched"}` (next to `:342`). | Copy reaches the status line. | No |

No file matches `.github/risk-tiers.yml` High paths (checked against the mirror in `.claude/loop.config.md:42-47`: no
`*.sql`, no `src/server/http/**`, no `**/auth*`, no `**/config.*`). Tier: Medium; the security reviewer still runs
because `src/server/` changes.

## Data model / migration
None. `seats.seat_set_id` already exists (SIM-104) and is read by the previous image (`src/server/layout/layout.ts`);
the PUT field is additive. R2 is not triggered.

Rolling-deploy note (R2 spirit): old client → new server works (field optional). New client → old server answers 400
only for a save that actually switches a set (untouched saves send the same body as today), during the normal
deploy window.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/{id}/layout` | As today; each `seats[]` item may add `seatSetId` (canonical uuid). Absent = keep the stored set. `null`, non-string, non-uuid or any other extra key → 400. Sent by the editor only for seats whose set changed. | As today (`LayoutResponse`; `seatShapes` now shows the new set). | 400 `invalid_request` (field `seats`); 409 `layout_stale` / `layout_seats_changed` (unchanged); 422 `layout_item_hidden` (target unknown, other org or hidden; one refusal, no existence leak, R6), 422 `layout_overlap` / `layout_out_of_bounds` / `layout_unknown_sprite` / `layout_bad_rotation` / `layout_fixture_on_desk` (fit against the target set's shape). 401/403 only from `withAuth` (unchanged, R7). | Admin (unchanged, `route.ts:41` `tier: "admin"`). |

`seatSetId` equal to the seat's current effective set (NULL resolves to the default) is accepted as a silent no-op:
no write, no audit row, no hidden refusal (A5).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/layout.test.ts › parseLayoutSave/validateLayoutSave: a seat may carry seatSetId (canonical uuid); output keeps it` | wire |
| `… › seatSetId null, number, non-canonical uuid, or a 7th key gives 400 field seats` | wire, boundary validation |
| `… › seats without seatSetId parse to objects without the key (body unchanged)` | Standard unchanged |
| `… › checkLayoutRules results unchanged after the seatPartsOf extraction` (existing suite stays green; add one chair-only + one desk-only spot assertion on `seatPartsOf`) | refactor safety |
| `src/lib/layout-editor/seat-sets.test.ts › switchSeatSet desk+chair → desk-only keeps x, y, rotation, key, seatId, code; sprite = desk key; set = target` | AC2 |
| `… › desk+chair (rot 0/90/180/270) → chair-only puts the chair on the old chair spot facing the way the person faced; sprite = chair key` | AC2, anchor rule A1 |
| `… › chair-only (rot 0/90/180/270) → desk+chair places the desk so its chair spot is the old chair tile; 90/270 use the swapped footprint` | AC2, anchor rule, `footprintAt` 90/270 |
| `… › round trip A → B → A gives back x, y, rotation and the baseline set object; isDirty false` | dirty correctness |
| `… › chair-only → desk refused when the desk leaves the grid (layout_out_of_bounds) or overlaps a blocker (layout_overlap) or another seat's chair spot (layout_overlap); draft unchanged` | AC3 |
| `… › desk → chair-only frees the desk tiles (a fixture placed there afterwards is allowed)` | fit model |
| `… › rotation the new anchor does not allow falls back to 0 (stubbed lookup/registry item that is non-directional), spot rule applied at 0` | A2 |
| `… › same set returns ok with the identical draft object; fixture key and unknown key refused (layout_unknown_sprite)` | A5, guards |
| `… › a new desk (seatId null) switches too; createGroups then groups it under the target set` | new desks |
| `… › reducer switchSet: one selected seat → history +1, notice done switched, selection kept; undo restores sprite, x, y, rotation and set` | AC2, undo |
| `… › reducer switchSet ignores: frozen (read-only / saving), 0 or ≥2 selected, fixture selected, unknown or hidden target, same set (state identical)` | AC1, bulk out of scope |
| `… › reducer switchSet refused fit: notice refused with the rule code; history, dirty and selection unchanged` | AC3 warn |
| `… › savePayload after a switch is ok and its body carries seatSetId only on the switched seat` | wire |
| `… › hiddenNewSeatSets reports a placed seat switched to a set that is now hidden; an unswitched placed seat of a hidden set is still not reported` | LAY-07 hidden rule |
| `… › Standard-only save: seatSetId null on every add; the PUT body is the usual one` (existing `:313`, add `expect(f.bodies[0]!.seats[0]).not.toHaveProperty("seatSetId")`) | Standard unchanged |
| `src/lib/layout-editor/save-plan.test.ts › buildSavePayload sends seatSetId only for seats whose set changed vs the baseline (items and tray); never for seats not in the baseline; never without a baseline` | wire |
| `src/lib/layout-editor/palette.test.ts › switchOptions: visible sets except the seat's own, palette order; hidden and invalid sets left out; a seat of a hidden set still gets the visible targets` | AC1 |
| `src/server/layout/save.test.ts › the seat-sets read is one statement: ss.org_id = $1, targets bound as $3 uuid[] (sorted, distinct), order by ss.id, for share of ss, after the seat lock and before the catalog seed` (replaces `:390-399`) | lock order |
| `… › no seatSetId: statement order and seat UPDATE values unchanged; no seat set update; audit meta unchanged` (existing `:128`, `:195`, `:221` unchanged) | Standard unchanged |
| `… › a switched seat: one seat set update ($3 ids, $4 target ids, org_id = $1 and room_id = $2) after the seat update` | AC2 |
| `… › target equal to the current set (or to the default when the seat's set is NULL) is a no-op: no seat set update, no seat.set_change` | A5 |
| `… › unknown/other-org target (no row) and hidden target give 422 layout_item_hidden, rollback, no seat update, no audit` | AC3, R6 |
| `… › a switched seat that does not fit the target shape gives 422 layout_overlap / layout_unknown_sprite (old anchor sprite) with no write` | AC3 |
| `… › stored-unplaced seat of a hidden set switched to a visible set saves; unswitched stays 422` | effective-set hidden check |
| `… › a switched seat writes one seat.set_change row (entity seat, entityId seat id, meta {code, room, from, to}) and room.layout_save meta gains setSwitched: 1` | AC4 |
| `src/server/layout/layout.db.test.ts › switch: id, code, occupant and devices are kept and seat_set_id is the target (desk+chair → chair-only at the old chair spot)` | AC2 (ticket DB test) |
| `… › switch that does not fit gives 422 and the snapshot is unchanged` | AC3 |
| `… › hidden target and other-org target give 422 layout_item_hidden; snapshot unchanged` | AC3, R6 |
| `… › switch writes exactly one seat.set_change audit row with from/to; a no-op seatSetId writes none` | AC4, A5 |
| `… › a seat with NULL seat_set_id and seatSetId = the default stays NULL` | no backfill |
| `… › after a switch commits, updateSeatSet changing the target's mode gives 409 item_in_use` | set-edit guard sees the switch |
| `src/ui/roomlayout/EditorInspector.test.tsx › one selected seat shows the Seat set select with the current set first (marked current) and the other visible sets` | AC1 |
| `… › a seat of a hidden set shows it as current; it is never offered as a target` | AC1, LAY-07 |
| `… › no select for a fixture, for several items, or when no other visible set exists; disabled when disabled` | AC1, Standard unchanged |
| `src/ui/roomlayout/LayoutEditorViews.test.tsx › EditorStatusLine shows Seat set changed.` | copy |

Domain focus: empty/null fields (seatSetId null → 400; NULL seat_set_id → default), boundary validation at the PUT.
Diacritics: set names are user data; the select shows them as is (tests use a Vietnamese name, e.g. "Bàn đứng").

## Approach
**Server and wire (slice S)**
- S0. `SeatPlacement` type; parser accepts the optional key (exact-key check: 5 keys, or 6 with `seatSetId`).
  `parseLayoutSave` → `checkLayoutBasics` needs no change (any desk or chair sprite).
- S1. `save.ts` room lock: `select layout_version, code from rooms ... for update` (code for audit meta).
- S2. Replace the seat-set read with one statement (keep the column list starting `select s.id as seat_id` so the
  test `kinds` label still matches):
  ```sql
  select s.id as seat_id, s.code, ss.id as set_id,
         (s.tile_x is null or s.tile_y is null or s.tile_rotation is null or s.sprite_key is null) as unplaced,
         ss.mode, ss.desk_key, ss.chair_key, ss.hidden
    from seat_sets ss
    left join seats s on s.org_id = ss.org_id and s.room_id = $2
     and ss.id = coalesce(s.seat_set_id,
           (select d.id from seat_sets d where d.org_id = $1 and d.is_default))
   where ss.org_id = $1 and (s.id is not null or ss.id = any($3::uuid[]))
   order by ss.id, s.id
     for share of ss
  ```
  `$3` = distinct sorted submitted `seatSetId`s (empty array when none). One statement, rows locked in `ss.id` order,
  so the global order stays room → seats `for update` → seat_sets `for share` → map_items `for key share`
  (`edit.ts:140-141` comment stays true; `updateSeatSet` `for update` on a target waits, then its in-use count sees
  the switched seat). `ss` is the preserved side of the outer join, so `for share of ss` is allowed.
- S3. Resolve, before the catalog seed (`:109`): per submitted seat with `seatSetId`: no row for that id → 422
  `layout_item_hidden`; id equals the seat's current `set_id` → drop it (no-op); else row `hidden` → 422
  `layout_item_hidden`; else effective shape = target shape (`toSeatShape`; null → 422 `layout_item_hidden`) and
  record `{ seatId, code, from: currentSetId ?? null, to }`. Other seats keep their current shape.
- S4. `checkLayoutRules` with effective shapes (unchanged call shape). The unplaced-hidden check uses the effective
  set: a switched seat's target is never hidden (S3), so only unswitched rows with `unplaced && hidden` refuse.
- S5. Seat update unchanged. Then, only when switches exist:
  `update seats s set seat_set_id = v.sid, updated_at = now() from unnest($3::uuid[], $4::uuid[]) as v(id, sid)
  where s.org_id = $1 and s.room_id = $2 and s.id = v.id`. Unswitched seats (including NULL rows) are never touched.
- S6. Audit (same tx, after `room.layout_save`, before the re-read): one `writeAudit` per switch, action
  `seat.set_change`, entity `seat`, `entityId` seat id, meta `{ code, room: roomCode, from, to }` (ids and codes only,
  SYS-03); `room.layout_save` meta adds `setSwitched: n` only when n > 0. At most `LAYOUT_LIMITS.seats` rows.
- R6: every statement goes through `orgQuery` with `org_id = $1`; a target of another org has no row → same 422 as
  hidden. R7: all new refusals are `Abort` 422 inside the tx before any write; auth stays in `withAuth`.

**Editor (slice E)**
- E1. `switchSeatSet(draft, key, set, lookup)`: refuse fixture/unknown key (`layout_unknown_sprite`); same `setId`
  as the item → `{ ok: true, draft }` (same object). Anchor rule "keep the person's spot" (A1):
  1. `old = seatPartsOf(item, seatSetOf(item), lookup)`; refuse `layout_unknown_sprite` if null.
  2. New rotation: desk→desk or chair→chair: same; desk→chair: the rotation of `old.spot.dir` (the way the person
     faced); chair→desk: the desk rotation whose chair faces `old.spot.dir` (opposite direction). If the new anchor
     does not allow it (`rotationAllowed` / not directional), use 0 (A2).
  3. New position: chair target → `(old.spot.x, old.spot.y)`; desk target → `old.spot − seatPartsOf({x:0,y:0,rotation},
     target, lookup).spot` (desk→desk with the same footprint gives back the same x, y).
  4. Item `{ ...i, sprite: anchorKey(set), x, y, rotation, set }` (Standard with `setId === null` drops `set`, as
     `draft.ts:127`); `checked(...)`.
- E2. Reducer `switchSet`: return `state` when frozen, `selection.length !== 1`, the item is not a seat, the target
  is not a visible set in `state.seatSets` with a valid `toShapeRef`, or it equals the item's `setId`. Ref to use: the
  baseline's own `set` object when the seat's baseline entry already has that `setId` (keeps `isDirty` exact on a
  switch back), else `toShapeRef(dto)`. `applyEdit(state, switchSeatSet(...), "switched")`; selection kept (keys do
  not change). A refusal sets `notice: refused` and leaves history untouched (AC3 "editor warns"); the server 422 is
  the backstop for stale lists or footprints, shown by the existing `SaveErrorBanner`.
- E3. UI select in `EditorInspector`, wiring in `LayoutEditor`, copy in `src/ui/copy/roomlayout.ts` (D36). Native
  `<select>` with a visible `<label>` for keyboard and screen-reader use; the note `seatSetNote` under it.
- R1: lib stays pure; UI imports only lib and copy; `pnpm check:layers` must pass. R4: no README/lock-doc edits (A7).

## Specialist input used
- frontend-developer rec 1-4, 7: adopted (draft op through `checked()`, reducer action, inspector select, tests).
  Anchor rule: their recommendation "keep x, y" is **not** the proposed default; the plan proposes "keep the
  person's spot" (A1) because the occupant's position then never moves and A→B→A is exact; "keep x, y" is the
  listed alternative. Rec 5 wire: adopted in the api engineer's form (`seatSetId`, explicit id, changed seats only).
  Rec 6 audit: adopted as per-seat rows (matches D124). Risk "Standard must stay without `set` key": handled in E1/E2.
- api-platform-engineer A (optional per-seat `seatSetId`, 400 for null/bad): adopted. B1 (one `for share`
  statement over current ∪ targets ordered by id): adopted, statement in S2. B2-B4: adopted, except the seat-set
  write is a separate statement only when switches exist (instead of a `case` in the existing UPDATE) so the
  Standard path's UPDATE text and values stay identical (existing `save.test.ts:195-211` stays green). B5 audit:
  adopted (`seat.set_change`, `{code, room, from, to}`, `setSwitched` only when > 0). Their open Q1: there is no
  audit action allow-list (`src/server/audit/write.ts` takes any string; no viewer filter references `seat.*`
  actions), so the name is free. Q2: `GET` already returns `seatShapes` with `setId` (`src/server/layout/layout.ts:109-112`,
  `map-view.ts:142-148`). Q3: no-op (A5). Q4 (`checkOrgItems` lock strength): unchanged by this ticket, the
  `map_items` lock is not touched.

## Assumptions
Defaults proposed for Ming's approval round (not blocking; the plan is written for the default):
- **A1 Anchor rule on chair-only ↔ desk.** Default: keep the person's spot and facing. Desk → chair-only: the chair
  goes on the old chair/standing tile, facing the way the person faced. Chair-only → desk: the desk is placed so its
  chair spot is the old chair tile. Desk ↔ desk modes keep x, y, rotation. *Alternative:* keep the stored x, y
  (simpler, ~30 fewer lines; the occupant's spot moves by a tile and the desk grows right/down from the chair tile).
- **A2 Rotation the new anchor does not allow.** Default: fall back to rotation 0 (then A1 at 0). In this phase the
  only desk and chair (`desk.single`, `chair.office`, `src/lib/map-items/library.ts:16-17`) allow all four, so this
  path is reached only by future items. *Alternative:* refuse the switch with `layout_bad_rotation`.
- **A3 Wire.** Default: `seatSetId` only on switched seats; absent = keep; null is 400.
- **A4 Audit shape.** Default: one `seat.set_change` row per switched seat (`meta {code, room, from, to}`, `from`
  resolved to the current effective set id, null only when the org has no default), plus `setSwitched: n` in
  `room.layout_save` only when n > 0. Matches D124's per-seat `seat.*` rows. *Alternative:* a list in the
  `room.layout_save` meta.
- **A5 Same-set switch.** Default: silent no-op in both places. Editor: the select does not offer the current set,
  and the reducer ignores it (no undo step). Server: `seatSetId` equal to the current effective set → no write, no
  audit, no hidden refusal (a seat may stay in a hidden set). *Alternative:* 400 on the server.
- **A6 Scope of "a selected seat".** One selected seat only (bulk is out of scope). New desks (not yet saved) and
  seats placed from the tray in this session can switch too; a new desk's set is then used by the seat create
  (`createGroups`), and a tray seat's stored hidden set no longer blocks the save once it switched to a visible set.
- A7 Hotspots (batch 2026-12-03-3):
  - SIM-110 edits `src/ui/copy/roomlayout.ts` `presence` block (`:35-42`); this plan edits only the `editor.done`
    and `editor.inspector` blocks (`:116-125`, `:162-184`) → separate hunks, an easy rebase. This plan does not touch
    `src/ui/roomlayout/SeatOverlay.tsx`.
  - SIM-111 slice 1 edits `src/server/README.md:11` and `src/server/seat-sets/edit.ts:139-143`; this plan touches
    neither. The README layout-save lock line already omits seat_sets (stale since SIM-105); the lock order itself
    is unchanged by SIM-112, so the fix is left to SIM-111's edit of that line (or a follow-up), to avoid a conflict.
    SIM-111's later slices (S3) may touch `layout-editor/palette.ts` and `LayoutEditor.tsx`; this plan adds a
    function after `seatSetPalette` and two props at `:300-313`, expect a rebase there.
  - SIM-120 (BACKLOG) will add `seat.create`/`seat.delete` rows in the layout save path; `seat.set_change` follows the
    same per-seat pattern, no conflict now.
- A8 The client also refuses a switch the server would refuse for fit; when footprints are stale the server 422 is
  shown by the existing save error banner (no new banner copy).
- A9 Devices on a chair-only seat after a switch keep their rows; the map shows the "devices here" marker (SIM-109),
  per `docs/spec-v1.md:657-659`. No device data changes.

## Blocking questions
None.

## Split proposal
Estimate: product code ~320 changed lines (save.ts ~85, validate/layout.ts ~35, draft.ts ~50, editor-state.ts ~30,
save-plan/save-run ~20, palette/seat-sets ~25, EditorInspector/LayoutEditor ~45, copy/types ~15); tests ~550 (unit
~380, DB ~170). Total ~870, above the ~400 guide, though the product part alone is under it.

Proposed default: **one PR** (the product diff is ~320 lines and the two halves are only useful together; the
reviewer can read the slice tags above). If Ming prefers smaller PRs, split along the tags:
- SIM-112.1 (S): wire type, parser, `save.ts`, `buildSavePayload` baseline diff, server unit + DB tests (~420
  lines). Ships first: the server accepts `seatSetId` before any client sends it.
- SIM-112.2 (E): draft op, reducer, select, copy, editor tests (~450 lines). AC1 and the editor half of AC3 land here.
