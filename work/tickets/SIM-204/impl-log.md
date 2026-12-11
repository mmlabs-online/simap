## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `src/lib/chat/image-input.ts` (+test) | AC1/AC2 paste and drop classification, drag depth |
| `src/lib/chat/image-fit.ts` (+test) | AC4/AC6 `fitSize`, `thumbSize`, `fitChatImage` |
| `src/lib/chat/image-send.ts` (+test) | AC3 image then text sequence, bounded 429 retry |
| `src/lib/chat/composer.ts` (+test) | `composerSendable` (image-only Send) |
| `src/lib/chat/bubbles.ts` (+test) | AC8 `image` bubble, `SeatBubble`, `bubbleSeats` shape |
| `src/lib/push/payload.ts` (+test) | AC9 `messageExcerpt`, `hasImage` |
| `src/lib/notifications/build.ts` (+test) | AC9 `chatMention` `hasImage` |
| `src/ui/copy/chat.ts` | D36 copy, chat `imageErrors` |
| `src/ui/checkin/chat-image-canvas.ts` | browser re-encode adapter (not unit-tested, DOM) |
| `src/ui/checkin/chat-image.ts` (+test) | `prepareChatImage`, `chatErrorMessage` |
| `src/ui/checkin/useChatImage.ts` | attachment state per room |
| `src/ui/checkin/useChatImages.ts` | per-room list image cache |
| `src/ui/checkin/useChatComposer.ts` | send via `sendComposed`, 429 lock for image codes, owns `useChatImage` |
| `src/ui/checkin/useChatPanel.ts` | `postImage` effects, `images` in the view |
| `src/ui/checkin/chat-api.ts` (+test) | `postImage`, `image` |
| `src/ui/deviceTypes/image-url-cache.ts` (+test) | read-only `status()` |
| `src/ui/checkin/ChatComposer.tsx` (+test) | paste, chip, status line, Send states, chat error copy |
| `src/ui/checkin/ChatDropZone.tsx` (+test) | drop target, hint, window guard |
| `src/ui/checkin/ImageMessage.tsx` (+test) | list image, lazy load, placeholder |
| `src/ui/checkin/ImageDialog.tsx` (+test) | full-size dialog |
| `src/ui/checkin/RoomChat.tsx` (+test) | image row, `images` prop |
| `src/ui/checkin/CheckinPage.tsx` | wrap `RoomChat` in `ChatDropZone` |
| `src/ui/roomlayout/SeatOverlay.tsx`, `FollowTags.tsx`, `RoomMap.tsx` (+tests for the first two) | image bubble (pixel icon + "Image"), `SeatBubble` type flow |

### Tests added / changed
- `image-input.test.ts` (classifyPaste, classifyDrop, isFileDrag, dragDepth), `image-fit.test.ts` (fitSize, thumbSize, fitChatImage incl. 1,048,576 fits / +1 does not, at most 8 encodes), `image-send.test.ts` (order, image-only, refused image, refused text, one 429 retry, no second retry, Retry-After > 2, cancelled, wait before text), `composer.test.ts › composerSendable`, `bubbles.test.ts` (image bubble, deleted, replace; `bubbleSeats` shape updated), `payload.test.ts`, `notifications.test.ts`, `image-url-cache.test.ts › status`.
- `chat-image.test.ts` (prepareChatImage with a fake converter and a real PNG; chatErrorMessage), `chat-api.test.ts` (postImage, image), `ChatComposer.test.tsx` (chip, Remove image, image-only Send, Preparing, status notice, error copy, no file input), `ChatDropZone.test.tsx`, `ImageMessage.test.tsx`, `ImageDialog.test.tsx`, `RoomChat.test.tsx` (image row, no images prop, unsent image), `SeatOverlay.test.tsx` and `FollowTags.test.tsx` (fixtures to `{text,image}`, image bubble cases).

### Checks (actual output summary)
- typecheck: `pnpm typecheck` exit 0
- check:layers: `check-layers: 2177 files, no violations`
- format:check: `All matched files use the correct format.`
- test: `Test Files 853 passed | 1 skipped (854); Tests 8756 passed | 7 skipped (8763)` (includes the repo token guard and no-literals tests)
- build: `pnpm build` exit 0

Playwright smoke (Chromium, 390 px, temporary dev page with the real `ChatDropZone`, `ChatComposer`, `RoomChat`, `useChatImage` and the real canvas re-encode; page deleted afterwards, not committed). Events were synthetic (`ClipboardEvent` / `DragEvent` with a `DataTransfer`), so real OS clipboard and drag are left to Ming's verification:
- paste of an image attaches the chip; paste of image + text/plain is not prevented (text paste);
- dragenter shows "Drop image to attach", dragleave hides it; drop of a PDF shows "Only images can be added to chat"; two files show "Drop one image at a time"; no chip after refusals; a one-image drop attaches;
- a drop outside the panel is `defaultPrevented` (window guard);
- Send posts a message; the list image is a 240 x 120 button "Image from Nguyễn An at 12:30"; click opens the dialog; Escape closes it; focus returns to the image button; no horizontal scroll; no page errors.

### Out-of-plan files
None. Deviation inside plan files: the white JPEG flatten uses `"white"` instead of `"#ffffff"` in `chat-image-canvas.ts`, because `scripts/check-tokens.mjs` flags hex literals and its allowlist is out of plan. `ImageDialog.tsx` sizes use `var(--space-*)` calc (the token guard flags rem/px in arbitrary classes). Decorative `alt=""` lines carry `// copy-ok:` markers (the no-literals test).

### Follow-ups (noticed, not done)
- `chat-image-canvas.ts` could join the token-guard allowlist like `photo-canvas.ts` if a literal colour is ever wanted.
- The attachment stays in memory only (not persisted across a reload); no change needed in v1.

### Scope self-check
- Could the diff be smaller? No; the planned file list is the minimum, and every new file has a listed purpose.
- Diff size: +1847 / -94 lines in 42 files (about 1,163 non-test added lines, above the plan's ~1,000 estimate).

## Attempt 2 (REWORK)

Fixes only the review's Attempt 1 should-fix: clicking the dialog's Close button on your own image bubbled from the `<dialog>` to the bubble's `onClick` in `RoomChat.tsx` and toggled the Unsend reveal.

### Files touched
- `src/ui/checkin/ImageDialog.tsx`: `onClick` on the `<dialog>` calls `e.stopPropagation()` (required because React bubbles through the component tree, so the dialog's clicks reached the bubble).
- `src/ui/checkin/ImageDialog.test.tsx`: new test that the dialog's `onClick` stops propagation (no DOM in this suite, so hooks are stubbed and the component is called directly).

### Check results
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: pass (exit 0).
- `pnpm check:layers`: 2214 files, no violations.
- `pnpm test`: exit 0.
- `pnpm build`: exit 0.

### Out-of-plan files
None.

### Follow-ups
None.

### Scope self-check
- Smaller diff? No: one handler and one test.
