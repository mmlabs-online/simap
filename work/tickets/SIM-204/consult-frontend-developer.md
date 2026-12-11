## SIM-204 consult (frontend): chat images UI

No file was changed. I read the ticket, PRE-08 *Images*, the SIM-203 route and impl-log, the composer and hooks, `RoomChat.tsx`, `chat-api.ts`, `bubbles.ts`, `photo-canvas.ts`, `image-url-cache.ts`, `useMemberPhotos.ts`, `apiFetch` and `risk-tiers.yml`.

## Findings

**Current state**
- **Composer:** `ChatComposer.tsx` is a controlled component. `useChatComposer` owns the draft, `sending`, `errorCode`, the 429 lock, mention picks and a `createSendGuard`.
  - It never retries. A failed send keeps the draft. `draftAfterSend` clears the draft only if it is unedited.
  - `composerCheck(draft).canSend` is false for an empty draft. An image-only send therefore needs a new rule.
  - The `post` callback comes from `useChatPanel`. On success it calls `scroll.pinNext()`, `applyMessage`, sets `ownArrival` (the map bubble feed) and calls `refreshNow`.
- **DTO:** `ChatMessageDto.image?: {width,height} | null` already exists. An image message has `body === ""` and `deleted === false`. An unsent message has `image: null` and `deleted: true`, so "Message unsent" works through the existing path.
- **API client:** `chat-api.ts` has `call(path, init, read)`, `messageOf` and `failure`. `failure` already reads `Retry-After` on a 429.
  - `apiFetch` re-sends once on 401/403 unless the body is a stream. A `Blob` or `Uint8Array` body re-sends fine. R7 makes that safe, because the route returns auth codes before any write.
  - The same `requestId` is reused on that internal re-send, which is correct.
- **Rate limit:** `decideChatRate` refuses any message within 1 s of the member's previous message, and the image counts as a message. The text sent right after an image therefore always risks 429 `too_many_messages`. The route sends `Retry-After` of at least 1.
- **Blob cache:** `createImageUrlCache` is keyed by `{id, hasImage, imageVersion}`. It queues loads (limit 4), revokes on `drop` and `dispose`, and drops a result that arrives after dispose. The hooks (`useMemberPhotos` and the others) wrap it in `useState` plus `useEffect`, with a `bump` on change.
  - `sync()` starts a load for every listed entry, so it is not lazy by itself. Laziness must come from which ids you pass to `sync`.
  - Image message ids are immutable, so use `imageVersion: 1`.
- **Bubbles:** `Bubble = {text, expiresAt}` and `bubbleSeats` returns `Record<seatId, string>`. This is the string that reaches `RoomMap` (`bubbles?: Record<string,string>`), `SeatOverlay` and `FollowTags`. `applyArrival` skips empty text, so an image message currently produces no bubble.
  - The picture-icon bubble means widening this type through about 5 UI files (`SeatOverlay` has 35 "bubble" hits, `FollowTags` 11).
- **Excerpts:** `src/lib/push/payload.ts` `excerpt(body)` is used by `notifications/build.ts:236` (`excerpt(ref.body)`).
  - An image message has no mentions, so it never reaches this path today. The spec wants "[Image]" if it is ever excerpted. A small pure guard (empty body with an image gives "[Image]") satisfies it.
- **Drag and drop:** there is no existing paste or drag code except `LoungeUploadForm.tsx` (a file picker). There is no dialog primitive I looked at; grep for an existing modal/dialog component before writing one.
- **Copy:** `copy/api.ts` `image_too_large` says "limit is 100 KB", which is wrong for chat. `image_invalid` ("Use a PNG or JPEG image that is not animated"), `too_many_images` and `chat_images_full` are already in `copy/api.ts`. `room_disabled` and `too_many_messages` presumably are too (not verified).

### Recommendations

**1. Structure.** Keep pure logic in `src/lib/chat/` (testable in the node env). Keep DOM glue thin in `src/ui/checkin/`.
- `src/lib/chat/image-input.ts` (pure):
  - `classifyPaste({items:[{kind,type}], types})` → `{kind:"text"}` | `{kind:"image", index, extra:boolean}`.
  - `classifyDrop({files:[{type,name}], types})` → `attach` | `non_image` | `many` | `ignore`.
  - Accept plain data shapes, not DOM objects, so the tests need no DOM.
