## SIM-204 UX/architecture consult (read-only)

Checked: the ticket, PRE-08 *Images* (spec lines 1655–1740) and *Chat bubbles* (1801–1811), `ChatComposer.tsx`, `copy/chat.ts`, `copy/api.ts`, `EntityFormDialog.tsx` and `globals.css`. I did not read `RoomChat.tsx`, `useChatComposer.ts`, `useChatBubbles.ts`, the bubble renderer, `photo-canvas.ts` or the image URL cache. Items that depend on them are marked "verify".

## Findings
- **Copy already present.** `src/ui/copy/api.ts` has `image_invalid`, `too_many_images`, `chat_images_full` (no trailing period, as the spec has it), `too_many_messages` and `room_disabled`. A grep found `image_too_large` in `api.ts` too, but I did not read its text.
- **Composer.** `ChatComposer.tsx` is a `<form>`. Inside it a `relative` box (`box` ref) holds the textarea, the emoji button and Send in a flex row. The emoji and mention popups are anchored to that box. Errors show in a `role="alert"` `<p>` from `apiErrorMessage(code)`.
- **Composer `draft` and `errorCode`.** `ChatComposer` takes `draft`, `errorCode` and `send` as props. `check.canSend` is derived from the text alone, so an image-only send is currently blocked.
- **Dialog.** The only dialog shell is `EntityFormDialog`. It wraps a native `<dialog>`: Esc, scrim click, `popin` animation and focus return all work. It has a title, a form and a Cancel/Submit footer, so it fits a bare image viewer badly. The new viewer should be a small sibling that uses a native `<dialog>` with the same patterns.
- **Global CSS.** `dialog::backdrop` uses `--color-scrim`. The global `prefers-reduced-motion: reduce` rule already kills all animation and transitions. Focus ring: `:where(button, a, [tabindex], …):focus-visible` gives 2 px `--color-focus`.
- **Tokens seen.** Colours: `text-text-primary`, `text-text-secondary`, `text-danger`, `bg-surface`, `bg-canvas`, `border-border`, `border-border-strong`, `border-divider`, `--color-tile`, `--color-cream`, `--color-focus`, `--color-scrim`. Sizes and shape: `text-label`, `text-caption`, `text-subtitle`, `min-h-control` (44 px), `size-11`, `rounded-lg`, `rounded-2xl`, `shadow-dialog`, `--duration-ui`. Pixel accents: `--color-pixel-primary`, `--color-text-pixel`.
- **Icons.** `src/lib/icons.ts` has no image or picture icon. `Icon` takes an `IconName`, so the UI needs a new name there. The map bubble needs a separate pixel glyph, which is canvas or sprite art (style guide §8 art tooling).

### Recommendations

**Paste (AC1)**
- Put `onPaste` on the textarea only. Call `e.preventDefault()` only when the clipboard has an image file item and no `text/plain` item (check `clipboardData.items` by `kind==="file"` and `type.startsWith("image/")`).
- Keep the classifier a pure function in `src/lib/chat/` and unit-test it.
- Several images: attach the first and show "Only one image per message" as a status line, not an error.
- Safari and Firefox sometimes put an image in `clipboardData.files` and not in `items`. Check both.

**Touch**
- Hide any hint with `@media (hover: none) and (pointer: coarse)`. There is no hint text in the composer on touch.
- Paste still works there.
- The drop hint can never appear on touch, so no change is needed for it.

