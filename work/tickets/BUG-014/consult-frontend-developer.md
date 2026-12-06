# Consult — frontend-developer (BUG-014)

**Findings**

- Current layout: `placeDevices(desk, footprint, dir, types)` (`src/lib/sprites/device-slots.ts:124`) takes no frame sizes and no desk art. It picks a tile from `u` (`:142-144`) and adds a rotated pixel offset from the fixed `SLOTS` table (`:29-50`, `AXES` `:116`). `STACK` (`:53`) shifts the 3rd+ device of one kind. Nothing checks frame size, tabletop or overlap.
- Call site (`src/lib/sprites/placement.ts:465-507`): `footprint` is the desk tile box (`:413`). The device frame top-left is `d.x*TILE + f.anchor + d.offset` (`:494-495`). Image devices are drawn in a 24 px box (`DEVICE_IMAGE`, `:44`) centred in the base frame (`:499`, `:592`).
- Desk frame geometry (`public/sprites/office.json:4647-4700`): `desk.single.n` is 68x53 with anchor [-2,-19], so it spans y -19..34 relative to its tile. `desk.single.e` is 37x84 with anchor [-3,-20]. `SpriteFrame` (`src/lib/sprites/types.ts:32`) has no tabletop field. A seat-set or catalog desk with no manifest frame is drawn as an image or placeholder box (`placement.ts:565-574`), bottom-aligned in the tile box. `placeDevices` never sees its shape.
- Draw order: devices are `sub` items with `hostRow = seat.y + footprint[1] - 1` (`placement.ts:481`, `:489`). Sort is by row, then tier (`:533-543`): under (PC) first, then furniture, then sub. A device that spills below the desk's last row is still painted at the host row, so the next row's desks and chairs paint over it. This probably explains screenshot 4 (suspected, not reproduced). Keeping every frame inside the tabletop, above the host row's bottom edge, should fix it.
- Monitor screen rects: they are pushed only on the non-lit path (`placement.ts:492-506`), from `d.x`, anchor and `d.offset`. The lit path returns early at `:476-484` with no rect, because the `states.on` frame carries its own glow. The rects are consumed at `:658-665` via `screenRect` for the "screen" op and the pulse. So `placeDevices` must keep producing a pixel position that `:494` can read.
- Other consumers: `src/ui/deviceTypes/device-types-state.ts:37-43` reads only `SLOTS[kind][0]` (`u`, `du`, `dv`, `under`) for a diagram marker on a 2-tile desk. `device-slots.test.ts:97` and `:186` read `SLOTS` directly. `src/app/dev/roommap/fixture.ts:38-50` has `desk.single` in four rotations with 2 monitors, a PC, a phone and a printer. Check `fixture.test.ts` when the layout changes.

**Recommendations**

1. Tabletop rect (AC 1)
   - Add optional `top?: {x,y,w,h}` (sprite-local px) to `SpriteFrame` (`types.ts:32`). Fill it per direction for desk frames in the pack script that writes `office.json`. The room-px rect is `tile*TILE + anchor + top`.
   - Add a pure helper, for example `deskTop(frame | null, footprint, dir)`, in `src/lib/sprites`. When `top` is missing (seat-set or catalog desks, image or placeholder), it derives a default from the drawn box, which is the tile box minus a front-face band.
   - Pass the rect, the device frame sizes and the occupant direction into `placeDevices`. Keep it pure and testable.
2. Screen-space layout
   - Reuse the "back" and "right" vectors from `AXES`, but work in px inside the rect.
   - Monitors go along the back edge. Laptop and phone go on the occupant-side edge. "Other" goes in the leftover space. The PC gets its own under-desk rect, with tier 0 kept.
   - Use a greedy shelf pack: clamp each frame in the rect and reject any frame that intersects a placed one.
   - Use the 24 px box for image art and the placeholder. Keep the per-kind order, primary first, and the D61 kind resolution.
3. "+N" marker (AC 2)
   - Devices that do not fit collapse into one marker. Return it as a field on the result (for example `{placements, overflow: N, markerRect}`) so tests can assert it.
   - Draw it in `placement.ts` as a new op or a placeholder plus label. Check `src/ui/roomlayout/paint.ts` for text support.
   - Devices dropped by the `MAX_PER_KIND = 4` cap (`device-slots.ts:138`) should count toward N, or the cap should go.
4. Keep the call site working
   - Return the frame top-left px, then convert it to `{x, y: desk tile, offset = px - tile*TILE - anchor}`. Lines `:494-495`, `:592` and `:485-491` then work unchanged.
   - Compute monitor rects from the same px, keeping the centred 24 px rect for image art.
5. `SLOTS` consumers: keep an exported `SLOTS`-like constant or a small helper so `device-types-state.ts:38` compiles. Do not redesign that page. Rewrite the two test assertions at `device-slots.test.ts:97` and `:186`.
6. Tests: add `src/lib/sprites/desk-devices.test.ts`, a table test over `desk.single`, `desk.pair` and a desk with no `top`. Cover s/n/e/w and 1 to 6 mixed devices. Assert containment in the rect, no pairwise intersection, and overflow gives N. Add a `placement.test.ts` case that monitor rects equal the frame px and that the lit-state path is unchanged. Confirm it fails on `main`.
7. `/dev/roommap` (AC 3): extend `DEMO_DEVICES` (`fixture.ts:39`) with a 6-device seat and a seat-set or catalog desk. Update `fixture.test.ts` if it pins positions. Record before and after screenshots in impl-log.

**Risks**

- The pack script may overwrite hand-edited `top` values in `office.json`. The manifest is generated.
- Monitor art is tall (47 px in the `w` column). A 1-tile-deep desk may fit only one monitor, so "+N" may show in common cases. Tune the rects or place monitors side by side on `n`/`s`.
- The `states.on` frame can differ in size from the base frame. Lay out with the base size and check the `on` frame fits too.
- Tests pin `STACK` and `MAX_PER_KIND` (`device-slots.test.ts:94`), so they need updating.
- Spill clamping may not fully fix screenshot 4 if the cause is the host-row sort rather than the offsets. Verify on `/dev/roommap`.

**Open questions**

- Is "+N" a new `DrawOp` type or a placeholder with a label? Does the renderer support text?
- May the PC sit outside the tabletop (under the desk), or must it stay within the footprint box?
- Is the cap of 4 per kind still wanted?
