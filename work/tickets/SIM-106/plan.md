Status: READY

# Plan — SIM-106: Seat sets API for Admins

> Batch 2026-12-03-2. This plan follows the **proposed defaults** of the questions under `## Blocking questions`, so it can
> run as soon as Ming's batch round confirms them. With the defaults the ticket has **no High path** (Medium): it ships
> no migration. If Ming picks "include the hardening migration" (Q1 option B), the plan grows by the files listed in
> Q1 and the ticket becomes High (plan approval, never auto-merged).

## Scope summary
- `docs/spec-v1.md` LAY-07 phase 2 *Where* (l.640-641): "Any member reads them (the map needs them); only an Admin changes them. Every change is audited (SYS-03) and org-scoped (R6)."
- *Several sets per org* (l.643-645): "Standard is the default and cannot be hidden. Sets are never deleted, only hidden".
- *A set* (l.646-649): "a name (unique in the org, case- and space-insensitive, at most 60 characters), a mode — **desk and chair**, **desk only** or **chair only** — a desk item (catalog item of library group `desk` with the 2 × 1 footprint; required unless chair only) and a chair item (catalog item of group `chair`, 1 × 1; required unless desk only)".
- *Changing a set* (l.661-662): "Changing a set's mode or its desk item is refused with 409 `item_in_use` while any seat uses it (the message says how many rooms); rename, art, swapping the chair item and hide/show are allowed (OQ-88)."
- Constraints (l.666-668): "auth refusals only from the auth wrapper, domain refusals 409/422 (R7)".
- `work/decisions.md` D107 (1) "Standard is the default and cannot be hidden; sets are hidden, never deleted", (2) "desk = catalog item of group `desk`, 2 × 1 only this phase; chair = group `chair`, 1 × 1", (6) "Changing a set's mode or desk is refused 409 `item_in_use` while seats use it; rename, art, chair swap, hide allowed."
- CLAUDE.md R6, R7. `work/tickets/SIM-104/security-review.md` follow-up "Map 23503/23505 on `seat_sets_*` constraints to 409/422 domain codes, not 500" (adopted); follow-up "Enforce in the DB that the default set cannot be deleted or un-defaulted" (Q1).
- Out of scope (ticket): per-set art (SIM-111), UI (SIM-107). Art is not a field of this API.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Any member lists the org's sets; only an Admin (incl. the D86 grant) creates or edits; others get 403 from the auth wrapper | `seat-sets-routes.test.ts › GET as simap:user → 200 {sets}, no-store`; `› POST and PATCH as simap:user → 403 forbidden, service not called`; `› POST and PATCH without a token → 401, service not called`; `› super_admin grant (orgRoles [], appRoles [role], orgAccess super_admin) → POST 201 and PATCH 200` |
| 2 | Name unique per org (case- and space-insensitive, ≤ 60 chars); desk must be a group `desk` 2 × 1 item, chair a group `chair` item; missing required item for the mode → 422 | Unit: `validate/seat-sets.test.ts` (name rules, 60 code points, mode/key combinations, item library checks). DB (`pnpm test:db`, CI): `seat-sets-edit.db.test.ts › create "  standard " / "STANDARD" → 409 seat_set_name_taken`, `› create desk_chair without chairKey → 422 seat_set_item_required`, `› desk "chair.office" / chair "desk.single" / "plant.large" → 422 seat_set_item_invalid` |
| 3 | Changing mode or desk of a used set → 409 `item_in_use` with the room count; rename, chair swap, hide/show allowed | DB: `› set used by seats in 2 rooms: mode change → 409 {code item_in_use, rooms 2}`, `› desk change → same`, `› rename, chairKey swap, hide, show → 200, one audit row each`. Route: `› 409 body is {error:{code:"item_in_use",rooms:2}}` |
| 4 | Hiding the default set → 422; nothing is ever deleted | DB: `› PATCH {hidden:true} on Standard → 422 not_allowed, row unchanged, no audit`. Route files export no `DELETE` (`seat-sets-routes.test.ts › no DELETE export`); `rg -n "delete from seat_sets" src` returns nothing |
| 5 | Every query is scoped by the token's org; each change writes one audit row | Unit: `edit.test.ts › every statement goes through orgQuery with org_id = $1 bound to scope.orgId`. DB: `› id of another org → 404; desk key that exists only in another org → 422`; `› exactly one audit row per create/update, none for a no-op or a refusal` |
| — | Ticket test plan, manual: a Standard room is unchanged | Reviewer locally: `docker compose -f compose.dev.yml up -d`, `pnpm migrate`, `pnpm seed:dev`, `pnpm dev`. With the dev token: `GET /api/seat-sets` lists Standard first; `PATCH` it `{name:"Standard desk"}` → 200; then `{mode:"desk"}` → 409 `item_in_use`. Open a seeded room map: it looks as on `main` |