- `src/lib/chat/image-fit.ts` (pure): `fitSize(w,h,max=1600)`, and `planEncodes(hasAlpha)`, which returns the ordered attempts (see 3).
- `src/lib/chat/send-plan.ts` (pure): the sequencing rules (see 4), as a function taking injected `postImage`, `postText`, `sleep` and `now`.
- `src/ui/checkin/chat-image-canvas.ts`: canvas adapter. It follows the `photo-canvas.ts` precedent, with a `ChatImageConverter` interface so the hook tests inject a fake.
- `src/ui/checkin/useChatImage.ts`: owns the attachment `{blob bytes, previewUrl, w, h}` and the states `idle | preparing | ready`, plus the transient notice and error codes. It exposes `attachFrom(File)`, `remove()` and the error. Revoke the preview blob URL on remove, on replace, on room change and on unmount.
- `useChatComposer` gets an `image` input and runs the sequence. `ChatComposer` gets a preview chip, an `onPaste` on the textarea and a hint element. Drop handling goes on the panel wrapper, not the composer (see 2).
- `ImageMessage.tsx` (list button + lazy load) and `ImageDialog.tsx`, used by `MessageRow`.
- `useChatImages` (cache wrapper) is mounted once in `useChatPanel`.

**2. Paste and drop handling**
- **Paste:** put `onPaste` on the textarea. Inspect `e.clipboardData.items`. A paste is an image paste iff some item has `kind==="file"` and `type` starts with `image/`, and no item has `type==="text/plain"`.
  - Test `text/plain` on `items` (and `types`), not on `getData`.
  - Only then call `preventDefault()` and `getAsFile()` on the first image item. If more than one image item exists, attach the first and show "Only one image per message". Otherwise do nothing, so text paste is untouched.
  - Safari and Chrome give a screenshot as one `image/png` item. Some Safari copies also add `text/html` or `text/uri-list`. The spec rule is `text/plain` only, so keep that exact rule and do not extend it.
  - Read `getAsFile()` synchronously inside the handler, because the items become invalid after it returns.
  - Guard on `mode === "compose"` and not disabled.
- **Drop:** the target is the whole chat panel, so put the handlers on a wrapper in `CheckinPage`/the panel (the container of `RoomChat`), not on `ChatComposer`. Also, `RoomChat` returns early for loading/error, so the hint and the drop guard must live outside it. Use one hook, `useChatDrop`.
  - `dragenter`/`dragover`: act only if `dataTransfer.types` includes `"Files"`. Text and link drags have no `"Files"`, so they behave as the browser does. For a file drag, call `preventDefault()` (needed for `drop` to fire) and show the hint.
  - `dragleave`: `relatedTarget` is unreliable in Safari and Firefox. Use a counter (`dragenter` +1, `dragleave` -1; reset on `drop`, `dragend` and `window` blur) instead of a bare boolean.
  - `drop`: classify on `dataTransfer.files`. Names are not needed. Show the notice for non_image ("Only images can be added to chat") or many ("Drop one image at a time"). Keep the existing preview and text on a refused drop.
  - During `dragover`, `files` is empty and only `items`/`types` are readable. Never refuse at dragover. Show the hint for every file drag.
  - Dropping a file while the composer is disabled (needsCheckin) or read-only: show nothing and still `preventDefault()`, so the browser does not navigate.
- **Browser navigation guard:** while the chat panel is mounted, add `window`-level `dragover` and `drop` listeners that call `preventDefault()` only when `types` includes `"Files"`. The panel's own handler still receives the drop (bubbling). `useEffect` cleanup removes them when the panel unmounts. This covers "a drop outside the panel does nothing". Stopping propagation inside the panel is not needed.
- **Touch:** hide any image hint on touch with `@media (pointer: coarse)` / `(hover: none)`, as a CSS-only rule. There is no upload or camera button.
- **A11y for the paste attach:** a visually hidden `role="status"` announcement "Image attached", plus the chip. Notices and errors use `role="alert"` or the existing status region.

