## Findings
- Spec: `docs/spec-v1.md:2729-2750`. Both scenes share the rules, and "stands" reads as "sits" on the bench (2698-2702).
- **Trap:** `src/ui/no-photo-on-map.test.ts:7,29-36` fails on `/photo/i` in any file under `src/ui/roomlayout` or `src/lib/sprites`. That includes identifiers such as `onTakePhoto` in `RoomMap.tsx`.
- Scene overlay: `RoomMap.tsx:1216-1223`, `SceneOverlay.tsx:28-50`. Map button pattern: `XidachOverlay.tsx:20-36`.
- Dialog shell: `gaming/LotteryDialog.tsx:30-118` (title, X close, footer, `fallbackFocus`). It has no initial-focus prop. `EntityFormDialog` is form-shaped. I saw no shared toast or switch component in `src/ui`.
- `tet-three-with-pets.png`: name tags collide, and the big pet on the right spot reaches past the scene's edge.

## Recommendations
**1. Flow (AC1, AC5)**
- Button "Take photo" for both scenes, centred 4 px below the footprint, at least 44 px high, in the XidachOverlay style. This keeps roof, names, faces and pets clear. If there is no room below, put it above the roof. Clamp x to the map as `SceneOverlay.tsx:25` does. On a phone, check it is inside the scrolled view.
- Pass it in from outside `roomlayout` as a slot, or use "picture" in identifiers there.
- The button becomes a pill "3", "2", "1" plus **Cancel**, which takes focus. Flash: one white fade of about 200 ms over the map frame only, then the dialog.
- Esc, Cancel, losing the spot and unmount clear the timers. Focus returns to Take photo, or to the scene button if the spot is lost.
- Nothing is sent, so colleagues see no countdown, flash or pose. Take the list of people at the flash, excluding walkers.

**2. Frame (AC2, AC3, AC4)**, units are art px, output scale 8
| Part | Value |
|---|---|
| Canvas | 128 x 176 (1024 x 1408); with names 128 x 190 (1024 x 1520) |
| Paper | `#fff6d8`, 1-unit edge `#b8262f` |
| Picture | x 8, y 8, 112 x 136 (scene 96 x 128, plus 8 each side for pets, 4 above and below), 1-unit gold rule `#d4b46a` |
| Picture backdrop | plain floor cream `#f1dfae`; only the scene, people and pets |
| Names band | only when on, 14 units; 32 px bold `#243a6e` |
| Caption band | 32 units; item name 56 px bold `#8f1b26`; date "29 Dec 2026" 36 px `#243a6e` |

- Names go below the picture, not as map tags. Columns are centred at x 32, 64 and 96 (spot order; an empty spot stays blank), at most 240 px wide, with an ellipsis cut on whole graphemes. Check the bench's spots use the same columns.
- Draw text at final resolution, not upscaled. Use the app sans font (`tokens.css:104`) and await `document.fonts.load` first, or Vietnamese diacritics may fall back.
- Colours are from the style guide's Tết clothing row (`style-guide.md:94`); `#f1dfae` is the seasonal floor (line 88).

**3. Dialog (AC3, AC4, AC6)**
- Put it in `src/ui/photo/`, copy in `src/ui/copy/photo.ts`. Reuse `LotteryDialog` with `closeLabel="Close"` and `scrimCloses={false}`, so a stray press does not discard the picture. Title: "Your picture".
- Body: the `<img>`, then the "Show names" checkbox (native, 44 px row, off on every open).
- Footer: **Download** (filled), **Copy** (tonal), **Retake** (tonal). The header X is Close.
- Tab order as built: Close, Show names, Download, Copy, Retake. Add an optional `initialFocusRef` so focus starts on Download. Keeping DOM order avoids a second Close button.
- Status line (`role="status"`): "Picture copied." / "Could not copy the picture. Use Download." A failed download uses the same line: "Could not save the picture. Try again."
- Composition failure: in the same dialog, "Could not make the picture." with **Try again** (recompose) and Close.
- Retake disabled: add the visible reason "Step back onto a spot to retake."
- Prepare both PNG blobs (names off and on) up front, so Copy calls `clipboard.write` directly in the click; some browsers require this. Hide Copy without `ClipboardItem` and `clipboard.write`.
- 390 px: image `max-w-full`, height capped at about `100dvh - 320px`, smooth downscaling. Download full width, Copy and Retake side by side. Keep a real `<img>` for press and hold.
- Alt text: "Picture at the <scene>, <date>", plus the names when on.
- After close, `fallbackFocus`: Take photo, then the scene button (the Cancel that opened the dialog is gone).

**4. Motion and announcements (AC6)**
- Reduced motion (`useReducedMotion`): no flash, no `popin` or scale, plain text digits that still change each second.
- Keep one `role="status"` region mounted before the countdown and announce "3", "2", "1". The modal makes it inert, so announce "Picture ready" from a region inside the dialog, filled after it opens. Cancel needs no new text.

**5. Reuse**: `Button`, the `LotteryDialog` shell, and the anchor download from `exportPng.ts:23-31` (move or copy the helper). No toast; use the inline status line.

## Risks
- If `screenRect(place)` excludes headroom, the "above" fallback must add 64 art px. I did not verify this.
- Names are about 9 px on a 390 px preview; fine in the saved file.
- The Butterfly or custom art may exceed the 8-unit margin; test by hand.
- Image copy per browser and screen reader timing are untested.

## Open questions
- Caption and file name after an Admin renames the item: PRE-17 says "catalog name" (2740), while the fixed-name rule (2702) covers "texts". I recommend the current catalog name for both.
