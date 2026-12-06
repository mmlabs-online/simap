Status: READY

# Plan — BUG-014: Devices on a desk spill off the tabletop and overlap (n/e/w desks, non-standard desk art)

## Scope summary
Scope reference is the bug report in `ticket.md` (Report, Steps, Expected, Actual, Root cause), limited by these decisions:

- D61 (1): "Every device placed at a seat (`seat_id`) is drawn on its desk, one sprite per device, at its type's preferred slot (e.g. first monitor right, second left, PC under the desk, small items on the desk top)". The slot (kind) comes from the catalog type (D61 / `resolveDeviceArt`, `src/lib/sprites/device-slots.ts:80-100`). This does not change.
- D62 A3: "Up to 2 slots per device kind; a 3rd or later device reuses the last slot shifted +3 px x, -3 px y; at most 4 drawn per kind, no "+n" marker." D62 A4: "A PC is painted before its desk (same row), offset toward the occupant." D62 A5: at most 8 devices per seat come from the API.
- D66 (2): desk "footprint and device slots are unchanged". This is about admin configuration (no admin-editable slots). This plan changes no admin config.
- D68: catalog images are drawn in the 24 px slot box (`DEVICE_IMAGE`, `src/lib/sprites/placement.ts:44`). Scaling them is BUG-015, out of scope here.

**Conflict, settled inside the decisions (orchestrator instruction):** the ticket's Expected/Scope/AC 2 asks for a "+N" marker. D62 A3 says "no "+n" marker", and per `CLAUDE.md` the decisions win over the ticket. So this plan keeps D62 A3:
- devices that do not fit on the tabletop are stacked with the D62 offset (`STACK` = [+3, −3]), clamped inside the tabletop;
- the 4-per-kind cap stays;
- no marker is drawn.

The layout returns an `overflow` count, so a later "+N" ticket only needs to draw it. The marker is listed as a follow-up that needs a new D-row from Ming (see Assumptions). This keeps the plan READY.

What this ticket implements (ticket Expected, minus the marker):
- "Every device on a desk is drawn inside the desk's tabletop, in every desk direction and for every desk art (built-in, package, seat-set or catalog art)."
- "No two devices on one desk overlap" while there is room.
- "Monitors sit along the edge away from the occupant, laptop and phone near the occupant, and a PC under the desk, as seen in screen space."

Root cause: **confirmed** as written in ticket.md, with corrected line numbers:
- `SLOTS` is at `device-slots.ts:29-50`, `STACK`/`MAX_PER_KIND` at `:53-54`, `AXES` at `:116-121`, `placeDevices` at `:124-163`.
- The call site is `placement.ts:465`. `footprint` comes from `:413`; `dir` from `:425`.
- `placeDevices` adds a rotated, fixed, s-tuned pixel offset to a tile (`:142-158`). It never sees frame sizes, the desk art or any bounds, so `n` pushes devices onto the front face and `e`/`w` stack 47 px monitors in one column.
- For catalog desk art, `addRowItem` (`placement.ts:288-331`) knows the drawn rect but returns nothing.

## Acceptance criteria → verification
"Base strip" (used below): the bottom 10 px of a device's drawn box (the frame, or the 24 px image box), inset by 2 px on each side when the box is at least 16 px wide. This is the part that touches the tabletop. Monitors may stick up above the tabletop (architect rec. 4). Without this rule, two monitors can never both show on an `e`/`w` single desk (37 px wide).

| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | The regression test reproduces the bug. It fails on `main` before the fix and passes after. Matrix: directions s/n/e/w; desks `desk.single`, `desk.pair` and a desk with no declared tabletop (a catalog custom image, 64×48 for `s`/`n`, 32×80 for `e`/`w`); 1 to 6 devices, each a prefix of [Monitor, Monitor, Laptop, PC, IP phone, Printer]. For every case: every on-desk device's base strip lies inside the tabletop, no two on-desk base strips intersect, and every PC's base strip lies inside the desk's drawn rect, below the tabletop. | `pnpm test src/lib/sprites/desk-devices.test.ts` › "BUG-014 regression: devices stay on the tabletop and do not overlap". Impl-log records the test's output on the pre-fix code (via `git stash` of the product files), with at least the `n` overflow and the `w` overlap failing. |
| 2 | (Ticket AC 2, adjusted to D62 A3.) Past the room limit, extra devices stack with the D62 `STACK` step on the last placed device of their kind, with their base strip still inside the tabletop. At most 4 are drawn per kind. No "+N" marker. The result reports `overflow` (stacked + dropped). | `desk-devices.test.ts` › "no room left: extra devices stack per D62 A3 inside the tabletop; overflow counts stacked and dropped". `device-slots.test.ts` overflow test rewritten (see Tests). |
| 3 | Monitors are on the back edge, laptop/phone on the occupant edge, PC under the desk, in screen space. Monitor 1 is on the occupant's right of monitor 2 (D61). | `desk-devices.test.ts` › "monitors behind laptop and phone; PC under; monitor 1 on the occupant's right", for all 4 directions on `desk.single` and `desk.pair`. |
| 4 | Desk art without a declared tabletop (a catalog image, a package frame outside `desk.*`, the placeholder) gets a default tabletop from its drawn box (screenshot 4). | `desk-devices.test.ts` › "defaultDeskTop: inside the drawn box, front band removed; close to the declared top of desk.single.s". `placement.test.ts` › "desk custom image: devices sit inside the image's default tabletop, not the desk.single offsets". |
| 5 | Monitor glow rects follow the new positions, and the lit (`states.on`) path is unchanged. | `placement.test.ts`: existing "the screen sits inside the monitor frame rect" (`:641`) and "states.on …" (`:1194`) still pass. New case: "screen rects equal the drawn monitor rects after the layout (two monitors, desk w)". |
| 6 | Screenshot 1–3 situations look right on `/dev/roommap`. | `pnpm dev`, open `/dev/roommap`. The fixture's s/n/e/w seats carry the 6-device set. Before and after screenshots are recorded in impl-log. |
| 7 | The Device types page preview still works unchanged (out of scope to redesign it). | `src/ui/deviceTypes/device-types-state.ts` is not modified. `SLOTS` stays exported with the same values. Its existing tests pass. |
| 8 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. |

