Status: READY

# Plan: SIM-204, Chat images: paste and drag-and-drop in the composer, image messages in chat

## Scope summary
Source: `docs/spec-v1.md` PRE-08 *Images* (l.1649–1740) and *Chat bubbles on the map* (l.1801–1811), plus D192 (`work/decisions.md` l.199). This ticket covers the client side only. The API and schema shipped in SIM-202 and SIM-203, which are both MERGED.

- **Paste or drop, not upload** (l.1657): "pasting (Ctrl+V, Cmd+V or the browser's Paste command) a clipboard item that is an image attaches it to the composer. There is no upload button, file picker or camera button (Ming). A paste is an image paste only when the clipboard holds an image file item and no `text/plain`; when it also holds text … the text pastes as text as today. A paste of several images attaches the first and says 'Only one image per message' (OQ-216). Phones get no fallback … and the composer shows no image hint on touch devices (OQ-217)."
- **Drag and drop** (l.1664): "The drop target is the whole chat panel of the open room, composer included. While a file is dragged over the panel, it shows a dashed outline over the panel with 'Drop image to attach'; the hint goes away when the drag leaves the panel or ends. … A drop of a non-image file attaches nothing and shows 'Only images can be added to chat'; a drop of more than one file (images or not) attaches nothing and shows 'Drop one image at a time'. A refused drop keeps any preview and text already in the composer. A drop outside the chat panel does nothing in simap (the browser must not open or navigate to the file while the chat panel is shown). Dropping text or a link is not an image drop and behaves as the browser does today."
- **One image per message; composer text goes separately** (l.1673): "small preview chip above the field with a remove button (labelled 'Remove image'); pasting or dropping another image replaces it. … Send (or Enter) with a preview posts the image as its own message first; if the field also holds text, that text … is posted as a separate, normal text message right after the image post succeeds. … While the image is being prepared or sent, Send shows progress and is disabled. A refused image shows a plain-English error, keeps the preview and the text, and sends no text. If the image was posted but the text is then refused, the preview clears … and the text stays in the field with the text error."
- **Prepared in the browser** (l.1681): "draws … onto a canvas and re-encodes it, which drops EXIF (including GPS), XMP and other metadata, and scales it so its long edge is at most 1,600 px. The result is a static PNG or JPEG of at most 1 MB (the browser lowers JPEG quality or switches PNG to JPEG to fit, refusing only when it cannot: 'This image is too large to send'). WebP, GIF, animated and other formats … are re-encoded the same way when the browser can draw them; otherwise 'Only PNG or JPEG images can be sent'."
- **Post** (l.1695): `POST /api/rooms/[id]/chat/images?requestId=<uuid>`. "A re-send with the same request id by the same author returns the stored message and writes nothing."
- **Storage and serving** (l.1710): "The browser fetches it with the bearer and shows it from a blob: URL through the existing image URL cache (the CSP already allows blob:)." (Verified: `src/lib/security/headers.ts:37` `img-src 'self' data: blob:`.)
- **Abuse limits** (l.1712): 429 `too_many_images`; 409 `chat_images_full`, "shown as 'This organisation's chat image space is full; older images free up within 7 days'".
- **In the chat list** (l.1724): "CSS-scaled to fit at most 240 × 240 px with its aspect ratio kept. It loads only when scrolled into view; a placeholder of the right size (from the DTO's width and height) is shown until then … Activating the image (click, tap, Enter or Space) opens it full size in a dialog that Escape, the close button or a click outside closes; focus returns to the image. No download or copy button … Its accessible name is 'Image from <name> at <time>'. An image that fails to load shows 'Image unavailable'."
- **Where only text fits** (l.1731): "the map bubble shows a pixel picture icon and 'Image' …; any notification or push excerpt of an image message is '[Image]'; the tab title and unread counts treat it as one message."
- **Chat bubbles** (l.1807): "An image message's bubble shows a small pixel picture icon and the word 'Image', nothing else … The image itself never shows on the map (D44, POR-05)." l.1811: "With `prefers-reduced-motion` bubbles appear and disappear without animation."
- **Rate limit** (l.1629, l.1738): 1 message per second per member, and an image counts as one message. SIM-203 follow-up (`work/tickets/SIM-203/review.md:52`): "a text sent within 1 s after an image post gets 429 `too_many_messages`; honour `Retry-After`."
- **D36**: UI copy lives in `src/ui/copy/<feature>.ts`. SIM-203 follow-up (`review.md:53`): "`image_too_large` copy names the 100 KB device limit; SIM-204 needs chat-specific copy."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Paste rule (OQ-216): image file item and no `text/plain` gives an image paste; image plus text gives a text paste; several images attach the first and show "Only one image per message". No upload button, file picker or camera button, and no image hint on touch (OQ-217). | `image-input.test.ts › classifyPaste` (image only, image + text/plain, several images, image only in `files` (Safari), text only, `text/html` + image counts as an image paste). `ChatComposer.test.tsx › "no file input, no upload or camera button, no image hint"` (markup has no `type="file"`, no `capture`, no "upload"). Grep of the diff for `type="file"` finds nothing. Local run: Ctrl+V of a screenshot attaches; paste of spreadsheet cells inserts text. |
| 2 | Drag and drop per PRE-08 *Drag and drop*: the panel is the target; the dashed hint shows while a file is dragged over and goes on leave or end; non-image → "Only images can be added to chat"; several files → "Drop one image at a time"; a refused drop keeps preview and text; a drop outside the panel does not navigate; text or link drops behave as today. | `image-input.test.ts › classifyDrop` (one image, one PDF, two images, image + PDF, no files) and `› isFileDrag` (`["Files"]` yes; `["text/plain","text/uri-list"]` no). `› dragDepth` (enter/enter/leave keeps the hint; leave to 0 hides it; drop, end and reset hide it; never below 0). `useChatImage`-level: `chat-image.test.ts › "a refused drop leaves the attachment untouched"`. `ChatDropZone.test.tsx › DropHint` markup (dashed border, copy text, `aria-hidden`, `pointer-events-none`). Local run: drag a PNG, a PDF and two files; drop a file on the map area and the page stays put; drag selected text into the field and it inserts. |
| 3 | Send with a preview posts the image first, then the field text as a separate message after the image succeeds. A refused image keeps preview and text and sends no text. Text refused after the image: the preview clears and the text stays with the error. | `image-send.test.ts`: "image then text, in order, text after the image resolves"; "image only (blank text) posts once"; "image refused → no text post, keepImage, keepText, error stage image"; "text refused after image → imagePosted, text kept, error stage text"; "429 too_many_messages with retryAfterS ≤ 2 → one sleep(retryAfterS·1000+100), one retry"; "second 429 → no third try"; "retryAfterS > 2 → no retry"; "cancelled between steps → no text post"; "waits TEXT_AFTER_IMAGE_MS before the text". `composer.test.ts › composerSendable` (image ready + blank text → true; image ready + over-limit text → false; preparing → false; text only as today). |
| 4 | Re-encode: canvas re-draw (metadata dropped), long edge ≤ 1,600 px, static PNG or JPEG ≤ 1 MB; "This image is too large to send" when it cannot fit. | `image-fit.test.ts › fitSize` (4000×3000 → 1600×1200; 1000×500 unchanged, never upscales; 1×5000 → 1×1600 with each side ≥ 1) and `› fitChatImage` (fake encoder: PNG ≤ 1 MB → PNG; PNG > 1 MB → JPEG ladder in `JPEG_QUALITIES` order; all > 1 MB → `image_too_large`; encoder null → `image_invalid`; at most 1 + 7 encodes). `chat-image.test.ts › prepareChatImage` (fake converter: input > 20 MB or > 50 MP → `image_too_large` with no decode; decode null → `image_invalid`; render called with the fitted size; output re-checked by `validateChatImage`; only encoder bytes returned). |
| 5 | Error copy for `image_invalid`, `image_too_large`, `too_many_images`, `too_many_messages`, `room_disabled` and `chat_images_full` in plain English from `src/ui/copy/`. | `chat-image.test.ts › chatErrorMessage`: `image_too_large` → "This image is too large to send"; `image_invalid` → "Only PNG or JPEG images can be sent"; the other 4 → `apiErrorMessage(code)`, with `chat_images_full` equal to the spec text exactly. `ChatComposer.test.tsx › "image error shows chat copy in the alert"`. |
| 6 | List image: lazy (in view), sized placeholder from `width/height`, CSS ≤ 240×240 with aspect kept, fetched with the bearer as a blob: URL via the image URL cache. | `image-fit.test.ts › thumbSize` (480×240 → 240×120; 100×50 unchanged; 300×3000 → 24×240; minimum 1 px). `ImageMessage.test.tsx`: the placeholder markup has the explicit width/height style and no `<img>` before load; a ready URL renders `<img alt="">` in the same box. `useChatImages`/cache: `image-url-cache.test.ts › status()` (loading, ready, failed, none). `chat-api.test.ts › image()` (GET path, a 200 PNG blob → Blob, 404 → null, non-image type → null). Code read: `ImageMessage` requests a load only from its `IntersectionObserver` callback. |
| 7 | Dialog: click, tap, Enter or Space opens it; Escape, the close button or a click outside closes it; focus returns to the image; no download or copy button. Name "Image from <name> at <time>"; failed load → "Image unavailable"; unsent → "Message unsent". | `ImageMessage.test.tsx`: a native `<button type="button">` with `aria-label="Image from Nguyễn An at 12:30"`; a failed state renders "Image unavailable" as plain text (no button); `RoomChat.test.tsx › "unsent image message shows Message unsent, no image"`. `ImageDialog.test.tsx` markup: `aria-label` equals the name, a "Close" button, no `download` attribute and no "Download"/"Copy" text. Local run: open with Enter and Space, close with Esc, the backdrop and Close; focus lands back on the image. |
| 8 | Map bubble: pixel picture icon + "Image", nothing else; never the image itself; reduced motion as other bubbles. | `bubbles.test.ts`: "image message → bubble {text:'', image:true}"; "deleted image → none"; "newer text replaces image bubble"; `bubbleSeats` returns `{text,image}`. `SeatOverlay.test.tsx › "image bubble: icon svg + Image, no <img>"`; `FollowTags.test.tsx` same for the follow bubble. The `Bubble` keeps `motion-safe:transition-opacity` (no change). |
| 9 | Excerpts are "[Image]"; unread counts and the tab title count an image message as one. | `payload.test.ts › messageExcerpt` (empty body + image → "[Image]"; text unchanged) and `› buildMentionPayload with hasImage`. `notifications.test.ts › chatMention excerpt [Image]`. Counts: no code change. The server counts message rows (SIM-203) and `announceNew` counts arrivals. The reviewer confirms that no count filters on `body`. |
| 10 | Keyboard and screen-reader operable (chip, remove, image button, dialog); works at 390 px; never colour alone. | Markup tests: the remove button has `aria-label="Remove image"` and is a `size-11` button before the textarea in DOM order; a `role="status"` line carries "Image attached" / "Preparing image" and the notices; errors stay in the `role="alert"` line. Local run at 390 px width: chip, hint, list image and dialog fit with no horizontal scroll. Every state has text (chip label, "Image unavailable", the dashed border plus text). |

