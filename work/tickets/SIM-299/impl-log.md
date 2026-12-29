## Attempt 1 — 2026-12-29

### Early look (plan step 2)
Real pictures were composed from a real `RoomMap` through `useSceneCast` and `compose.ts`
(`src/app/dev/tet-scene/PictureDemo.tsx`): both scenes, names off and on, small, big and flying pets at different
places, headwear, long Vietnamese names, one member alone, a scene in the top row, seated members behind and beside.
Read at full size and at 390 px wide.

- Good as planned: the frame, scale 8 and sharp pixels, faces, roof and yellow wall on the cream, diacritics, names on
  two lines under their own person, headroom at the top row, nobody else in the picture.
- Changed: standing characters seemed to hang below the corner's platform, so a floor strip (`#e3cc8f`, the scene's
  front row and below) was added, as the plan allowed.
- Changed (not in the plan): the still Butterfly sits half behind the head and read as hair clips on some characters.
  In the picture it is lifted 6 px and drawn in front of its owner (`liftFliers`). The map is unchanged.
- Kept: a bench with a pet on one side only is widened on both sides (the scene stays centred), and a big pet overlaps
  its neighbours as on the map.

### Files touched
| File | Required because |
|---|---|
| `src/lib/scene-picture/{cast,frame,text,flow}.ts` | Plan: who is in the picture, the frame, the words, the states (AC1 to AC4) |
| `src/lib/sprites/picture-colours.ts` | The frame's colours (see Out-of-plan) |
| `src/ui/roomlayout/useSceneCast.ts` | Reads the map at the flash, reports the own place (AC1, AC2) |
| `src/ui/roomlayout/RoomMap.tsx` | The three planned edits: import, two props, one hook call |
| `src/ui/scene-picture/{compose,clipboard,useScenePicture}.ts`, `ScenePicture{Button,Host}.tsx` | Painting, copy, timers and URLs, button, countdown and dialog (AC1 to AC6) |
| `src/ui/copy/scene-picture.ts` | Texts (D36) |
| `src/ui/dashboard/save-blob.ts` | URL released after 10 s (AC4 on slow phones) |
| `src/ui/checkin/CheckinPage.tsx` | The four planned edits (AC1) |
| `src/app/dev/tet-scene/{PictureDemo,TetSceneDemo}.tsx` | Early look, screenshots, the flow without a sign-in |
| `docs/spec-v1.md` | G1 to G3 in PRE-17, the floor strip and Butterfly, change log |
| `work/tickets/SIM-299/screenshots/*` | UI PR rule |

### Order of events
The countdown, flash, PNGs and URLs are one session without DOM (`createPictureSession` in `useScenePicture.ts`), so the
tests drive it directly. One timer at most, only during the countdown or flash. A generation number drops late renders
and copy answers. A countdown ends on Cancel, Esc, a hidden tab (also checked at each tick), a changed or lost place
(also checked against the map at the flash) and unmount. `useScenePicture.test.ts` plays every sequence of four actions
from five starting states and checks timers, URLs and the picture after each step and after unmount.

### Tests added / changed
- `src/lib/scene-picture/{cast,frame,text,flow}.test.ts`
- `src/ui/roomlayout/useSceneCast.test.ts`; `RoomMap.test.tsx` › same markup with and without the two new fields
- `src/ui/scene-picture/{useScenePicture,compose,clipboard,no-request}.test.ts`, `ScenePictureHost.test.tsx`
- `src/ui/scene-picture/fake-canvas.ts` (test helper)

### Checks (actual output summary)
- format:check: "All matched files use the correct format."
- typecheck: exit 0. check:layers: "3020 files, no violations".
- test: first run 3 failed (`scripts/check-tokens.test.ts`: hex colours in `frame.ts`, two arbitrary sizes in the demo,
  one in the host; fixed). Then "Test Files 1188 passed | 1 skipped; Tests 13108 passed | 7 skipped".
- build: exit 0.
- schema:check (throwaway local PostgreSQL 16): "schema check ok".
- test:db (same server): "Test Files 117 passed; Tests 2099 passed". Server stopped and removed afterwards.
- The two tests known to fail at random did not fail.

### Browser check (dev demo, Chromium, not the signed-in check-in page)
- Button, 3-2-1, preview, Show names, Download (`Tết corner 2026-12-29.png`, 1056 × 1520; bench 1440 × 1408), Copy
  ("Picture copied." with clipboard permission; the failure message without it), Retake, Esc during the countdown, a
  held Enter, walking off during the countdown (no picture, button gone), 390 px with reduced motion (no flash, plain
  digits, no horizontal scroll). No page errors.
- Requests from the click to the saved file: two `blob:` reads and one font file from `fonts.gstatic.com` (the icon
  font for the dialog's close button). No request to the app or any API.
- Headless Chromium needs a UTF-8 locale, else it names a file with "ế" `download`.
- Not checked: a real phone, Safari, uploaded item art and wearables, the signed-in check-in page.

### Out-of-plan files
- `src/lib/sprites/picture-colours.ts`: the token guard allows art colours there; the plan put them in `frame.ts`.
- `src/ui/scene-picture/fake-canvas.ts`: one fake canvas shared by two tests.
- `src/ui/roomlayout/RoomMap.test.tsx` and `useScenePicture.test.ts`: the first is in the plan's test table, the second
  holds the order-of-events tests.

### Follow-ups (noticed, not done)
- On the map the still Butterfly (reduced motion) is also partly hidden by big hair or headwear.
- A native modal dialog lets Tab leave to the browser's own controls; this is `LotteryDialog` everywhere.

### Scope self-check
- Could the diff be smaller? Not without dropping a listed behaviour; the demo could go if screenshots are not wanted.
- Diff size: about +1,170 / -1 lines of product code, +1,040 test, +240 demo. Well over the plan's 600 to 700 estimate
  (G4 accepted one PR over the size guide).
