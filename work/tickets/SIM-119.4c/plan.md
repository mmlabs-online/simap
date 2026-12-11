Status: READY

# Plan — SIM-119.4c: AI layout size confirm route (PUT size, D116)

Gate: plan-approval (ticket Gate field). No file in this plan matches a High path in `.claude/loop.config.md`
(`src/server/http/**` is used but not edited; no migration). The contract, transaction order and defaults were already
approved under SIM-119.4 (D191: "D116 with a separate `PUT /api/rooms/[id]/layout/ai/size` route"). This plan only
fills the gaps the 4c consult found. Each gap is listed under `## Open questions` with a default, and none of them blocks.

## Scope summary
Sources quoted:

- Spec LAY-08 (quoted in SIM-119.4 plan l.36-39): "The Admin keeps or edits the size (within grid limits); confirming
  saves it to the room at once (`grid_w`, `grid_h`), audited as a room change. A size smaller than the room's saved
  layout bounds is refused (409 `layout_out_of_bounds`, with the minimum size) (D116)."
- D116: "The room size confirmed in AI step 1 is saved immediately to the room (`grid_w`, `grid_h`), audited as a room
  change; the Admin can still edit it later as today. A size smaller than the room's saved layout bounds is refused
  (409 `layout_out_of_bounds`, with the minimum size)."