## Ming verification after merge
- Real-browser clipboard and drag differences: Safari (macOS) Cmd+V of a screenshot and of an image copied from a web page; Firefox drag of a file from the desktop; Chrome on Windows Ctrl+V from Snipping Tool.
- A phone (iOS Safari / Android Chrome): no image hint or button shows. If the OS keyboard offers paste of an image, it attaches.
- The deployed instance: an image posted from one browser shows in another member's chat list and as the "Image" bubble on their map.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/chat/image-input.ts` (new) | Pure: `classifyPaste({itemKinds:[{kind,type}], fileTypes:string[]})` → `{kind:"text"}` or `{kind:"image", source:"items"/"files", index, several}`; `classifyDrop(fileTypes)` → `"attach"/"non_image"/"many"/"none"`; `isFileDrag(types)`; `dragDepth(depth, event)` reducer (`enter`/`leave`/`drop`/`end`/`reset`). Plain data in, no DOM. | AC1, AC2; pure logic first | No |
| `src/lib/chat/image-input.test.ts` (new) | Tests above | R5 | No |
| `src/lib/chat/image-fit.ts` (new) | `CHAT_IMAGE_MAX_EDGE = 1600`, `CHAT_THUMB_MAX = 240`, `fitSize(w,h)`, `thumbSize(w,h)`, `fitChatImage(encode, maxBytes = CHAT_IMAGE_LIMITS.maxBytes)`: PNG once, then `JPEG_QUALITIES` from `@/lib/photo-crop` (l.31); returns `{ok,bytes,mime}` or `{ok:false, code:"image_too_large"/"image_invalid"}`. | AC4, AC6 | No |
| `src/lib/chat/image-fit.test.ts` (new) | Tests above | R5 | No |
| `src/lib/chat/image-send.ts` (new) | Pure `sendComposed({image, text, postImage, postText, sleep, cancelled, onImagePosted})` → outcome `{imagePosted, text: "none"/"sent"/"failed", error: {stage, code, retryAfterS} or null}`. `TEXT_AFTER_IMAGE_MS = CHAT_LIMITS.perSecond`-derived 1000 + 100. | AC3; Retry-After follow-up | No |
| `src/lib/chat/image-send.test.ts` (new) | Tests above | R5 | No |
| `src/lib/chat/composer.ts` | Add `composerSendable(check, image: "none"/"preparing"/"ready")`: image ready and (blank text or `check.canSend`), or no image and `check.canSend`; preparing → false. (`composerCheck` l.38–48 unchanged.) | AC3: an image-only send is blocked today (`ChatComposer.tsx:172`) | No |
| `src/lib/chat/composer.test.ts` | `composerSendable` cases | R5 | No |
| `src/lib/chat/bubbles.ts` | `Bubble` gains `image: boolean`; `applyArrival` (l.19–32) puts in `{text:"", image:true}` for `m.image && !m.deleted` before the empty-text skip; new `SeatBubble = {text, image}`; `bubbleSeats` (l.48–60) returns `Record<string, SeatBubble>`. | AC8 | No |
| `src/lib/chat/bubbles.test.ts` | Image cases; update `bubbleSeats` expectations (l.76–92) to `{text,image:false}` | R5 | No |
| `src/lib/push/payload.ts` | `IMAGE_EXCERPT = "[Image]"`; `messageExcerpt(body, hasImage)`; `MentionPushInput.hasImage?: boolean` used by `buildMentionPayload` (l.39–50). `excerpt` (l.24) unchanged. | AC9 (OQ-225) | No |
| `src/lib/push/payload.test.ts` | `messageExcerpt`, payload with `hasImage` | R5 | No |
| `src/lib/notifications/build.ts` | `chatMention` `ref.hasImage?: boolean` → `messageExcerpt` (l.231, 236). Server callers unchanged (optional field). | AC9 | No |
| `src/lib/notifications/notifications.test.ts` | One case: image ref → excerpt "[Image]" | R5 | No |
| `src/ui/copy/chat.ts` | New keys (see Approach step 9), including `imageErrors` for `image_too_large` / `image_invalid` | D36, AC5 | No |
| `src/ui/checkin/chat-image-canvas.ts` (new) | Browser adapter that mirrors `src/ui/portal/photo-canvas.ts`: `ChatImageConverter.decode(file)` (bitmap with `imageOrientation:"from-image"`, `<img>.decode()` fallback, `setTimeout(0)` yield) → `{width,height,close,render(w,h)}` → `{hasAlpha, encode("png"/"jpeg", q)}` on a fresh canvas (JPEG flattened on white). Not unit-tested (DOM), as photo-canvas. | AC4 | No |
| `src/ui/checkin/chat-image.ts` (new) | `prepareChatImage(file, converter = chatCanvasConverter)` (input cap `PHOTO_INPUT_LIMITS` from `@/lib/photo-crop` l.4, `fitSize`, `fitChatImage`, final `validateChatImage` from `@/lib/validate/chat-image`; returns the stripped bytes, mime, width and height; never throws) and `chatErrorMessage(code)` (`chatCopy.imageErrors[code] ?? apiErrorMessage(code)`), as `profile-photo.ts:70`. | AC4, AC5 | No |
| `src/ui/checkin/chat-image.test.ts` (new) | Fake-converter tests and `chatErrorMessage` | R5 | No |
| `src/ui/checkin/useChatImage.ts` (new) | Attachment state per room: `{attachment: {bytes,mime,width,height,previewUrl,requestId} or null, preparing, error, notice}`; `attach(file, notice?)` with a monotonic token (a stale result is dropped); keeps the previous attachment until the new one is ready; `requestId = crypto.randomUUID()` per prepared attachment; `remove()`, `clear()`, `refuse(notice)`. Revokes `previewUrl` on replace, remove, clear, room change and unmount. | AC1–4 | No |
| `src/ui/checkin/useChatComposer.ts` | Owns `useChatImage(roomId)`; `send` (l.62–93) runs `sendComposed` inside the existing guard; `postImage` input; image-step 429 (`too_many_messages`/`too_many_images`) sets the existing lock; `onImagePosted` → `image.clear()`; room reset (l.50–60) also clears the image. Exposes `image`, `attachImage`, `refuseImage`, `removeImage`. | AC3 | No |
| `src/ui/checkin/chat-api.ts` | `postImage(roomId, bytes, mime, requestId)` → `POST …/chat/images?requestId=` with a `content-type` header and raw body, read with `messageOf` (200 and 201 both ok); `image(roomId, messageId)` → `Blob or null` (own `fetcher` call; a 200 PNG/JPEG blob, else null; never throws). | AC3, AC6 | No |
| `src/ui/checkin/chat-api.test.ts` | `postImage` (URL, header, body, 201/200, 429 `retryAfterS`, 409 code), `image()` | R5 | No |
| `src/ui/checkin/useChatPanel.ts` | `postImage` callback with the same success effects as `post` (l.128–140: `pinNext`, `applyMessage`, `ownArrival`, `refreshNow`); passes it to `useChatComposer` (l.144); mounts `useChatImages(api, roomId, chat.messages)` and returns it in `view.images`. | AC3, AC6, AC8 (own bubble) | No |
| `src/ui/checkin/useChatImages.ts` (new) | One `createImageUrlCache` per room (disposed on room change and unmount); `seen` set (grows on `request(id)`); `sync(seen ∩ live image message ids)` with `imageVersion: 1`, so an unsent or aged-out image is revoked; returns `{url(id), status(id), request(id)}`. | AC6 | No |
| `src/ui/deviceTypes/image-url-cache.ts` | Add a read-only `status(t)` → `"none"/"loading"/"ready"/"failed"` (l.74–78 pattern). There is no behaviour change for existing users. | AC7 "Image unavailable" | No |
| `src/ui/deviceTypes/image-url-cache.test.ts` | `status()` cases | R5 | No |
| `src/ui/checkin/ChatComposer.tsx` | `onPaste` on the textarea (l.269–305; synchronous `getAsFile`); preview chip above the field row (inside the form, before the `relative` box l.222); Send uses `composerSendable` in `blocked` (l.172) and shows "Preparing"/"Sending" with `aria-busy`; alert (l.334–338) shows `chatErrorMessage(errorCode ?? imageError ?? hint)`; a new `role="status"` line for the attach notices. New optional props: `image`, `onImageFile`, `onRemoveImage`. | AC1, AC3, AC5, AC10 | No |
| `src/ui/checkin/ChatComposer.test.tsx` | Chip, remove label, image-only Send enabled, preparing disabled with "Preparing", notice in status, image error copy, no file input | R5 | No |
| `src/ui/checkin/ChatDropZone.tsx` (new) | Wrapper (`relative flex min-h-0 flex-1 flex-col`) with `dragenter/over/leave/drop` handlers, the `dragDepth` counter, a `DropHint` overlay (exported, `aria-hidden`, `pointer-events-none`, `border-2 border-dashed border-border-strong bg-surface/80`) and a window-level `dragover`/`drop` `preventDefault` guard for file drags while `shown`; `dragend`/`blur`/`visibilitychange` reset. Props: `shown`, `enabled` (mode compose), `onFile(file)`, `onRefuse(notice)`. | AC2 | No |
| `src/ui/checkin/ChatDropZone.test.tsx` (new) | `DropHint` markup; the zone renders children and no hint by default | R5 | No |
| `src/ui/checkin/ImageMessage.tsx` (new) | The list image: a sized box from `thumbSize`; a placeholder until loaded; one `IntersectionObserver` (`rootMargin: "200px"`, disconnect after the first hit; with no IO it requests at once) → `request(id)`; `<button type="button" aria-label=imageLabel>` + `<img alt="" draggable={false} class="object-contain">`; `onError` or a failed status → "Image unavailable" text in the same box; click `stopPropagation` (no Unsend reveal toggle); owns `ImageDialog` open state and the opener ref. | AC6, AC7 | No |
| `src/ui/checkin/ImageMessage.test.tsx` (new) | Placeholder, ready, failed markup and label | R5 | No |
| `src/ui/checkin/ImageDialog.tsx` (new) | Native `<dialog>` + `showModal()`, the `EntityFormDialog.tsx:66–95` patterns (scrim pointerdown/up, `onCancel`), `stopPropagation` on cancel/Escape keydown, a "Close" button (`close` icon + text, initial focus), `<img>` at `max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-6rem)] object-contain`, `aria-label` = name; focus returns to the opener ref on close. No download or copy control. `popin` animation as EntityFormDialog (the global reduced-motion rule disables it). | AC7 | No |
| `src/ui/checkin/ImageDialog.test.tsx` (new) | Static markup when open: label, Close, no download | R5 | No |
| `src/ui/checkin/RoomChat.tsx` | New optional prop `images` passed to `MessageRow`; in the bubble (l.157–178) render `<ImageMessage>` when `message.image && !message.deleted` (padding `p-1`), never an empty `<p>`; unsent stays on the existing branch. | AC6, AC7 | No |
| `src/ui/checkin/RoomChat.test.tsx` | Image row renders the image button with no body `<p>`; unsent image → "Message unsent"; no `images` prop → still renders a placeholder | R5 | No |
| `src/ui/checkin/CheckinPage.tsx` | Wrap `<RoomChat>` (l.704–733) in `<ChatDropZone shown={tab==="chat"} enabled={composer.mode==="compose"} …>`; pass `images={chatPanel.view.images}` via the view spread; feed the composer image props. `bubbleSeats` use (l.320–334) unchanged (type flows). | AC2, AC6 | No |
| `src/ui/roomlayout/SeatOverlay.tsx` | `bubbles?: Readonly<Record<string, SeatBubble>>` (l.196); `bubbleWidth(text, image=false)` (l.56) adds the icon width; `CloudBody({text, image})` (l.104) renders a pixel-art inline SVG (8×8 `rect`s, `shapeRendering="crispEdges"`, `aria-hidden`, `currentColor`) + `chatCopy.imageBubble` when `image`; `Bubble` and the emote obstacle (l.381–389, l.410–422) read `.text`/`.image`. | AC8 | No |
| `src/ui/roomlayout/SeatOverlay.test.tsx` | Update the 3 bubble fixtures (l.168, 226, 366) to `{text, image:false}`; add the image bubble case | R5 | No |
| `src/ui/roomlayout/FollowTags.tsx` | `bubble?: SeatBubble` (l.33); width (l.47) and `CloudBody` (l.98) pass `image` | AC8 (off-seat members) | No |
| `src/ui/roomlayout/FollowTags.test.tsx` | Fixture type; image follow-bubble case | R5 | No |
| `src/ui/roomlayout/RoomMap.tsx` | `bubbles?: Readonly<Record<string, SeatBubble>>` (l.127); pass-throughs at l.669 and l.691 unchanged | Type flow | No |

