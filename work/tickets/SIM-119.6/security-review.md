# Security review — SIM-119.6

## Attempt 1
## Security review: SIM-119.6 (room plan image storage and API), attempt 1

**Verdict: no blockers and no should-fix items. Security PASS.** All 4 findings below are notes (💭 / 🟢). My only tools were Read, Grep and Glob, so I ran no checks, git diff or tests. Green checks still have to come from the implementer or orchestrator run.

### What I verified and found correct

**Upload (`/home/user/wt-SIM-119.6/src/app/api/rooms/[id]/plan-image/route.ts`, `/home/user/wt-SIM-119.6/src/server/request/read-bytes.ts`, `/home/user/wt-SIM-119.6/src/lib/validate/static-image.ts`)**
- **Content-type allowlist:** `PLAN_IMAGE_TYPES` (png/jpeg) is checked in `readBytes` before any read. The non-null `content-type` parse at route l.38 is safe because `readBytes` already refused a missing or other type.
- **Body cap before buffering:** a declared `Content-Length` over 2 MiB is refused without reading, the size is capped again while streaming (reader cancelled), and an empty body is refused.
- **Header and structure checks:** the parser follows the declared type (PNG signature, chunk bounds and CRC, IHDR first, IDAT, IEND last; JPEG SOI then `parseJpeg`), so a mismatched header fails.
- **APNG:** refused (`acTL` in `png.ts`).
- **Dimensions:** checked against 1..2048 from the header only; no pixels are decoded.
- **Metadata strip:** EXIF, text chunks, `tIME`, APP1/APP13/COM are removed, the stripped bytes are parsed again and must keep the same dimensions, otherwise it fails closed.
- **Order:** all of this runs before `getPool()` and any DB access.

**Serving (GET)**
- The 200 response carries `Content-Type` from the stored mime (DB CHECK limits it to png/jpeg), `nosniff`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Cache-Control: private, no-cache`, `Content-Length` and `ETag`.
- The 304 response keeps `nosniff`, `private, no-cache` and `ETag`, with no body.
- There is no public link and no token in the URL; access is by bearer token through `withAuth`.
- **ETag across orgs:** the ETag is checked only after the org-scoped metadata row is found, so a guessed `If-None-Match` cannot reveal another org's image.

**Authorization**
- **Admin on every verb:** PUT, GET, PATCH and DELETE are all `{ tier: "admin" }` (`/home/user/wt-SIM-119.6/src/server/http/with-auth.ts`), including GET.
- **D86 super-admin:** it goes through `accessFromToken`, gets Admin in the token's `org` only, and wrapper l.101 access-audits its non-GET calls.
- **R7:** every 401/403 comes from the wrapper before the handler runs, so before any body read. The handler only returns 404/422/400/503/409-class codes. `route.test.ts` l.73 tests that manager and user get 403 on all four verbs and that the body is not read.

**R6 org scoping (`/home/user/wt-SIM-119.6/src/server/layout/plan-image.ts`)**
- **Every query is scoped:** each one goes through `orgQuery` with `org_id = $1` from `ctx.scope`.
- **The upsert:** the org comes from the bound `$1`, and the room is locked first with an org-scoped `select ... for share`.
- **Unknown or other-org room:** answers 404 before any write.
- **Composite FK:** `(org_id, room_id) → rooms(org_id, id)` (the target `rooms_org_id_key unique (org_id, id)` exists in init), so a cross-org row is impossible at the DB level. Schema-check case 44 asserts the 23503 refusal and the cascade.

**No planImage leak in layout reads (`/home/user/wt-SIM-119.6/src/server/layout/layout.ts`)**
- l.258 adds `planImage` only when `tier === "admin"` (strict equality). For other tiers the key is absent, not null.
- `readPlanImageMeta` selects only `width, height, opacity, version`, never `bytes`.
- Other callers that pass `"admin"`:
  - `save.ts` and `resize.ts` are Admin routes.
  - `layout-ai/context.ts` copies only named fields, so plan-image data never reaches the AI prompt.
  - `positions.ts` passes the caller's real tier and uses only the grid.

**Audit**
- `room.plan_image_set` / `room.plan_image_remove` meta is `{ width, height, size }`: no bytes and no hash. Opacity changes are not audited, as the spec says.

**Chat image unchanged**
- Compared against `/home/user/simap/src/lib/validate/chat-image.ts` on main: same limits (`CHAT_IMAGE_LIMITS` still 1 MiB / 2048 px), same check order, same strip and re-parse. The logic moved into `static-image.ts` unchanged, `chat-image.ts` is now a thin wrapper, and `parseChatImageQuery` is untouched. `readBytes` already accepted an array of types on main, so it was not changed.

**Migration (`/home/user/wt-SIM-119.6/db/migrations/20261213150000_room_plan_image.sql`)**
- Expand-only: one new empty table, nothing dropped or rewritten, so the previous image keeps working.
- `lock_timeout` is 5s. The FK lock on `rooms` is short because the new table is empty.
- The CHECK constraints repeat the app limits as a second line of defence: mime, 1..2048 px, `size_bytes = octet_length(bytes)` ≤ 2 MiB, 32-byte sha256, opacity 0..100 in steps of 10.
- `on delete cascade` keeps room delete working. Having no FK on `uploaded_by` is justified (D86 super-admin has no member row).
- `scripts/schema-check.mjs` checks columns, constraint names, indexes, the FK, storage `external`, the cross-org refusal and the cascade.

### Findings

1. 💭 **JPEG data after EOI is kept (existing behaviour, not caused by this ticket)** — `/home/user/wt-SIM-119.6/src/lib/validate/photo.ts:136-138`
   - **Risk:** `stripPhotoMetadata` copies everything from SOS to the end of the file, so bytes appended after EOI survive, unless `parseJpeg` rejects them (I did not confirm that). Someone holding an Admin token could store a file that is valid JPEG and another format at once (a polyglot), or hidden data. The headers here make this low risk: nosniff, the exact stored type, CSP sandbox, Admin-only GET.
   - **Fix (follow-up, shared with chat):** in the JPEG path, cut the output at the first EOI (`FFD9`) after the scan data, or refuse trailing bytes in `parseJpeg`. Add a unit test with junk appended.

2. 💭 **The browser keeps a private copy** — route.ts l.25
   - **Risk:** `private, no-cache` lets the Admin's browser store the bytes on disk. Every use revalidates through the auth check, so another user of the same browser profile cannot read them without an Admin token.
   - **Status:** the plan accepts this (plan.md l.119-124, `Vary` was rejected on purpose). No action needed. `no-store` would also remove the disk copy, at the cost of losing 304s.

3. 💭 **Super-admin GET of the image is not access-audited**
   - **Risk:** none new. This is the wrapper's existing rule for every GET (D86); writes are audited.
   - **Status:** listed only so the gap is known.

4. 🟢 **Storage per org has an upper bound**
   - **Detail:** the most one org can store is the number of rooms × 2 MiB, and only Admins can upload. Each replace writes one audit row. Nothing to fix for this ticket.

### Follow-ups (out of scope)
- Cut JPEG output at EOI or refuse trailing bytes in the shared validator (finding 1). This touches chat images too, so it needs its own ticket.
