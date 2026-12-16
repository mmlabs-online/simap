Status: READY

# Plan — SIM-119.7b: Create a room from a floor plan in one transaction (server)

## Scope summary
`docs/spec-v1.md` LAY-08 Phase 3 (D203). The lines this ticket implements:

- **Create endpoint** (lines 1016–1028, OQ-242, OQ-246): "`POST /api/rooms/from-plan` [...] The body holds the reserved
  room id, the run id, code, name, description, floor, `w`, `h` and the image bytes. In one transaction (SYS-02) the
  server:
  - checks that the run is an `ok` size run of this org and this actor (Identity `sub`) for that room id, created in
    the last 60 minutes, and that no room has that id yet. If the run is missing, refused, too old or for someone
    else, it answers 422 `ai_run_invalid`;
  - re-checks and strips the image and requires its sha256 to equal the run's. Otherwise it answers 409
    `plan_image_changed`, and the dialog goes back to step 1;
  - validates the fields with `validateRoomCreate` (400 `invalid_request`, as `POST /api/rooms`). A duplicate code answers
    409 `room_code_taken`, checked inside the transaction as ROO-01 does;
  - inserts the room with the reserved id, its fields and `grid_w` / `grid_h`, then stores the plan image (phase 2
    `room_plan_image` row, version 1, default opacity 40 %), reusing the ROO-01 create and phase 2 store code.
  If any step fails, nothing is written. A repeat of the same request after success (double click, re-send) returns
  200 with the created room and writes nothing more. Rate limits: none beyond D201 (OQ-245)."
- **No temporary upload** (line 993, OQ-240): "The server applies the phase 2 checks and metadata strip each time (≤ 2 MB,
  1–2,048 px per side, header parses; 422 `image_too_large` / `image_invalid`), with the same parsers in `src/lib/validate/`."
- **Suggestions are only prefill** (line 1011): "The size is clamped to the grid limits (1–64 per side) and to the AI
  minimum grid (3 × 4). The Admin can edit within those limits."