**Drop-hint overlay (AC2)**
- Make the panel root `relative` and add an absolutely positioned `inset-0` overlay with `border-2 border-dashed border-border-strong bg-surface/80`, centred text "Drop image to attach", and `pointer-events-none`.
- This keeps `dragleave` from flickering on child elements. Also keep a drag-depth counter, or check `e.relatedTarget` in `dragleave`.
- Show it only when `dataTransfer.types` includes `"Files"`, so dropping text or a link behaves as today.
- Hide it on `drop`, `dragend`, `dragleave` that leaves the panel, and when the tab is hidden.
- Dashed plus text means it is never colour alone. No animation is needed, so reduced motion is already satisfied.
- Handle `dragover` and `drop` with `preventDefault()` only when `types` includes `"Files"`.
- A drop outside the panel: add one `window`-level `dragover`/`drop` listener, mounted only while the chat panel is shown, that calls `preventDefault()` for file drags. It stops the browser navigating to the file. Remove it on unmount.
- `dragenter` does not expose the file count or type reliably. Classify at `drop` time from `dataTransfer.files`.
- The overlay is `aria-hidden`. Announce the refusals ("Only images can be added to chat", "Drop one image at a time") through a `role="status"` line, not the alert used for send errors, because a refused drop keeps the preview and text.
- The overlay hint text should be in copy, not hardcoded.

**Preview chip (above the field, inside the form, before the textarea row)**
- Layout: `flex items-center gap-2 rounded-lg border border-border bg-surface p-2`. A thumbnail box 48×48 (`object-contain`, from a blob URL of the re-encoded result) sits on the left. In the middle is a "Image" label plus a status line (the file size and "Preparing image" or "Sending image"). A "Remove image" button, ≥ 44 px square (`size-11`), sits on the right.
- At 390 px the chip is full width and the row never wraps. Use `min-w-0 truncate` on the text. The textarea row stays unchanged.
- The remove button has a visible `aria-label` of "Remove image" and an icon. Use an "x" icon that already exists, not colour alone.
- After removal, return focus to the textarea.
- Revoke the blob URL on remove, replace and unmount.
- Replace rule: a new image replaces the chip silently.
- Do not enable Send for an image-only chip until preparation succeeds.

**Send states and errors (AC3, AC5)**
- State machine: `idle → preparing → ready → sending → (done | error)`.
- Send is disabled and shows "Sending" with `aria-busy`, as now, while preparing or sending. Enter is blocked the same way.
- Image-only send is allowed, so `canSend` must also be true when an image is `ready`. Check this in `composerCheck` or at the call site.
- Image refused: keep the chip and the text and post no text. Show the mapped error in the existing alert `<p>` placed directly under the chip. This is the same alert slot as now, so the layout does not jump.
- Image sent but text refused: clear the chip and keep the text with the text error.
- Re-send after an image error: one `requestId` (`crypto.randomUUID()`) per attempt, reused when the user retries the same prepared blob so the server replays. Generate a new id when the image is replaced or re-prepared.
- 429 `too_many_images` and `too_many_messages` should reuse the existing `lockedUntil`/retry-in path if the server sends `Retry-After`. Verify in `useChatComposer`.
- Add to `copy/chat.ts`, with these strings as in the spec:
  - `imageOnlyOne`: "Only one image per message"
  - `imageNotImage`: "Only images can be added to chat"
  - `imageDropOne`: "Drop one image at a time"
  - `imageDropHint`: "Drop image to attach"
  - `imageTooLarge`: "This image is too large to send"
  - `imageFormat`: "Only PNG or JPEG images can be sent"
  - `removeImage`: "Remove image"
  - `imagePreparing`: "Preparing image"
  - `imageSending`: "Sending image"
  - `imageLabel`: "Image"
  - `imageUnavailable`: "Image unavailable"
  - `imageAlt(name, time)`: "Image from <name> at <time>"
  - `imageExcerpt`: "[Image]"
  - dialog label and close ("Close")
- Route local refusals (too large, format) through the same alert slot. They need codes or direct strings in the composer error path, since `apiErrorMessage` takes API codes.
- Existing `image_invalid` copy says "Use a PNG or JPEG image that is not animated." That is acceptable. Decide whether the client should show its own text for a browser-side failure.

**Re-encode helper**
- Put it in `src/ui/chat/` or `src/ui/checkin/` and mirror `portal/photo-canvas.ts`.
- Use `createImageBitmap` or `HTMLImageElement` with a blob URL and an `onerror` fallback.
- Scale so the long edge is ≤ 1,600 px.
- Bounded loop: PNG first, and if it exceeds 1 MB switch to JPEG at quality 0.92, 0.85, 0.75, 0.6, 0.45 (fixed list, at most about 5 `toBlob` calls). If it still does not fit, make one more attempt at a long edge of 1,200 px and then refuse. Never loop on size without a counter.
- Fill a white background before drawing when converting a transparent PNG to JPEG.
- Pass the decode, `toBlob` and size-limit failures through to the error copy above.
- Keep the pure sizing math (target dimensions, quality ladder) in `src/lib/` so it can be unit-tested without a canvas.

