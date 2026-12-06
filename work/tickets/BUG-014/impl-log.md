## Attempt 1 — 2026-12-06

### Regression test first (bug ticket)
`src/lib/sprites/desk-devices.test.ts` › "BUG-014 regression: devices stay on the tabletop and do not overlap" (72 cases: desk.single / desk.pair / custom image desk x s,n,e,w x 1..6 devices) was written and run on the unchanged product code (no `desk-top.ts`, old `placeDevices`, no `top` in `keys.json`; the oracle then falls back to the desk's drawn rect). It failed:

```
 Test Files  1 failed (1)
      Tests  62 failed | 10 passed (72)
AssertionError: device.monitor.n leaves the tabletop: expected false to be true     (n: devices overflow the desk)
AssertionError: device.monitor.n overlaps device.monitor.n: expected true to be false
AssertionError: device.monitor.w overlaps device.laptop.w: expected true to be false (w: monitors overlap)
AssertionError: device.monitor.e leaves the tabletop: expected false to be true     (e: crosses the left edge)
AssertionError: device.phone leaves the tabletop: expected false to be true
```
(failing even with the lenient drawn-rect oracle; after `top` was added to the registry the oracle is stricter.) After the fix: `Tests 72 passed (72)` for that block.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/desk-top.ts` (new) | Pure tabletop geometry: `baseStrip`, `defaultDeskTop` (FRONT_BAND 0.4), `deskTop`, `underRect`. |
| `src/lib/sprites/device-slots.ts` | `placeDevices` takes a `DeskGeometry` (5th arg, required) and lays out in screen space: nearest free spot to the kind's preferred point, base strips inside the tabletop (PC: under band), no overlap, D62 A3 stacking when no room, `stacked` flag, `deviceOverflow(inputCount, placements)`. `SLOTS`, `STACK`, `MAX_PER_KIND`, `deviceKind`, `resolveDeviceArt` unchanged. |
| `src/lib/sprites/types.ts` | `RegistryEntry.top`. |
| `src/lib/sprites/keys.json` | Hand-measured `top` on the 8 `desk.*` keys (see below). |
| `src/lib/sprites/placement.ts` | `addRowItem` returns the desk's drawn box and declared-top key; call site builds the geometry and sorts placements back to front before assigning `dev:n` ids. Monitor/glow rect code unchanged. |
| `src/app/dev/roommap/fixture.ts` | s/n/e/w seats carry the 6-device set (AC 6). |
| tests (below) | Plan. |

Measured `top` rects (px from the footprint's top-left tile corner, same space as `anchor`; read from the atlas at 5x with a ruler): desk.single.s `[1,-19,62,31]`, .n `[1,-17,62,31]`, .e `[0,-18,30,63]`, .w `[1,-18,31,64]`. desk.pair (placeholder-like 64x80 art with a 16 px transparent top): s `[3,2,58,50]`, n `[3,6,58,46]`, e `[3,2,52,50]`, w `[9,2,52,50]` (the shaded front band excluded, and at least 10 px kept under the top so a PC fits).

Choices: `placeDevices`'s `geo` parameter is required, not defaulted (no sensible default without the manifest). Overflow API: array return kept, `deviceOverflow(inputCount, placements)` exported (plan's preferred option). Monitors stand side by side around the middle of the back edge (first = occupant's right, D61) instead of an even spread over the edge, so they stay adjacent and leave contiguous room for the other kinds (an even spread fragmented the e/w tabletops and forced stacking with 6 devices).

### Tests added / changed
- `desk-devices.test.ts` (new): regression block (72 cases); "pure layout" › every case fits / no overlap / no stacking (0, placeholder, image, mixed, 1..6, all desks and dirs); no room left (6 monitors on desk.single.e; 8 devices on a tiny default tabletop; stack step from the last placed device); monitors behind laptop/phone, PC under, monitor 1 on the right; deterministic; `defaultDeskTop` (close to declared desk.single.s, degenerate boxes).
- `device-slots.test.ts`: `place` passes a real-manifest `geoFor`; old overflow, placeholder-offset, "keeps the slot's offsets" and footprint assertions rewritten (D62 A3 stacking with `stacked`, `deviceOverflow`, placeholder in the phone zone, package sprite in its kind's zone).
- `placement.test.ts`: new "desk custom image: devices sit inside the image's default tabletop..." and "screen rects equal the drawn monitor rects after the layout (two monitors, desk w)"; adjusted "catalog image op ..." (image box now on the tabletop instead of at the old slot position) and "the cap is 4 per kind; the images do not overlap" (old test pinned the +3 px stack step).
- `registry.test.ts`: "top only on desk.* keys...", "top is four positive integers inside the manifest frame rect".

### Checks (actual output summary)
- format:check: `Finished in 123ms on 1648 files` (exit 0)
- typecheck: exit 0; check:layers: `check-layers: 1546 files, no violations`
- test: `Test Files 608 passed | 1 skipped (609)`, `Tests 6176 passed | 7 skipped (6183)`
- build: `Compiled successfully`, exit 0

### Screenshots
`pnpm dev` starts without Identity, but `/dev/roommap` does not render at HEAD (unrelated to this change): `RoomMap` -> `useWornSheets` -> `useWardrobeSheets` -> `useApiFetch` throws "useApiFetch needs an ApiFetchProvider" (500). So no browser screenshot. Instead I dumped `buildDrawList` for the demo fixture (before: product files stashed; after: this change) and composited the frame ops from `public/sprites/office.png` with a one-off scratch script (images/overlays omitted): `work/tickets/BUG-014/roommap-before.png` and `roommap-after.png` (about 7 KB each). Before: n/e/w desks have devices piled on the front face and one column; after: every device stands on the tabletop, monitors along the back edge, no overlap; the A1 (s) PC sits under the desk behind the drawer sprite. Monitors stick up above the tabletop by design (base strip rule).
- Screenshot 5 (hostRow draw-order clipping, plan step 5): not reproduced, not fixed. With devices on the tabletop the draw order of the demo looks right; a real catalog desk with a desk row directly above could not be checked here (see follow-ups).

### Out-of-plan files
None. (`work/tickets/BUG-014/roommap-*.png` are evidence files for this ticket.)

### Follow-ups (noticed, not done)
- `/dev/roommap` is broken at HEAD: needs an `ApiFetchProvider` around `RoomMapDemo` (separate bug ticket).
- "+N" marker for devices past the room limit (needs a new D-row amending D62 A3); `deviceOverflow` is ready for it.
- Ming to check screenshot 4 (a real catalog desk with drawers) and the `hostRow` clipping suspicion in a real room.

### Scope self-check
- Could the diff be smaller? No: geometry, layout and call site are one slice; tests are most of the added lines.
- Diff size: product code about +270 / -35 lines (device-slots.ts +195/-29, placement.ts +52/-5, desk-top.ts +47, keys/types +26), tests about +500 / -40.
