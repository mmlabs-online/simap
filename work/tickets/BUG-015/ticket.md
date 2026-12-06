# BUG-015: Uploaded device type images are drawn at a fixed 24 px and overflow small slots

| Field | Value |
|---|---|
| Type | bug |
| State | IN_PROGRESS |
| Severity | S3 |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Found in | unknown (seen on current `main`, after v0.2.18) |
| Introduced in | SIM-036.4 (catalog device images on the map); exact commit unknown (shallow history) |
| Depends on | BUG-014 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | claude@2026-12-06T06:00:53Z |
| PR | — |

## Report
Ming, 2026-12-06, same report as BUG-014: in screenshots 1 and 3, small device images (a yellow item, a white round item) hang below the desk's bottom-left corner and cover neighbouring devices. Split out of the BUG-014 analysis.

## Environment
- Room map, any browser. A device whose catalog device type has an uploaded image (24–100 px, D68), on a desk.

## Steps to reproduce
1. Give a device type of slot `phone` or `other` an uploaded image.
2. Place a device of that type on a seat with a desk.
3. Open the room map.

## Expected
- An uploaded image is scaled down, keeping its aspect ratio and pixel-crisp, to the box of its slot kind (for example phone about 12 px, other about 14 px, monitor up to its frame size), and stays inside the tabletop like any sprite device.

## Actual
- Every uploaded image is drawn at 24 × 24, centred on the frame of its kind's built-in sprite. The phone frame is 8 × 12 and the other frame is 14 × 12, so the image overflows. Scripted check 2026-12-06: a phone-slot image overflows the `desk.single` sprite to the left and bottom for direction `n`, by 15 px at the bottom for `w`, and to the right and bottom for `s`.

## Root cause
**Confirmed** (scripted check above): `src/lib/sprites/placement.ts:592` (draw) and `placement.ts:499` (monitor screen rect) use the fixed `DEVICE_IMAGE = 24` (`placement.ts:44`) whatever the slot kind.

## Scope
- Size each uploaded device image to a per-kind box (code-defined, next to the BUG-014 layout), keeping aspect ratio and integer or nearest-neighbour scaling, and feed that box to the BUG-014 layout so it is clamped and packed like a sprite.
- Keep the monitor screen rect in sync with the drawn image box.

## Out of scope
- The tabletop layout itself (BUG-014).
- The upload size limits (24–100 px, D68) and the Device types page.

## Acceptance criteria
- [ ] A regression test reproduces the bug: it fails on `main` before the fix and passes after (in the BUG-014 placement test file, name it in the plan). An image device of each slot kind is drawn no larger than its kind's box and stays inside the tabletop rect in all 4 directions.
- [ ] The monitor screen rect of an image monitor equals its drawn box (tested).
- [ ] All checks pass.

## Technical notes
- Files: `src/lib/sprites/placement.ts`, `src/lib/sprites/device-slots.ts` (per-kind boxes), their tests.
- Depends on BUG-014 because both change the same placement code; run it after BUG-014 merges.
- Test level: the bug test level in `.claude/loop.config.md` (Vitest unit test).

## Notes / answers from Ming

## Handoff