- **Run records and audit** (lines 1052–1057, OQ-249): "The create writes `room.create`, whose meta adds `source:
  "floor_plan"`, `runId`, the grid `w × h` and `kept: { code, name, size }` (true when the Admin kept the suggestion).
  It also writes the phase 2 `room.plan_image_set` row (width, height, size; no bytes). There is no separate
  grid-change row [...] The audit-log screen labels such `room.create` rows "New room from floor plan"."
- **Generate** (line 1029–1031, OQ-247): "The dialog calls the existing `POST /api/rooms/[id]/layout/ai/generate` with
  that run id and the image version (SIM-119.6d)".
- **Failure and cancel** (lines 1037–1040): "A failed create (validation, taken code, changed image, server error) writes
  nothing. [...] Once the room exists, it is kept whatever happens next".
- **Who** (line 991): "the endpoints give them 403 from the auth wrapper before any side effect (R7)."
- **Constraints** (line 1065): "no migration and no new env variable or outbound host. [...] All writes are org-scoped (R6)."
- ROO-01 phase 3 bullet (line 262): "the Admin confirms the same ROO-01 fields, validated by the same validators, before
  anything is created." SYS-03 (lines 1247–1249): "`room.create` meta gains `source: "floor_plan"`, `runId`, the grid
  size and the `kept` flags, and the screen labels the row "New room from floor plan"."
- OQ-246 (line 4100): "within 60 minutes, by the same Admin, once (a repeat after success returns the created room).
  Otherwise 422 `ai_run_invalid`".
- `work/decisions.md` D203: "`POST /api/rooms/from-plan` creates the room, grid size and plan image v1 in one transaction
  (run usable 60 min, same Admin, once; repeat returns the room) [...] Room kept on later failure or cancel. No new audit
  actions (`room.create` meta `source: "floor_plan"`), no migration, no env, no host."

**Spec vs ticket conflict (flagged, spec wins per CLAUDE.md).** The ticket lists the sha256 match next to the
`ai_run_invalid` causes and the consult maps a sha mismatch to 422. The spec (line 1021–1022) says 409
`plan_image_changed`. This plan follows the spec. See Blocking questions Q1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A valid confirm creates the room, size and image v1 atomically and returns the room; a failure leaves nothing behind. | `from-plan.db.test.ts › ok: 201; room row id = reserved id, code/name/floor/description as sent, grid_w/grid_h = w/h, layout_version 1; room_plan_image version 1, opacity 40, sha256 = run.image_sha256, width/height of the stripped image; response body`; `from-plan.db.test.ts › forced failure on the room_plan_image insert -> throws, zero rooms / images / audit rows for the reserved id`; same for a forced failure on the `room.plan_image_set` audit insert. |
| 2 | Expired, reused, foreign or mismatched runs answer 422 `ai_run_invalid` before any write; a sha256 mismatch is refused. | `from-plan.db.test.ts › 422 ai_run_invalid with zero new rows for: run 61 min old, other actor, other org, wrong roomId, step layout, outcome prompt_invalid, unknown run id, existing-room size run (no newRoom audit row), run used and room deleted`; `from-plan.db.test.ts › sha256 mismatch -> 409 plan_image_changed, zero new rows`; `from-plan.db.test.ts › run at 59 min passes` (boundary). |
| 3 | A taken code answers 409 `room_code_taken`; a repeat after success returns the same room without new writes. | `from-plan.db.test.ts › code taken in the org -> 409 room_code_taken, no room with the reserved id, no image, no audit; then the same run with another code -> 201`; `from-plan.db.test.ts › code taken only in org B -> 201`; `from-plan.db.test.ts › repeat -> 200, same room id, row counts (rooms, room_plan_image, audit_log) unchanged`; `from-plan.db.test.ts › repeat after 61 min -> 200`; `from-plan.db.test.ts › two concurrent confirms -> one 201 and one 200, one room, one image, two audit rows`. |
| 4 | Audit rows carry the meta above; the audit-log screen shows "New room from floor plan". | `from-plan.db.test.ts › room.create meta = { code, source: "floor_plan", runId, w, h, kept: { code, name, size } } exactly; room.plan_image_set meta = { width, height, size }; both entity room / reserved id, actor = sub`; `from-plan.db.test.ts › kept all true when the suggestion is unchanged; all false when code, name and size are edited`; `from-plan.test.ts (lib) › keptFlags`; `audit-state.test.ts › actionLabel room.create with meta.source floor_plan`; `AuditView.test.tsx › a room.create row with source floor_plan shows "New room from floor plan"`. |
| 5 | The generate route accepts the run id for the new room (step 2 continues without a second size call). | `from-plan.db.test.ts › after create, generateRoomLayout(roomId, { runId, tried: [], imageVersion: 1 }) with a fake layoutAi -> ok; suggestSize never called; the layout run records the size run's image`. No change to `generate.ts`. |
| 6 | All checks pass. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db` (locally `pnpm test:db src/server/rooms/from-plan.db.test.ts`). |

## Ming verification after merge
- With a real vision model, run plan-suggest (SIM-119.7) then `POST /api/rooms/from-plan` with the same image (the
  dialog is SIM-119.7c): the room appears on `/rooms` with its plan image and grid size, the audit-log screen shows
  "New room from floor plan" with the `kept` flags, and generate with the run id and `imageVersion: 1` produces a draft.
- **Reverse proxy body limit.** The create body is the base64 image (about 2.8 MB at worst) plus a few KB of fields.
  Confirm the production proxy accepts at least 3 MB (same check as SIM-119.7).

## Files to create / modify
Line numbers refer to `main` at plan time. Start only after SIM-119.6d and SIM-119.7 have merged (see Assumptions).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/app/api/rooms/from-plan/route.ts` | New. `POST = withAuth(..., { tier: "admin" })`: `readJsonBody` → `parseRoomFromPlanBody` → `validateStaticImage` → sha256 → `getPool` → `createRoomFromPlan` → map. | the endpoint | no |
| `src/app/api/rooms/from-plan/route.test.ts` | New. Route unit tests (mock pattern of `src/app/api/rooms/route.test.ts` and SIM-119.7's `plan-suggest-route.test.ts`). | route tests | no (low) |
| `src/server/rooms/from-plan.ts` | New. `createRoomFromPlan(pool, scope, sub, value, image)`: one transaction (advisory lock → used check → run check → sha check → `insertRoomTx` → `putPlanImageTx`) plus the PK-conflict re-read. | ticket core | no |
| `src/server/rooms/from-plan.db.test.ts` | New. DB tests (fixtures from `@/test/db/fixtures`, setup as `plan-image.db.test.ts` lines 1–45). | DB test plan | no (low) |
| `src/server/rooms/rooms.ts` | Extract `insertRoomTx(c, scope, actorSub, v, extra?)` from `createRoom` (lines 100–126): insert (optional explicit id, optional grid + `layout_version` 1) and the `room.create` audit with `{ code, ...extra.meta }`. `createRoom` becomes a wrapper; its behaviour and meta are unchanged. | atomic create reuses ROO-01 code (spec line 1026) | no |
| `src/server/rooms/rooms.db.test.ts` | One case: `createRoom` still writes grid null, `layout_version` 0, meta `{ code }` exactly (guard on the refactor). | regression | no (low) |
| `src/server/rooms/pg-error.ts` | Add `roomIdTaken(err): boolean` (23505 on `rooms_pkey` or `rooms_org_id_key`). `roomConflict` unchanged. | concurrent twin mapping | no |
| `src/server/rooms/pg-error.test.ts` | Cases for `roomIdTaken`. | unit tests | no (low) |
| `src/server/layout/plan-image.ts` | Extract `putPlanImageTx(c, scope, sub, roomId, img): Promise<PlanImageMeta \| null>` from `setPlanImage` (lines 41–73: room `for share` lock, upsert, `room.plan_image_set` audit). `null` = no room. `setPlanImage` calls it inside its own `withTx` and keeps its 404. | atomic image store reuses phase 2 code | no |
| `src/lib/validate/room-from-plan.ts` | New. `ROOM_FROM_PLAN_BODY_MAX`, `parseRoomFromPlanBody(body)`. Reuses `validateRoomCreate`, `isCanonicalUuid`, SIM-119.7's `parseImageField`, `AI_MIN_GRID`, `LAYOUT_LIMITS.grid`. | request boundary | no |
| `src/lib/validate/room-from-plan.test.ts` | New. Validator cases below. | pure logic first | no (low) |
| `src/lib/rooms/from-plan.ts` | New. Types `RoomFromPlanRequest`, `RoomFromPlanResponse`, `RoomSuggestion`; pure `keptFlags(suggest: unknown, final: { code; name; w; h })`. | contract for 7c; kept logic | no |
| `src/lib/rooms/from-plan.test.ts` | New. `keptFlags` cases. | pure logic first | no (low) |
| `src/lib/api/error.ts` | Add `"ai_run_invalid"` to `API_ERROR_CODES` (after `ai_image_unsupported`, line 171). `room_code_taken` (line 10) and `plan_image_changed` (from SIM-119.6d) already exist. | new error code | no |
| `src/ui/copy/api.ts` | `ai_run_invalid: "This analysis has expired or was already used. Analyse the floor plan again."` (map is `satisfies Record<ApiErrorCode, string>`, line 187). | type requires it; D36 | no |
| `src/ui/copy/audit.ts` | `actionLabel(action, meta?)`: `room.create` with `meta.source === "floor_plan"` → new string `roomCreateFromPlan: "New room from floor plan"`; everything else unchanged. | audit label | no |
| `src/ui/audit/AuditView.tsx` | Line 160: `actionLabel(it.action, it.meta)`. | audit label | no |
| `src/ui/audit/audit-state.test.ts` | Extend the `actionLabel` test (line 46). | unit tests | no (low) |
| `src/ui/audit/AuditView.test.tsx` | One render case. | unit tests | no (low) |

No migration, no env variable, no new outbound host, no change to `generate.ts`, `runs.ts` or `size.ts`. No High path is
touched. Expect about 330 lines of production code and a similar amount of tests. Suggested PR tier: Medium (the
ticket's plan-approval gate still applies).

## Data model / migration
None (D203). The ticket uses existing columns only:
- `rooms`: explicit `id` (PK, `20261120150000_init.sql` line 61), `grid_w` / `grid_h` (`rooms_grid_pair_check`: both set),
  `layout_version` (default 0; set to 1 here, see Approach step 4).
- `room_plan_image`: insert as phase 2 (version default 1, opacity default 40).
- `ai_layout_runs` after SIM-119.6d: `image_sha256 bytea`.
- `audit_log`: the suggest row from SIM-119.7 (`entity 'ai_layout_run'`, `entity_id = run id`, `meta.newRoom`,
  `meta.roomId`, `meta.suggest`) and the new `room.create` row (`entity 'room'`, `entity_id = reserved id`,
  `meta.runId`). Both lookups use `audit_log_org_entity_idx (org_id, entity, entity_id, created_at desc)` (init line 220).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/from-plan` | `Content-Type: application/json`. Body keys: `runId` (canonical UUID), `roomId` (canonical UUID), `code`, `name`, `floor?`, `description?` (ROO-01 rules via `validateRoomCreate`), `w` (integer 3–64), `h` (integer 4–64), `image: { type: "image/png" \| "image/jpeg", data: "<standard base64>" }` (SIM-119.7 format). No other key. Body cap `ROOM_FROM_PLAN_BODY_MAX` = `PLAN_SUGGEST_IMAGE_B64_MAX` + 8,192. | **201** (created) or **200** (repeat), `Cache-Control: no-store`: `{ room: RoomDto, grid: { w, h }, planImage: { width, height, opacity, version } \| null }`. On create `planImage.version` is 1. On a repeat the current values are returned (`planImage` null if it was removed since). | **400** `invalid_request`: not JSON, wrong content type, unknown or missing key, bad `runId` / `roomId`, a field `validateRoomCreate` refuses, `w` / `h` out of range, `image` not an object with exactly `type` + `data` strings. **422** `image_too_large`: body over the cap (declared or streamed), base64 too long, decoded over 2 MB or a side over 2,048 px. **422** `image_invalid`: other type, malformed base64, parse or strip fails. **503** `unavailable`. **422** `ai_run_invalid`: run missing, other org, other actor, older than 60 min (DB clock), not `size`, not `ok`, `room_id` ≠ `roomId`, not a new-room suggest run, or already used and the room is gone (or used by another actor). **409** `plan_image_changed`: run has no image sha or it differs from sha256(stripped bytes). **409** `room_code_taken`: `rooms_org_code_key` violation in the transaction. 401/403 only from `withAuth`. | Admin (`tier: "admin"`, D86 grant included) |

Order inside the handler (each step returns before the next; nothing touches the DB before step 5):
1. `withAuth` (401/403, R7).
2. `readJsonBody(req, ROOM_FROM_PLAN_BODY_MAX)` (SIM-119.7): `too_large` → 422 `image_too_large`; `type` / `invalid` → 400.
3. `parseRoomFromPlanBody`: every 400 check first, then `parseImageField` (422).
4. `validateStaticImage(bytes, type, PLAN_IMAGE_LIMITS)` → 422 `v.code`. `sha256 = createHash("sha256").update(stripped).digest()`.
5. `getPool()` → 503.
6. `createRoomFromPlan` (transaction below).

No AI-setting check: room creation is not an AI call (spec line 1046, "Room creation is not an AI call and has no
limit"). No rate limit (OQ-245).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `room-from-plan.test.ts › ok body -> runId, roomId, room value (code uppercased, name NFC), floor/description null when absent, w, h, type, bytes` | parser |
| `room-from-plan.test.ts › not an object / unknown key / missing runId, roomId, code, name, w, h or image -> 400` | 400 shape |
| `room-from-plan.test.ts › runId "x" / upper-case non-canonical UUID -> 400; roomId same` | ids |
| `room-from-plan.test.ts › code "phòng 1" / 33 chars, name "" / 121 chars, floor 41 chars, description 501 chars -> 400 (validateRoomCreate decides)` | ROO-01 reuse |
| `room-from-plan.test.ts › w 2, h 3, w 65, h 65, 4.5, "10", null -> 400; w 3 h 4 and 64 x 64 ok` | AI min + D116 limits |
| `room-from-plan.test.ts › image missing type or data / extra key / data not string -> 400; type image/gif -> 422 image_invalid; base64url data -> 422 image_invalid; data over the cap -> 422 image_too_large` | image field |
| `room-from-plan.test.ts › a 400 field error wins over a bad image in the same body` | order |
| `from-plan.test.ts (lib) › keptFlags: identical -> all true; code differs / name differs / w or h differs -> that flag false; suggest code "" -> code false; suggest missing, null, array or wrong types -> all false; NFC/NFD name compare as stored (both cleaned) -> true` | kept logic |
| `pg-error.test.ts › roomIdTaken: 23505 rooms_pkey / rooms_org_id_key -> true; rooms_org_code_key -> false; 23503 -> false; null -> false` | PK mapping |
| `route.test.ts › POST goes through withAuth admin; Manager -> 403 and getPool / createRoomFromPlan not called` | R7 |
| `route.test.ts › bad JSON / text/plain / bad field -> 400 invalid_request; nothing called` | 400s |
| `route.test.ts › declared oversize, streamed oversize, gif, bad base64, truncated PNG, 2049 px PNG -> 422; getPool / createRoomFromPlan not called` | image 422s |
| `route.test.ts › createRoomFromPlan gets the stripped bytes (Buffer), mime, width, height and a 32-byte sha256 equal to sha256(stripped)` | strip + hash |
| `route.test.ts › created -> 201 body; repeat -> 200 body; both no-store; 422 ai_run_invalid / 409 plan_image_changed / 409 room_code_taken bodies` | mapping |
| `route.test.ts › no console call on any path (spies)` | R3 |
| `from-plan.db.test.ts › ok: 201 value; room (id, fields, grid, layout_version 1), image v1 (opacity 40, sha = run sha, size = stripped length), two audit rows` | AC1 |
| `from-plan.db.test.ts › room.create meta exact keys and values; room.plan_image_set meta { width, height, size }; no sha or bytes in any meta` | AC4, R3 |
| `from-plan.db.test.ts › kept all true (unchanged suggestion) / all false (code, name, size edited) / suggest code "" -> kept.code false` | AC4 |
| `from-plan.db.test.ts › forced failure: wrap the pool so the "insert into room_plan_image" statement throws -> rejects; no room with the reserved id, no image, no audit rows written` | AC1 rollback |
| `from-plan.db.test.ts › forced failure on the room.plan_image_set audit insert (match action param) -> same: nothing written` | AC1 rollback |
| `from-plan.db.test.ts › 422 ai_run_invalid and row counts unchanged for each: created_at 61 min ago; other sub; org B scope; roomId of another fresh UUID; step layout run; outcome prompt_invalid run; random run id; an existing room's size run with its own room id (no newRoom audit)` | AC2, R6 |
| `from-plan.db.test.ts › created_at 59 min ago -> 201` | window boundary |
| `from-plan.db.test.ts › run without image sha (phase 1 style) -> 409 plan_image_changed; other bytes -> 409; nothing written` | sha binding |
| `from-plan.db.test.ts › code taken in the org -> 409 room_code_taken, nothing written; retry same run with another code -> 201` | AC3 |
| `from-plan.db.test.ts › same code exists only in org B -> 201` | R6 |
| `from-plan.db.test.ts › repeat (same body) -> 200 same room id; counts of rooms, room_plan_image, audit_log unchanged` | AC3 idempotent |
| `from-plan.db.test.ts › repeat after created_at moved to 61 min ago -> 200` | repeat beats expiry |
| `from-plan.db.test.ts › repeat by another Admin sub of the same org -> 422 ai_run_invalid` | Q3 default |
| `from-plan.db.test.ts › after deleteRoom, repeat -> 422 ai_run_invalid; no room re-created` | "used" via audit |
| `from-plan.db.test.ts › two confirms with Promise.all -> statuses {201, 200}, one room, one image, two audit rows` | concurrency |
| `from-plan.db.test.ts › deterministic: another session holds pg_advisory_xact_lock(hashtextextended('simap.room_from_plan:' \|\| org \|\| ':' \|\| runId, 0)); two confirms start and wait; release -> {201, 200}, one room` | serialization |
| `from-plan.db.test.ts › concurrent twin path: a room with the reserved id inserted by SQL plus a room.create audit row with meta.runId between the checks (simulated by inserting both, then calling with a pool whose first used-check returns empty) -> 200 via the PK re-read` | PK mapping |
| `from-plan.db.test.ts › generate: after create, generateRoomLayout(roomId, { runId, tried: [], imageVersion: 1 }) with fake layoutAi -> ok; suggestSize not called; layout run image_sha256 = size run's` | AC5 |
| `rooms.db.test.ts › createRoom unchanged: grid null, layout_version 0, room.create meta { code } exactly` | refactor guard |
| `plan-image.db.test.ts` existing cases stay green (setPlanImage wrapper) | refactor guard |
| `audit-state.test.ts › actionLabel("room.create", { source: "floor_plan" }) -> "New room from floor plan"; ("room.create", null / {}) -> "Created a room"; ("room.update", { source: "floor_plan" }) -> "Updated a room"` | AC4 |
| `AuditView.test.tsx › a room.create row with meta.source "floor_plan" renders "New room from floor plan"` | AC4 |

## Approach
1. **Rebase.** Start after SIM-119.6d and SIM-119.7 have merged into `main`.
2. **Lib.**
   - `src/lib/rooms/from-plan.ts`: types and `keptFlags`. `suggest` is read with own-property checks: `code` kept when
     `typeof s.code === "string" && s.code !== "" && s.code === final.code`; `name` likewise; `size` when `s.w === final.w
     && s.h === final.h` (integers). Both sides are already cleaned (7 stores the cleaned suggestion; the final values come
     from `validateRoomCreate`), so plain `===` is right.
   - `src/lib/validate/room-from-plan.ts`: exact key set `runId, roomId, code, name, w, h, image` plus optional `floor`,
     `description`. Build `{ code, name, floor?, description? }` from own properties and pass it to `validateRoomCreate`.
     `w` in `AI_MIN_GRID.w..LAYOUT_LIMITS.grid`, `h` in `AI_MIN_GRID.h..LAYOUT_LIMITS.grid` (`intIn` as in
     `layout-ai-run.ts` lines 32–33). Image shape check (object, exactly `type` + `data`, both strings) is 400; then
     `parseImageField` (422). Result:
     `{ ok: true; value: { runId; roomId; room: RoomCreateValue; w; h; type: PlanImageMime; bytes: Uint8Array } } | { ok: false; status: 400 } | { ok: false; status: 422; code: "image_invalid" | "image_too_large" }`.
3. **`plan-image.ts`.** Move lines 42–73 into `putPlanImageTx(c, scope, sub, roomId, img)`. It returns `null` when the
   `for share` select finds no room. `setPlanImage` = `withTx(pool, async (c) => (await putPlanImageTx(...)) ?? throw new Abort(notFound))`.
   SQL text, audit and return value are unchanged.
4. **`rooms.ts`.** `insertRoomTx(c, scope, actorSub, v, extra?: { id: string; w: number; h: number; meta: Record<string, unknown> })`:
   ```sql
   insert into rooms (id, org_id, code, name, description, floor, grid_w, grid_h, layout_version)
   select coalesce($6::uuid, gen_random_uuid()), o.org_id, $2::text, $3::text, $4::text, $5::text,
          $7::int, $8::int, case when $7::int is null then 0 else 1 end
   from (select $1::uuid as org_id) o where o.org_id = $1::uuid returning id
   ```
   then `writeAudit(room.create, entity room, entityId id, meta { code: v.code, ...extra?.meta })`. `layout_version` 1
   matches what `saveRoomSize` (`resize.ts` lines 88–95) leaves on a fresh room after the D116 size save, so the new room
   looks exactly like "created, then size saved" without a `room.layout_resize` row (spec: "no separate grid-change
   row"). An empty layout at 3..64 × 4..64 always passes the size-save guard, so no rules check is needed.
   `createRoom` = `inTx(db, async (c) => loadRoom(c, scope, await insertRoomTx(c, scope, actorSub, v)))`.
5. **`pg-error.ts`.** `roomIdTaken(err)`.
6. **`from-plan.ts` (server)**, `import "server-only"`. Signature:
   `createRoomFromPlan(pool: Db, scope, sub, v: { runId; roomId; room: RoomCreateValue; w; h }, img: { mime; width; height; bytes: Buffer; sha256: Buffer })`
   → `{ ok: true; created: boolean; value: RoomFromPlanResponse } | { ok: false; status: 422; code: "ai_run_invalid" } | { ok: false; status: 409; code: "plan_image_changed" | "room_code_taken" }`.
   Inside one `withTx`:
   1. Lock: `select pg_advisory_xact_lock(hashtextextended('simap.room_from_plan:' || o.org_id::text || ':' || $2, 0)) from (select $1::uuid as org_id) o where o.org_id = $1::uuid` with `$2 = runId` (convention of `limits.ts` line 49).
   2. Used check: `select actor_sub from audit_log where org_id = $1 and entity = 'room' and entity_id = $2 and action = 'room.create' and meta->>'runId' = $3 limit 1` (`$2 = roomId`). If a row exists: when `actor_sub = sub` and the room exists in the org, return the repeat value (`loadRoom`, `readPlanImageMeta`, grid from `select grid_w, grid_h`), `created: false`; otherwise abort with 422. Nothing is written.
   3. Run check (one statement, DB clock, no oracle):
      ```sql
      select r.image_sha256, a.meta->'suggest' as suggest
        from ai_layout_runs r
        join audit_log a on a.org_id = r.org_id and a.entity = 'ai_layout_run' and a.entity_id = r.id
                        and a.action = 'ai_layout.generated'
       where r.org_id = $1 and r.id = $2 and r.room_id = $3 and r.actor_sub = $4
         and r.step = 'size' and r.outcome = 'ok' and r.created_at > now() - interval '60 minutes'
         and a.meta->>'newRoom' = 'true' and a.meta->>'roomId' = $3::text
       limit 1
      ```
      No row → 422 `ai_run_invalid`. The join to the suggest audit row is required: without it an existing room's own
      size run (room id = an existing room) would pass and then hit the PK.
   4. `image_sha256` null or `!Buffer.equals(img.sha256)` → 409 `plan_image_changed`.
   5. `insertRoomTx(c, scope, sub, v.room, { id: roomId, w, h, meta: { source: "floor_plan", runId, w, h, kept: keptFlags(suggest, { ...v.room, w, h }) } })`.
   6. `putPlanImageTx(c, scope, sub, roomId, img)`; a `null` here is impossible (room inserted above) and throws.
   7. Return `{ room: loadRoom(c, …), grid: { w, h }, planImage }`, `created: true`.

   Errors: a private `Abort` (as in `rooms.ts` lines 30–34) carries the 422/409 refusals. In the catch: `roomConflict(err)`
   → 409 `room_code_taken`; `roomIdTaken(err)` → after the rollback, re-run step 2 on the pool (no lock needed, read
   only): repeat value with `created: false`, else 422. Anything else rethrows (500 by the framework, nothing committed).
7. **Route.** Order in API contract. Status 201 when `created`, 200 otherwise. Convert stripped bytes with
   `Buffer.from(v.bytes.buffer, v.bytes.byteOffset, v.bytes.byteLength)` (plan-image route line 47). No `console` call.
8. **Error code + audit UI.** `ai_run_invalid` in `error.ts` and `apiCopy`; `actionLabel(action, meta?)` and the
   `AuditView` call.

Rules:
- **R1.** Route → server + lib. `from-plan.ts` → server (`rooms.ts`, `plan-image.ts`, `audit/write`, `db/tx`,
  `http/org-scope`) + lib. Lib files import lib only. UI imports `../copy/audit` only. `pnpm check:layers`.
- **R6.** Every statement goes through `orgQuery` with the token's org; the lock key includes the org; run, audit and
  room lookups filter `org_id = $1`; code uniqueness is per org (`rooms_org_code_key`).
- **R7.** 403 only from `withAuth`. Every refusal (400/409/422) comes before any write: 400/422 before the DB, 422/409
  of the run and sha checks before the inserts, and 409 `room_code_taken` rolls the whole transaction back. A late
  401/403 cannot repeat a write; a client re-send is safe by design (repeat → 200).
- **R3.** No bytes, base64, sha or prompt in logs, audit meta or error bodies.
- **R2.** No schema change. **R4.** Nothing beyond the ticket; generate, suggest and the dialog untouched.
  **R5.** New logic has unit and DB tests.

## Specialist input used
- **consult-api, split `createRoom` / `setPlanImage` into tx-level helpers taking a client**: adopted
  (`insertRoomTx`, `putPlanImageTx`); the wrappers keep their behaviour.
- **consult-api, "used" from the audit `room.create` row with `meta.runId`, not from room existence**: adopted. Repeat
  with the room present → 200; room deleted → 422.
- **consult-api, serialize with `pg_advisory_xact_lock(hashtext(runId))`**: adopted with the project's key convention
  (`hashtextextended('simap.room_from_plan:' || org || ':' || runId, 0)`), so the lock is org-scoped like every other
  advisory lock in `src/server`.
- **consult-api, run lookup outside the tx then re-check**: replaced by one check after the lock inside the tx (the
  consult's own alternative). One query, DB clock.
- **consult-api, PK violation → re-read and 200**: adopted, but the re-read requires the used audit row by the same
  actor; otherwise 422. With the lock the path is near-unreachable; it is kept as a safe fallback.
- **consult-api, code unique violation → 409 `room_code_taken`**: adopted. The code already exists in
  `API_ERROR_CODES` (line 10), `apiCopy` (line 16) and `roomConflict`.
- **consult-api, sha mismatch → 422 `ai_run_invalid`**: rejected for the spec's 409 `plan_image_changed` (line 1021–1022).
  Flagged as Q1.
- **consult-api, `validateFromPlan` wrapper in `src/lib/validate/`, `validateRoomCreate` for the ROO-01 fields, D116
  bounds**: adopted as `parseRoomFromPlanBody`, with the AI minimum 3 × 4 as the lower bound (spec line 1011–1012;
  generate refuses smaller grids anyway, `generate.ts` line 80).
- **consult-api, where the suggestion lives for `kept`**: settled by SIM-119.7 (`meta.suggest` on the suggest audit row).
  Read in the same run-check statement.
- **consult-api, DB test list**: adopted in full, plus the existing-room-size-run case, the 59/61-min boundary, the
  other-actor repeat, and the generate continuation with `imageVersion: 1`.

## Assumptions
- **SIM-119.6d is merged** (`/home/user/wt-SIM-119.6d/work/tickets/SIM-119.6d/plan.md`). Relied on:
  - `ai_layout_runs.image_sha256 bytea` (32 bytes), `image_width`, `image_height`, set on runs that sent an image.
  - Generate takes `{ runId, tried, imageVersion }`, loads the room's image with `loadPlanImageForAi(roomId, version)`
    and binds by sha256 to the size run's image; it reads the run with `readSizeRun` (24 h, same org/room/actor,
    `size`/`ok`). So a run recorded against the reserved id works for generate once the room exists, and
    `plan_image_changed` is in `API_ERROR_CODES` and `apiCopy`.
  - `plan-image.ts` gains `loadPlanImageForAi` (this plan extracts `putPlanImageTx` from `setPlanImage` in the same file).
- **SIM-119.7 is merged** (`/home/user/wt-SIM-119.7/work/tickets/SIM-119.7/plan.md`). Relied on:
  - Transport: base64 JSON `image: { type, data }`; `parseImageField(v)` and `PLAN_SUGGEST_IMAGE_B64_MAX` exported from
    `src/lib/validate/plan-suggest.ts`; `readJsonBody(req, max)` in `src/server/request/read-json.ts` with reasons
    `type` / `too_large` / `invalid`. If `parseImageField` already includes the object-shape check, this plan's 400
    shape check moves into it unchanged in meaning (shape → 400, content → 422).
  - The suggest run row: `step 'size'`, `outcome 'ok'`, `room_id` = reserved id, `actor_sub` = Admin, `image_sha256` =
    sha256 of the **stripped** bytes. `setPlanImage` hashes the same stripped bytes in SQL, and SIM-119.7 adds a
    strip-determinism test, so the create's re-strip hashes to the same value.
  - The suggest audit row: `action 'ai_layout.generated'`, `entity 'ai_layout_run'`, `entity_id` = run id,
    `meta.newRoom = true`, `meta.roomId` = reserved id, `meta.suggest = { code, name, w, h }` (cleaned, fitted). If
    Ming picks SIM-119.7's Q1 alternative (entity `room` / reserved id), the run-check join changes to
    `a.entity = 'room' and a.entity_id = r.room_id and a.meta->>'run' = r.id::text`; nothing else changes.
  - DB tests seed the suggest run with SIM-119.7's `recordRun` input (`roomCode: null`, `image`, `newRoom: { roomId, suggest }`).
- **Repeat semantics.** A repeat returns the room as it is now, whatever code/name the repeat body carries; the fields
  and image are still validated (400/422) before the DB. Only the same actor gets the repeat (Q3).
- **Status codes.** First success 201 (as `POST /api/rooms`), repeat 200 (spec line 1027–1028) (Q2).
- **Lock wait.** No `lock_timeout` is set on the advisory lock: the twin waits for a short transaction (one image
  insert ≤ 2 MB). The import paths use a timeout because their transactions are long; this one is not.
- **Disabled-room and music flags.** The new room is enabled, not a lounge (column defaults), as `createRoom`.
- **Hotspots** (expect rebases in the order 6d → 7 → 6e/7b):
  - `src/server/layout/plan-image.ts`: 6d adds `loadPlanImageForAi`; this ticket extracts `putPlanImageTx`.
  - `src/lib/api/error.ts`, `src/ui/copy/api.ts`: 6d adds `plan_image_changed`; this ticket adds `ai_run_invalid`.
  - `src/ui/audit/AuditView.tsx`, `src/ui/audit/audit-state.test.ts`, `src/ui/audit/AuditView.test.tsx`: 6d adds the
    "with floor plan image" note; this ticket changes the action label call on line 160.
  - `src/server/request/read-json.ts`, `src/lib/validate/plan-suggest.ts`: added by SIM-119.7, only imported here.
  - SIM-119.7c (UI) consumes `src/lib/rooms/from-plan.ts` types and `ai_run_invalid` copy.

## Blocking questions
None blocking. The defaults below are applied and listed for Ming's plan-approval round (Gate: plan-approval).
1. **Q1. Code for a sha256 mismatch.** The spec (line 1021–1022) says 409 `plan_image_changed` ("the dialog goes back to
   step 1"); the ticket's wording and the api consult put it under 422 `ai_run_invalid`. **Default: 409
   `plan_image_changed`** (spec wins). Alternative: 422 `ai_run_invalid` for every cause.
2. **Q2. Status of the first success.** **Default: 201 on create (like `POST /api/rooms`), 200 on a repeat.**
   Alternative: 200 for both.
3. **Q3. Repeat by another Admin of the same org** (same run id and room id, e.g. a shared link). **Default: 422
   `ai_run_invalid`** (OQ-246 "by the same Admin"). Alternative: 200 with the room for any Admin of the org.

## Split proposal
None. About 330 lines of production code, one endpoint, no migration.