**3. Canvas re-encode**
- **Decode:** `createImageBitmap(file, {imageOrientation:"from-image"})`, falling back to `<img>.decode()`, as in `photo-canvas.ts`. If both fail, show "Only PNG or JPEG images can be sent". An animated GIF or WebP decodes to its first frame, which is acceptable per the spec.
- **Size:** scale so the long edge is ≤ 1600 and never upscale. Use `imageSmoothingQuality = "high"`. For large downscales, use a single `drawImage` (or 2 steps if quality needs it). Always draw onto a new canvas. That is the metadata strip.
- **Cap the input** before decoding (for example, refuse files over about 25 MB with "This image is too large to send") so a huge file cannot hang the tab.
- **Encode loop (bounded, deterministic):**
  1. Detect alpha once from `getImageData` (a screenshot is usually opaque).
  2. If it has alpha, encode PNG at size S. If it is ≤ 1,048,576 bytes, done. Otherwise flatten onto white and go to JPEG. (Transparency lost on a downgrade is acceptable, and the ticket allows it. The photo-canvas precedent already flattens to white.)
  3. If it is opaque, encode PNG first (screenshots compress well), and if it is > 1 MB switch to JPEG.
  4. JPEG qualities `[0.92, 0.85, 0.75, 0.65, 0.5]`. If it still does not fit, scale the long edge down (for example ×0.75, at most 3 times, minimum 640 px) and retry with the quality list. Total attempts are at most about 20, then give up with "This image is too large to send".
  5. Margin: aim for ≤ 1,048,576 bytes exactly as the server (`CHAT_IMAGE_LIMITS.maxBytes`). Import it from `@/lib/validate/chat-image` (lib, so the layer is allowed) rather than hardcoding.
- Keep the 2,048 px server limit and the 1,600 px client cap in constants. Do not duplicate magic numbers.
- Keep the result as a `Blob` or `Uint8Array<ArrayBuffer>` and send it with `content-type: image/png|jpeg`.
- Yield with `setTimeout(0)` before heavy work so "Preparing" paints (as `canvasConverter` does).
- Race: if the user pastes again while preparing, drop the stale result (use a monotonically increasing token).

**4. Send sequence (image then text, Retry-After)**
- Allow send if `image !== null && state === "ready"`, or text is `canSend`. `Send` is disabled while `preparing` or `sending`. `aria-busy` as now.
- Generate `requestId = crypto.randomUUID()` once per attachment, not per click. Store it with the attachment, so a manual re-send after a network error replays (200 with the stored message). Reset it on replace or remove.
  - Per the ticket, "one requestId per attempt": retaining it across retries of the same attachment is what makes the replay work. A fresh attachment gets a new id.
- Add `chat-api.ts` `postImage(roomId, bytes, mime, requestId)`: `POST /api/rooms/${id}/chat/images?requestId=${encodeURIComponent(id)}`, headers `{content-type: mime}`, body `bytes`, read with `messageOf`. A 200 replay and a 201 both count as OK. Do not set `content-length`.
- In `useChatPanel.post`-style code, add `postImage` with the same success side effects (`pinNext`, `applyMessage`, `ownArrival`, `refreshNow`).
  - `ownArrival` for an image must carry the image flag. The map bubble then shows the icon and "Image" for the own message too.
- Sequence in the pure `send-plan`:
  1. If an image exists, post the image. On failure: keep the preview and the text, send no text, show the code error. If the code is `too_many_messages` or `too_many_images`, set the lock from `retryAfterS` (as the text path does with `lockedUntil`). Never auto-retry the image.
  2. On success, clear the preview at once (the image is in the chat) and revoke its URL.
  3. If the draft has sendable text, wait before the text. The server refuses a message within 1 s of the previous one. Wait about 1.1 s from the image's response (injectable `sleep`), or optimistically try at once and on 429 honour `retryAfterS`, at most one retry, capped at about 2 s, with Send still busy ("Sending"). The pure approach with one bounded retry is more robust, because the client clock can differ from the server's. I recommend: try immediately, and on a `too_many_messages` result with `retryAfterS ≤ 2`, `sleep(retryAfterS*1000 + 100)` once, then try again.
  4. If the text still fails, keep the text in the field with the error code and apply the normal lock if it is `too_many_messages`. Do not re-post the image. The preview is already cleared.