- D191: "D116 with a separate `PUT /api/rooms/[id]/layout/ai/size` route" (all SIM-119.4 defaults approved).
- SIM-119.4 plan, API contract row (l.219): "PUT | `/api/rooms/[id]/layout/ai/size` | `{ w: int, h: int, baseVersion:
  int }` (only keys) | 200 `AiSizeSaveResponse` | 400 `invalid_request` (+`field`); 404 `not_found`; 409
  `layout_stale`, `layout_out_of_bounds` (+`min` when a minimum applies); 503 `unavailable` | Admin".
- SIM-119.4 plan, `AiSizeSaveResponse` (l.233): "`{ w: number; h: number; layoutVersion: number; changed: boolean }`".
- SIM-119.4 plan, Approach step 9 (l.365-382): the `saveRoomSize` transaction (lock, version check, resolved layout,
  minimum, bounds, same-size no-op, floor rule plus rules guard, update, `room.layout_resize` audit). Plan step 9 ends:
  "No occupancy, AI-setting or lease check here".
- SIM-119.4 plan, A6: "PUT size is a plain room write. No AI-setting, occupancy or lease check ...; disabled rooms
  are not refused, like `saveRoomLayout`. Unsaved room (grid null): minimum 1×1, `floor_zones` kept".
- SIM-119.4 plan, Q7 (approved): "the size save writes `room.layout_resize` (meta `{code, from, to, version}`, no run
  link)". Q9 (approved): "The minimum counts items only ...; full-room floors stretch and other zones are clipped, as
  the editor's `resizeRoom` does."
- SIM-119.4 impl-log, "Moved to SIM-119.4c" (l.13-14): "`src/server/layout/resize.ts` (`saveRoomSize`) and its DB
  test, the `PUT` handler and its tests, `AiSizeSaveResponse`/`readAiSizeSaveResponse`, `parseAiSizeSaveBody`,
  `resizeFloors` and the `draft.ts` refactor, the `min?` field on `ApiErrorBody`, the `room.layout_resize` audit
  action." / "`src/lib/layout-editor/resize.ts` keeps only `minimumGridSize` ...; `resizeFloors` goes with the PUT."
- Ticket AC: "SIM-119.4 ticket AC3 (confirming saves the size at once, audited as a room change)"; "Tests per the
  SIM-119.4 plan: too small (with the correct `min`), stale version, same size is a no-op, floor zones stretched or
  clipped, audit row, version bump"; "No 401/403 outside `withAuth`."

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (AC1 / D116) Confirming a valid size saves `grid_w`/`grid_h` at once, bumps `layout_version` by exactly 1 and writes exactly one `room.layout_resize` audit row (`entity "room"`, `entity_id` = room id, meta exactly `{code, from, to, version}`). | `src/server/layout/resize.db.test.ts` › "grow: grid saved, version +1, one room.layout_resize audit row with meta {code, from, to, version}"; › "shrink to exactly the minimum is accepted". |
| 2 | (AC2) A size below the item minimum gets 409 `layout_out_of_bounds` with `min:{w,h}`, and nothing is written. `min` equals the `room.minW/minH` the POST returns for the same room. | `resize.db.test.ts` › "below the minimum → 409 with min, grid/version/audit count unchanged"; › "min equals loadAiRoomContext(...).min for the same room" (seats at rotation 90, a chair-only seat and a 2×1 fixture). |
| 3 | (AC2) A stale `baseVersion` gets 409 `layout_stale` with body `{error:{code:"layout_stale"}}` and nothing written. A retry of a PUT that already succeeded is stale too. | `resize.db.test.ts` › "stale baseVersion → layout_stale, nothing written"; › "retry with the pre-save version after a successful PUT → layout_stale". |
| 4 | (AC2) Saving the size the room already has, with the current version, answers 200 `changed:false` with the current version, and writes nothing (no update, no version bump, no audit). | `resize.db.test.ts` › "same size → changed:false, version, updated_at and audit count unchanged". |
| 5 | (AC2) The floor rule matches the editor. A full-room zone stretches (grow and shrink). A partial zone is clipped. A zone fully outside the new grid is dropped. If the floor cap would be exceeded, the answer is 409 `layout_out_of_bounds` without `min`, and nothing is written. | `src/lib/layout-editor/resize.test.ts` › `resizeFloors` cases; `resize.db.test.ts` › "full floor stretched, partial clipped, outside zone dropped in rooms.floor_zones"; › "floor cap exceeded after shrink → 409 without min, nothing written"; existing `draft.test.ts` and `editor.golden.test.ts` stay green (refactor safety). |
| 6 | (A6) An unsaved room (grid null) gets its grid saved with a 1×1 minimum. Its stored `floor_zones` are kept, and the next layout read reports `saved: true` at the new size. | `resize.db.test.ts` › "unsaved room → grid saved, floor_zones unchanged, readLayoutRows saved true at w×h". |
| 7 | (R6) Another org's room and a missing room both answer 404 `not_found`, and nothing is written in either org. | `resize.db.test.ts` › "org B room id with org A scope → 404; org B room unchanged". |
| 8 | Audit and room update are atomic. | `resize.db.test.ts` › "audit insert forced to fail → grid_w, grid_h, layout_version, floor_zones unchanged" (failing-pool pattern of `layout-ai.db.test.ts:192-221`). |
| 9 | (AC3, R7) The PUT is wrapped by `withAuth({tier:"admin"})`. A Manager gets 403 from `withAuth`, and the service is not called. No handler path returns 401/403. | `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` › "POST and PUT carry WITH_AUTH_MARK"; › "a Manager gets 403 forbidden from withAuth and no service runs" (now also PUT); › "every saveRoomSize result maps to its status and body; none is 401/403". |
| 10 | Route boundary: non-uuid id → 404; bad JSON, non-JSON or a body over 1,024 bytes → 400 `invalid_request`; validation failure → 400 `{code:"invalid_request", field}`; no pool → 503; `Cache-Control: no-store` on every PUT answer. | `size-routes.test.ts` › PUT cases listed under Tests. |
| 11 | `parseAiSizeSaveBody` enforces exact keys and bounds. | `src/lib/validate/layout-ai-run.test.ts` › size save cases. |
| 12 | `readAiSizeSaveResponse` accepts the route body and rejects bad shapes (SIM-119.5 contract). | `src/lib/layout-ai/api.test.ts` › size save reader cases. |
| 13 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db` (local DB and CI). |