## Ming verification after merge
- None (API only; nothing calls it until SIM-107 ships).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/seat-sets/types.ts` | Add `bodyBytes: 1024` to `SEAT_SET_LIMITS`; add `SeatSetCreateValue`, `SeatSetPatchValue`, `SeatSetState` types (see Approach 1) | Shared payload types for routes, server and SIM-107 | no |
| `src/lib/validate/map-item.ts` | `function text` → `export function text` (l.25), no other change | Reuse the name normalizer (consult) | no |
| `src/lib/validate/seat-sets.ts` (new) | `validateSeatSetCreate`, `validateSeatSetPatch` (400 layer), `nextSeatSet` (merge + 422 rules), `seatSetItemOk`, `mayBreakSeats` | AC2, AC3, AC4 (pure logic first) | no |
| `src/lib/validate/seat-sets.test.ts` (new) | unit tests | R5 | no |
| `src/lib/api/error.ts` | Add `seat_set_name_taken`, `seat_set_item_required`, `seat_set_item_invalid`, `seat_set_limit` to `API_ERROR_CODES` | New domain codes | no |
| `src/ui/copy/api.ts` | One English message per new code (typecheck forces it, `satisfies Record<ApiErrorCode,string>` l.95) | D36; compile | no |
| `src/server/seat-sets/seat-sets.ts` | Export the column list `COLS`, `Row` and a `toDto(row)` used by `listSeatSets` (l.25, 29-37); no behaviour change | Shared by `edit.ts` | no |
| `src/server/seat-sets/edit.ts` (new) | `createSeatSet`, `updateSeatSet` (tx, lock, checks, write, audit) | AC2-AC5 | no |
| `src/server/seat-sets/edit.test.ts` (new) | Unit tests with a fake `TxPool` (SQL order, org scope, lock clause, no write on refusal) | R5, R6 | no |
| `src/server/seat-sets/pg-error.ts` (new) | `seatSetConflict(err)` → `{status, code} \| null` | Security follow-up 3 | no |
| `src/server/seat-sets/pg-error.test.ts` (new) | unit tests | R5 | no |
| `src/server/seat-sets/seat-sets-edit.db.test.ts` (new) | DB tests (`pnpm test:db`, CI) | AC2-AC5 | no |
| `src/app/api/seat-sets/route.ts` (new) | `GET` (tier user), `POST` (tier admin) | AC1 | no |
| `src/app/api/seat-sets/[id]/route.ts` (new) | `PATCH` (tier admin) | AC1 | no |
| `src/app/api/seat-sets/seat-sets-routes.test.ts` (new) | Route tests (pattern: `src/app/api/map-items/map-items-admin-routes.test.ts`, super-admin stub as `src/app/api/me/route.test.ts:20-43`) | AC1, error bodies | no |

No High path (no `.sql`, no `db/migrations/**`, no `src/server/http/**`, no auth or config file). Areas api, security: the security review trigger runs (`src/server/`).

## Data model / migration
None (default of Q1). The API relies on the SIM-104 schema (`db/migrations/20261203120000_seat_sets.sql`): `seat_sets_name_check`, `seat_sets_keys_check`, `seat_sets_default_not_hidden_check`, unique `seat_sets_org_name_key` on `(org_id, device_type_key(name))`, unique partial `seat_sets_org_default_key`, composite FKs to `map_items`, `seats_seat_set_fkey`. The API never writes `is_default` and has no delete path (app-level guard).

## API contract
DTO (unchanged, `src/lib/seat-sets/types.ts:7-15`):
```ts
type SeatSetDto = { id: string; name: string; mode: "desk_chair" | "desk" | "chair";
  deskKey: string | null; chairKey: string | null; hidden: boolean; isDefault: boolean };
```
Error body: `ApiErrorBody` (`{ error: { code } }`); `item_in_use` adds `rooms: number` (distinct rooms with at least one seat of the set, placed or not), exactly as the map-items PATCH.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/seat-sets` | — | 200 `{ sets: SeatSetDto[] }`: default first, then `lower(name)`, hidden sets included, at most 200 | 401/403 (wrapper), 503 `unavailable` | any member (`tier:"user"`) |
| POST | `/api/seat-sets` | JSON ≤ 1024 B, strict keys: `{ name: string, mode: "desk_chair"\|"desk"\|"chair", deskKey?: string\|null, chairKey?: string\|null, hidden?: boolean }` | 201 `SeatSetDto` (`isDefault: false`) | 400 `invalid_request`; 422 `seat_set_item_required`, `seat_set_item_invalid`; 409 `seat_set_name_taken`, `seat_set_limit`; 401/403 (wrapper); 503 | Admin (`tier:"admin"`, incl. D86 grant) |
| PATCH | `/api/seat-sets/{id}` | JSON ≤ 1024 B, non-empty strict partial: `{ name?, mode?, deskKey?: string\|null, chairKey?: string\|null, hidden?: boolean }` | 200 `SeatSetDto` (a no-op returns the current DTO) | 404 `not_found` (non-canonical uuid or not in the org); 400 `invalid_request`; 422 `seat_set_item_required`, `seat_set_item_invalid`, `not_allowed` (hide the default); 409 `item_in_use` + `rooms`, `seat_set_name_taken`; 401/403 (wrapper); 503 | Admin |

Field rules (for SIM-107/SIM-108):
- `name`: string; NFC, whitespace runs → one space, trimmed; 1..60 code points; no control/format characters. Else 400. Uniqueness uses the DB `device_type_key` (case, spaces, Vietnamese capitals).
- `mode`: one of `desk_chair`, `desk`, `chair` (the DB values). Else 400.
- `deskKey`/`chairKey`: `null` or a string passing `isMapItemKey`. Else 400.
- Any other key (incl. `isDefault`, `id`, art) → 400 `invalid_request`.
- Required by mode (after merging the patch with the stored row): `desk_chair` needs both, `desk` needs `deskKey`, `chair` needs `chairKey`; missing → 422 `seat_set_item_required`.
- Unused key: when the resulting mode does not use a key and the request does not send it, the server stores `null` (e.g. PATCH `{mode:"desk"}` clears the chair). A request that sends a **non-null** key the resulting mode does not use → 422 `seat_set_item_invalid` (Q3).
- `seat_set_item_invalid` also when a new desk key is not a library item of group `desk` with 2 × 1, a new chair key not a library item of group `chair` with 1 × 1, or the key has no `map_items` row in the org. Hidden catalog items are accepted (Q2).
- Error order: 404 → 400 → 422 → 409 `item_in_use` → 409 `seat_set_name_taken`. Every domain refusal happens before any write (R7).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `validate/seat-sets.test.ts › create: valid desk_chair/desk/chair bodies; name NFC + collapsed + trimmed; 60 code points ok (Vietnamese), 61 → field name; empty/whitespace/control char → name` | AC2 name |
| `validate/seat-sets.test.ts › create: unknown key, isDefault, non-object, bad mode, non-string or invalid key, non-boolean hidden → ok:false with that field` | 400 layer |
| `validate/seat-sets.test.ts › patch: empty object → body; unknown key → that key; each field alone ok; deskKey null ok` | 400 layer |
| `validate/seat-sets.test.ts › nextSeatSet: required by mode (create and patch merge) → seat_set_item_required` | AC2 |
| `validate/seat-sets.test.ts › nextSeatSet: mode change clears the unused stored key; an explicit non-null unused key → seat_set_item_invalid` | Q3 rule |
| `validate/seat-sets.test.ts › nextSeatSet: hidden true on a default set → not_allowed; hidden false on default ok` | AC4 |
| `validate/seat-sets.test.ts › seatSetItemOk: desk.single as desk ok, chair.office as chair ok; chair.office as desk, desk.single as chair, plant.large, unknown key → false` | AC2 |
| `validate/seat-sets.test.ts › mayBreakSeats: true for mode change (incl. desk_chair → desk) and desk change; false for name, chair swap, hidden` | AC3 |
| `pg-error.test.ts › 23505 seat_sets_org_name_key → 409 seat_set_name_taken; 23503 seat_sets_desk_fkey/chair_fkey → 422 seat_set_item_invalid; 23514 seat_sets_default_not_hidden_check → 422 not_allowed; 23514 seat_sets_keys_check → 422 seat_set_item_required; other codes/constraints/non-objects → null` | follow-up 3 |
| `edit.test.ts › update: locked read is "... where org_id = $1 and id = $2 for update"; not found → 404, no further statement` | R6, lock |
| `edit.test.ts › update: no-op patch → no update, no audit statement` | AC5 |
| `edit.test.ts › update: refusal (422/409) issues no update and no audit` | R7 |
| `edit.test.ts › every statement passes org_id = $1 bound to scope.orgId` | AC5, R6 |
| `seat-sets-edit.db.test.ts › create desk_chair, desk-only, chair-only → 201 DTOs, isDefault false, one seat_set.create audit row each` | AC2, AC5 |
| `seat-sets-edit.db.test.ts › name taken: "  standard ", "STANDARD" on create and on rename of another set → 409 seat_set_name_taken; renaming a set to its own name in other case → 200` | AC2 |
| `seat-sets-edit.db.test.ts › missing required item → 422 seat_set_item_required; wrong group/size/unknown → 422 seat_set_item_invalid; key only in another org → 422` | AC2, R6 |
| `seat-sets-edit.db.test.ts › set used by seats in 2 rooms (one seat unplaced): mode change → 409 rooms 2; desk change → 409 rooms 2; row unchanged, no audit` | AC3 |
| `seat-sets-edit.db.test.ts › used set: rename, chair swap, hide, show → 200, one seat_set.update audit row each with fields and from/to` | AC3, AC5 |
| `seat-sets-edit.db.test.ts › unused set: mode desk_chair → chair clears deskKey; then desk → 422 required unless deskKey sent` | Q3 |
| `seat-sets-edit.db.test.ts › default Standard: hidden true → 422 not_allowed; rename ok; seats with seat_set_id null count as using the default` | AC4, AC3 |
| `seat-sets-edit.db.test.ts › id of another org → 404, other org row unchanged; list returns only own org` | AC5 |
| `seat-sets-edit.db.test.ts › create when the org has 200 sets → 409 seat_set_limit` | Q4 |
| `seat-sets-routes.test.ts › GET as simap:user → 200 {sets}, Cache-Control no-store` | AC1 |
| `seat-sets-routes.test.ts › POST/PATCH as simap:user → 403 forbidden; without token → 401; service not called` | AC1, R7 |
| `seat-sets-routes.test.ts › super_admin grant → POST 201 and PATCH 200` | AC1 (D86) |
| `seat-sets-routes.test.ts › PATCH non-uuid id → 404 before reading the body; bad JSON / wrong content type / validator refusal → 400 invalid_request; getPool null → 503` | contract |
| `seat-sets-routes.test.ts › service refusals map to status and code; item_in_use body {error:{code,rooms}}` | AC3 |
| `seat-sets-routes.test.ts › no DELETE export in either route module` | AC4 |

## Approach
1. **Types (`src/lib/seat-sets/types.ts`).**
   - `SEAT_SET_LIMITS = { name: 60, list: 200, bodyBytes: 1024 }`.
   - `SeatSetCreateValue = { name: string; mode: SeatSetMode; deskKey: string | null; chairKey: string | null; hidden: boolean }` (absent keys become `null`/`false`).
   - `SeatSetPatchValue = Partial<SeatSetCreateValue>` (non-empty).
   - `SeatSetState = Omit<SeatSetDto, "id">`.
2. **Validators (`src/lib/validate/seat-sets.ts`).** Imports `text` and `isMapItemKey` from `./map-item`, `libraryItem` from `@/lib/map-items/library`, `Validated` from `./room`.
   - `validateSeatSetCreate(body): Validated<SeatSetCreateValue>` and `validateSeatSetPatch(body): Validated<SeatSetPatchValue>`: plain object, allowed keys `name, mode, deskKey, chairKey, hidden`, as `validateMapItemPatch` (map-item.ts:41-69). Create needs `name` and `mode`.
   - `nextSeatSet(cur: SeatSetState | null, input: SeatSetPatchValue | SeatSetCreateValue)` → `{ ok: true; value: SeatSetState } | { ok: false; code: "seat_set_item_required" | "seat_set_item_invalid" | "not_allowed" }`:
     1. mode = input.mode ?? cur.mode.
     2. For each key: sent → use it; not sent → cur's value (null on create).
     3. Key unused by the mode: sent non-null → `seat_set_item_invalid`; otherwise set `null`.
     4. Key required by the mode and null → `seat_set_item_required`.
     5. Each key that differs from `cur` must pass `seatSetItemOk(role, key)` → else `seat_set_item_invalid`.
     6. `cur?.isDefault && next.hidden` → `not_allowed`. `isDefault` is copied from `cur` (false on create).
   - `seatSetItemOk(role: "desk" | "chair", key)`: `libraryItem(key)` exists, `group === role`, and size 2 × 1 (desk) or 1 × 1 (chair). The library is the source, not `map_items.group_name` (an Admin can regroup).
   - `mayBreakSeats(cur, next) = cur.mode !== next.mode || cur.deskKey !== next.deskKey`.
3. **Server (`src/server/seat-sets/edit.ts`).** Pattern of `src/server/map-items/edit.ts:14-53`: `EditRefusal` (`status 404|409|422`, `code`, `rooms?`), `Abort`, `inTx` that maps `seatSetConflict(err)` and rethrows anything else. Every statement uses `orgQuery` (`org_id = $1`).
   - `createSeatSet(db, scope, actorSub, value)`:
     1. `nextSeatSet(null, value)`; refusal → return (no tx).
     2. In tx: `select count(*)::int from seat_sets where org_id = $1` ≥ `SEAT_SET_LIMITS.list` → 409 `seat_set_limit`.
     3. Org item rows: `select builtin_key from map_items where org_id = $1 and builtin_key = any($2::text[])`; a missing key → 422 `seat_set_item_invalid`.
     4. Name pre-check: `select 1 from seat_sets where org_id = $1 and device_type_key(name) = device_type_key($2)` → 409 `seat_set_name_taken` (the unique index is the race backstop).
     5. `insert into seat_sets (org_id, name, mode, desk_key, chair_key, hidden) select $1, ... returning <COLS>` (the `select $1` form, as `writeAudit`, satisfies `orgQuery`'s guard; `is_default` takes the column default `false`).
     6. `writeAudit` `action "seat_set.create"`, `entity "seat_set"`, `entityId` = new id, `meta {name, mode, deskKey, chairKey, hidden}`.
   - `updateSeatSet(db, scope, actorSub, id, patch)`:
     1. In tx: `select <COLS> from seat_sets where org_id = $1 and id = $2 for update` (always `for update`: it conflicts with the FK `KEY SHARE` of a concurrent seat insert and SIM-105's `for share` in the layout save, so the in-use count below sees them). None → 404.
     2. `nextSeatSet(cur, patch)`; refusal → `Abort`.
     3. Same as `cur` → return the current DTO (no write, no audit).
     4. New keys: the org item read as in create.
     5. `mayBreakSeats` → `select count(distinct room_id)::int as n from seats where org_id = $1 and (seat_set_id = $2 or ($3::boolean and seat_set_id is null))` with `$3 = cur.isDefault` (SIM-105 reads null as the default). `n > 0` → 409 `item_in_use`, `rooms: n`. Placed or not, every seat counts.
     6. Name changed (by `device_type_key`): pre-check excluding `id <> $3` → 409.
     7. `update seat_sets set name, mode, desk_key, chair_key, hidden, updated_at = now() where org_id = $1 and id = $2 returning <COLS>`.
     8. One audit row `seat_set.update`, `entityId` id, `meta { fields: [...changed of name, mode, deskKey, chairKey, hidden], name?: {from,to}, mode?: {from,to}, deskKey?: {from,to}, chairKey?: {from,to}, hidden?: bool }` (as `map_item.update`, edit.ts:198-221).
   - A chair swap writes only `seat_sets.chair_key`; no `seats.sprite_key` rewrite (SIM-105 resolves it on read).
4. **Constraint mapping (`pg-error.ts`).** As `src/server/map-items/pg-error.ts`, mapping listed in Tests. Unknown errors → `null` (rethrown → 500).
5. **Routes.** As `src/app/api/map-items/route.ts` and `[key]/route.ts`: `export const dynamic = "force-dynamic"`, `Cache-Control: no-store` on every response, `getPool()` null → 503, `readJson(req, SEAT_SET_LIMITS.bodyBytes)` failure → 400, validator `ok:false` → 400 `invalid_request`, refusal → `apiError(status, code)` except `item_in_use` → `Response.json({error:{code:"item_in_use",rooms}} satisfies ApiErrorBody, {status:409})`.
   - `route.ts`: `GET` = `withAuth(..., {tier:"user"})` calling `listSeatSets`; `POST` = `withAuth(..., {tier:"admin"})` → 201.
   - `[id]/route.ts`: `PATCH` (tier admin); `isCanonicalUuid(id)` (`@/lib/validate/uuid`) false → 404 before the pool and body.
   - No `DELETE`.
6. **Rules.**
   - R1: routes import `@/server/**` and `@/lib/**`; `edit.ts` starts with `import "server-only"`; lib stays pure (`pnpm check:layers`).
   - R2: no schema change.
   - R6: every statement via `orgQuery`; ids and keys of another org are invisible (404/422).
   - R7: 401/403 only from `withAuth`; domain refusals 409/422 thrown before any write.
   - R3: no config. R5: tests above. Run all Checks in `loop.config.md`; `pnpm test:db` in CI.

## Specialist input used
- Consult 1 (validators, strict keys, no `isDefault`, require-by-mode 422, one rule for unused keys): adopted; the 400/422 line is drawn by splitting shape validation (`Validated`, 400) from `nextSeatSet` (422).
- Consult 2 (tx, `for update`, 404, distinct-room count, no-op writes nothing, one audit row, never delete): adopted; added: seats with `seat_set_id` null count for the default set.
- Consult 3 (library group and size via `libraryItem`, org row check, 422): adopted with distinct code `seat_set_item_invalid`; hidden items allowed (Q2 default).
- Consult 4 (hide default → 422 `not_allowed`, no `isDefault` in API): adopted.
- Consult 5 (hardening migration in this ticket): **not adopted by default**, per the orchestrator; moved to Q1 as a follow-up ticket.
- Consult 6 (constraint mapping, pre-check plus backstop): adopted (`seat_set_name_taken`, `seat_set_item_invalid`, `not_allowed`, `seat_set_item_required`).
- Consult 7 (routes, 201, body limit, no-store, D86 test): adopted.
- Consult 8 (tests): adopted, except the migration and `schema-check.mjs` items (Q1).
- Consult 9 (audit action labels): not adopted. `src/ui/copy/audit.ts` has no `map_item.*` labels either; unknown codes show as is (`actionLabel`). Follow-up for SIM-107 if wanted.
- Consult risk (lock vs concurrent seat insert): adopted (always `for update`).

## Assumptions
- **A1, contract for SIM-107/SIM-108.** Field names `name, mode, deskKey, chairKey, hidden`; mode values `desk_chair | desk | chair`; new codes `seat_set_name_taken` (409), `seat_set_limit` (409), `seat_set_item_required` (422), `seat_set_item_invalid` (422); reused `item_in_use` (409, body `{error:{code:"item_in_use",rooms:number}}`), `not_allowed` (422, hide the default), `not_found`, `invalid_request`. The existing `item_in_use` copy (`src/ui/copy/api.ts:72-73`) talks about item size; SIM-107 shows its own seat-set message with `rooms` (not changed here).
- **A2, SIM-105 names.** SIM-106 does not import `src/lib/seat-sets/shape.ts` (`SeatShape`, `STANDARD_SEAT_SHAPE`), so it does not depend on SIM-105's merge order. The in-use count covers every seat referencing the set, placed or not; edits lock `for update`; a chair swap needs no `sprite_key` rewrite (as SIM-105 A2).
- **A3, hotspots.** `src/lib/seat-sets/types.ts` is edited here only (SIM-105 avoids it). `src/lib/api/error.ts` and `src/ui/copy/api.ts` are append-only edits that SIM-108 (and possibly SIM-093.3, IN_PROGRESS) may also touch: expect a trivial rebase. `src/lib/validate/map-item.ts` gets one `export` keyword.
- **A4.** `seed:dev` does not need a change: it seeds members, and the SIM-104 trigger seeds Standard.
- **A5.** Without the hardening migration, the DB still allows manual SQL to un-default or delete the default set, and the member-insert seed then re-creates "Standard" (security-review finding 2). No app path does either after this ticket.

## Blocking questions
For the batch round; the plan follows each default.
1. **Hardening migration (security follow-up 2).** (A) Default: split it into a follow-up ticket ("Seat sets DB hardening: default set cannot be deleted or un-defaulted; seed only when the org never had a default, conflict target on `seat_sets_org_default_key`; migrations README"), High, plan-approval gate. SIM-106 stays API-only (app guard: no `isDefault` field, no delete route, hide-default 422) and Medium. (B) Include it here: adds `db/migrations/<ts>_seat_sets_harden.sql` (a `before update or delete` trigger on `seat_sets` refusing delete of an `is_default` row and `is_default true → false`; `seat_sets_seed` rewritten as above), a `scripts/schema-check.mjs` check, DB tests, and the migrations README; SIM-106 becomes **High** (Ming plan approval, never auto-merged).
2. **Hidden catalog item as a set's desk.** Default: allowed (hidden items still draw; chairs cannot be hidden). Alternative: 422 `seat_set_item_invalid`.
3. **Key the mode does not use.** Default: not sent → server stores `null`; sent non-null → 422 `seat_set_item_invalid`. Alternative: silently drop it.
4. **Cap on sets per org.** Default: 200 (the list limit `SEAT_SET_LIMITS.list`), create beyond it → 409 `seat_set_limit`, so the list never hides a set. Alternative: no cap.
5. **Changing which set is the default.** Default: out of scope (no `isDefault` in the API; D107 does not ask for it).

## Split proposal
None. Estimate about 380 changed product lines (validators ~130, server ~180, routes ~50, types/codes/copy ~20) plus tests. With Q1 option B add ~80 SQL lines and the DB tests; still one cycle.
