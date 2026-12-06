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

## Attempt 2 — 2026-12-06 (REWORK, review Attempt 1 blockers)

### Issue 1: monitors above the desk art
- `desk-top.ts`: new `ALLOW_UP = 4` (documented). `placeDevices` only accepts a non-PC candidate whose drawn box top is at or below `geo.desk.y - ALLOW_UP` (the y counterpart of the x bound). Back-most spot the box allows is now the monitor's "back edge"; no fit -> D62 A3 stacking (unchanged).
- `FRONT_BAND` 0.4 -> 0.3: with 0.4 the default tabletop of undeclared art (custom image desk) could not hold even one monitor under the new bound. Declared `top` rects are unchanged.
- Monitor 1 stays on the occupant's right: the bound can crowd the first monitor to the other side on w desks, so after the search the placed monitor spots are handed out right to left (same-size monitors only; `device-slots.ts`, search otherwise unchanged).

### Issue 2: PCs hidden under the desk
- `underRect(drawn, dir)` (was `(drawn, top)`): the PC strip zone is now a `PC_REACH` = 14 px band just outside the drawn desk on the occupant's side (s: below, n: above, e: right, w: left). PC is still painted before the desk (D62 A4) and is no longer covered by desk pixels. The PC candidate is not held to the desk width or to `ALLOW_UP` (it stands outside the desk). No `keys.json` change (approach (b)).

### Six-device cases that now fall back to D62 stacking
Laptop stacks (`stacked: true`, counted by `deviceOverflow`) with 2 monitors + laptop (3 to 6 devices, MIXED order) on: `desk.single` s, and the custom image desk s (64x48 default tabletop). Nothing else stacks (all of desk.single/desk.pair/custom x n,e,w, and desk.pair s, place every device; custom e/w and custom s 1-2 monitors fit after the FRONT_BAND change). Known visual limit: on `desk.single.s` the bound puts the monitor bases at the front of the tabletop, so the phone and printer of the six-device set stand behind the monitors (strips do not overlap, boxes do); the "monitors behind laptop/phone" ordering test exempts that one desk/direction.

### Tests
- `desk-devices.test.ts`: new "no device box rises more than ALLOW_UP above the desk's drawn top" (desk.single, desk.pair, custom x s,n,e,w x 1..6 devices, PC excepted); new "a PC stays visible: at least half of its box lies outside the drawn desk" (3 desks x 4 dirs); regression block PC oracle now "at least half outside the drawn desk"; "every case fits..." now asserts the exact stacked set (only the laptop cases above) and `deviceOverflow`; tiny-tabletop case uses a 40x44 desk; ordering test uses non-stacked devices.
- `device-slots.test.ts`, `placement.test.ts`: callers and expectations adjusted to the new bound/zone (monitor strip floor `minY`; default tabletop uses `FRONT_BAND`; PC skipped in the default-tabletop containment check).
- Alpha check: not decoded in a test; instead the composite image shows the PCs next to the desks (below on s, above on n, beside on e/w).

### Checks
- format:check: `Finished in 128ms on 1648 files` (exit 0)
- typecheck exit 0; check:layers: `check-layers: 1546 files, no violations`
- test: `Test Files 608 passed | 1 skipped (609)`, `Tests 6178 passed | 7 skipped (6185)`
- build: `Compiled successfully`, exit 0

### Screenshot
`roommap-after.png` regenerated (same method: `buildDrawList` of the demo fixture, frames composited from `public/sprites/office.png`, 3x). Viewed: s monitors sit on the desk top (at most 4 px above the top edge), n monitors on the far edge, e/w monitors stand on the desk, and every PC is visible beside or under its desk. Teal blocks are catalog-image placeholders (not drawn in the composite).

### Out-of-plan files
None.

### Scope self-check
Only `desk-top.ts`, `device-slots.ts`, `placement.ts` (one call) and the listed tests changed.

## Attempt 3 — 2026-12-06 (REWORK, review Attempt 2 Issue 3: the PC landed on the chair/occupant for n and e desks)

### Change
- `device-slots.ts`: `DeskGeometry.avoid: Box[]`. The PC candidate search rejects any candidate whose full drawn box overlaps an `avoid` box. If no candidate is free in `underRect`, a second zone is searched: the band just below the desk's drawn bottom (`PC_REACH` high, desk width less the 2 px inset), same `avoid` rule. Only then D62 A3 stacking. Other kinds: search unchanged (no `avoid`).
- `placement.ts`: `avoid` = the seat's spot tile plus, for desk_chair seats, the chair's drawn box (the row item's drawn box for custom chair art, else the manifest frame rect at the chair tile + anchor). Chair-only seats draw no devices, so nothing changes for them.
- Not touched: other kinds' layout, `ALLOW_UP`, `FRONT_BAND`, `keys.json`, stacking rules.

### Tests
- `desk-devices.test.ts`: new "BUG-014 attempt 3: a PC never covers the chair or the person" (desk.single and desk.pair x s,n,e,w, six-device set, via `buildDrawList`, PC box vs the chair op box and the spot tile). Verified FAILING on HEAD (product files stashed) for n and e (4 failures: single n/e, pair n/e); s and w pass. Green with the change.
- `desk-devices.test.ts`: pure `placeDevices` test with an `avoid` box covering the whole occupant-side band (n, e, w x 3 desks): the PC falls back to the band below the desk (strip below the desk bottom, not stacked, clear of the blocked band).
- `device-slots.test.ts`, `desk-devices.test.ts`: geometry helpers pass `avoid: []`.

### Screenshot
`roommap-after.png` regenerated (same method: `buildDrawList` of the demo fixture, frames composited from `public/sprites/office.png`, 3x; avatars are an overlay and not in the composite, they stand on the chair). Viewed: n desk (bottom-left) PC now stands above the desk to the right of the chair, e desk PC stands right of the desk's lower part below the chair; s and w unchanged; no PC overlaps a chair or the avatar position.

### Checks
- format:check: `Finished in 164ms on 1648 files` (exit 0)
- typecheck exit 0; check:layers: `check-layers: 1546 files, no violations`
- test: `Test Files 608 passed | 1 skipped (609)`, `Tests 6187 passed | 7 skipped (6194)`
- build: `Compiled successfully`, exit 0

### Out-of-plan files
None.

### Scope self-check
Only `device-slots.ts`, `placement.ts` and the listed tests changed (plus the evidence image).