## Ming verification after merge
- None for this ticket alone; it has no UI. The SIM-119.4 item stays: after SIM-119.5 merges, check on production
  that confirming a size changes the room size in the editor. It is already in the orchestrator's list from SIM-119.4.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/layout-editor/resize.ts` | modify | Add `resizeFloors(floors, from, to)`, the editor floor rule moved from `draft.ts:288-293`. Add `savedLayoutMinimum(read, specs)`, a thin wrapper of `minimumGridSize`. It returns 1×1 when `saved` is false and attaches `seatShapes`, so the POST and the PUT compute `min` identically. | No |
| `src/lib/layout-editor/resize.test.ts` | modify | `resizeFloors` and `savedLayoutMinimum` tests. | No |
| `src/lib/layout-editor/draft.ts` | modify | `resizeRoom` (l.296-308) calls `resizeFloors(draft.floors, draft, {w, h})`. Delete the private `resizeFloor` (l.288-293). Drop the now-unused `FloorZone` import if it is unused. Behaviour unchanged. | No |
| `src/server/layout-ai/context.ts` | modify | l.76-84: replace the inline `min` computation with `savedLayoutMinimum(read, catalogSpecs(items, registrySpecs))`. Same result (single source for AC2's "min equals POST min"). | No |
| `src/lib/layout-ai/api.ts` | modify | `AiSizeSaveResponse` type and `readAiSizeSaveResponse`. | No |
| `src/lib/layout-ai/api.test.ts` | modify | Reader tests. | No |
| `src/lib/validate/layout-ai-run.ts` | modify | `parseAiSizeSaveBody`. | No |
| `src/lib/validate/layout-ai-run.test.ts` | modify | Validator tests. | No |
| `src/lib/api/error.ts` | modify | `ApiErrorBody.error.min?: { w: number; h: number }` with a one-line comment (l.185-187 area). No new code: `layout_out_of_bounds` and `layout_stale` exist (l.26, l.32) and already have copy. | No |
| `src/server/layout/resize.ts` | create | `saveRoomSize(...)`, the D116 transaction in `save.ts` style (`import "server-only"`). | No |
| `src/server/layout/resize.db.test.ts` | create | DB tests for the PUT service. | No |
| `src/app/api/rooms/[id]/layout/ai/size/route.ts` | modify | Add `PUT` (wrapped by `withAuth` with `tier: "admin"`). | No |
| `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` | modify | PUT route tests; extend the WITH_AUTH and Manager-403 tests to PUT. | No |

No `src/ui/copy/api.ts` change: no new error code. No `docs/spec-v1.md` change.

Read-only references for the implementer:
- `src/server/layout/save.ts`: the `Abort` / `refuse` / `inTx` pattern at l.15-47, the room lock and version check at l.63-70, the update and audit at l.234-256.
- `src/server/layout/layout.ts:64-110` and `:257-269`: what `readLayoutRows` returns (`version`, `saved`, `layout`, `seatShapes`, `room.code`).
- `src/server/layout-ai/context.ts:59`: `listMapItems(c, scope, { includeHidden: true })` gives the catalog for the specs.
- `src/lib/validate/layout.ts`: `LAYOUT_LIMITS` at l.25-34, `checkLayoutRulesSpec` at l.229, `floorCellsWithinCap` at l.305.
- `src/lib/sprites/resolve-layout.ts:60-75`: how an unsaved room resolves.
- `src/server/audit/write.ts`: `writeAudit`.
- `src/server/layout-ai/layout-ai.db.test.ts:192-221`: the failing-pool test pattern.
- `src/test/db/fixtures.ts`: `newOrg`, `addRoom`, `addSeat`.

## Data model / migration
None. Uses existing `rooms` columns (`grid_w`, `grid_h`, `floor_zones`, `layout_version`, `updated_at`) and
`audit_log` through `writeAudit`.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/rooms/[id]/layout/ai/size` | `{ w: int, h: int, baseVersion: int }` (exactly these keys) | 200 `AiSizeSaveResponse` `{ w, h, layoutVersion, changed }` | 400 `invalid_request` (+`field`); 404 `not_found`; 409 `layout_stale`; 409 `layout_out_of_bounds` (+`min:{w,h}` only when the item minimum is the cause); 503 `unavailable`; 401/403 only from `withAuth` | Admin (D86 super-admin included) |

```ts
// src/lib/layout-ai/api.ts
export type AiSizeSaveResponse = { w: number; h: number; layoutVersion: number; changed: boolean };
export function readAiSizeSaveResponse(raw: unknown): AiSizeSaveResponse | null; // w,h int>=1, layoutVersion int>=0, changed boolean

// src/lib/validate/layout-ai-run.ts
export function parseAiSizeSaveBody(body: unknown):
  | { ok: true; value: { w: number; h: number; baseVersion: number } }
  | { ok: false; field: string };

// src/server/layout/resize.ts
export type SizeSaveResult =
  | { ok: true; value: AiSizeSaveResponse }
  | { ok: false; status: 404; code: "not_found" }
  | { ok: false; status: 409; code: "layout_stale" }
  | { ok: false; status: 409; code: "layout_out_of_bounds"; min?: { w: number; h: number } };
export function saveRoomSize(pool: TxPool, scope: OrgScope, sub: string, roomId: string,
  value: { w: number; h: number; baseVersion: number }): Promise<SizeSaveResult>;
```

Route order:
1. `isCanonicalUuid(id)`, else 404.
2. `readJson(req, 1024)`, else 400 `invalid_request`.
3. `parseAiSizeSaveBody`, else 400 `{error:{code:"invalid_request", field}}` (built in the route as the POST does).
4. `getPool()`, else 503.
5. `saveRoomSize`.
6. Map the result: 200 `Response.json(value)`; `layout_out_of_bounds` with `min` → `withBody({error:{code, min}}, 409)`; otherwise `apiError(status, code)`.

Every answer carries `Cache-Control: no-store`. `apiError` is used as the POST already uses it; the implementer
confirms that it sets no-store, or passes the header the same way the POST does for its other answers. The High path
`respond.ts` is not edited.

Validation:
- `w` and `h` are integers from 1 to `LAYOUT_LIMITS.grid` (64). `baseVersion` is an integer from 0 to `LAYOUT_LIMITS.maxVersion`.
- A non-object body, an array, a missing key, an extra key or a `__proto__` key gives `field: "body"`.
- A bad value gives the key name as `field` (`"w"`, `"h"` or `"baseVersion"`), checked in that order.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/layout-editor/resize.test.ts` › `resizeFloors`: full-room zone stretches on grow and on shrink; partial zone clipped to the new edge; zone starting outside the new grid dropped; zone touching the edge exactly kept; input array and zones not mutated; result equals what `resizeRoom` produced before the refactor for the same draft | D116 floor rule, Q9 |
| `resize.test.ts` › `savedLayoutMinimum`: `saved:false` → 1×1 whatever the layout; `saved:true` → equals `minimumGridSize` with `seatShapes` applied (chair-only seat shape changes the result) | AC2 single source |
| `src/lib/layout-editor/draft.test.ts`, `editor.golden.test.ts` (existing, unchanged) | refactor safety |
| `src/lib/validate/layout-ai-run.test.ts` › `parseAiSizeSaveBody`: valid `{w:10,h:12,baseVersion:0}`; `w`/`h` 0, 65, 1.5, `"10"`, null, NaN → that field; `baseVersion` −1, 2^31, 1.5 → `baseVersion`; extra key, missing key, array, null, string, `{"__proto__":…}` via `JSON.parse` → `body`; bounds 1 and 64 accepted | validation |
| `src/lib/layout-ai/api.test.ts` › `readAiSizeSaveResponse`: accepts `{w,h,layoutVersion,changed}`; rejects missing `changed`, `changed:"true"`, `w:0`, `layoutVersion:-1`, non-integer, array, null | DTO |
| `src/server/layout/resize.db.test.ts` › grow (saved room): 200 `changed:true`, `grid_w/h` saved, `layout_version` +1, response `layoutVersion` = DB value, one `room.layout_resize` audit row, meta exactly `{code, from:"WxH", to:"WxH", version}` | AC1 |
| `resize.db.test.ts` › shrink to exactly the minimum accepted; one below in w (and separately in h) → 409 `{code:"layout_out_of_bounds", min}`; grid, version, `updated_at`, audit count unchanged | AC2 |
| `resize.db.test.ts` › `min` equals `loadAiRoomContext(pool, scope, sub, roomId).min` for a room with a rotated seat, a chair-only seat and a 2×1 fixture | AC2 (consult rec. 5) |
| `resize.db.test.ts` › stale `baseVersion` → 409 `layout_stale`, nothing written; retry of a successful PUT with its old version → `layout_stale` | AC3 (Q3) |
| `resize.db.test.ts` › same size with the current version → 200 `{changed:false, layoutVersion: current}`; version, `updated_at` and audit count unchanged | AC4 |
| `resize.db.test.ts` › `floor_zones` after grow and shrink: full-room zone stretched, partial clipped, outside zone dropped | AC5 |
| `resize.db.test.ts` › three overlapping full zones at the cap, then shrink → 409 `layout_out_of_bounds` without `min` (body has no `min` key), nothing written | AC5, consult rec. 5 |
| `resize.db.test.ts` › unsaved room (grid null): saved at `w×h`, `floor_zones` unchanged, version +1, audit `from: null`; `readLayoutRows` afterwards reports `saved: true` with `layout.w/h` = new size | AC6, A6 |
| `resize.db.test.ts` › org B's room id under org A's scope → 404, org B room unchanged; random uuid → 404 | AC7, R6 |
| `resize.db.test.ts` › failing pool (throws on `insert into audit_log`) → rejects; grid, version, `floor_zones` unchanged | AC8 |
| `resize.db.test.ts` › a held AI lease on the room does not block the PUT (200) | A6, Q2 |
| `src/app/api/rooms/[id]/layout/ai/size/size-routes.test.ts` › POST and PUT carry `WITH_AUTH_MARK`; Manager → 403 for both, neither service called | AC9, R7 |
| `size-routes.test.ts` › PUT: non-uuid id → 404 and service not called; non-JSON content type / bad JSON / 1,025-byte body → 400 `invalid_request`; `{w:0,…}` → 400 `{code, field:"w"}`; extra key → `field:"body"`; `getPool()` null → 503 | AC10 |
| `size-routes.test.ts` › PUT maps mocked `saveRoomSize` results: ok → 200 body as is; `not_found` → 404; `layout_stale` → 409 `{error:{code}}`; `layout_out_of_bounds` with `min` → 409 `{error:{code, min}}`; without `min` → 409 with no `min` key; no status is 401/403; every answer has `Cache-Control: no-store` | AC9, AC10 |

## Approach
1. **Lib first (rule 6).**
   - In `src/lib/layout-editor/resize.ts`, add the following.
     - `export function resizeFloors(floors: readonly FloorZone[], from: {w,h}, to: {w,h}): FloorZone[]`: the body of `draft.ts:288-293`. A zone `x=0,y=0,w=from.w,h=from.h` becomes `{...z, w: to.w, h: to.h}`. Other zones are clipped, and empty zones are dropped. It never mutates its input.
     - `export function savedLayoutMinimum(read: { saved: boolean; layout: RoomLayout; seatShapes: Record<string, SeatShapeRef> }, specs: ItemSpecLookup)`: the exact logic of `context.ts:76-84`. The `seatShapes` values are `SeatShapeRef`, which `context.ts` already passes as `shape`, so no new conversion is needed.
   - In `draft.ts`, `resizeRoom` calls `resizeFloors(draft.floors, { w: draft.w, h: draft.h }, { w, h })`. Delete `resizeFloor`.
   - In `context.ts`, use `savedLayoutMinimum`.
   - Keep this refactor in the same commit as the server code, so `editor.golden.test.ts` guards it (consult risk 3).
2. **DTO, validator and error body.** `api.ts`, `layout-ai-run.ts` and `error.ts` as in the API contract. Reuse `isObj`/`hasExactKeys` in the validator, and add an `int(v, min, max)` helper.
3. **Service** (`src/server/layout/resize.ts`, `import "server-only"`): one `withTx`, with a local `Abort` class / `refuse` / `inTx` copied from `save.ts:26-47` and typed to `SizeSaveResult`. Every query goes through `orgQuery` with `org_id = $1`.
   1. `select layout_version, code, grid_w, grid_h from rooms where org_id = $1 and id = $2 for update`. No row → 404.
   2. `layout_version !== baseVersion` → 409 `layout_stale` (stale wins over same size, Q3).
   3. `readLayoutRows(c, scope, sub, roomId, "admin")` under the room lock (null → 404). `listMapItems(c, scope, { includeHidden: true })`. `specs = catalogSpecs(items, registrySpecs)`. `min = savedLayoutMinimum(read, specs)`.
   4. `w < min.w || h < min.h` → 409 `layout_out_of_bounds` with `min`.
   5. `w === grid_w && h === grid_h` → return `{ w, h, layoutVersion: layout_version, changed: false }`, with no write.
   6. Saved room (`read.saved`):
      - `floors = resizeFloors(read.layout.floors, {w: read.layout.w, h: read.layout.h}, {w, h})`.
      - Guard: `checkLayoutRulesSpec({ w, h, floors, seats: read.layout.seats.map(s => ({...s, shape: read.seatShapes[s.id]})), fixtures: read.layout.fixtures }, specs)` and `floorCellsWithinCap(floors, w, h)`.
      - Unsaved room: `floors = null` (keep the stored value). Guard `checkLayoutRulesSpec({ w, h, floors: [], seats: [], fixtures: [] }, specs)`, so the new grid reads as saved (`resolve-layout.ts:69-75`).
      - Any guard failure → 409 `layout_out_of_bounds` without `min` (step 4 already covers the item minimum).
   7. `update rooms set grid_w = $3, grid_h = $4, floor_zones = coalesce($5::jsonb, floor_zones), layout_version = layout_version + 1, updated_at = now() where org_id = $1 and id = $2 returning layout_version`. Both grid columns are set together, so `rooms_grid_pair_check` holds.
   8. `writeAudit(c, scope, { actorSub: sub, action: "room.layout_resize", entity: "room", entityId: roomId, meta: { code, from: grid_w === null || grid_h === null ? null : \`${grid_w}x${grid_h}\`, to: \`${w}x${h}\`, version } })`.
   9. Return `{ w, h, layoutVersion: version, changed: true }`. There is no jukebox effect (fixtures are untouched) and no seat or fixture write.
   - No occupancy, AI-setting or lease check (A6, Q2). Audit actions are not enumerated anywhere in `src/` (grep: `room.layout_save` appears only in `save.ts` and tests), so no label or copy file changes.
4. **Route.** Add `export const PUT = withAuth<{ id: string }>(..., { tier: "admin" })` to the existing `route.ts`, in the order given in the API contract, with `const SAVE_BODY_MAX = 1024`.
5. **Tests**, as listed. Then run every check and `pnpm test:db` locally. Record line counts in the impl-log. The estimate is about 180 product lines and about 400 test lines.

Rules:
- **R1**: the route imports server and lib. `resize.ts` (lib) and `layout-ai-run.ts` stay pure. The server file starts with `import "server-only"`. Run `pnpm check:layers`.
- **R6**: `org_id = $1` from the verified scope on every query, so a foreign room is 404.
- **R7**: 401/403 come only from `withAuth`. The handler and service answer 400/404/409/503, and every refusal comes before the write or inside the rolled-back transaction.
- **R3**: no new env, and no secrets or prompt anywhere (the PUT never sees them).
- **R2**: no schema change.
- **R4**: stay inside this file list.
- **R5**: the tests above.

## Specialist input used
consult-api-platform-engineer (SIM-119.4c):
- Adopted:
  - No `runId` on the PUT (rec. 1, Q1).
  - Stale check before same-size, with a retry test and a body without extra fields (rec. 3, Q3).
  - Validation fields and the route order with `readJson(req, 1024)` (rec. 4, gap 3).
  - `min` only for the item-minimum cause, plus a test that it equals the POST's `minW/minH` (rec. 5, gap 5).
  - Foreign room = 404, and no 401/403 in the service (rec. 5).
  - Audit meta `{code, from, to, version}`, the rollback test and no enumerated audit actions (rec. 6, grep done).
  - `Cache-Control: no-store` (rec. 7).
  - Unsaved-room DB test (risk 4).
  - Refactor in the same commit as the server code (risk 3).
- Adopted with a change: the "min equals POST" guarantee is made structural with the shared `savedLayoutMinimum`
  helper (adds `context.ts` to the file list) as well as tested.
- Not in this ticket: lease interaction (rec. 2, gap 1). The guard belongs to SIM-119.4b's recording transaction,
  see assumption A1. This ticket only adds a DB test that the PUT succeeds while a lease is held.

## Assumptions
- **A1 Lease/size race guard lives in SIM-119.4b (cross-ticket).** A PUT during a running generate bumps
  `layout_version`. So SIM-119.4b's recording transaction must lock the room, compare `grid_w`/`grid_h` and
  `layout_version` with the values read at its start, and refuse with 409 `layout_stale` if either changed. Its DB test:
  PUT during a held lease → 200, then the generate recording gets `layout_stale`. The orchestrator adds this to the
  SIM-119.4b ticket's technical notes before 4b is planned. 4c ships no lease check (A6, approved).
- **A2 Minimum uses the resolved layout and the org catalog with hidden items** (`listMapItems(..., {includeHidden:
  true})` + `registrySpecs`), exactly as `loadAiRoomContext` does (SIM-119.4 A7). A room whose stored grid is invalid
  reads as unsaved, so its minimum is 1×1 and the PUT gives it a valid grid.
- **A3 Concurrency.** The room `for update` lock serialises the PUT with layout saves (`save.ts:63-68` locks the room
  first) and with other PUTs. A seat created in the room meanwhile is stored unplaced, and `resolveLayout` places it
  on the next read at the new size, or lists it as unplaced. No seat lock is needed because the PUT never moves seats.
- **A4 Disabled rooms** are not refused, like `saveRoomLayout` (A6). The `"admin"` tier of `readLayoutRows` sees them.
- **A5 Hotspots.** `src/lib/layout-editor/draft.ts`, `src/lib/api/error.ts`, `src/server/layout-ai/context.ts` and
  `src/app/api/rooms/[id]/layout/ai/size/route.ts`. No ticket is IN_PROGRESS, REVIEW or DONE on these today (board:
  SIM-090.3 and BUG-027 are DONE, UI only). SIM-119.4b will add a sibling `generate` route and may touch
  `context.ts`/`error.ts`. Expect a rebase if 4b runs in parallel.
- **A6 SIM-119.5** reloads the layout after a successful PUT and states in its copy that other open editors will get
  `layout_stale` (consult risk 2). That is not this ticket's work.

## Open questions
None blocks. Each has a recommended default, and the plan already follows it.
1. Should the PUT accept an optional `runId` to link the size save to the AI run in the audit? **Default: no.** The PUT is a plain Admin resize (D116, A6), and `ai_layout_runs` already holds the history (SIM-119.4 Q7 approved "no run link").
2. Should the PUT refuse with 409 `ai_run_in_progress` while an AI lease is live? **Default: no.** SIM-119.4b guards at recording instead (A1). This keeps the PUT's refusal surface minimal and keeps A6.
3. Should a same-size PUT with a stale `baseVersion` answer 200 `changed:false` instead of `layout_stale`? **Default: no; stale wins.** That is the order of the approved plan, and the client must reload anyway.
4. Should the PUT body cap be 1,024 bytes instead of the contract's 8,192? **Default: 1,024.** The body is at most about 60 bytes, so this only tightens the cap and changes no behaviour for valid clients.

## Blocking questions
None.

## Split proposal
None. About 180 product lines plus about 400 test lines, one implement/review cycle.