**Image in the list (AC6, AC7)**
- Compute the display size from `image.width/height`: `scale = min(1, 240/w, 240/h)`, then `w*scale` × `h*scale`. Use an `aspect-ratio` plus explicit width/height, or inline style, so the placeholder and loaded image have identical boxes and the list does not jump. Never upscale.
- Placeholder: `bg-tile` (or `bg-canvas`) with `border border-divider rounded-lg`, same size, plus a small picture icon. Do not use shimmer animation. At most `animate-pulse` inside `motion-safe:`, though the global reduced-motion rule already suppresses it.
- Load with an `IntersectionObserver` and a `rootMargin` of roughly 200 px (verify that `useChatScroll` and the auto-scroll-to-bottom logic tolerate late loads; fixed-size boxes are what make that safe).
- Fetch with the bearer through the existing image URL cache, producing a blob URL. Cancel or ignore the result on unmount. Revoke only through the cache's own lifecycle.
- Make the image a `<button type="button">` containing the `<img>`.
  - Set `aria-label="Image from <name> at <time>"` on the button, and `alt=""` on the `<img>`. Otherwise the name is announced twice.
  - The time string should use the same formatter as `deleteLabel(name, time)`.
  - The button is natively activated by click, tap, Enter and Space.
  - Focus ring: the global `:where(button…)` rule applies. Add `rounded-lg` and `overflow-hidden`.
- Failure: replace the box content with "Image unavailable" in `text-label text-text-secondary`, at the same box size, with an icon. It is not a button then, and it is plain text for screen readers.
- Unsent: keep the existing `chatCopy.deleted` "Message unsent" path. `image` is null there, so no image renders.
- The empty-body image message must not render an empty text paragraph.
- Keep the message-row "Unsend" control and its label working. Mention the image in `deleteLabel` only if the product wants it (not required).
- The image message has no mentions and no caption.

**Dialog (AC7)**
- Build a small `ImageDialog` on a native `<dialog>`. Reuse the pointerdown/pointerup scrim-click logic and `popin` from `EntityFormDialog`.
- `aria-label` is "Image from <name> at <time>". Content is the blob URL `<img>` at natural size, with `max-w-[calc(100vw-2*var(--space-5))]`, `max-h-[calc(100dvh-...)]` and `object-contain`.
- A visible "Close" button (≥ 44 px, `aria-label` "Close", icon plus text on the dialog corner) takes initial focus.
- Esc works through the native `cancel` event. `showModal` makes the background inert.
- On close, return focus to the opener button. Do not rely on `document.activeElement` captured in an effect if the list re-renders. Hold the opener ref explicitly, since list rows may remount on a poll.
- No download, copy or save button.
- Do not suppress the context menu.
- Set `draggable={false}` on the full-size image only if needed. Do not block the browser's own save menu.
- The dialog must keep the blob URL alive while open. Make sure the image URL cache does not revoke it when the list scrolls away.

**Map bubble (AC8)**
- Check `useChatBubbles.ts` and the bubble renderer (verify) for how text is excerpted. For an image message, the text is "Image" with a pixel picture glyph to the left, and there is no body.
- Draw the icon as a tiny pixel-art glyph (about 7×7 or 8×8 art pixels: frame, sun dot, hill) drawn with `fillRect` in the same colours as bubble text and outline, so it is legible at fit zoom below 1.0×.
- The bubble must not use the image bytes at all (D44, POR-05). Never fetch the image for the bubble.
- The sender text is decorative. Nothing for screen readers (bubbles are decorative copies).
- Reduced motion: the bubble keeps its existing no-animation behaviour.
- Width: measure "Image" plus the icon and the gap, using the existing text-measure path so the cloud sizes correctly.
- A newer text message replaces it, as now.

