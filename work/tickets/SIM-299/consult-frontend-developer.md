## SIM-299 frontend consult (read-only; nothing run). Paths are under `/home/user/simap`

### Findings
- **Painters reuse cleanly.** `paintRoom` and `paintWalkers` take any `bounds` (`src/ui/roomlayout/paint.ts:95`, `:296`). `paintWalkers` clears its canvas (`:325`), so use a second canvas and `drawImage` it.
- **Do not filter the live draw list.** It holds other furniture and seated people. Build one with `buildDrawList` from `{...layout, seats: [], fixtures: [sceneFixture]}` and empty views. There is no wall layer, only floors and fixtures (`src/lib/sprites/placement.ts:504,573`), so uncovered areas are transparent and need a frame fill.
- **Crop:** `sceneOf` clamps the headroom at y=0 (`scene-spots.ts:23`), but draw-list bounds can go above it (`placement.ts:318-320`). Union the scene and people op rects; bench pets may sit outside the footprint.
- **People:** `layerPainters` (`src/lib/sprites/depth.ts:207-358`) with only the eligible `own` and `remote`, `occluders: []`, `pets: []`, no idle, ambient, waves or arena, `fly.still: true`, plus RoomMap's `offSeat`, `petGrid` and `hiddenPets`. With `pets: []` a sleeper is drawn sitting (`:306`).
- **Eligible:** `walk === null` and `sceneSpotOf(...) !== null`. `sceneSpotOf` alone also accepts someone walking in (`scene-spots.ts:43-46`).
- **No taint expected:** custom art is fetched with the token into blob URLs (`useCatalogImages.ts:39-46`), and the atlas is same-origin. `source()` only reads (`:64`). Not verified in a browser.
- **Missing art is silent:** `paintRoom` and `drawFrameOp` skip it (`paint.ts:139-149,237`). Check every frame key and image source before composing, else show "try again".
- **Custom art may blur:** `smoothFor` compares natural width with room px, not output px (`paint.ts:80-85,142`), so art larger than its box is smoothed when enlarged.
- **Copy rule:** `/photo/i` applies to every file, tests included, in `roomlayout` and `lib/sprites` (`no-photo-on-map.test.ts:7,30-33`), including identifiers in `RoomMap.tsx`.

### Recommendations
1. **Placement (AC1, R1):** pure code in `src/lib/scene-picture/`, UI in `src/ui/scene-picture/`, copy in `src/ui/copy/scene-picture.ts`.
2. **Small map edits:**
   - A neutrally named `useSceneCast` hook in roomlayout fills a ref with `read()` (ops, people, names, item name) and reports a spot key `room:scene:x,y` or null.
   - `RoomMap.tsx` gets one call and two `PresenceMapProps` fields.
   - `CheckinPage.tsx` gets one hook, the button in `mapActions` (`:955`) and the dialog at page level, so it survives a map reload.
   - Names come from `seatViews[seatId].name` or the lobby list by `memberId`. `Who` has none (`walk.ts:32`).
3. **Capture (AC2):** read and paint synchronously at the flash, not at the click. Freeze that snapshot so Show names redraws from it.
4. **Sizing (AC4):** choose an integer k from the framed content so the long edge is 800 to 1,600 px (roughly 7 to 8 for the bare scene), allowing for the names block. Smoothing off; ignore `devicePixelRatio` for the output. The preview `<img>` uses `max-w-full h-auto` without `pixelated`, since it is downscaled.
5. **Cancel (AC1):** one predicate: spot key unchanged, plus Esc, Cancel and hidden tab. The key covers walking away, takeover (`own-entry.ts:50-54`), layout save, room change and check-out. A held clear can delay the takeover (`CheckinPage.tsx:455-480`).
6. **Download and Copy (AC4):**
   - Reuse `saveBlob` (`src/ui/dashboard/save-blob.ts`), with a longer revoke delay (`exportPng.ts` uses 10 s).
   - Make the blob before the buttons enable. Call `navigator.clipboard.write([new ClipboardItem({"image/png": blob})])` synchronously in the click, which suits Safari.
   - Hide Copy without `ClipboardItem` and `clipboard.write` (also honour `ClipboardItem.supports`).
   - Revoke the preview URL on redraw, Retake, close and unmount.
7. **Text:** canvas needs the hashed `next/font` family, read from computed `fontFamily` (`src/app/layout.tsx:14-19`). NFC names; truncate by grapheme with `measureText`. A caption list ordered left to right avoids overlapping names.
8. **Date and file name:** take one instant at the flash, format in `Asia/Ho_Chi_Minh`. Clean the item name, then append the date; `exportFileName` would truncate the date at 80 characters (`export.ts:14-21`).
9. **No request (AC5):** `await document.fonts.load(font, allNamesAndTitle)` when the button appears, so a font subset is not fetched during capture. Test by stubbing `fetch`, XHR and `sendBeacon` to throw, and by guarding the new folders against API imports.
10. **Dialog and motion (AC6):** reuse the `LotteryDialog` shell with `fallbackFocus` (`LotteryDialog.tsx:30-70`); `EntityFormDialog` is a form. Keep the trigger mounted as Cancel during the countdown. Put a countdown `role="status"` outside the dialog and "Picture ready" inside it. With `useReducedMotion`, no flash or animation. A fixed overlay shows the countdown at 390 px.
11. **Unit tests, no DOM:** eligibility, cancel predicate, crop, k, truncation with injected `measure`, date and file name, Copy detection, missing-art check.

### Risks
- **Overlap with SIM-302.1** (IN_PROGRESS): its plan edits `RoomMap.tsx` (`:682-688, :865-890, :994-1005, :1104-1117`) and `placement.ts`. The design above avoids those areas and leaves `placement.ts` alone.
- **Overlap with SIM-295.1** (BACKLOG): it edits both `RoomMap.tsx` and `CheckinPage.tsx`. `work/backlog.md:588` says one map ticket at a time, so sequence them.
- **Phones:** download in the iOS home-screen app (`layout.tsx:32`), press-and-hold, image copy and `toBlob` with real uploaded art are unverified. Test on a device.

### Open questions
- Should a hidden tab cancel the countdown? PRE-17 does not say; I recommend yes.
- Names as a caption list, or over each head? I recommend the list.
- If custom art looks blurry, is nearest-neighbour acceptable for this picture even though the map smooths it?
