# Consult — api-platform-engineer — SIM-119.6

SIM-119.6 consult (read-only). All paths under /home/user/wt-SIM-119.6. Recommendations only.

## Findings (what exists)
- Chat image precedent: `src/app/api/rooms/[id]/chat/images/route.ts` calls `readBytes(req, maxBytes, ["image/png","image/jpeg"])` first. It maps reason `too_large` to 422 `image_too_large` and every other reason (`type`, `empty`, `read`) to 422 `image_invalid`. It then calls `validateChatImage(bytes, declared)`, then `getPool()` (503 `unavailable`), then the server function. The GET at `chat/images/[messageId]/route.ts` is the model for GET: 304 uses `etagMatches` from `@/server/drive/image-flow`, ETag is `"<hex sha256>"`, and it sends `nosniff`, `Content-Disposition: inline`, `CSP: sandbox` and `Content-Length`. `readChatImage` reads the metadata and sha first, answers 304 before reading the bytes, and computes the sha in SQL (`sha256($6::bytea)`).
- `src/app/api/me/photo/route.ts` already uses `Cache-Control: private, no-cache`, which is the header the spec wants. Copy it.
- `src/lib/validate/chat-image.ts`: `validateChatImage` hard-codes `CHAT_IMAGE_LIMITS` (1 MB, 2,048 px). The order is size, then parse as the declared type, then side limits, then `stripPhotoMetadata`, then re-parse with the same dimensions required. `image_invalid` and `image_too_large` are already in `src/lib/api/error.ts` (lines 63 and 87).
- `withAuth(..., { tier: "admin" })` is used by `PUT /api/rooms/[id]/layout`. `Tier` is `user | manager | admin`, and the D86 super-admin grant maps to `admin` (`src/lib/auth/tier.ts:53`). `writeAudit(c, scope, {actorSub, action, entity, entityId, meta})` is in `src/server/audit/write.ts`.
- The editor room read is `GET /api/rooms/[id]/layout`, which calls `getRoomLayout`, which calls `readLayoutRows` (`src/server/layout/layout.ts`). It is NOT admin-only: it is called with `tier` "user" or "manager" by the layout GET and by `positions.ts`. `save.ts`, `resize.ts` and `layout-ai/context.ts` call it with "admin". The `LayoutResponse` type is in `src/lib/sprites/layout.ts:68`.
- Every FK target has `unique (org_id, id)`. `rooms_org_id_key` is assumed by analogy; check the exact name in `20261120150000_init.sql` before writing the FK. The latest chat migration file name is `20261211150000_...`, so the new file needs a later timestamp.

## Recommendations

### 1. Route layout
- One file: `src/app/api/rooms/[id]/plan-image/route.ts` exporting `PUT`, `GET`, `PATCH` and `DELETE`, each `withAuth<{ id: string }>(..., { tier: "admin" })`. `export const dynamic = "force-dynamic"`. The first step in each handler is the `isCanonicalUuid(id)` check (else 404 `not_found`), as in the chat routes.
- Server module `src/server/layout/plan-image.ts` (starts with `import "server-only"`) with `setPlanImage`, `readPlanImage`, `setPlanOpacity` and `removePlanImage`. Add a pure `src/lib/validate/plan-image.ts` for the PATCH body and the limits.
- Tests sit beside the files: `route.test.ts` and `plan-image.db.test.ts`.