**Excerpts**
- Where the excerpt function takes a message, add a single shared function in `src/lib/chat/` that returns "[Image]" if `image !== null` and the body is empty, and use it for the bell, the push excerpt, the tab-title count and any aria-live announcement ("announceNew" counts it as one message).
- Unread counts need no new logic, since an image message is one message.

**A11y**
- Chip: a `<button>` with a visible label. A `role="status"` region announces "Image attached" and "Preparing image / Sending image" changes. Do not put the status inside the `role="alert"` slot.
- Tab order: textarea → emoji → Send, with the chip's Remove button before the textarea in DOM order. Ensure the remove button is reachable.
- Do not use an `<input type="file">` anywhere, not even a hidden one, since that would conflict with Ming's constraint and would add a file picker for screen-reader users.
- Focus ring and a 44 px target on every new control. Never colour alone: icons plus text on all states.
- 390 px: test chip, hint overlay, the dialog image sizing and the placeholder (240 px max fits within a 390 px panel minus padding; use `max-w-full`).

**Tests (R5)**
- Pure unit tests for paste/drop classification, scale/quality ladder and send sequencing (image then text; image refused; text refused after image), the excerpt function, display size, and a11y names (copy functions).
- Component tests for chip, placeholder → image → unavailable, and the dialog's focus return.

### Risks
- Drag counter and overlay flicker. Mitigate with `pointer-events-none` and a counter.
- Safari paste and Firefox drag type differences (`items` vs `files`).
- A blob URL revoked by the cache while the dialog is open, or leaked when the chip is replaced.
- Canvas encode loop unbounded, or large images exhausting memory on phones. Cap decode size before drawing.
- Late image loads shifting scroll. Fixed boxes prevent this, but verify the auto-scroll-to-bottom logic.
- `composerCheck` rejects empty text, which silently blocks image-only sends.
- `apiErrorMessage` only knows API codes, so local refusals need a separate path.
- Retry: a new `requestId` on an automatic retry would double-post. The spec says one id per attempt, so reuse it only when re-sending the same prepared blob.
- `apiFetch` re-sends once on 401/403 (R7). The image POST carries the same `requestId` on that resend, so it is safe, but the id must be created before the first call.
- Size M. Consider the ticket's own split: (a) composer paste/drop/re-encode/send, (b) list image, dialog, bubble, excerpts.

### Open questions
1. Should the drop hint also show when the composer is disabled (`needsCheckin`, super-admin read-only)? I recommend no: ignore the drop and show no hint when the mode is not `compose`.
2. When the room is disabled or the user cannot post, should a refused drop show an error? Suggest a silent ignore, with the browser still blocked from navigating.
3. Is a new `picture` and `x` icon needed in `src/lib/icons.ts`, and does the pixel glyph for the map bubble go in the sprite atlas (`sprites:pack`) or as canvas `fillRect` code? I suggest `fillRect`, to avoid art-pipeline work.
4. The spec says "Send (or Enter) with a preview". Should Enter with a chip but an empty field send the image? I assume yes.
5. On a local refusal (too large, wrong format), should the chip clear? The spec only covers server refusals. I suggest no chip is created for a local refusal, and any previous chip stays.
6. Time format in the alt text: reuse the `deleteLabel` formatter. Confirm it includes the day for older messages.

Files to touch (absolute): `/home/user/simap/src/ui/checkin/ChatComposer.tsx`, `/home/user/simap/src/ui/checkin/useChatComposer.ts`, `/home/user/simap/src/ui/checkin/RoomChat.tsx`, `/home/user/simap/src/ui/checkin/useChatBubbles.ts`, `/home/user/simap/src/ui/copy/chat.ts`, `/home/user/simap/src/ui/copy/api.ts` (image_too_large check only), `/home/user/simap/src/lib/icons.ts`, `/home/user/simap/src/ui/portal/photo-canvas.ts` (pattern), `/home/user/simap/src/ui/EntityFormDialog.tsx` (pattern for the dialog).