- `draftAfterSend` still protects an edit made during sending. Keep the guard (`createSendGuard`) around the whole sequence. Drop results after a room switch (`roomRef`), as now. Clear the attachment on a room change.
- Enter and the submit button both go through `blocked`, so extend `blocked` (not just `canSend`). `composerKeyAction` stays unchanged.
- Mentions: an image carries none. The text keeps its mentions as today.
- Errors for the image step need chat-specific copy, because `apiErrorMessage` is global. Add `chatImageErrors` in `copy/chat.ts`, or override in the composer: `image_too_large` → "This image is too large to send", `image_invalid` → "Only PNG or JPEG images can be sent", `too_many_images`, `too_many_messages`, `room_disabled`, `chat_images_full` (exact spec text). `not_checked_in_here` is obsolete (D100); keep what the existing hook does.

**5. Lazy blob loading and revocation**
- Add `src/ui/checkin/chat-image-loader.ts`: a pure function `chatImageLoader(apiFetch, roomId)` returning `(id) => Promise<Blob|null>`. It does a GET with the bearer through `apiFetch`, returns the blob on 200, and null otherwise (404 → "Image unavailable"). Use the image `ETag` and `immutable` caching so a remount refetches cheaply (the browser cache applies to `apiFetch` only if it does not force `no-store`; note `apiFetch` sets `cache: "no-store"`, so the HTTP cache will not help and the blob cache is the only cache. That is acceptable).
- Cache hook `useChatImages(apiFetch, roomId)`: create one `createImageUrlCache` per room (re-created on room change, which disposes and revokes all). It exposes `request(messageId)` and `url(messageId)`.
  - **Do not call `sync(allMessages)`**: it would load every image. Maintain a `visibleIds` set, fed by an `IntersectionObserver`. `sync` removes ids not in the list. Instead, pass the set of image message ids that have been seen at least once (the set only grows within a room). Ids are dropped when the message is unsent or no longer in the list; derive the synced list as `seen ∩ currentImageMessageIds`, so an unsent image's URL is revoked.
  - IntersectionObserver with `root` = the chat scroll region (`scroll.ref`), `rootMargin: "200px"`. One shared observer. Disconnect on unmount. The element in view requests its load once. Guard `typeof IntersectionObserver === "undefined"` (load all in that case).
  - Cap memory: up to 50 per page and 7 days of messages. Optionally evict the oldest ready entries beyond a limit, but not required for v1. Mention it as a risk.
- The placeholder is a `div` with `aspect-ratio: w/h` and `max-width/height: 240px`, computed from the DTO. Use the scaled size, `s = min(1, 240/w, 240/h)` (pure `thumbSize(w,h)`). Set explicit `width`/`height` in CSS so the list does not jump. The `<img>` has `alt=""` only if the button carries the name. Prefer the button with `aria-label="Image from <name> at <time>"` and an `<img alt="">`, or an `<img alt=name>`. Either way, keep `draggable={false}`.
- On image load error (`onError`) or a null result: show "Image unavailable" in the same box size. No retry loop. Offer a retry on the next visit only if cheap.
- Blob URLs: revoke on dispose (room change, unmount). The dialog reuses the same URL from the cache, so it does not own a second URL. Never revoke a URL that the dialog is showing. Revoke only after close, or let the cache own all revocation.
- The preview chip URL is `URL.createObjectURL` for the re-encoded blob. The composer hook owns revocation, so it is not in the cache.

**6. Dialog**
- Use native `<dialog>` with `showModal()` (focus trap, Esc, inert background). Click outside: detect `e.target === dialogEl` on the backdrop (give the dialog zero padding and put content in an inner box). Close button with an `aria-label`. On `close`, restore focus to the opener button (store `document.activeElement` or a ref). Native `<dialog>` does this already in modern browsers, but set it explicitly for safety.
- Content: `<img>` at natural size, scaled with `max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-4rem)] object-contain`, so it works at 390 px. No download or copy button. The dialog gets `aria-label` = the same "Image from <name> at <time>".
- Esc must not also trigger the panel's Esc handlers. Stop propagation in `onCancel`/`onKeyDown`. The composer has Esc handling for the emoji picker and the mention list.
- Honour `prefers-reduced-motion`: no open animation, or none by default.
- The image button is a native `<button type="button">`, so Enter and Space work for free.

