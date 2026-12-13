Status: READY

# Plan — SIM-119.6: Room plan image storage and API (LAY-08 phase 2)

## Scope summary
From `docs/spec-v1.md` **LAY-08 Phase 2: image input** (lines 886–954; OQ-228 to OQ-239 answered at their defaults, D200):

- One image per room (l. 888–893): "An Admin (D86 grant included) attaches one reference image to a room … Upload, replace and
  remove work whether or not the room is occupied … Only an Admin uploads, reads, replaces or removes it; org-scoped (R6)."
- **Formats and limits** (l. 894–900): "Static PNG or JPEG only (no WebP, GIF, HEIC, SVG, PDF or animation; APNG refused). …
  The server checks, before any DB write: at most 2 MB, each side 1–2,048 px, and the declared type's header parses
  (422 `image_too_large` / `image_invalid`), reusing the chat-image and photo parsers in `src/lib/validate/` and their
  metadata strip (EXIF, GPS and comments removed before storage). No server image library (no `sharp`, D192 precedent)."
- **Storage** (l. 901–904): "The bytes live in Postgres in an org-scoped `room_plan_image` table (§4), one row per room, as
  chat images do (D192) … the row goes with its room by cascade in the delete transaction, nothing is orphaned. Replace
  updates the row and bumps its version in one transaction; remove deletes it. No per-org size cap."
- **API** (l. 905–910): "`PUT /api/rooms/[id]/plan-image` (raw body, `image/png` or `image/jpeg`; replaces), `GET` (the bytes;
  ETag from the sha256, `If-None-Match` answers 304, `Cache-Control: private, no-cache` …), `PATCH` (`{ opacity }`) and
  `DELETE`. Never a public link, never a token in a URL. A non-Admin gets 403 from the auth wrapper before any side effect
  (R7); another org's room, or a room without an image, is 404 (SYS-01, R6). The editor's room read gains
  `planImage: { width, height, opacity, version } | null` for Admins only."
- Opacity (l. 914–916): "opacity (0–100 % in steps of 10, default 40 %) … The opacity slider saves to the room (shared by
  the org's Admins, last write wins, not audited)."
- **Retention and records** (l. 946–949): "Set/replace and remove are audited (`room.plan_image_set` /
  `room.plan_image_remove`, meta: width, height, size; no bytes); opacity changes are not."
- Constraints (l. 952): "expand-only migration (R2): a new table … the previous image ignores [it]."
- §4 row "Room plan image" (l. 150): "org, room (one per room), media type (`image/png` / `image/jpeg`), width, height, size
  in bytes, sha256, bytes, opacity (0–100, step 10, default 40), version, uploaded by (Identity `sub`), uploaded at | …
  metadata stripped before storage; at most 2 MB and 2,048 px per side. FK (org, room) → room on delete cascade, so a room
  delete removes it in the same transaction. Never shown to Managers or Users, never in exports or logs. Expand-only migration."
- §8 Config (l. 2897): "LAY-08 phase 2 (room plan images) adds no env variable and no outbound host."
- `work/decisions.md` D200: "server ≤ 2 MB and ≤ 2,048 px per side, metadata stripped; bytes in Postgres `room_plan_image`
  (D192 precedent, not Drive), cascade with the room, no per-org cap … per-room opacity default 40 % (not audited)".
- Rules: R1 (route → server/lib only), R2 (forward-only expand migration), R6 (`org_id` on the table, every query scoped by
  the token org, composite FK), R7 (401/403 only from `withAuth`; domain refusals 404/422, 400 for a malformed body).

