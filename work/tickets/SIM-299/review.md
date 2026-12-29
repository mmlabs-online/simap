## Attempt 1 — 2026-12-29
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: all files formatted. `pnpm typecheck`: exit 0. `pnpm check:layers`: 3021 files, no violations.
- `pnpm test`: 1188 files passed, 1 skipped; 13108 tests passed, 7 skipped.
- `pnpm build`: exit 0.
- `pnpm schema:check` (throwaway local PostgreSQL 16, UTF-8): "schema check ok".
- `pnpm test:db` (same server): 117 files, 2099 tests passed. Server stopped and removed.
- Playwright on `/dev/tet-scene` (Chromium, all Google font requests blocked): see below. Results match impl-log.md, except that the demo page itself scrolls sideways at 390 px (nit 3).

### Acceptance criteria
- [x] Button only on a spot; 3-2-1, flash, preview; lost spot or Esc cancels. Evidence: `cast.test.ts`, `flow.test.ts`, `useScenePicture.test.ts`; in the browser Esc, a hidden tab and walking off each ended the countdown with no dialog afterwards, and walking off removed the button.
- [x] Scene, everyone on its spots, their pets, item name, date (UTC+7), nobody else. Evidence: `cast.ts:26-43` keeps only arrived motions on this scene's places, read at the last tick; `useSceneCast.ts` builds a new draw list with the scene alone; `useSceneCast.test.ts`, `text.test.ts`; screenshots with seated members behind and beside the scene, who are not in the picture.
- [x] Names off each time, the switch adds them with no countdown. Evidence: `flow.ts` sets `names: false` on every new preview; in the browser names were switched on, then Retake opened with the switch off and no names in the alt text.
- [x] Sharp PNG of 800 to 1,600 px; Copy hidden or pointing to Download. Evidence: the downloaded `Tết corner 2026-12-29.png` is 1056 × 1520 and every art pixel is an exact 8 × 8 block; `clipboard.test.ts`; without permission the browser showed "Could not copy the picture. Use Download."
- [x] No request to the server. Evidence: `no-request.test.ts`; with fonts blocked, the request log from the click to the saved file and Copy was empty.
- [x] Reduced motion, keyboard, 390 px. Evidence: no flash element and `animation-name: none`; started by Enter, focus on Download, then Cancel after Retake, then Take photo after closing; at 390 px all controls are inside the dialog.

### Points examined
- **Order of events**: one timer slot; a generation number drops late renders and copy answers; URLs are released on Retake, close and unmount. In the browser no object URL was left after close (the download's own URL goes after 10 s). The test that plays every sequence of four actions checks the same, unmount included.
- **Icon font request**: allowed. It is the app-wide icon font from the root layout (`src/app/layout.tsx`), fetched by the browser when an icon is first shown. It goes to Google's font host, not to simap, and carries nothing about the picture. With it blocked the dialog opened normally and everything worked; the close control reads "close" as text.
- **Copy**: `clipboard.write` is called synchronously from the click, with PNGs already made.
- **Privacy**: no logging, storage or upload. Names are read for the picture only from what the map already shows.
- **Deviations**: the Butterfly change is needed (it is clear of hair in both scenes) and the spec says so. The colours file is required by the token guard. Product code is 1,166 added lines; I found no part that serves no listed behaviour.
- **Shared files**: `RoomMap.tsx` (+24) and `CheckinPage.tsx` (+12) hold only the planned edits.
- **Pictures**: all images opened. Both scenes are crisp, faces and Vietnamese names are readable, names sit under the right person. Worth keeping.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
None.

### Nits (do not block)
1. In the corner, a big pet (Dino, Magician) is partly hidden by its owner, and on the bench a pet on one side leaves an empty strip on the other. Both follow the spec and plan; Ming can judge from the screenshots.
2. If the art cannot be read at the last tick (`capture()` returns null), the failure message shows even if the place was lost in that same instant (`useScenePicture.ts`, `tick`). No picture is made.
3. impl-log says "no horizontal scroll" at 390 px. The demo page does scroll (912 px), because of older demo blocks on it; the new parts and the dialog fit.

### Ming verification after merge
- A phone: Take photo, Download, press and hold, Copy; on an iPhone also from the home-screen app.
- A scene with uploaded item art and members wearing uploaded items.
- The signed-in check-in page, including a check-out with the preview open: neither the implementer nor the reviewer could run it.

### Not verified
- A successful Copy in a real browser: I saw only the refused case; success is covered by the unit test and impl-log.

### Follow-ups (out of scope)
- With the icon font unreachable, icon buttons in the whole app show the icon's name as text. Self-hosting the font would fix it.