No file matches a High path in `.claude/loop.config.md` (no `src/server/**`, `next.config.*`, `**/config.*`, `.env.example` or migrations).

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
None. This ticket consumes the SIM-203 endpoints unchanged: `POST /api/rooms/[id]/chat/images?requestId=<uuid>` (raw `image/png`/`image/jpeg` body → 201 new or 200 replay `{message}`; 404, 422 `invalid_request`/`image_too_large`/`image_invalid`/`room_disabled`/`not_allowed`, 409 `chat_images_full`/`not_allowed`, 429 `too_many_messages`/`too_many_images` + `Retry-After`, 503) and `GET /api/rooms/[id]/chat/images/[messageId]` (bytes or 404).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/chat/image-input.test.ts › classifyPaste` (image only; image + `text/plain` → text; two images → first + several; image only in `files`; `text/html` + image → image; no image → text) | AC1 |
| `› classifyDrop` (one image, one PDF, two images, image + PDF, none) · `› isFileDrag` · `› dragDepth` (nested enter/leave, drop, end, reset, floor 0) | AC2 |
| `src/lib/chat/image-fit.test.ts › fitSize` (landscape, portrait, small unchanged, extreme ratio, sides ≥ 1) · `› thumbSize` · `› fitChatImage` (PNG fits; PNG over → JPEG ladder order; all over → `image_too_large`; null → `image_invalid`; encode count ≤ 8; uses `CHAT_IMAGE_LIMITS.maxBytes` exactly, 1,048,576 fits and 1,048,577 does not) | AC4, AC6 |
| `src/lib/chat/image-send.test.ts` (the 9 cases in AC3's row) | AC3, Retry-After follow-up |
| `src/lib/chat/composer.test.ts › composerSendable` | AC3 |
| `src/lib/chat/bubbles.test.ts` (image bubble, deleted image none, text replaces image, `bubbleSeats` shape) | AC8 |
| `src/lib/push/payload.test.ts › messageExcerpt` / `› buildMentionPayload hasImage` · `src/lib/notifications/notifications.test.ts › chatMention image excerpt` | AC9 |
| `src/ui/checkin/chat-image.test.ts › prepareChatImage` (input caps, decode fail, fitted render size, validation of the output, only encoder bytes) · `› chatErrorMessage` (6 codes) | AC4, AC5 |
| `src/ui/checkin/chat-api.test.ts › postImage` / `› image` | AC3, AC6 |
| `src/ui/deviceTypes/image-url-cache.test.ts › status` | AC7 |
| `src/ui/checkin/ChatComposer.test.tsx` (chip with thumbnail `alt=""`, "Remove image" `size-11` before the textarea; image-only Send enabled; preparing → disabled "Preparing" `aria-busy`; notice in `role="status"`; `image_too_large` alert → "This image is too large to send"; no `type="file"`/`capture`) | AC1, AC3, AC5, AC10 |
| `src/ui/checkin/ChatDropZone.test.tsx › DropHint` / `› no hint by default` | AC2 |
| `src/ui/checkin/ImageMessage.test.tsx` (placeholder size style, ready `<img alt="">` in a labelled button, failed → "Image unavailable" with no button) | AC6, AC7, AC10 |
| `src/ui/checkin/ImageDialog.test.tsx` (open markup: `aria-label`, Close button, no download/copy) | AC7 |
| `src/ui/checkin/RoomChat.test.tsx` (image row, unsent image, Vietnamese author name in the label) | AC6, AC7 |
| `src/ui/roomlayout/SeatOverlay.test.tsx` / `FollowTags.test.tsx` (image bubble: svg + "Image", no `<img>`, width includes the icon) | AC8 |

Domain focus: the Vietnamese author name in `imageLabel` ("Image from Nguyễn An at 12:30"), with the time from `checkinTime` (UTC+7); null/absent `image` on the DTO is treated as a text message.

## Approach
1. **Pure lib first** (`image-input`, `image-fit`, `image-send`, `composerSendable`, `bubbles`, `messageExcerpt`), each with its tests. Constants come from `@/lib/validate/chat-image` (`CHAT_IMAGE_LIMITS`), `@/lib/photo-crop` (`JPEG_QUALITIES`, `PHOTO_INPUT_LIMITS`) and `@/lib/chat/rate` (`CHAT_LIMITS`). There are no new magic numbers apart from 1600, 240 and the 100 ms margin, which are named constants.
2. **Send sequence** (`sendComposed`):
   - If an image is set: `postImage`. On failure, return `{imagePosted:false, error:{stage:"image",…}}`, with no text post and the preview and text kept. On success, call `onImagePosted()`, which clears the chip.
   - If the text is not blank and the run is not `cancelled()`: `sleep(TEXT_AFTER_IMAGE_MS)` (only when an image was posted), then `postText`. If it fails with `too_many_messages` and `retryAfterS ≤ 2`, make one `sleep(retryAfterS*1000+100)` and one retry. Any other failure, or a second failure, returns `{stage:"text"}`.
   - Text only works as today (no sleep).
   - `useChatComposer` keeps `createSendGuard`, `draftAfterSend`, `picksAfterSend` and the `roomRef` drop exactly as now (l.67–92). It applies the lock for `too_many_messages`/`too_many_images` from `retryAfterS`, and `sending` stays true through the wait.
3. **API client**: `postImage` and `image` in `chat-api.ts`. `apiFetch` re-sends once on 401/403 with the same body and the same `requestId`, which is safe by R7 because the route answers auth codes from `withAuth` before any write. Add a comment like the existing one at l.64–69.
4. **Re-encode**:
   - `prepareChatImage` refuses inputs over `PHOTO_INPUT_LIMITS` (20 MB / 50 MP) before decoding.
   - It decodes (EXIF orientation applied), renders at `fitSize` onto a fresh canvas (which drops the metadata), and runs `fitChatImage` (PNG first, then JPEG; bounded at 8 encodes).
   - It re-checks the result with `validateChatImage` and sends that function's stripped bytes. On a failure it returns `image_too_large` or `image_invalid`.
5. **Attachment hook** `useChatImage`, owned by `useChatComposer` and reset on `roomId`. Only one blob-URL owner per kind: the hook owns the chip URL, and the `useChatImages` cache owns the list URLs.
6. **Paste**: in `ChatComposer`, when `mode==="compose"`, classify `e.clipboardData.items` / `.files`. On an image, call `preventDefault()`, take `getAsFile()` synchronously, and call `onImageFile(file, several ? "only_one" : null)`. Otherwise do nothing, so the text paste is untouched.
7. **Drop**:
   - `ChatDropZone` wraps the chat tab content in `CheckinPage`. The wrapper is needed because `RoomChat` returns early for loading/error, and the panel must still be the target.
   - The zone acts only when `isFileDrag(dataTransfer.types)`. When `enabled`, it shows the hint by `dragDepth > 0`. On drop it calls `preventDefault()` and classifies `dataTransfer.files`: `attach` → `onFile`; `non_image`/`many` → `onRefuse` (the attachment and text are untouched).
   - When not enabled (needsCheckin/readOnly), it calls `preventDefault()` only, with no hint and no notice.
   - A window guard is mounted while `shown`; it calls `preventDefault` on file `dragover`/`drop`, so a drop outside the panel never navigates. Text and link drags are never touched.
8. **List and dialog**:
   - `RoomChat` → `MessageRow` → `ImageMessage`. The fixed box comes from `thumbSize`, so a late load does not move `useChatScroll` (the placeholder and the image have the same size).
   - `useChatImages` syncs only the seen ids, so loading is lazy, and the cache's limit of 4 loads in flight is kept.
   - The dialog reuses the cache URL and does not revoke it.
9. **Copy** (`src/ui/copy/chat.ts`): `imageDropHint` "Drop image to attach", `imageOnlyOne` "Only one image per message", `imageNotImage` "Only images can be added to chat", `imageDropOne` "Drop one image at a time", `imageAttached` "Image attached", `imagePreparing` "Preparing image", `preparing` "Preparing", `imageChip` "Image", `removeImage` "Remove image", `imageLabel(name,time)` "Image from ${name} at ${time}", `imageUnavailable` "Image unavailable", `imageBubble` "Image", `imageDialogClose` "Close", `imageErrors: { image_too_large: "This image is too large to send", image_invalid: "Only PNG or JPEG images can be sent" }`. `too_many_images`, `too_many_messages`, `room_disabled` and `chat_images_full` keep the `src/ui/copy/api.ts` texts (l.95, 104–107; `chat_images_full` is already the spec text). `copy/api.ts` is not edited (the 100 KB `image_too_large` text stays for device images).
10. **Map bubble**: `applyArrival` puts in `{text:"", image:true}`. `SeatOverlay`/`FollowTags` render the pixel SVG + `chatCopy.imageBubble`, and size the cloud with `bubbleWidth(label, true)`. The bubble never receives image bytes (D44, POR-05).
11. **Checks**: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`. Manual `pnpm dev` per the ticket's test plan, recorded in impl-log.

