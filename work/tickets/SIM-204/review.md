## Attempt 1 — 2026-12-11
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 2 in the working tree, but the failure comes only from a stale generated file, `.next/dev/types/validator.ts(585,39): Cannot find module '../../../src/app/dev/zz-chatimg/page.js'`. That file is left over from the implementer's temporary smoke page, which has been deleted. It is git-ignored and not in the diff. On a clean `git archive HEAD` copy: exit 0 ("Types generated successfully", tsc clean).
- `pnpm check:layers`: exit 0, "check-layers: 2177 files, no violations".
- `pnpm test`: exit 0, "Test Files 853 passed | 1 skipped (854); Tests 8756 passed | 7 skipped (8763)". This matches impl-log.
- `pnpm build`: exit 1 in the working tree, from the same stale `.next/dev/types` file ("Failed to type check"). On the clean HEAD copy: exit 0, "Compiled successfully".
- Note for the orchestrator: run `rm -rf .next/dev` (an ignored build artifact) before any further local typecheck or build. The committed code is green. The impl-log claims (typecheck and build exit 0) hold for the code itself. The difference is an environment leftover, not a code defect.

### Acceptance criteria
- [x] Paste rule (OQ-216), with no upload, picker or camera and no touch hint (OQ-217). Evidence:
  - `src/lib/chat/image-input.ts:15-39` and `image-input.test.ts › classifyPaste`.
  - `ChatComposer.tsx` `onPaste` uses synchronous `getAsFile` and calls `preventDefault` only for an image paste.
  - `ChatComposer.test.tsx › "has no file input, capture, upload or camera control"`.
  - Reviewer Playwright run: an image + `text/plain` paste was not prevented, so it pastes as text. Two pasted images attached the first and showed "Only one image per message". A 4000×3000 PNG was re-encoded to 1600×1200 PNG (41,959 bytes).
  - A7: there is no static hint anywhere.
- [x] Drag and drop. Evidence:
  - `ChatDropZone.tsx` and the `classifyDrop`/`isFileDrag`/`dragDepth` tests.
  - Reviewer Playwright run at 390 px and 1280 px: dragenter showed the dashed "Drop image to attach" overlay across the whole panel, and it went away on drop. A PDF drop showed "Only images can be added to chat", and the existing chip was kept. A file drop on `document.body` outside the panel was `defaultPrevented` (window guard). Text and link drags are not handled (`isFileDrag` needs "Files").
- [x] Send sequencing (image, then text; refused image; refused text after the image). Evidence:
  - `image-send.ts` with 9 tests in `image-send.test.ts`.
  - `useChatComposer.ts`: `onImagePosted` → `clearIf(requestId)`, and `draftAfterSend` with `ok=false` keeps the text.
  - The 429 lock covers `too_many_images`.
- [x] Re-encode: canvas redraw on a fresh canvas, long edge ≤ 1,600, PNG first and then the JPEG ladder, ≤ 1 MB, "This image is too large to send". Evidence:
  - `chat-image-canvas.ts` and `chat-image.ts`.
  - `image-fit.test.ts` (1,048,576 fits and +1 does not; at most 8 encodes) and `chat-image.test.ts`.
  - The reviewer's real-canvas run above.
- [x] Error copy for the 6 codes. Evidence: `copy/chat.ts` `imageErrors` plus `apiErrorMessage` for the other 4, and `chat-image.test.ts › chatErrorMessage`. `chat_images_full` uses the existing spec text in `copy/api.ts`.
- [x] List image: lazy, a sized placeholder, ≤ 240×240 with the aspect ratio kept, blob URL via the cache. Evidence:
  - `ImageMessage.tsx` (an IntersectionObserver calls `request`), `useChatImages.ts` and `image-url-cache.ts › status`.
  - Playwright: the 1600×800 image rendered as a 240×120 button and the 600×1200 image as 120×240. At 390 px the off-screen third image was not requested (no "Image unavailable" yet). At desktop it was requested, failed, and showed "Image unavailable".
- [x] Dialog. Evidence (Playwright, both widths):
  - Enter and Space open the dialog, and Escape, the Close button and a scrim click close it. Focus returned to "Image from You at 12:31" each time.
  - The dialog's `aria-label` equals the image name.
  - The only control is Close; there is no download or copy control.
  - Vietnamese name check: "Image from Nguyễn An at 12:30" (UTC+7).
  - "Message unsent" for an unsent image: `RoomChat.test.tsx`.
- [x] Map bubble: pixel SVG plus "Image", never an `<img>`. Evidence: `SeatOverlay.tsx` `PixelPicture`/`CloudBody`, `FollowTags.tsx`, `SeatOverlay.test.tsx`/`FollowTags.test.tsx` image cases, `bubbles.test.ts`. The existing `motion-safe` transition is unchanged.
- [x] Excerpts are "[Image]", and counts treat an image message as one message. Evidence:
  - `payload.ts › messageExcerpt` and `build.ts` `chatMention`, with tests.
  - A grep shows no unread or title code filtering on `body`.
