## Attempt 1 — 2026-12-11

### Files touched
| File | Required because |
|---|---|
| `src/lib/validate/chat-image.ts` (new) | Pure validator: type/header match, static only, 1 MB, 2,048 px, photo-parser strip, re-parse; `parseChatImageQuery` |
| `src/lib/validate/chat-image.test.ts` (new) | Unit tests (R5) |
| `src/lib/chat/rate.ts`, `rate.test.ts` | `CHAT_LIMITS` additions, `decideImageRate` and its tests |
| `src/lib/chat/types.ts` | `ChatMessageDto.image?` (optional, A7) |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | New codes `image_invalid`, `too_many_images`, `chat_images_full` and copy (type-forced) |
| `src/server/chat/sql.ts` | Left join `chat_image` (no bytes/sha256), `has_image`, `image_width/height` |
| `src/server/chat/chat.ts` | DTO mapping, exports for `images.ts`, `sweepRoom` extraction (SQL unchanged), 409 and new codes in `Refusal`, unsend deletes `chat_image`, audit meta `hadImage` |
| `src/server/chat/images.ts` (new) | `postImageMessage`, `readChatImage` |
| `src/server/chat/chat-dto.test.ts` (new) | `toDto` image mapping |
| `src/server/chat/chat-images.db.test.ts` (new) | DB integration tests |
| `src/app/api/rooms/[id]/chat/images/route.ts` + `route.test.ts` (new) | POST |
| `src/app/api/rooms/[id]/chat/images/[messageId]/route.ts` + `route.test.ts` (new) | GET |

### Tests added / changed
- chat-image.test.ts: accepts PNG/JPEG; refuses WebP/GIF/APNG; type mismatch; truncation, bad CRC, trailing byte; 2048/2049 px; 1 MB boundary; strip sets (JPEG APP1 Exif/XMP, APP13, COM; PNG tEXt/zTXt/iTXt/eXIf/tIME; APP0, APP2, iCCP kept); idempotent strip; query parser.
- rate.test.ts: `decideImageRate` boundaries.
- chat-dto.test.ts: `toDto` image mapping.
- chat-images.db.test.ts: post (rows, stripped bytes, sha256, size, created_at; disabled/no member/super_admin/404; rollback; no audit/notification/points); replay (same room, unsent, other room 409, other author, expired); rate 429 (image, unsent counts, text 1 s); org cap 409; org sweep (20 then 10, text post none, other org untouched, room sweep); read (200, 304, R6 cases, unsent, expired, text, disabled room per tier); unsend (row gone, audit meta, rights, re-unsend); list/after/before; deleteRoom and disableRoom cascade.
- images/route.test.ts, images/[messageId]/route.test.ts: status codes, headers, no pool before validation, never `after()`.
- Changed existing `chat.db.test.ts`: 2 assertions updated for the new `image: null` DTO key and the `hadImage` audit meta key.

### Checks (actual output summary)
- typecheck: exit 0 (next typegen + tsc)
- format:check: exit 0, "All matched files use the correct format."
- check:layers: "check-layers: 2160 files, no violations"
- test: Test Files 846 passed | 1 skipped; Tests 8693 passed | 7 skipped
- build: exit 0
- test:db (DATABASE_URL local throwaway): Test Files 70 passed (70); Tests 1148 passed (1148)

### Out-of-plan files
- `src/server/chat/chat.db.test.ts`: two existing assertions pinned the exact DTO shape and the exact audit meta keys, which the plan changes (`image`, `hadImage`); updated them (3 lines).

### Follow-ups (noticed, not done)
- SIM-204: a text sent right after an image post within 1 s gets 429 `too_many_messages`; honour `Retry-After`.
- `src/ui/copy/api.ts` `image_too_large` copy names the 100 KB device limit; SIM-204 needs its own chat copy.
- ICC (APP2/iCCP) survive the photo-parser strip (A8).
- `oxfmt` prints "No config found, using defaults" (pre-existing).

### Scope self-check
- Could the diff be smaller? No: each file is in the plan list (plus the one existing test noted).
- Diff size: see `git diff --stat` of the commit.