## Ming verification after merge
- Screenshot 4: a real org desk with drawers, which is catalog custom art. Devices should sit on its upper part (the tabletop), not on the drawer front. `/dev/roommap` has no Drive-backed catalog images, so this is covered locally only by the unit tests in AC 4.
- A general look at real rooms with many devices per seat. Whether the D62 stacking past the room limit looks acceptable, or whether the "+N" follow-up is wanted.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/sprites/desk-top.ts` (new) | Pure helpers: `Box` type; `BASE_H = 10`, `BASE_INSET = 2`, `FRONT_BAND` (k); `baseStrip(box)`; `deskTop(drawn, declared, origin)` (declared rect from the registry, else `defaultDeskTop(drawn)`); `defaultDeskTop(drawn)` (2 px inset on sides and top, minus a bottom band of `round(drawn.h × FRONT_BAND)`); `underRect(drawn, top)` (the band between `top` bottom and the drawn bottom, 2 px side inset). | The tabletop geometry (root cause 1 and 2), kept pure and testable (R1: lib only). | No |
| `src/lib/sprites/device-slots.ts` | `placeDevices` gains a 5th parameter `geo: DeskGeometry = { top: Box; under: Box; desk: Box; frame: (key) => {w,h,anchor} \| undefined }` and does a screen-space layout (Approach step 3). `DevicePlacement` gains `stacked: boolean`. A new `layoutOverflow(list, inputCount)` helper, or an `overflow` field (see step 3), reports overflow. `SLOTS`, `STACK`, `MAX_PER_KIND`, `deviceKind`, `resolveDeviceArt` and the `DeviceKind`/`Slot` types stay. `AXES` stays (used for back/right). | Replaces the fixed offsets (root cause 1 and 3). | No |
| `src/lib/sprites/types.ts` | `RegistryEntry` (`:17-30`) gains `top?: [number, number, number, number]`, a tabletop rect in px from the footprint's top-left tile corner (same space as `anchor`), only on `desk.*` keys. | Declared tabletop for built-in desks (architect rec. 1). | No |
| `src/lib/sprites/keys.json` | Add a hand-measured `top` to the 8 `desk.*` entries (`:2601-2664`). | Data for the above. Not copied by `pack.mjs` (`buildManifest`, `pack.mjs:224-245`, copies only listed fields), so no atlas regen. | No |
| `src/lib/sprites/placement.ts` | `addRowItem` (`:288-331`) returns the desk's drawn box and the frame key (frame case: `seat px + anchor`, with the `shift` row; image: bottom-aligned `w×h` as `emitItem` `:566-570`; placeholder: the box). The non-row path (`:424`) computes it from `found.frame`. Build `geo` before `placeDevices` (`:465`). Sort the returned placements by frame bottom px, then left px, before `forEach`, so the `dev:${n}` ids (tie-break `byId`, `:541`) give back-to-front paint order. The monitor rect code (`:492-506`) is unchanged; it reads the new offset. | Call site; draw order of overlapping-but-stacked device frames; glow rects stay a single source. | No |
| `src/lib/sprites/desk-devices.test.ts` (new) | Regression test plus layout tests (see Tests). | AC 1–4. | No |
| `src/lib/sprites/device-slots.test.ts` | Pass a `geo` (helper built from the real manifest and `desk.single`) in `place` (`:20`). Rewrite the D62 overflow test (`:94-102`), the placeholder offset assertion (`:182-187`) and "keeps the slot's offsets" (`:207-211`) to the new semantics. Keep the other tests. | API change. The old assertions pin the removed offsets. | No |
| `src/lib/sprites/placement.test.ts` | Add the custom-image desk case and the screen-rect case (AC 4, 5). Adjust any assertion that pins old device px, if one fails. | AC 4, 5. | No |
| `src/lib/sprites/registry.test.ts` | Add: "`top` only on `desk.*` keys, four positive integers, inside the manifest frame rect (`anchor`..`anchor+w/h`)". | Guards hand-measured data against art drift (architect risk). | No |
| `src/app/dev/roommap/fixture.ts` | `DEMO_DEVICES` (`:39-49`): give the `n`, `e` and `w` seats (`seat-b1`, `seat-b2`, `seat-b3`) the 6-device set [Monitor, Monitor, Laptop, PC, IP phone, Printer]. Keep `seat-a1` (s). Update the doc comment (`:38`). | AC 6 (screenshots 1–3). | No |

Files that are not touched: `src/ui/deviceTypes/device-types-state.ts`, `public/sprites/office.json`, `scripts/sprites/*`, `src/lib/validate/sprite-manifest.ts`. If `src/app/dev/roommap/fixture.test.ts` has to change, record why in impl-log; it should not need to.

## Data model / migration
None.

## API contract
None.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/sprites/desk-devices.test.ts` › "BUG-014 regression: devices stay on the tabletop and do not overlap" | **Regression, first.** Uses `buildDrawList` with the real `office.json` (load like `placement.test.ts:26`). The tabletop oracle is local to the test: `REGISTRY[deskKey].top` (cast) when present, else the desk op's drawn rect. Base strips are computed in the test with the same 10 px / 2 px rule, so the test runs on `main` and fails there for the real reasons: `n` overflows the desk bottom, `w` monitors overlap, `e` crosses the left edge. Matrix as in AC 1. Device ops = frame ops with keys `device.*`; the PC is identified by `device.pc`. |
| `desk-devices.test.ts` › "pure layout: every case fits inside `defaultDeskTop` / declared top, no overlap, no stacking" | `placeDevices` with `geo` on the same matrix plus 0 devices (empty list), one `null`-type placeholder device and one image device (24 px box). Asserts `stacked === false` for every case up to 6 mixed devices. |
| `desk-devices.test.ts` › "no room left: extra devices stack per D62 A3 inside the tabletop; overflow counts stacked and dropped" | 6 monitors on `desk.single.e`: at most 4 drawn, the stacked ones are offset by k×`STACK` from the last placed monitor and clamped inside `top`, overflow = stacked + 2 dropped. Also 8 mixed devices on a tiny default tabletop (32×32 image). |
| `desk-devices.test.ts` › "monitors behind laptop and phone; PC under; monitor 1 on the occupant's right" | Screen-space depth along `AXES[dir].back`: each monitor's base centre is further back than each laptop/phone. The PC is `under` and inside `underRect`. D61 order. All 4 directions, `desk.single` and `desk.pair`. |
| `desk-devices.test.ts` › "defaultDeskTop: inside the drawn box, front band removed; close to the declared top of desk.single.s" | Pure helper. Each edge is within 4 px of the measured `desk.single.s` `top`. Degenerate small boxes (h < 10) still give a non-empty rect. |
| `desk-devices.test.ts` › "deterministic: same input gives the same placements" | No ordering or iteration flakiness. |
| `device-slots.test.ts` (rewritten cases) | The overflow case now asserts D62 stacking via `stacked`. Placeholder art draws `device.other` at the `other` kind's preferred zone. A package sprite family is laid out with its own frame size and the same kind zone. Existing key/kind tests stay. |
| `placement.test.ts` › "desk custom image: devices sit inside the image's default tabletop, not the desk.single offsets" | Screenshot 4 path. Uses the `withArt`/`image` pattern at `:580-608` with the 6-device set. |
| `placement.test.ts` › "screen rects equal the drawn monitor rects after the layout (two monitors, desk w)" | Glow rects stay in sync (`:492-506`, `:658-665`). |
| `registry.test.ts` › "`top` only on desk.* keys and inside the frame" | Data guard. |

Domain focus: the empty/null cases are covered (0 devices, a `deviceType` of null, an unknown frame key, which keeps today's `unknown` behaviour at `placement.ts:466-469`). Diacritics, dates and pagination do not apply.

## Approach
1. **Regression test first.** Write `desk-devices.test.ts` › regression `it`. Run it on the current code and record the failures in impl-log.
2. **Geometry (`desk-top.ts`, `types.ts`, `keys.json`).**
   - Measure the 8 desk `top` rects from the atlas. Use `pnpm sprites:contact` (output in `.cache/`) or view `public/sprites/office.png` at the frame coordinates in `office.json:4587-4700`. Record the measured values in impl-log.
   - Set `FRONT_BAND` so `defaultDeskTop` of the `desk.single.s` frame box is within 4 px of its declared `top` (start near 0.4).
   - `deskTop` converts a declared `[x,y,w,h]` to room px as `origin + [x,y]`, where origin = the seat's top-left tile px.
3. **Layout (`placeDevices`).**
   - Resolve each device's kind, art and key as today (`:134-152`, unchanged rules).
   - Apply the 4-per-kind cap (dropped devices count toward overflow).
   - Each device's drawn box is the frame `w×h`, or 24×24 for image art, centred in the frame as at `placement.ts:499-500`.
   - Process kinds in the order monitor, laptop, phone, other, pc, each kind in input order (primary first).
   - On-desk devices go in `geo.top`. PCs (`under: true`) go in `geo.under`.
   - Preferred base-centre point P:
     - Depth along `AXES[dir].back`: monitor at the back edge, laptop and phone at the occupant edge, other in the middle, PC at the bottom of `under`.
     - Along the occupant-right axis: monitors spread evenly along the edge, first monitor rightmost (D61). Other kinds use the fraction `(slot.u + 0.5)/long + slot.du/(32·long)` from `SLOTS` (clamped 0..1).
   - Candidate search: every integer position where the base strip lies inside the zone rect and the drawn box's x-range lies inside `geo.desk`. Reject candidates whose base strip intersects an already placed strip in the same zone (touching is allowed). Pick the one closest to P (squared distance), tie-break smaller y, then smaller x.
   - No candidate left: D62 A3 stacking. The position is the last placed device of the same kind (or P if none) + k×`STACK`, clamped so the base strip stays in the zone. Set `stacked: true`.
   - Output stays in input order (minus dropped). Each placement is anchored on the desk tile (`x = desk.x`, `y = desk.y`), with `offset = drawnTopLeftOfFrame − (desk tile px + frame anchor)`. That way `frameOp` (`:225-226`), `emitItem` (`:592-593`) and the monitor rects (`:494-495`) work unchanged, and `hostRow` (`:481`, `:489`) is untouched.
   - Return the overflow count. Preferred: keep the array return type and export `deviceOverflow(types, placements)`, which is simplest for the existing callers and tests. If that turns awkward, use a `{ placed, overflow }` object; then record the choice in impl-log.
4. **Call site (`placement.ts`).**
   - `addRowItem` returns `{ drawn, key }`. Build `geo` from `deskTop(drawn, key ? REGISTRY[key]?.top : undefined, origin)` (declared `top` used only when the frame was not shifted for a resized row, `:309-310`), plus `underRect` and `desk = drawn`.
   - Sort placements by frame bottom px, then left px, before assigning `dev:${n}` ids.
   - Per D62 A4, PCs stay tier 0 (painted before the desk).
5. **Screenshot 4 draw-order check.** With every frame inside the tabletop, the suspected `hostRow` clipping should be gone.
   - On `/dev/roommap`, put an `n` desk directly above another desk row and verify.
   - If clipping is still confirmed and the cause is `hostRow` in `placement.ts`, fix it there with a test. Otherwise record the evidence in impl-log as a follow-up.
6. **Fixture and screenshots.** Update `DEMO_DEVICES`. Take before and after screenshots of `/dev/roommap` for s/n/e/w and record them in impl-log.
7. Rewrite the old `device-slots.test.ts` assertions, then run all checks.

Rules:
- R1: all new logic is in `src/lib/sprites` (lib → lib only), and `placement.ts` stays lib. `pnpm check:layers` confirms it.
- R4: files limited to the table above.
- R5: new logic has unit tests.
- R2, R3, R6, R7: not touched (no schema, env, server or route change).
- UI copy (D36): no new copy, since there is no marker.

## Specialist input used
- frontend-developer
  - Rec. 1 (a tabletop rect plus a pure helper and a default for art without one): adopted. The rect is stored in the registry, not the manifest (see architect).
  - Rec. 2 (screen-space greedy layout, PC in its own under-desk rect): adopted. It uses a nearest-to-preferred-point search, not a shelf pack, so the D61 per-kind positions keep their intent.
  - Rec. 3 ("+N" marker): rejected for this ticket because of D62 A3. The overflow count is still returned, so the follow-up is cheap. The cap of 4 is kept per D62 A3, which answers the consult's open question.
  - Rec. 4 (convert px back to tile + offset so the call site and glow rects stay unchanged): adopted.
  - Rec. 5 (keep `SLOTS` for `device-types-state.ts`): adopted. `SLOTS` is unchanged.
  - Rec. 6 (test file `desk-devices.test.ts` with the matrix): adopted.
  - Rec. 7 (6-device seats on `/dev/roommap`): adopted. A catalog desk on `/dev/roommap` is rejected because the demo has no Drive images; that case goes to a unit test plus Ming verification.
  - Risk "pack script overwrites `top`": avoided, because `top` lives in `keys.json`.
  - Risk "`states.on` size differs": the layout uses the base frame. The on frame keeps the same anchor and offset rule as today (the lit path is unchanged).
- software-architect
  - Rec. 1 (`top` on `keys.json` desk entries, no packer change): adopted.
  - Rec. 2 (`defaultDeskTop` with a front band tuned against `desk.single.s`): adopted and tested.
  - Rec. 3 (pure px contract; placement returns the drawn rect; glow rects from the same source): adopted. It keeps the `placeDevices` name and the array shape rather than a new `layoutDeskDevices`, to limit churn in the existing tests.
  - Rec. 4 (fit and overlap on the base strip): adopted, and written into the ACs.
  - Rec. 5 (keep `SLOTS`): adopted.
  - Rec. 6 (test matrix incl. a custom image rect): adopted.
  - Conflict with D62 A3: settled inside the decisions (no marker); "+N" goes to a follow-up.
  - Risk "PC under the desk vs the tabletop AC": PCs are bounded by `underRect` inside the drawn rect, not by `top`.
  - Risk "`desk.pair` art drift": covered by the registry test.

## Assumptions
- **Follow-up (needs Ming, new D-row amending D62 A3):** draw one "+N" marker for devices past the tabletop's room (ticket AC 2 as written), possibly removing the 4-per-kind cap. This plan returns `overflow` so that ticket only adds a draw op and copy. The orchestrator should create it with `/ticket` after this ticket, or list it in `work/ming-todo.md`.
- Ticket AC 2 is implemented as "D62 A3 stacking, tested" instead of "+N marker, tested", per the decisions-win rule.
- The "no overlap" AC is about base strips (the bottom 10 px of each device box). Monitor screens may overlap other device art visually above that strip, and they paint back to front. On a 37 px wide `e`/`w` single desk this is the only way to show two monitors. Ming judges the look after merge.
- Seat-set desk art is not drawn on maps yet (SIM-111.3 BACKLOG). When it is, it gets the default tabletop through the same "no declared `top`" path. That ticket may add declared rects for seat sets.
- A catalog row resized away from the library footprint (frame `shift` ≠ 0, `placement.ts:309-310`) uses the default tabletop of its drawn box, not the declared `top`.
- Hotspots: no other open ticket (IN_PROGRESS/REVIEW/DONE) edits these files; the only DONE ticket is SIM-132, which is chat. BUG-015 (BACKLOG) will touch `DEVICE_IMAGE` handling in `placement.ts` and the 24 px image box in `device-slots.ts`, so expect a rebase there if it runs next.
- Size: about 250 changed lines of product code plus about 250 lines of tests, borderline against the ~400 guide. It is kept as one slice because the geometry, layout and call site are not useful apart (see Split proposal).

## Blocking questions
None.

## Split proposal
None. If the implementer's diff grows well past the estimate, the fallback split is:
- (a) `desk-top.ts`, the `keys.json` `top` rects and the registry test;
- (b) the layout, call site and regression test.

Only (b) fixes the bug, so the reviewer must not PASS (a) alone as BUG-014.