Rules:
- R1: ui imports only `@/lib/**` and ui; no `src/server` import; `pnpm check:layers`.
- R2: no schema change.
- R3: no env.
- R4: only the files above.
- R5: tests listed.
- R6: the image GET goes through the bearer `apiFetch`, scoped by the server.
- R7: unchanged; the client never retries on 401/403 itself.
- D36: all copy is in `copy/chat.ts`.
- Ming's constraint: no `<input type="file">`, file picker, upload or camera button anywhere.

## Specialist input used
- **frontend-developer**:
  - Adopted:
    - pure lib modules with plain data shapes (§1);
    - the `text/plain`-only paste rule with synchronous `getAsFile` (§2);
    - the drag counter and the window guard (§2);
    - decode via bitmap then `<img>`, the input cap, PNG-first then the JPEG ladder, and importing `CHAT_IMAGE_LIMITS` (§3);
    - a `requestId` per prepared attachment, the bounded single retry on 429, and no image re-post (§4);
    - a per-room cache syncing only seen ids, with `imageVersion: 1` (§5);
    - a native `<dialog>` with explicit focus return (§6);
    - widening the bubble type and the excerpt guard (§7);
    - `message.image` truthiness in `MessageRow` (§8);
    - the "no file input" markup test (§9).
  - Changed:
    - Before the text, the client waits ~1.1 s and then allows one bounded retry, instead of try-first. Posting immediately after the image is refused almost every time (`decideChatRate` l.27), so it would waste a request.
    - The scale-down retry at smaller sizes is dropped: one size and 8 encodes. A 1,600 px JPEG at q 0.4 is far below 1 MB, so the extra loop adds code for a case that does not happen (stated in Assumptions).
    - The loader returns null on a non-image type, as `members-api.ts:110–116` does.