Spec vs ticket: no conflict found. The ticket's "media type" column is named `mime` (same as `chat_image`). The AC
"else 400" for a bad opacity matches the existing malformed-body convention (`400 invalid_request`, e.g. `PUT /layout`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | PUT with a valid PNG or JPEG stores it (metadata stripped), replaces any earlier image and bumps its version in one transaction; audited `room.plan_image_set` | `plan-image.db.test.ts` › "first PUT stores version 1, opacity 40, sha = sha256(bytes)", "replace bumps version, keeps opacity, one row, one more audit row", "stored bytes carry no EXIF / tEXt"; `static-image.test.ts` › strip cases; `route.test.ts` › "PUT 200 shape" |
| 2 | Over 2 MB or a side over 2,048 px → 422 `image_too_large`; bad header, APNG or another type → 422 `image_invalid`; nothing written | `route.test.ts` › PUT refusal table (server fn never called); `static-image.test.ts` › limits; `plan-image.db.test.ts` › "refusal writes no image and no audit row" (validator-refused bytes never reach `setPlanImage`; 404 path writes nothing) |
| 3 | GET bytes with sha256 ETag, 304 on `If-None-Match`; PATCH opacity 0–100 step 10 (else 400); DELETE removes, audited `room.plan_image_remove` | `route.test.ts` › GET headers / 304 / stale tag, PATCH 400 table, DELETE 204; `plan-image.db.test.ts` › "read: matching tag → not_modified without reading bytes", "PATCH sets opacity, no version bump, no audit", "DELETE removes row and audits {width,height,size}" |
| 4 | Non-Admin 403 from the auth wrapper before any side effect; another org's room or no image → 404 | `route.test.ts` › "manager and user get 403 on PUT/GET/PATCH/DELETE; body not read; server fn not called"; `plan-image.db.test.ts` › "cross-org room is 404 on all four operations and writes nothing", "no image → 404 on read/PATCH/DELETE"; `routes-guarded.test.ts` (unchanged) covers the new route |
| 5 | Room delete deletes the image in the same transaction; editor room read shows `planImage` to Admins only | `plan-image.db.test.ts` › "deleteRoom cascades the image; another room's image stays", "getRoomLayout: admin gets planImage null / object; manager and user have no planImage key"; `schema-check.mjs` § 43 "room delete cascades room_plan_image" |
| 6 | All checks pass | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db`; plus `pnpm schema:check` and `pnpm migrate:smoke` against the local DB (migration ticket) |

## Ming verification after merge
- None for this ticket's own behaviour (no UI: the editor background is SIM-119.6b). Optional: after deploy, `pnpm migrate`
  on the target applies `room_plan_image` without lock waits (Ming's release step).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261213100000_room_plan_image.sql` | new: `room_plan_image` table (see Data model) | Storage, R2 | **High** (`db/migrations/**`, `**/*.sql`) |
| `src/lib/validate/static-image.ts` | new: `validateStaticImage(bytes, declared, limits)`, `StaticImageMime`, `StaticImageResult`, `parseAs` — the body of today's `validateChatImage` (chat-image.ts l. 14–44) parametrised by `{ maxBytes, maxPx }` | Scope: shared static-image validator | no |
| `src/lib/validate/chat-image.ts` | `validateChatImage(bytes, mime)` becomes `validateStaticImage(bytes, mime, CHAT_IMAGE_LIMITS)`; exports and `parseChatImageQuery` unchanged | Generalise without changing chat | no |
| `src/lib/validate/plan-image.ts` | new: `PLAN_IMAGE_LIMITS = { maxBytes: 2_097_152, maxPx: 2048 }`, `PLAN_IMAGE_TYPES`, `PLAN_OPACITY = { min: 0, max: 100, step: 10, default: 40 }`, `parsePlanOpacity(body)` (PATCH body) | One shared constant for validator, body cap and SQL check; pure validation (R1) | no |
| `src/lib/sprites/layout.ts` | add `PlanImageMeta = { width; height; opacity; version }` and `planImage?: PlanImageMeta \| null` on `LayoutResponse` (l. 68–84) | Editor read contract | no |
| `src/server/layout/plan-image.ts` | new (`import "server-only"`): `setPlanImage`, `readPlanImage`, `setPlanOpacity`, `removePlanImage`, `readPlanImageMeta` | Server logic, R6, audit | no |
| `src/server/layout/layout.ts` | `readLayoutRows` (l. 64–270): when `tier === "admin"`, call `readPlanImageMeta` and set `planImage` (object or `null`); other tiers: key not set | Editor read gains `planImage` for Admins only | no |
| `src/app/api/rooms/[id]/plan-image/route.ts` | new: `PUT`, `GET`, `PATCH`, `DELETE`, each `withAuth(..., { tier: "admin" })` | API | no |
| `scripts/schema-check.mjs` | section 1: "1 later run applies room_plan_image" (after l. 379); new section `// 43 room plan image (SIM-119.6)` before `// extras` (l. 5323) | Schema check of the real schema (precedent § 40, § 42) | no |
| `src/server/layout/layout.db.test.ts` | l. 463: statement count for the default (admin) read 7 → 8, plus one `"user"` read asserting 7 | The admin read has one extra metadata query | no (test) |
| `docs/spec-v1.md` | ROO-01 l. 259–260: add "and its room plan image (by cascade, LAY-08 phase 2)" to the delete bullet | Ticket technical note (PM flag); restates §4 l. 150 and Storage l. 902, no new behaviour | no (low) |
| Tests (new) | `src/lib/validate/static-image.test.ts`, `src/lib/validate/plan-image.test.ts`, `src/app/api/rooms/[id]/plan-image/route.test.ts`, `src/server/layout/plan-image.db.test.ts` | R5 | no (test) |

Not touched: `src/server/request/read-bytes.ts` (already takes `maxBytes` as a parameter), `src/lib/api/error.ts` and
`src/ui/copy/api.ts` (`image_invalid`, `image_too_large`, `invalid_request`, `not_found`, `unavailable` already exist:
error.ts l. 8, 9, 63, 87), `src/ui/copy/audit.ts` (unknown actions show as their code, as `room.layout_save` does today),
`src/server/ai/**`, `src/server/layout-ai/**` (they call `readLayoutRows` with `"admin"` and simply get the extra field).

## Data model / migration
`db/migrations/20261213100000_room_plan_image.sql`, one file, expand-only, header comments in the style of
`20261211150000_chat_images.sql` (why one file: a new empty table gets its checks inline, no NOT VALID/VALIDATE split;
rollback is forward-only, the previous image ignores the table; withdrawing the feature = a later migration drops it).

```sql
set local lock_timeout = '5s';
create table room_plan_image (
  org_id uuid not null,
  room_id uuid not null,
  mime text not null,
  width integer not null,
  height integer not null,
  size_bytes integer not null,
  sha256 bytea not null,
  bytes bytea not null,
  opacity smallint not null default 40,
  version integer not null default 1,
  uploaded_by uuid not null,
  uploaded_at timestamptz not null default now(),
  constraint room_plan_image_pkey primary key (org_id, room_id),
  constraint room_plan_image_room_fkey foreign key (org_id, room_id)
    references rooms (org_id, id) on delete cascade,
  constraint room_plan_image_mime_check check (mime in ('image/png', 'image/jpeg')),
  constraint room_plan_image_dims_check check (width between 1 and 2048 and height between 1 and 2048),
  constraint room_plan_image_size_check check (size_bytes between 1 and 2097152 and size_bytes = octet_length(bytes)),
  constraint room_plan_image_sha256_check check (octet_length(sha256) = 32),
  constraint room_plan_image_opacity_check check (opacity between 0 and 100 and opacity % 10 = 0),
  constraint room_plan_image_version_check check (version >= 1)
);
alter table room_plan_image alter column bytes set storage external;
```
- FK target `rooms_org_id_key unique (org_id, id)` exists (init.sql l. 74). No extra index: the PK serves every query; no org sum or sweep.
- `uploaded_by` = verified Identity `sub` (uuid, same value as `audit_log.actor_sub`), **no FK**: a D86 super-admin has no member row.
- Locking: the inline FK takes `SHARE ROW EXCLUSIVE` on `rooms` until commit (no scan, empty table); `lock_timeout` bounds the wait.
- Downgrade: none (forward-only, R2). Previous image: never reads the table; its room delete still works (cascade is DB-side).

## API contract
All four: `withAuth<{ id: string }>(…, { tier: "admin" })` (D86 grant maps to admin), `export const dynamic = "force-dynamic"`,
first step `isCanonicalUuid(id)` else 404 `not_found`; `getPool()` null → 503 `unavailable`.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/[id]/plan-image` | raw body, `Content-Type: image/png` or `image/jpeg` (params ignored), ≤ 2,097,152 bytes | 200 `{ width, height, opacity, version }`, `Cache-Control: no-store` (200 for create and replace) | 422 `image_too_large` (readBytes `too_large`, validator), 422 `image_invalid` (readBytes `type`/`empty`/`read`, validator), 404 `not_found` (room not in org), 503 | Admin |
| GET | same | optional `If-None-Match` | 200 bytes; `Content-Type` = stored mime, `ETag: "<hex sha256>"`, `Cache-Control: private, no-cache`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, `Content-Security-Policy: sandbox`, `Content-Length`. 304 (no body) with `ETag`, `Cache-Control`, `nosniff` | 404 (other org, no image), 503 | Admin |
| PATCH | same | `application/json` `{ "opacity": n }`, exactly that key, integer 0–100, multiple of 10 | 200 `{ width, height, opacity, version }`, `no-store` | 400 `invalid_request` (bad JSON/content type, extra or missing key, non-integer, out of range, not step 10), 404, 503 | Admin |
| DELETE | same | — | 204, `no-store` | 404 (other org, no image), 503 | Admin |
| GET | `/api/rooms/[id]/layout` (existing) | — | adds `planImage: { width, height, opacity, version } \| null` only when `ctx.tier === "admin"`; key absent otherwise | unchanged | unchanged (`user`) |

No `Vary: Authorization` (the response is `private, no-cache`; also `routes-guarded.test.ts` l. 67 forbids the word
"authorization" in route files).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `static-image.test.ts` › accepts PNG and JPEG under given limits; maxBytes boundary (= ok, +1 `image_too_large`); maxPx 2048 ok / 2049 `image_too_large` on each side; APNG, GIF/WebP bytes, JPEG declared as PNG and PNG declared as JPEG, truncated header → `image_invalid`; strip removes EXIF/tEXt and keeps dimensions | Shared validator (AC 1, 2) |
| `plan-image.test.ts` › `PLAN_IMAGE_LIMITS` is 2,097,152 / 2,048; the migration file's size and dims checks contain exactly these literals (reads the SQL file: drift guard); `parsePlanOpacity` accepts 0, 40, 100; refuses 45, -10, 110, "40", 40.5, null, true, `{}`, `{opacity:40, x:1}`, arrays | Limits shared with SQL; PATCH validation (AC 3) |
| `chat-image.test.ts` (unchanged) | Chat behaviour unchanged after the refactor |
| `route.test.ts` (plan-image) › manager and user get 403 on all four verbs, request body not consumed, server fns not called | R7 (AC 4) |
| `route.test.ts` › bad uuid 404; wrong content type 422 `image_invalid`; empty body 422 `image_invalid`; `content-length` over cap and an over-cap chunked stream 422 `image_too_large`; 2049 px 422 `image_too_large`; corrupt header / APNG / mismatched type 422 `image_invalid`; `setPlanImage` never called on any of these | AC 2 |
| `route.test.ts` › PUT 200 body and `no-store`; `setPlanImage` gets the stripped bytes as a Buffer, `ctx.scope`, `ctx.sub`; 404 passthrough; pool null 503 | AC 1 |
| `route.test.ts` › GET 200 headers (ETag, `private, no-cache`, nosniff, CSP sandbox, Content-Length, Content-Type); 304 passthrough with ETag and no body | AC 3 |
| `route.test.ts` › PATCH 400 table (via `parsePlanOpacity` and non-JSON), 200 body; DELETE 204; 404 passthrough for GET/PATCH/DELETE | AC 3 |
| `plan-image.db.test.ts` › first PUT: version 1, opacity 40, `uploaded_by` = sub, `sha256` = sha256 of stored bytes, `size_bytes` = length | AC 1 |
| `plan-image.db.test.ts` › replace: version 2, opacity kept (after a PATCH to 70), new sha/size/mime, still one row, two `room.plan_image_set` rows | AC 1 |
| `plan-image.db.test.ts` › two concurrent PUTs on a room without an image: both succeed, final version 2, one row, no 23505 | Upsert race |
| `plan-image.db.test.ts` › audit meta is exactly `{width,height,size}` (no bytes, no sha), entity `room`, entityId = room id, actor = sub; PATCH writes no audit row | Audit (AC 1, 3) |
| `plan-image.db.test.ts` › read: matching `If-None-Match` → `not_modified` (and the recorded statements include no `select bytes`); stale tag → bytes + mime | AC 3 |
| `plan-image.db.test.ts` › PATCH sets opacity, version unchanged; DELETE removes the row and audits `room.plan_image_remove` with `{width,height,size}` | AC 3 |
| `plan-image.db.test.ts` › org B scope on org A's room: 404 on set/read/opacity/remove, org A row and audit count unchanged; no image → 404 on read/opacity/remove; unknown room → 404 on set with no audit row | R6 (AC 2, 4) |
| `plan-image.db.test.ts` › disabled room: set works (no `room_disabled` refusal) | Spec l. 892 |
| `plan-image.db.test.ts` › `deleteRoom` (forced and empty) removes the image row in its transaction; another room's image stays | Cascade (AC 5) |
| `plan-image.db.test.ts` › `getRoomLayout(..., "admin")`: `planImage === null` without an image, `{width,height,opacity,version}` with one (exact keys); `"manager"` and `"user"`: `"planImage" in value === false` | AC 5 |
| `layout.db.test.ts` › "runs begin, set transaction …" count 7 → 8 for admin; 7 for user | Existing test adjusted |
| `scripts/schema-check.mjs` § 43 › columns and types; constraint names exact; index names exact (`room_plan_image_pkey` only); FK `confdeltype = 'c'` to `rooms`; `bytes` storage `e`; defaults opacity 40 / version 1; direct-SQL refusals 23514: mime `image/gif`, width 0 / 2049, height 0 / 2049, size 0 / 2097153 / `size_bytes <> octet_length`, 31-byte sha, opacity 45 / 110 / -10, version 0; 23505 second row same room; 23503 org A with org B room id; room delete cascades the row | Migration (AC 5, R2, R6) |

## Approach
1. **Validator** (lib): move the body of `validateChatImage` into `static-image.ts` as `validateStaticImage(bytes, declared,
   limits)` (order unchanged: size cap → parse as declared type → sides → `stripPhotoMetadata` → re-parse with same
   dimensions). `chat-image.ts` delegates. Add `plan-image.ts` with the limits, `PLAN_IMAGE_TYPES` and `parsePlanOpacity`.
   **2 MB = 2,097,152 bytes**, one exported constant used by the route's `readBytes` cap, the validator, and (as a literal
   guarded by a unit test) the SQL check.
2. **Migration** as above.
3. **Server** `src/server/layout/plan-image.ts`, every statement through `orgQuery` (org from `ctx.scope` only, R6),
   `withTx` + a local `Abort` as in `resize.ts`:
   - `setPlanImage(pool, scope, sub, roomId, { mime, width, height, bytes })`: tx → `select 1 from rooms where org_id = $1
     and id = $2 for share` (none → 404; same lock order as chat; a concurrent `deleteRoom` holds `for update`, so the FK can
     never fire mid-insert, no 23503 backstop needed) → one upsert `insert … select o.org_id, $2, $3, $4, $5,
     octet_length($6), sha256($6), $6, $7::uuid, now() from (select $1::uuid as org_id) o where o.org_id = $1::uuid on
     conflict (org_id, room_id) do update set mime, width, height, size_bytes, sha256, bytes, uploaded_by, uploaded_at,
     version = room_plan_image.version + 1 returning width, height, opacity, version, size_bytes` (opacity not in the
     update set, so **replace keeps opacity**) → `writeAudit(room.plan_image_set, entity "room", entityId roomId, meta
     {width, height, size})`.
   - `readPlanImage(db, scope, roomId, ifNoneMatch)`: metadata query `select mime, encode(sha256,'hex')` → 404 if none →
     `etagMatches` (from `@/server/drive/image-flow`) → `not_modified`; else `select bytes`. Same two-step as
     `readChatImage` (chat/images.ts l. 208–240). Never `select *`.
   - `setPlanOpacity(db, scope, roomId, opacity)`: `update … set opacity = $3::smallint … returning width, height,
     opacity, version`; no row → 404. **No version bump** (version tracks the bytes: the browser blob cache and the
     SIM-119.6d `plan_image_changed` check), no audit, no realtime notify. Comment says so.
   - `removePlanImage(pool, scope, sub, roomId)`: tx → `delete … returning width, height, size_bytes`; no row → 404 →
     `writeAudit(room.plan_image_remove, meta {width, height, size})`.
   - `readPlanImageMeta(c, scope, roomId)`: `select width, height, opacity, version` (never `bytes`), `null` when absent.
4. **Editor read**: in `readLayoutRows`, `if (tier === "admin")` add `planImage: await readPlanImageMeta(...)` to the
   returned object (same repeatable-read snapshot). Tier comes from the verified token (`ctx.tier`), so non-Admins never
   get the key. `save.ts`/`resize.ts`/`layout-ai/context.ts` already pass `"admin"` and get the field too (consistent for
   the editor after save; harmless elsewhere).
5. **Route** `src/app/api/rooms/[id]/plan-image/route.ts`: PUT order uuid → `readBytes(req, PLAN_IMAGE_LIMITS.maxBytes,
   PLAN_IMAGE_TYPES)` → `validateStaticImage(…, PLAN_IMAGE_LIMITS)` → `getPool()` → `setPlanImage` (Buffer view of the
   stripped bytes, as the chat route l. 44). PATCH: uuid → `getPool()` → `readJson(req, 256)` (fail → 400) →
   `parsePlanOpacity` (fail → 400) → `setPlanOpacity`. GET/DELETE as in the contract. Headers per the contract
   (`IMAGE_HEADERS` as `me/photo/route.ts` l. 12–15).
6. **Schema check** § 43 and the section-1 line; spec ROO-01 one-clause edit.
7. Run all checks plus `pnpm schema:check`, `pnpm migrate:smoke`, `pnpm test:db` on the local DB.

Rules: R1 — route imports `@/server/**` and `@/lib/**` only; lib stays pure; `pnpm check:layers`. R2 — new table only.
R3 — no env. R6 — `org_id` leads PK and FK; every query `org_id = $1` via `orgQuery`; cross-org tests. R7 — all
401/403 from `withAuth`; every validation precedes the transaction; inside the transaction the only refusal (404) comes
before the first write; PATCH/DELETE refuse by zero rows with nothing written. R5 — tests above.

## Specialist input used
- database-optimizer: adopted table shape, inline checks without NOT VALID, `storage external`, PK-only indexing,
  `uploaded_by` = sub without FK, room `for share` lock, single upsert with `version + 1`, sha/size computed in SQL,
  metadata-first read with 304 before bytes, PATCH without version bump, audit meta, DB test list, schema-check update.
  Settled its open points: 2,097,152 bytes; replace keeps opacity; PATCH keeps version; sub with no FK. Its open point 5
  (§4 row unread) is closed: the §4 row (l. 150) matches the table above.
- api-platform-engineer: adopted one route file with four `tier: "admin"` handlers, `static-image.ts` refactor with chat
  as a thin wrapper, `plan-image.ts` lib constants, 422 `image_invalid` (not 415) for another type, PUT 200 for create and
  replace, DELETE 204 / 404 when absent, `planImage` optional on `LayoutResponse` and omitted for non-Admins, R7 ordering,
  route test list. Changed: `uploaded_by` NOT NULL (sub always present) instead of nullable. Rejected: `Vary:
  Authorization` (fails `routes-guarded.test.ts`, unneeded with `private, no-cache`); optional `replaced` audit flag (spec
  fixes the meta to width, height, size); 23503 → 404 backstop (unreachable under the `for share` lock). ETag = sha only (spec).

## Assumptions
- **Version after remove + re-upload restarts at 1** (the row is deleted, as the spec says). A browser that cached
  version 1 of the earlier image and never saw the remove could keep it, and a SIM-119.6d run that started on the earlier
  version 1 could pass a version-only check. Not solved here (no scope beyond the spec); recorded as a follow-up for
  SIM-119.6b (drop the cache entry when `planImage` is null, or key it by version plus a reload on GET) and SIM-119.6d
  (compare the sha256 it records as well as the version).
- Identical bytes re-uploaded still bump the version and write an audit row (spec: PUT "replaces").
- An Admin's `planImage` also appears in the layout response used by the check-in view for Admins (same route). It is
  metadata only; the spec's "never on the check-in map" is a UI rule for SIM-119.6b.
- No audit-page labels for the two new actions (unknown codes show as is, like `room.layout_save`).
- **Parallel batch tickets.** SIM-205 may add a migration (e.g. `ai_call_log`) and edits `src/lib/api/error.ts` /
  `src/ui/copy/api.ts`; this plan does not touch those two files. The migrator refuses a file "older than the newest
  applied one" (`db/migrator.js` l. 75) and duplicate versions (l. 49): if SIM-205 merges first with a later timestamp,
  rename this file to a newer timestamp before merge (no DB has applied it yet). Both tickets may add a section to
  `scripts/schema-check.mjs` (section 1 list and a new numbered section after § 42): expect a rebase there; renumber to
  § 44 if SIM-205 takes § 43. SIM-119.6c (`src/server/ai/**`) has no overlap. No other ticket is IN_PROGRESS, REVIEW or DONE.
- `pnpm schema:check` and `pnpm migrate:smoke` need the local compose DB; the implementer records their output in impl-log.

## Blocking questions
None.

## Split proposal
None (estimate ~400 non-test lines including the schema-check section; one implement/review cycle).