- [x] Keyboard, screen reader, 390 px, never colour alone. Evidence:
  - "Remove image" is a `size-11` button before the textarea.
  - Notices go to `role="status"` and errors to `role="alert"`.
  - Playwright at 390 px: no horizontal scroll, and the chip, hint, list images and dialog (350 px wide) all fit.

Ming verification after merge (from plan.md, for the PR):
- Real-browser clipboard and drag: Safari (macOS) Cmd+V of a screenshot and of an image copied from a web page; Firefox drag of a desktop file; Chrome on Windows Ctrl+V from Snipping Tool.
- On a phone (iOS Safari and Android Chrome), no image hint or button appears. If the keyboard offers paste of an image, it attaches.
- On the deployed instance, an image posted from one browser shows in another member's chat list and as the "Image" bubble on their map.

### Issues
#### Issue 1 — 🟡 should-fix — interaction
- **Where**: `src/ui/checkin/ImageDialog.tsx:41-73` (the `<dialog>`), interacting with `src/ui/checkin/RoomChat.tsx:172` (`onClick={deletable ? () => onReveal(message.id) : undefined}` on the bubble).
- **Expected**: Closing the full-size dialog of your own image leaves the row as it was, as plan A10 intends: the image interactions do not toggle the Unsend tap-reveal.
- **Actual**: Clicking the dialog's Close button turns on the Unsend reveal. React synthetic click events bubble through the React tree, so the click reaches the bubble's `onClick`, even though the dialog sits in the top layer. Reproduced in Playwright: `data-revealed` count was 0 before Close, 0 after Escape, and 1 after the Close button, with "Unsend" visible.
- **Fix instruction**: Add `onClick={(e) => e.stopPropagation()}` to the `<dialog>` element in `ImageDialog.tsx`. Add a test, for example a render test or a small `ImageMessage`/`RoomChat` test, showing that a click inside the dialog does not reach the row's `onReveal`.

### Rules (CLAUDE.md)
No violations found.
- R1: `check:layers` is clean, and the ui code imports only lib and ui.
- R3: no env.
- R4: every changed file is in the plan's file list. The deviations inside planned files (`"white"`, `var(--space-*)`, `copy-ok` markers) are justified in impl-log.
- R5: green on a clean tree, and the new logic has tests.
- R6/R7: no server change; the image GET goes through the bearer `apiFetch`.
- D36: the copy is in `src/ui/copy/chat.ts`.
- There are no High paths in the diff.

### Blockers from review agents
None.

### Nits (do not block)
- `chat-image.ts:31`: the 50 MP check runs after `converter.decode`, so `createImageBitmap` has already decoded the full image. The plan said "with no decode". The 20 MB byte cap still runs first. A header-only dimension read would make the check truly pre-decode.
- `useChatImages.ts`: `request` changes identity whenever `messages` changes, so each unloaded `ImageMessage` re-creates its IntersectionObserver on every poll. This is harmless, but it is churn. A ref for `sync` would keep `request` stable.
- A failed list-image load stays "Image unavailable" until the room changes; there is no retry. This is acceptable for v1.

### Follow-ups (out of scope)
- Delete `.next/dev` locally (the stale types from the removed `src/app/dev/zz-chatimg` smoke page). A future smoke harness should live outside `src/app` so that `next dev` does not write route types for it.

## Attempt 2 — 2026-12-11
Verdict: PASS

Scope: rework for the Attempt 1 🟡 only. The diff since attempt 1 is `ImageDialog.tsx` (+4: `onClick` on the `<dialog>` calls `e.stopPropagation()`), `ImageDialog.test.tsx` (+1 test) and the impl-log. No out-of-plan files, and no High path touched.

### Checks (run by reviewer, after `rm -rf .next/dev`)
- `pnpm format:check`: exit 0.
- `pnpm typecheck`: exit 0 ("Types generated successfully", tsc clean).
- `pnpm check:layers`: exit 0, "2214 files, no violations".
- `pnpm test`: exit 0.
- `pnpm build`: exit 0.

### Attempt 1 issue
- Issue 1 (Close click toggles the Unsend reveal): fixed. Real-browser check with the harness (Chromium, 390 px, RoomChat with your own image): `data-revealed` count was 0 before Close, 0 after Escape and 0 after the Close button. In attempt 1 the count was 1 after Close. The same script reproduced the bug then.
- Unit test `ImageDialog.test.tsx › "stops clicks from bubbling…"` asserts that the dialog's `onClick` calls `stopPropagation`. It is a shallow props test because the suite has no DOM. The real behaviour is covered by the browser run above.
- The stop is on the `<dialog>` only. Clicks on the image button that opens the dialog still reach the bubble as before, and the scrim-click and Escape close paths are unchanged (they ran in attempt 1 and the handler change does not affect them).

### Acceptance criteria
Unchanged from Attempt 1 (all met). The only code change is the one handler above.

### Issues
None.

### Nits
- The harness script's `unsendVisible` read true even with `data-revealed` 0. It is a loose probe, because the Unsend button is in the DOM. `data-revealed` is the reliable signal.

Ming verification after merge: unchanged from Attempt 1.