- **ux-architect**:
  - Adopted:
    - the `inset-0` dashed overlay with `pointer-events-none` and `aria-hidden` and the copy text;
    - checking both `items` and `files` on paste (Safari);
    - the chip layout (48 px thumb, label, `size-11` remove before the textarea, focus back to the textarea after remove);
    - notices in `role="status"` and errors in the existing alert slot;
    - `thumbSize` identical boxes;
    - the button-with-`aria-label` + `<img alt="">`;
    - "Image unavailable" as plain text;
    - `ImageDialog` as a sibling of `EntityFormDialog`'s patterns, with an explicit opener ref;
    - the pixel glyph drawn in code, not sprite art (Q3);
    - Q1/Q2 (no hint and a silent ignore when the composer cannot post);
    - Q4 (Enter with a chip and an empty field sends the image);
    - Q5 (a local refusal keeps the previous chip);
    - Q6 (reuse `checkinTime`, the `deleteLabel` formatter).
  - Not adopted:
    - A new `image` Material icon in `src/lib/icons.ts`: the chip and placeholder use text ("Image") and the existing `close` icon, so the icon-font subset is unchanged.
    - The 1,200 px extra attempt: see above.

## Assumptions
For Ming to confirm in the PR. None blocks the plan.
- **A1, one PR.** Ming's SIM-201 precedent was "làm cả 2 trong 1", and the caller asked for one PR unless it is unreviewable. The estimate is ~1,000 non-test lines plus ~500 test lines. Nearly all of it is in new, separable files, plus a mechanical bubble type change in 3 map files. That is above the ~400-line guide but reviewable, because pure lib, hooks, list/dialog and map change land as separate, self-contained files. See *Split proposal* for the fallback.
- **A2, requestId per prepared image.** The ticket says "one requestId per attempt so a re-send replays". This plan generates one UUID when an attachment becomes ready and reuses it for every Send of that same attachment, so a manual re-send after a network error replays (200). Replacing or removing the image makes a new one.
- **A3, text after an image.** The client waits 1,100 ms after the image response, then posts the text. On a 429 `too_many_messages` with `Retry-After ≤ 2` it makes one more try after `Retry-After`+100 ms. Otherwise the text stays in the field with the error and the normal "Try again in N s" lock. Send shows "Sending" throughout.
- **A4, encode ladder.** PNG first (crisp screenshots), then JPEG at `JPEG_QUALITIES` (0.92…0.4), at the one fitted size. A transparent PNG that has to fall back to JPEG is flattened on white, as the profile-photo precedent does. The fallback is "This image is too large to send". Inputs over 20 MB or 50 MP are refused before decoding with the same message (reuses `PHOTO_INPUT_LIMITS`).
- **A5, chat error copy.** `image_too_large` → "This image is too large to send" and `image_invalid` → "Only PNG or JPEG images can be sent" (spec l.1684–1686), for both the browser-side and the server-side refusal. The other four codes use the existing `copy/api.ts` text.
- **A6, notices.** "Only one image per message", "Only images can be added to chat" and "Drop one image at a time" show in a visible `role="status"` line under the composer, separate from the error alert. They clear on the next attach, remove or send.
- **A7, no static hint anywhere.** Desktop gets no "paste or drop an image" text either. The spec requires none, and this satisfies "no image hint on touch" without a media query. The only hint is the drag overlay.
- **A8, disabled composer.** When the composer is `needsCheckin` or `readOnly`, a file drag shows no hint and a drop does nothing, but the browser is still kept from navigating.
- **A9, own image bubble.** An own image message also gets the "Image" bubble (D101 `ownArrival`).
- **A10, image click vs Unsend reveal.** A click on the image opens the dialog and does not toggle the row's tap-reveal. Unsend still appears on hover and on focus-within: the image button and the focus returned after closing the dialog.
- **A11, label for own messages.** The accessible name uses the row's name, so it reads "Image from You at 10:30" for own messages, consistent with `deleteLabel`.
- **A12, excerpt.** `messageExcerpt` and the optional `hasImage` in `buildMentionPayload`/`chatMention` make "[Image]" the builder rule. No server caller passes it today, because an image message has no mentions (spec l.1640), so `src/server/**` is untouched.
- **A13, memory.** The list cache holds the seen images of the shown room (up to 1 MB each). It is freed on unsend, room change and unmount. There is no LRU in v1.
- **Hotspots.** No other open ticket in `IN_PROGRESS`/`REVIEW`/`DONE` edits these files. SIM-119.1 (IN_PROGRESS) may touch `src/ui/copy/api.ts`, which this plan does not edit. SIM-090.3 (PLANNING, wave animation) may later touch `SeatOverlay.tsx`, so a rebase is possible if it lands first.

## Blocking questions
None.

## Split proposal
None. One PR (A1). Fallback if the reviewer finds it too large: SIM-204a would cover the pure lib (`image-input`, `image-fit`, `image-send`, `composerSendable`), the re-encode, `useChatImage`, the composer chip, paste, `ChatDropZone`, `postImage`, the send sequence and the copy. SIM-204b would cover `chat-api.image`, `useChatImages`, the cache `status`, `ImageMessage`, `ImageDialog`, the `RoomChat` row, the bubble type change and the excerpts. 204a must land first.
