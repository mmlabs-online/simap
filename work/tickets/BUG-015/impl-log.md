## Attempt 1 — 2026-12-06

### Regression test first (unchanged product code)
`pnpm vitest run src/lib/sprites/desk-devices.test.ts -t "BUG-015 regression"` before any product change:
`Tests  60 failed | 12 passed | 89 skipped (161)`. Examples:
- `AssertionError: phone within its box: expected 24 to be less than or equal to 12`
- `AssertionError: pc within its box: expected 24 to be less than or equal to 16`
- `AssertionError: laptop within its box: expected 24 to be less than or equal to 20`
(monitor-only cases pass: the monitor box stays 24.) After the fix all 72 pass.

### Files touched
| File | Required because |
|---|---|
| `src/lib/sprites/device-slots.ts` | Exported per-kind `IMAGE_BOX` (monitor 24, laptop 20, pc 16, phone 12, other 14) fed to the BUG-014 layout; `DevicePlacement.image {size,dx,dy}`; doc comment fix. |
| `src/lib/sprites/placement.ts` | Removed `DEVICE_IMAGE`; `Item.image` carries size/dx/dy; draw op and monitor screen rect both use the placed box. |
| `src/lib/sprites/desk-devices.test.ts` | New "BUG-015 regression" test; `drawCase` got `images`/`only` options; pure-layout helpers (`boxOf`/`stripOf`) read the placement's `image` field instead of 24. |
| `src/lib/sprites/placement.test.ts` | SIM-036.4 image tests updated to the 12 px phone box; new screen-rect test. |
| `src/lib/sprites/device-slots.test.ts` | `imageBox` and placement `image` field tests. |

### Tests added / changed
- desk-devices.test.ts › BUG-015 regression: an uploaded image is drawn in its kind's box and stays on the tabletop (72 cases: 3 desks x 4 dirs x 5 kinds + all six). Six-image set uses the existing `LAPTOP_STACKS` exemption (laptop on an s desk.single/custom); single-image cases not loosened.
- placement.test.ts › "catalog image op in its kind's slot box (phone 12 px) ...", "the cap is 4 per kind; the images do not overlap" (now 12 px), new "BUG-015: the screen rect of an image monitor ...". Note: `monitors` is not exposed on the draw list, so the test checks the `screen` op equals the drawn image box inset by 2 px (the `screenRect` rule), for 4 directions, one and two monitors.
- device-slots.test.ts › "imageBox: ..." and "an image placement carries its box ...".

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0 (tsc --noEmit clean)
- check:layers: 1546 files, no violations
- test: Test Files 608 passed | 1 skipped; Tests 6262 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` of the commit.