**7. Map bubble and excerpts**
- Extend the model: `Bubble = {text, expiresAt, image?: true}` (or `kind`). Add pure `bubbleKind(message)`. In `applyArrival`: if `m.image` and `!m.deleted`, set `{text: chatCopy.imageBubble ("Image"), image: true}`. Today empty text is skipped, so this branch must come first.
- `bubbleSeats` returns `Record<string,string>`. The cleanest minimal change that keeps the string type: the text is `"Image"`, and the icon is a separate parallel `Record<seatId, boolean>`. Alternatively, change the value type to `{text, image}`. Check all consumers: `RoomMap.tsx`, `SeatOverlay.tsx`, `FollowTags.tsx`, `follow.ts`, `emote-layout.ts`, `map-view.ts` and their tests. The size of this change is the main sizing risk for the "(b)" split.
- The icon: a small inline SVG, pixel style, `aria-hidden`. The word "Image" is the text, so it is never colour alone. Never show the image on the map (D44, POR-05). Honour reduced motion as other bubbles do (same component).
- Excerpts: add a pure `imageExcerpt`/guard in `src/lib/push/payload.ts` (`excerpt` returns "[Image]" for an image message), plus a constant shared with `chatCopy`. There is no live caller for an image today. Add a test only, and a code comment. Unread counts and the tab title need no change, since the message count is server-side.
- A deleted image message: the bubble is skipped (`deleted`), as for text.

**8. List row**
- In `MessageRow`: when `message.image && !message.deleted`, render `<ImageMessage>` instead of the `<p>` body. Use `message.image` truthiness, not `body`. An unsent message has `image: null` and shows "Message unsent" from the existing branch. Keep the bubble border classes. Use `px-1 py-1` or a plain padding so the image sits inside the bubble.
- The Unsend button (`MessageActions`) and its aria label already work. The reveal behaviour (`onClick` on the bubble to reveal) would collide with the image button's click. Make the image button `stopPropagation`, or accept that the click also reveals the Unsend control. Decide and test.
- Scrolling: `useChatScroll` pins to the bottom on new messages. A lazy image that loads after pin does not change the height because the placeholder is already sized. If the placeholder size equals the loaded size, there is no jump. This is the reason to size from `width/height` and keep the img `object-contain` in the same box.

**9. Testability (Vitest node env, no DOM)**
- Test as pure functions (cheap, no DOM): `classifyPaste`, `classifyDrop`, `fitSize`, `thumbSize`, `planEncodes` (given a fake `encode(type,quality)` returning sizes: checks the order, the bound and the "too large" outcome, and that PNG goes to JPEG when it is > 1 MB), `send-plan` with fake `postImage`/`postText`/`sleep` (the 3 spec cases plus the 429 retry and the "retry limited to one"), `applyArrival` image bubble, `bubbleText`/excerpt `[Image]`, a11y name builders (`imageLabel(name,time)`), the chat error-code → copy map, the drag counter reducer (enter, leave, drop, end), the visible-id set → cache sync list.
- `chat-api.test.ts` style: `postImage` with a fake fetch: URL contains `requestId`, header `content-type`, body is the bytes, the 201/200 mapping, the 429 `Retry-After`. 
- Components: the repo already has `ChatComposer.test.tsx`/`RoomChat.test.tsx`. Check how they render (probably `renderToStaticMarkup`) and follow it for the chip and the placeholder markup, `aria-label`, the absence of `<input type="file">`, and the dashed hint markup. Event handlers and the canvas are not testable there, so keep the DOM glue to a few lines, with the logic in the pure helpers above.
- Add a test that guards the "no file picker" rule: the composer markup contains no `type="file"`.

**10. High-path impact.** None needed. All changes are under `src/ui/**`, `src/lib/**` and tests, which are default (medium) tier. Do not touch `src/server/http/**` (High), `next.config.*` or `.env.example`. The CSP already allows `blob:` (spec), so no config change. If the work grows into `src/lib/push/payload.ts` or `bubbles.ts`, these are still medium. `pnpm check:layers` (R1): `ui` may import `lib` only, so import `CHAT_IMAGE_LIMITS` from `@/lib/validate/chat-image` (lib), never from `src/server`.

