# SIM-204: Chat images: paste and drag-and-drop in the composer, image messages in chat

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-203 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-11 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/444 |

## Goal
A member pastes or drags a screenshot into a room's chat and colleagues see it inline, without an upload button and without leaving simap.

## Scope reference
`docs/spec-v1.md` PRE-08 *Images* (*Paste or drop, not upload*, *Drag and drop*, *One image per message; composer text goes separately*, *Prepared in the browser*, *Storage and serving*, *Abuse limits*, *In the chat list*, *Where only text fits*, *Not in v1*), PRE-08 *Chat bubbles on the map*, NTF-01 chat mention; OQ-216, OQ-217, OQ-218, OQ-220, OQ-222, OQ-224 to OQ-226 (answered); D192, D36, D44, POR-05.

## Scope
- Paste handling in the composer field and drop handling on the whole chat panel, with the dashed "Drop image to attach" hint; preventing the browser from opening a dropped file while the chat panel is shown.
- Browser re-encode through a canvas: long edge ≤ 1,600 px, PNG or JPEG ≤ 1 MB (lower JPEG quality or switch PNG to JPEG to fit).
- Preview chip with "Remove image"; Send posts the image (`POST …/chat/images?requestId=<uuid>`, one requestId per attempt so a re-send replays) then the field's text as a separate text message.
- Send states (preparing/sending, disabled) and errors for each refusal code.
- Image messages in the chat list: lazy-loaded blob image through the existing image URL cache, placeholder sized from `image.width/height`, CSS-scaled ≤ 240 × 240 px, full-size dialog.
- Map bubble: pixel picture icon + "Image"; "[Image]" wherever an image message is excerpted in the bell or push.
- Copy in `src/ui/copy/` (chat copy file), D36; a11y.

## Out of scope
- API or schema changes (SIM-202, SIM-203); captions on the image message, thumbnails, a download button, a phone fallback button, WebP/GIF sending as such (D192).

## Acceptance criteria
- [ ] "A paste is an image paste only when the clipboard holds an image file item and no `text/plain`; when it also holds text … the text pastes as text as today. A paste of several images attaches the first and says 'Only one image per message'" (OQ-216). No upload button, file picker or camera button; no image hint on touch devices (OQ-217).
- [ ] Drag and drop as PRE-08 *Drag and drop*: whole chat panel is the target; "Drop image to attach" dashed hint appears while a file is dragged over and goes when it leaves or ends; non-image file → "Only images can be added to chat"; several files → "Drop one image at a time"; a refused drop keeps any preview and text; a drop outside the panel does not open or navigate to the file; dropping text or a link behaves as today.
- [ ] "Send (or Enter) with a preview posts the image as its own message first; if the field also holds text … that text is posted as a separate, normal text message right after the image post succeeds." A refused image keeps the preview and the text and sends no text; if the text is refused after the image posted, the preview clears and the text stays with the error.
- [ ] "the browser … re-encodes it, which drops EXIF (including GPS), XMP and other metadata, and scales it so its long edge is at most 1,600 px. The result is a static PNG or JPEG of at most 1 MB"; when it cannot fit: "This image is too large to send".
- [ ] Error copy for `image_invalid`, `image_too_large`, `too_many_images`, `too_many_messages`, `room_disabled` and `chat_images_full` ("This organisation's chat image space is full; older images free up within 7 days"), in plain English, from `src/ui/copy/`.
- [ ] "No thumbnail: the image shows inside the message, CSS-scaled to fit at most 240 × 240 px with its aspect ratio kept. It loads only when scrolled into view; a placeholder of the right size … is shown until then, so the list does not jump." Fetched with the bearer and shown as a blob: URL via the existing image URL cache.
- [ ] "Activating the image (click, tap, Enter or Space) opens it full size in a dialog that Escape, the close button or a click outside closes; focus returns to the image. No download or copy button." Accessible name "Image from <name> at <time>"; a failed load shows "Image unavailable"; an unsent image message shows "Message unsent".
- [ ] "An image message's bubble shows a small pixel picture icon and the word 'Image', nothing else"; the image itself never shows on the map (D44, POR-05); reduced motion as for other bubbles.
- [ ] "any notification or push excerpt of an image message is '[Image]'" (OQ-225); unread counts and the tab title count an image message as one message.
- [ ] Keyboard and screen-reader operable (preview chip, remove button, image button, dialog); works at 390 px; never colour alone.

## Technical notes
- Files: the chat composer and list under `src/ui/` (check-in side panel), a canvas re-encode helper (see `src/ui/portal/photo-canvas.ts`), the image URL cache used by `useMemberPhotos` / `useMapItemImages`, the map bubble renderer, `src/ui/copy/<chat>.ts`, any client DTO type from SIM-203.
- Risks / open questions: `DataTransfer` differences across browsers (Safari paste of images, Firefox drag types); the canvas output size loop must stay bounded; split if too big: (a) composer paste/drop/re-encode/send; (b) list image, dialog, bubble, excerpts.

## Test plan
- Unit: paste classification (image only, image + text, several images), drop classification (one image, non-image, several files, text/link), re-encode sizing (long edge, 1 MB fitting), send sequencing (image then text; image refused; text refused after image), bubble text, a11y names.
- Manual: `pnpm dev`: paste a screenshot (Ctrl+V / Cmd+V), drag a PNG and a PDF, drop two files, send with and without text, open the dialog, unsend, check the map bubble and 390 px.

## Notes / answers from Ming
- 2026-12-11 Ming: "ok sửa luôn nút Close trong #444" — fix the review 🟡 (dialog Close toggles own-row Unsend reveal) in this PR.
Ming, 2026-12-11: "ở kênh chat tôi muốn cho phép user gửi ảnh, như paste ảnh vào á chứ k phải upload"; "cho kéo thả, k có nút upload"; "theo architect, giữ mặc định, tạo ticket và mở PR" (D192).

## Handoff

### 2026-12-11 — claude — DONE
- Agent calls: 5, tokens ~550k total (frontend-developer×1 default 79k, ux-architect×1 default 54k, planner×1 default 152k, implementer×1 default 159k, reviewer×1 default 107k)
- Done: paste + drag-and-drop composer, browser re-encode, image-then-text send with Retry-After, lazy list image, native dialog, map bubble icon, "[Image]" excerpt; review attempt 1 PASS with one 🟡 (dialog Close toggles own-row Unsend reveal). Merged latest main, checks re-run green. PR #444.
- In progress / next: Ming confirms A1–A13, decides on the 🟡 fix, merges PR #444; real-browser paste/drag check.
- Gotchas: a leftover `.next/dev/types/validator.ts` from the implementer's temporary smoke page broke local typecheck/build until `.next/dev` was removed (git-ignored, not in the diff).

### 2026-12-11 — claude — DONE (rework attempt 2)
- Agent calls: 2 (implementer×1 sonnet, reviewer×1 sonnet 26k)
- Done: Ming asked to fix the review 🟡 in #444. The image dialog's Close button no longer toggles the Unsend reveal on your own row: `<dialog>` onClick calls stopPropagation. The browser harness shows no `data-revealed` after Close or Escape. Review attempt 2: PASS, all checks green.
- In progress / next: Ming merges #444.
- Gotchas: a stale `.next/dev` breaks typecheck and build; run `rm -rf .next/dev`. The unit test is shallow (there is no DOM in Vitest).