### 2. Contracts and error codes
- **PUT**: raw body, `Content-Type` image/png or image/jpeg (parameters ignored by `readBytes`). Success is 200 with `{ width, height, opacity, version }` (no bytes) and `Cache-Control: no-store`. I'd use 200 for both create and replace; chat's 201/200 split exists only for replay and isn't needed here. Replace keeps the existing opacity (bump version only). Say this in the plan.
  - `readBytes` `too_large` -> 422 `image_too_large`.
  - `readBytes` `type`, `empty` or `read` -> 422 `image_invalid`. Do not use 415. The spec and AC say "another type answers 422 `image_invalid`", the chat route precedent does the same, and one client error path is simpler. The photo route's `image_not_supported` is the other precedent and must not be used here, because the ticket fixes `image_invalid`.
  - Validator `image_too_large` (over 2 MB or a side over 2,048) or `image_invalid` (bad header, APNG, a header that doesn't match the declared type, failed strip re-parse) -> 422 with the same code.
- **GET**: 200 with bytes, `Content-Type` = stored mime, `ETag: "<hex sha256>"`, `Cache-Control: private, no-cache`, `nosniff`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox` and `Content-Length`. 304 on a matching `If-None-Match` (same headers plus ETag, no body), decided before the bytes are read (two-step read as in `readChatImage`). Also send `Vary: Authorization` if the codebase does it elsewhere. No row, or the room is not in the org -> 404 `not_found`.
- **PATCH**: body `{ "opacity": n }`, read with `readJson` (400 `invalid_request` for bad JSON, extra keys, a non-integer, outside 0-100, or not a multiple of 10; this matches the AC "else 400"). Success is 200 with `{ width, height, opacity, version }`. Opacity changes DO NOT bump `version`. `version` drives the browser's blob cache and ETag, and the bytes are unchanged. Document this so SIM-119.6b doesn't refetch on every slider step. Not audited. No row -> 404.
- **DELETE**: 204 with `no-store`. No row -> 404 (not idempotent 204), per the spec "a room without an image is 404". Audited.
- A disabled room does not matter here (the spec says it works whether or not the room is occupied). Don't use `visibleRoomSql` with a user tier; Admin tier sees all rooms. Still use it with "admin", or just check `rooms where org_id=$1 and id=$2`.

### 3. Body cap before parse
Pass the 2 MB cap (2,097,152) to `readBytes` before anything else. It checks the content-type, refuses a declared `content-length` over the cap without reading, and caps again while streaming. Order inside PUT: uuid check -> `readBytes` -> `validateStaticImage` -> `getPool()` -> transaction. Nothing touches the DB before validation, and the auth wrapper has already run (403 for non-Admins).

### 4. Generalise the validator without breaking chat
- Create `src/lib/validate/static-image.ts` holding the current body of `validateChatImage` as `validateStaticImage(bytes, declared, limits: { maxBytes; maxPx })`, with the `parseAs` helper and the `ImageMime`, `StaticImageResult` types.
- Keep `src/lib/validate/chat-image.ts` exporting `CHAT_IMAGE_LIMITS`, `CHAT_IMAGE_TYPES`, `ChatImageMime`, `ChatImageResult` and `validateChatImage(bytes, mime) = validateStaticImage(bytes, mime, CHAT_IMAGE_LIMITS)`. Keep `parseChatImageQuery` there. The existing `chat-image.test.ts` and route test stay unchanged and green.
- Export `PLAN_IMAGE_LIMITS = { maxBytes: 2_097_152, maxPx: 2048 }`, plus `PLAN_IMAGE_TYPES`, from `src/lib/validate/plan-image.ts`. The ticket calls this the "shared static-image validator in `src/lib/validate/`". Moving to a shared module satisfies that, and chat becomes a thin wrapper. Don't rewrite chat's tests, only add `static-image.test.ts` (limit parametrisation, 2 MB boundary and +1, 2048 vs 2049, APNG, JPEG header mismatch, strip removes EXIF and keeps dimensions) and a plan-image limits test.
- Constants shared by SQL checks: 2,097,152 and 2,048 must match the migration check constraints; add a test that the constants equal the literals if you want drift protection.

### 5. Migration (expand-only, R2)
New file `db/migrations/<timestamp after 20261211150100>_room_plan_image.sql` with `set local lock_timeout = '5s';` and a new table only, so the previous image keeps working:
- `room_plan_image(org_id uuid not null, room_id uuid not null, mime text not null, width int not null, height int not null, size_bytes int not null, sha256 bytea not null, bytes bytea not null, opacity smallint not null default 40, version int not null default 1, uploaded_by uuid null, uploaded_at timestamptz not null default now())`.
- `primary key (org_id, room_id)`. `foreign key (org_id, room_id) references rooms (org_id, id) on delete cascade`. R6 satisfied by `org_id` leading.
- Checks as for `chat_image` (mime in png/jpeg, width/height between 1 and 2048, `size_bytes between 1 and 2097152 and = octet_length(bytes)`, `octet_length(sha256) = 32`), plus `opacity between 0 and 100 and opacity % 10 = 0` and `version >= 1`.
- `uploaded_by`: either a plain uuid, or an FK `(org_id, uploaded_by) -> members (org_id, id)` with `on delete set null` (the actor may be a super-admin with no member row). Simplest and safest is to store the actor `sub` (uuid, same value as `audit_log.actor_sub`) with no FK; the audit row records the actor anyway. Choose and state it in the plan.
- `alter table room_plan_image alter column bytes set storage external;`. No extra index (the PK serves every query).
- Header comment per precedent: rollback is forward-only and the old image ignores the table.
- Room deletion: confirm the room delete code is a plain `delete from rooms` so the cascade fires. If any code path soft-deletes or explicitly deletes children, check `delete-impact` and ROO-01 text and add the PM-flag line about the cascade.

### 6. Server logic and transactions
- `setPlanImage(pool, scope, sub, roomId, img)`: in one `withTx`, `select 1 from rooms where org_id=$1 and id=$2 for share` (or `for update`, but then the room delete and plan-image write serialise cleanly; `for share` is enough) -> 404 if absent. Then `insert ... on conflict (org_id, room_id) do update set mime, width, height, size_bytes, sha256 = sha256($bytes), bytes, version = room_plan_image.version + 1, uploaded_by, uploaded_at = now() returning width, height, opacity, version`. This is one atomic statement with no read-then-write, and replace keeps the opacity because the column is not in the update set. Then `writeAudit` in the same tx. Compute the sha in SQL, as chat does.
- Pass `Buffer.from(v.bytes.buffer, v.bytes.byteOffset, v.bytes.byteLength)` as in the chat route.
- `removePlanImage`: `delete ... returning width, height, size_bytes` -> 404 if no row; then audit with those values. Add the room-exists check so a foreign org's room is 404 (the delete's `org_id = $1` already guarantees 404 across orgs).
- `setPlanOpacity`: `update ... set opacity = $3 where org_id=$1 and room_id=$2 returning ...` -> 404 if no row. No audit, no version bump.
- `readPlanImage`: meta query (`mime`, hex sha) then the `etagMatches` check, then the bytes query, both scoped by `org_id = $1`. It is read-only, so use `orgQuery` directly on the pool as in `readChatImage`.
- Every query goes through `orgQuery` so the `org_id = $1` guard applies (R6). The org comes only from `ctx.scope`.

### 7. Audit
- `action: "room.plan_image_set"` and `"room.plan_image_remove"`, `entity: "room"`, `entityId: roomId`, `actorSub: sub`, `meta: { width, height, size }` only (size = `octet_length` of the stored bytes). Optional but cheap: `replaced: boolean` on set. Never bytes, mime is fine but not required. Opacity: no audit row.
- Check whether the audit action list or the audit UI has an allowlist or label table (grep `room.layout_save` showed only layout files and tests, so likely no allowlist; still grep `src/ui` and `docs` for `room.layout_save` before finalising, and add labels if a map exists). The spec §SYS-03 may list actions; add the two there if so.

### 8. `planImage` in the editor read, Admin-only
- Add `planImage?: { width: number; height: number; opacity: number; version: number } | null` to `LayoutResponse` in `src/lib/sprites/layout.ts`. Make it optional so non-admin responses omit the key entirely; do not send `null` to non-admins (that would reveal nothing but still deviates from "for Admins only"; omitting is cleaner).
- In `readLayoutRows` (`src/server/layout/layout.ts`), when `tier === "admin"`, run one extra `orgQuery` against `room_plan_image` by `(org_id, room_id)` selecting only `width, height, opacity, version`, never `bytes`, and set `planImage` (or `null`) on the returned object. The tier is derived server-side from the token (`ctx.tier`), so a user or manager never gets the key. The extra query runs inside the same repeatable-read snapshot.
- Side effects to handle: `save.ts:267`, `resize.ts:56` and `layout-ai/context.ts:46` call it with "admin" and will now include `planImage`. That is harmless (the PUT layout response is Admin-only), but check that `save.test.ts` / layout tests with deep-equal assertions on the response don't break, and that the AI size/save response types (`AiSizeSaveResponse`) don't spread the whole response. `positions.ts` passes the caller's tier through, so a non-admin never gets it.
- Test: GET layout as admin shows `planImage` (null with no image, an object with one); as manager and user the key is absent (`"planImage" in body === false`); no byte or sha fields ever appear.

### 9. R7 ordering
- 401/403 come only from `withAuth` (`tier: "admin"`), before any handler code, so before the body is read and before any write. In handlers, use only 404/400/422/503 domain codes. No handler path may raise 403 after a write, so keep all validation before the transaction and keep the transaction's only refusal 404 (room or row absent), which happens before the first write (the room existence check precedes the upsert; delete/patch refuse by zero rows with nothing written).
- A Manager gets 403 `forbidden` on every verb, including GET.

### 10. Tests
- Route test (`route.test.ts`, mocking in the style of `chat/images/route.test.ts`): non-Admin 403 on all four verbs and the body is never read; bad uuid 404; wrong content-type 422 `image_invalid`; empty body 422 `image_invalid`; oversize `content-length` and an oversize stream 422 `image_too_large` with the server function not called; 2,049 px 422 `image_too_large`; corrupt header, JPEG bytes declared as PNG, APNG 422 `image_invalid`; PUT success shape; GET 200 headers (ETag, `private, no-cache`, nosniff), 304 on matching and on a weak or list `If-None-Match` as `etagMatches` handles it, 200 on a stale one; PATCH 400 for 45, -10, 110, "40", 40.5, `{}` and extra keys; DELETE 204; pool null -> 503.
- Unit: `static-image.test.ts`, the plan limits, the PATCH validator in `src/lib/validate/plan-image.ts`, and the unchanged chat tests still green.
- DB tests (`plan-image.db.test.ts`, `pnpm test:db`): first PUT gives version 1 and opacity 40; second PUT bumps version to 2, keeps the opacity, changes the sha, leaves one row; PATCH changes the opacity with no version bump or audit row; cross-org room id gives 404 on all four verbs and writes nothing (R6; also assert org B's room can't be targeted with org A's scope); no image gives 404 on GET, PATCH and DELETE; DELETE removes the row and writes `room.plan_image_remove` with `{width,height,size}` meta; PUT writes `room.plan_image_set` with no bytes in meta; deleting the room cascades the image row; refusal leaves zero rows and zero audit rows; DB check constraints reject opacity 45, size 0 or over 2 MB, and a mismatched `size_bytes`; the stored sha equals `sha256` of the stored bytes; the layout read includes `planImage` for admin and omits it for user and manager. Add a migration-schema check in the style of `chat-images-schema.db.test.ts`, and run `pnpm migrate:smoke`/`pnpm schema:check` if the schema check lists tables.
- Run `pnpm check:layers` (the route imports only `@/server/**` and `@/lib/**`), `pnpm typecheck`, `pnpm format:check`, `pnpm test`, `pnpm test:db`.

## Risks
- `LayoutResponse` is shared by save, resize and AI context; an optional field is the lowest risk. Deep-equal assertions in existing tests may need updating.
- A 2 MB `bytea` read inside a repeatable-read snapshot is not an issue because the layout read never selects the bytes; keep it that way.
- Lock order: the room `for share` first, then the image row, matching the chat order (room before dependent rows). Room delete takes a stronger lock on the room row, so it serialises correctly with an in-flight PUT; after the delete, the PUT's room check returns 404, never an FK 23503. Handle the residual race by treating FK violation 23503 as 404 as a backstop.
- Super-admin `sub` may have no member row; do not require a member row for `uploaded_by`.
- Memory: `readBytes` buffers up to 2 MB per request; that is the accepted precedent.

## Open questions
1. Confirm 200 (not 201) for PUT and that replace preserves opacity (my assumption). The spec says only "replaces".
2. `uploaded_by`: plain `sub` uuid or an FK to members (I recommend a plain uuid, no FK).
3. Should PATCH bump `version`? I recommend no (version is for bytes only); SIM-119.6b needs to know this for its blob URL cache key.
4. Is `version` part of the ETag? I recommend the sha only, as the spec says.
5. ROO-01 delete text: does it need a line about the cascade (PM flag in the ticket)? The room delete path should be confirmed to be a hard `delete from rooms`.

Key files: /home/user/wt-SIM-119.6/src/app/api/rooms/[id]/chat/images/route.ts, /home/user/wt-SIM-119.6/src/app/api/rooms/[id]/chat/images/[messageId]/route.ts, /home/user/wt-SIM-119.6/src/app/api/me/photo/route.ts, /home/user/wt-SIM-119.6/src/app/api/rooms/[id]/layout/route.ts, /home/user/wt-SIM-119.6/src/lib/validate/chat-image.ts, /home/user/wt-SIM-119.6/src/server/request/read-bytes.ts, /home/user/wt-SIM-119.6/src/server/chat/images.ts, /home/user/wt-SIM-119.6/src/server/layout/layout.ts, /home/user/wt-SIM-119.6/src/lib/sprites/layout.ts, /home/user/wt-SIM-119.6/src/server/audit/write.ts, /home/user/wt-SIM-119.6/db/migrations/20261211150000_chat_images.sql.