**Suggested split** (the ticket allows it): (a) paste/drop/re-encode/send, copy and the error codes; (b) list image, lazy cache, dialog, map bubble, excerpt. Part (b) is not useful without (a) to produce data, and (a) is testable alone. Part (b)'s bubble type change is the broader one.

### Risks
- **Rate-limit race:** the text after the image can still 429 if the server clock and the retry timing disagree. Use the bounded single retry. A second 429 keeps the text with the lock.
- **Safari/Firefox paste:** Safari may deliver `getAsFile()` items as `image/png` for a screenshot. Some apps add `text/plain` (a file name) next to the image, and the strict rule then treats it as text. This is spec-correct (OQ-216) but can surprise. Record it in the manual test.
- **dragleave flicker** across child elements: use the counter, and also reset on `drop`, `dragend` and blur.
- **Large decode on the main thread** (a 12-megapixel screenshot) can block briefly. Cap the input size and show "Preparing".
- **Memory:** each loaded image is a blob up to 1 MB, and the list holds up to 7 days. The seen-set grows with scrolling. The URLs are revoked on room change, unmount and unsend.
- **`apiFetch` `cache: "no-store"`** means the immutable HTTP caching on the GET is unused, so a remount refetches. Acceptable, but note it.
- **Bubble type change** touches many map files, so a regression is likely there. Add tests for `bubbleSeats` and the overlay props.
- **Unsend click vs image button** in `MessageRow` (see 8).
- **Alpha lost** when a transparent PNG goes over 1 MB and is flattened to white JPEG. This is allowed by the spec, but it should be documented.
- **Two blob-URL owners** (preview chip in the hook and list images in the cache) must not be mixed. Revoking a URL the dialog still shows would break it.

### Open questions
1. Is a dialog primitive already in the repo (a modal component, or only `Button`)? I did not find one. If none exists, native `<dialog>` is my recommendation. Please confirm no other pattern (focus trap) is mandated.
2. For a pasted image that has alpha and fits as PNG, is PNG-first for opaque screenshots acceptable (larger than JPEG, but crisp text)? The spec allows PNG or JPEG. I recommend PNG first, JPEG fallback.
3. Where should the "Only one image per message", "Drop one image at a time" and "Only images can be added to chat" notices live: as the composer's `role="alert"` error line (replacing `shownError`), or a separate transient notice that clears on the next action? I recommend a separate notice line, so a text error is not hidden.
4. Should `ownArrival` for an own image message produce the map bubble (D101 says own posts get one)? I assume yes.
5. Is the exact text for `image_invalid` in the chat context to be "Only PNG or JPEG images can be sent" (spec) rather than the global "Use a PNG or JPEG image that is not animated"? I recommend chat-specific copy in `copy/chat.ts` for all six codes, as SIM-203's review asked.
6. Should the split into two PRs happen? Size M with ~12 new files suggests yes.

Relevant files (absolute): `/home/user/simap/src/ui/checkin/ChatComposer.tsx`, `/home/user/simap/src/ui/checkin/useChatComposer.ts`, `/home/user/simap/src/ui/checkin/useChatPanel.ts`, `/home/user/simap/src/ui/checkin/RoomChat.tsx`, `/home/user/simap/src/ui/checkin/chat-api.ts`, `/home/user/simap/src/ui/checkin/useChatBubbles.ts`, `/home/user/simap/src/lib/chat/bubbles.ts`, `/home/user/simap/src/lib/chat/composer.ts`, `/home/user/simap/src/lib/chat/rate.ts`, `/home/user/simap/src/lib/chat/types.ts`, `/home/user/simap/src/lib/push/payload.ts`, `/home/user/simap/src/ui/portal/photo-canvas.ts`, `/home/user/simap/src/ui/deviceTypes/image-url-cache.ts`, `/home/user/simap/src/ui/members/useMemberPhotos.ts`, `/home/user/simap/src/ui/copy/chat.ts`, `/home/user/simap/src/ui/copy/api.ts`, `/home/user/simap/src/lib/api/fetch.ts`, `/home/user/simap/src/app/api/rooms/[id]/chat/images/route.ts`.
