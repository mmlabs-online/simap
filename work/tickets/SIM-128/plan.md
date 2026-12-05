Status: READY

# Plan — SIM-128: Bulk device actions API: assign, take back, delete, export selected

## Scope summary
`docs/spec-v1.md` DEV-14 (lines 534-553, D130):
> - Only an Admin (including the D86 super-admin grant) selects devices on the Devices page and runs a bulk action;
>   a Manager or User gets 422 `not_allowed` and sees no selection checkboxes or bulk action bar.
> - ... at most 1,000 devices per action (as DEV-13).
> - Bulk actions, each with the same rules as its single-device action: **Assign** the selected org-inventory devices to
>   one active member with one optional note and expiry date (DEV-07); **Take back** the selected owned devices to the
>   org inventory (DEV-09 Admin return); **Delete** the selected devices (DEV-01, D31); **Export selected** as CSV with
>   the DSH-02 device export columns and format (D27).
> - Skip invalid devices ... a selected device the action cannot apply to ... is skipped with a reason; the action
>   applies to every other device. The response lists done and skipped devices (id, reason).
> - Each device is written as its own single-device action would write it (seat release, audit row per device,
>   SYS-03); every query is org-scoped (R6); domain refusals are 409/422, never 401/403 (R7).
> - A member who receives devices from one bulk Assign gets one NTF-01 notification for it ("N devices assigned to
>   you"), as DEV-13; none when the Admin assigns to themselves.

`work/decisions.md` D130: "... Same rules per device as the single actions; a device the action cannot apply to is
skipped with a reason and the rest apply (not all-or-nothing). Audit per device; one NTF-01 per receiving member per
bulk assign. Split: API (SIM-128), Devices page UI (SIM-128.1)."

Single-device rules reused: DEV-07 (spec 430-436), DEV-09 Admin take-back (spec 457-458), DEV-01/D31 delete (spec
398-400). This ticket is the API only; the UI is SIM-128.1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin (incl. D86) runs a bulk action; Manager or User gets 422 `not_allowed` before any write (R7). | `bulk-routes.test.ts` › "Manager and User get 422 not_allowed on all four routes; getPool and services never called"; › "Admin passes ctx.scope/sub to the service". `routes-guarded.test.ts` passes (scans the new `route.ts` files). D86 resolves to `ctx.tier === "admin"` in `withAuth` (existing). |
| 2 | More than 1,000 ids, empty list or malformed body → 422 with nothing written. | `device-bulk.test.ts` (validator cases); `bulk-routes.test.ts` › "bad bodies → 422 (invalid_request / bulk_empty / bulk_too_many), service not called". |
| 3 | Single-device rules per device; failing device skipped with reason; others written; response lists done and skipped ids. | `bulk.test.ts` (lib driver: order, stop, budget); `bulk.db.test.ts` › "assign: mixed selection", "take back: mixed selection", "delete: mixed selection" (unknown, other-org, owned, placed, pending handoff). |
| 4 | Same audit row(s) as the single action per written device (SYS-03); every query org-scoped (R6). | `bulk.db.test.ts` asserts `audit_log` rows (action + meta) equal what the single path writes for the same device; other-org ids come back `not_found` and the other org's rows are unchanged. Existing `devices.db.test.ts` / `handoffs.db.test.ts` stay green after the refactor. All SQL goes through `orgQuery`. |
| 5 | Bulk assign sends the receiver one notification ("N devices assigned to you"), none on self-assign. | `bulk.db.test.ts` › "assign: one device_import_assigned notification with count = done.length"; › "self-assign: no notification". `bulk.server.test.ts` › "assign notifies once with first done id and count". |
| 6 | Export selected returns the DSH-02 device CSV (BOM, CRLF, same columns) with only the selected org devices. | `export.db.test.ts` › "exportSelectedDevices: only the selected ids of the caller's org, same columns and order"; `bulk-routes.test.ts` › "export: text/csv, BOM + CRLF, attachment filename, nosniff, X-Export-Skipped". |

## Ming verification after merge
- Optional: run each action with curl against a dev org with a real Identity token (`pnpm dev:token`), as the ticket's
  manual test plan says. Everything in the table above is covered by Vitest / `pnpm test:db`.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/devices/bulk.ts` (new) | Constants `BULK_MAX_IDS = 1000`, `BULK_BODY_MAX_BYTES = 131_072`, `BULK_BUDGET_MS = 25_000`; types `BulkAction`, `BulkSkip = {id, code}`, `BulkReport = {action, requested, done: {id}[], skipped: BulkSkip[]}`, `BulkStep`; pure async driver `runBulk(ids, step, {budgetMs, now})`. | Pure logic first (loop, stop, budget, ordering) with unit tests. | No |
| `src/lib/devices/bulk.test.ts` (new) | Unit tests for `runBulk`. | R5. | No |
| `src/lib/devices/rules.ts` (≈ line 18) | Add `canBulk = (tier) => tier === "admin"`. | Shared Admin gate (consult R-2). | No |
| `src/lib/devices/rules.test.ts` | Case for `canBulk`. | R5. | No |
| `src/lib/validate/device-bulk.ts` (new) | `validateBulkIds(body)` and `validateBulkAssign(body, today)`; reuses `validateAssign` (`src/lib/validate/device.ts:189`) for `memberId/note/expiresOn`. | Body validator at the boundary. | No |
| `src/lib/validate/device-bulk.test.ts` (new) | Validator unit tests. | R5. | No |
| `src/lib/api/error.ts` (list ends line 96) | Add `"bulk_empty"`, `"bulk_too_many"` to `API_ERROR_CODES`. | `apiError` takes only listed codes. | No |
| `src/ui/copy/api.ts` (errors map, near line 100) | English messages for `bulk_empty` ("Select at least one device.") and `bulk_too_many` ("Select at most 1,000 devices."). | `src/ui/copy/auth.test.ts:78` requires copy for every code (D36). | No |
| `src/server/devices/devices.ts` (`assignDevice` 504-560, `deleteDevice` 620-667) | Extract `assignLocked(c, scope, actorSub, deviceId, v)` (lines 515-556: member `for share`, device `for update`, checks, update, audit; no notification, no reload) and `deleteLocked(c, scope, actorSub, id)` (lines 630-665). `assignDevice` / `deleteDevice` keep their signature and behaviour: gate, `inTx(locked → notify/reload)`. | Share one core, no copied SQL (consult R-6). | No |
| `src/server/devices/handoffs.ts` (`takeBackOnce` 687-750) | Extract exported `takeBackLocked(c, scope, actorSub, deviceId, me): Promise<void>` (lines 696-747); `takeBackOnce` becomes `inTx(takeBackLocked; reload)`. `takeBack` unchanged. | Same as above. | No |
| `src/server/devices/bulk.ts` (new, starts with `import "server-only"`) | `bulkAssign`, `bulkTakeBack`, `bulkDelete`: per-device `inTx` with tx limits, map refusals to skips, timeouts to `busy`, one notification after assign. | Service layer. | No |
| `src/server/devices/bulk.server.test.ts` (new) | Unit tests with mocked locked cores, `inTx` fake pool and `writeNotifications` mock. | R5 (refusal mapping, notification grouping, take-back actor gate). | No |
| `src/server/devices/bulk.db.test.ts` (new) | DB integration tests (`pnpm test:db`). | AC 3-5. | No |
| `src/server/export/export.ts` (devices spec 54-95, `exportRows` 108-125) | Build the devices SQL from one template with an optional constant filter fragment; add `exportSelectedDevices(pool, scope, ids)`. | Export filter in the export service (ticket). | No |
| `src/server/export/export.db.test.ts` | Case for `exportSelectedDevices`. | AC 6. | No |
| `src/app/api/devices/bulk/assign/route.ts` (new) | `POST`. | Endpoint. | No |
| `src/app/api/devices/bulk/take-back/route.ts` (new) | `POST`. | Endpoint. | No |
| `src/app/api/devices/bulk/delete/route.ts` (new) | `POST`. | Endpoint. | No |
| `src/app/api/devices/bulk/export/route.ts` (new) | `POST`, CSV response. | Endpoint. | No |
| `src/app/api/devices/bulk/bulk-routes.test.ts` (new) | Route tests in the style of `src/app/api/devices/devices-routes.test.ts` (`fakeAuth`, `vi.mock` of services and pool). | AC 1, 2, 6. | No |

No file matches a High path (`src/server/http/**` and `next.config.*` are untouched).

## Data model / migration
None. No schema change. Existing tables `devices`, `device_handoffs`, `audit_log`, `notifications`, `members`.

## API contract
All four: `export const dynamic = "force-dynamic"`, `withAuth(..., { tier: "user" })` (NOT `tier: "admin"`, which
answers 403, consult finding 1), body read with `readJson(req, BULK_BODY_MAX_BYTES)`, every response `Cache-Control:
no-store`.

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/devices/bulk/assign` | `{ "ids": [uuid…], "memberId": uuid, "note"?: string\|null (≤500), "expiresOn"?: "YYYY-MM-DD"\|null (≥ today UTC+7) }` | 200 `BulkReport` with `action: "assign"` | 422 `not_allowed`, `invalid_request`, `bulk_empty`, `bulk_too_many`, `member_not_assignable` (target unknown/inactive/other org, checked before the loop); 503 `unavailable` | Admin (incl. D86) |
| POST | `/api/devices/bulk/take-back` | `{ "ids": [uuid…] }` | 200 `BulkReport`, `action: "take_back"` | 422 `not_allowed` (also: actor has no member row, as `takeBack` `handoffs.ts:759-760`), `invalid_request`, `bulk_empty`, `bulk_too_many`; 503 | Admin |
| POST | `/api/devices/bulk/delete` | `{ "ids": [uuid…] }` | 200 `BulkReport`, `action: "delete"` | 422 `not_allowed`, `invalid_request`, `bulk_empty`, `bulk_too_many`; 503 | Admin |
| POST | `/api/devices/bulk/export` | `{ "ids": [uuid…] }` | 200 `text/csv; charset=utf-8`, `toCsv` (BOM, CRLF), DSH-02 device columns, `Content-Disposition: attachment; filename="<exportFilename("devices", now)>"`, `X-Content-Type-Options: nosniff`, `X-Export-Skipped: <n>` (requested unique ids not found in the org) | 422 `not_allowed`, `invalid_request`, `bulk_empty`, `bulk_too_many`; 503 | Admin |

`BulkReport` (200 whenever the request was valid, even if every device was skipped; never 207):
```json
{ "action": "assign", "requested": 3, "done": [{ "id": "…" }], "skipped": [{ "id": "…", "code": "device_owned" }] }
```
- `requested` = unique id count; `done.length + skipped.length === requested`; both lists keep request order (after
  dedupe, first occurrence wins).
- Skip codes (item-level, not `ApiErrorCode`): `not_found` (unknown or other-org id, indistinguishable, SYS-01),
  `device_owned`, `device_unowned`, `device_placed`, `handoff_pending`, `placement_changed`, `member_not_assignable`,
  `busy`, plus any other `Refusal["code"]` the single core returns (passed through as `refusal.code`; HTTP status not
  included).

Body rules (`src/lib/validate/device-bulk.ts`):
- Body must be a plain object; unknown keys → `invalid_request`. Allowed keys: `ids` (all); plus `memberId`, `note`,
  `expiresOn` (assign only).
- `ids` must be an array. Length checked on the raw array before dedupe: 0 → `bulk_empty`, > 1,000 → `bulk_too_many`.
  Any entry not a canonical UUID (`isCanonicalUuid`) → `invalid_request` (whole request).
- Assign fields: delegate to `validateAssign({memberId, note, expiresOn}, today)` (only keys present are passed) so the
  rules are not copied.
- `readJson` failure (wrong content type, over 131,072 bytes, bad UTF-8/JSON, stream error) → 422 `invalid_request`
  (AC 2; `readJson` reports all of these as `{ ok: false }`, `src/server/request/read-json.ts:6-38`).

Handler order (R7, consult R-2): (1) `if (!canBulk(ctx.tier)) return apiError(422, "not_allowed")`; (2) `getPool()`
else 503; (3) `readJson` + validate; (4) service. No query and no body read before (1).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/device-bulk.test.ts` › "ids: valid list returns unique ids in first-seen order" | dedupe, order |
| › "ids: empty array → bulk_empty; 1,001 entries → bulk_too_many (counted before dedupe: 1,001 copies of one id)" | AC 2 |
| › "ids: exactly 1,000 → ok" | bound |
| › "ids: non-array, non-UUID entry, upper-case/non-canonical UUID, number entry → invalid_request" | AC 2 |
| › "body: not an object, null, array, unknown key → invalid_request" | AC 2 |
| › "assign: unknown key `ownerId` → invalid_request; ids-only key set rejected for assign without memberId" | AC 2 |
| › "assign: note > 500 chars, expiresOn in the past (UTC+7 today injected), bad date → invalid_request; note/expiresOn omitted → null" | DEV-07 rules reused, UTC+7 |
| › "assign: Vietnamese diacritics in note kept as is" | Domain focus |
| `src/lib/devices/bulk.test.ts` › "runBulk: done and skip outcomes keep input order and sum to requested" | AC 3 |
| › "runBulk: a `stop` outcome marks this and every remaining id skipped with the stop code and calls step no more" | mid-run member deactivated / statement timeout |
| › "runBulk: budget exceeded marks remaining ids `busy` without calling step (injected clock)" | time budget |
| `src/lib/devices/rules.test.ts` › "canBulk: admin only" | AC 1 |
| `src/server/devices/bulk.server.test.ts` › "assign: refusal from assignLocked becomes a skip with its code; next device still runs" | AC 3 |
| › "assign: member_not_assignable from a per-device tx stops the run (rest skipped member_not_assignable)" | stop rule |
| › "assign: target member inactive/unknown before the loop → refusal member_not_assignable, no device tx" | request-level 422 |
| › "assign: writeNotifications called once with deviceImportAssigned(memberId, firstDoneId, done.length); not called when done is empty" | AC 5 |
| › "assign: notification failure is logged and the report is still returned" | notification window |
| › "lock timeout (55P03) → skip busy and continue; statement timeout (57014) → stop with busy" | timeouts |
| › "take back: actor without member row → not_allowed before any device tx; placement_changed retried once, then skip" | parity with `takeBack` |
| › "each device tx sets statement_timeout and lock_timeout first" | tx limits |
| `src/server/devices/bulk.db.test.ts` › "assign: mixed selection (inventory ×2, owned, pending handoff, unknown, other-org) writes only the 2, each with one device.assign audit row with the single-path meta" | AC 3, 4 |
| › "assign: one device_import_assigned notification for the receiver, payload count = 2" | AC 5 |
| › "assign: Admin assigns to themselves → devices done, no notification" | AC 5 |
| › "assign: inactive target member → member_not_assignable, nothing written" | AC 2/3 |
| › "take back: placed device with pending transfer → transfer cancelled (device.transfer_cancel byTakeBack) + device.return_take_back, seat released; pending return → skipped handoff_pending; inventory device → device_unowned" | AC 3, 4, DEV-09 parity |
| › "delete: inventory device deleted with device.delete audit; owned/placed → device_owned; pending handoff → handoff_pending; other-org → not_found and the other org's device still exists" | AC 3, 4, R6 |
| › "1,000-id run (mostly unknown ids) finishes under the budget" | budget sanity |
| `src/server/export/export.db.test.ts` › "exportSelectedDevices: only the selected ids of the caller's org, same columns, order lower(name), id; other-org id excluded" | AC 6, R6 |
| `src/app/api/devices/bulk/bulk-routes.test.ts` › "Manager and User get 422 not_allowed on all four routes; services and getPool not called" | AC 1, R7 |
| › "Admin: 200 no-store, service gets ctx.scope, ctx.sub, deduped ids (and AssignValue, UTC+7 today)" | contract |
| › "bad bodies → 422 invalid_request / bulk_empty / bulk_too_many; wrong content type → 422; service not called" | AC 2 |
| › "service refusal (member_not_assignable / not_allowed) → 422 with that code" | contract |
| › "export: text/csv, body starts with BOM, CRLF lines, header row = DSH-02 device columns, attachment filename, nosniff, X-Export-Skipped" | AC 6 |

Existing suites that must stay green and guard the refactor: `src/server/devices/devices.test.ts`,
`devices.db.test.ts`, `handoffs.test.ts`, `handoffs.db.test.ts`, `history.db.test.ts`, `src/app/api/devices/devices-routes.test.ts`,
`src/app/api/routes-guarded.test.ts`, `src/ui/copy/auth.test.ts`, `src/server/export/export.test.ts`.

## Approach
1. **Lib (pure).** `canBulk` in `rules.ts`. `src/lib/devices/bulk.ts`: constants, types and
   `runBulk(ids, step, { budgetMs = BULK_BUDGET_MS, now = Date.now })` where `step(id)` resolves to
   `{ kind: "done" } | { kind: "skip", code } | { kind: "stop", code }`. Sequential; before each step check the
   budget (exceeded → rest `busy`); `stop` → this id and all remaining get `code`. Returns `{ done, skipped }` in input
   order. Validator `device-bulk.ts` as in the API contract; return type `{ ok: true, value } | { ok: false, code:
   "invalid_request" | "bulk_empty" | "bulk_too_many", field }`.
2. **Refactor single paths, behaviour unchanged.** In `devices.ts` extract `assignLocked` and `deleteLocked` (export
   both); in `handoffs.ts` extract and export `takeBackLocked`. Keep the gates (`canAssign`, admin check, `takeBack`'s
   `actorMemberId`) in the public functions. Lock order, SQL, audit actions and meta must be byte-identical; only the
   wrapping changes. `deleteLocked` calls `decideDelete({ tier: "admin", ... })` (the bulk path is already Admin-gated;
   `deleteDevice` passes its own `tier`, so pass `tier` as a parameter to keep it identical).
3. **Service `src/server/devices/bulk.ts`.**
   - `BULK_TX_LIMITS = { statementTimeoutMs: 10_000, lockTimeoutMs: 5_000 }` (code constants, as `IMPORT_TX_LIMITS`,
     `import.ts:123`). Each device runs `inTx(pool, async c => { set_config(...) ; <locked core> })` using the same
     `set_config` statement as `import.ts:165-168`.
   - Step result: `ok` → done; `Refusal` → skip `refusal.code`; thrown error with `txTimeout(err) === "lock"` → skip
     `busy`; `"statement"` → stop `busy` and log `{event:"device_bulk_timeout", action}` (no ids/PII). Any other error
     propagates (500; documented partial-write case).
   - `bulkAssign(pool, scope, actorSub, ids, v)`: pre-check the member with
     `select status from members where org_id = $1 and id = $2` (via `orgQuery`); not active/absent → return
     `{ ok:false, status:422, code:"member_not_assignable" }`, nothing written. Loop with `assignLocked`; a per-device
     `member_not_assignable` → `stop`. After the loop, if `done.length > 0`, one `withTx(pool, c =>
     writeNotifications(c, scope, actorSub, [deviceImportAssigned(v.memberId, done[0].id, done.length)]))`; on error
     log `{event:"device_bulk_notify_failed"}` and still return the report. Self-assign needs no code: `writeNotifications`
     drops the actor's own `sub` (consult finding 6).
   - `bulkTakeBack(pool, scope, actorSub, ids)`: `me = actorMemberId(pool, scope, actorSub)`; null → 422
     `not_allowed`. Per device `takeBackLocked`; on `placement_changed` run the device once more (as `takeBack`,
     `handoffs.ts:761-764`), then skip. No notification (single take-back sends none).
   - `bulkDelete(pool, scope, actorSub, ids)`: per device `deleteLocked`. No notification.
   - Ids are processed in request order: each transaction locks one device (plus its seat/room for take-back, in the
     existing `lockPlacement` order), so sorting adds no deadlock safety.
4. **Export.** In `export.ts` turn the devices SQL into `deviceSql(filter: string)` with `where d.org_id = $1 ${filter}`;
   `SPECS.devices.sql = deviceSql("")` (identical text to today). Add
   `exportSelectedDevices(pool, scope, ids): Promise<ExportResult>` using `deviceSql("and d.id = any($3::uuid[])")`,
   params `[cap + 1, ids]` with `cap = EXPORT_MAX_ROWS`, same read-only repeatable-read tx and `map`. The filter is a
   constant; ids are bound. Route computes `X-Export-Skipped = ids.length - rows.length`.
5. **Routes.** Four thin handlers in the order of the API contract; map service refusals with `apiError(status, code)`;
   200 → `Response.json(report, { headers: { "Cache-Control": "no-store" } })`. Export builds the response exactly like
   `src/app/api/export/[kind]/route.ts:16-23`.
6. **Error codes.** Add `bulk_empty`, `bulk_too_many` to `API_ERROR_CODES` and English copy in `src/ui/copy/api.ts`.
7. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; `pnpm test:db`
   locally if a DB is available (CI runs it).

Rules: **R1** routes import only `@/server/**` and `@/lib/**`; `bulk.ts` starts with `import "server-only"`;
validator and driver are pure lib. **R6** every query via `orgQuery` with `ctx.scope`; other-org ids are `not_found`.
**R7** gate first, 401/403 only from `withAuth`; all domain refusals 422; per-item failures are 200 skips. **R2** no
schema change. **R3** no new env (limits are code constants). **R5** tests above.

## Specialist input used
From `consult-api-platform-engineer.md`:
- Adopted R-1 (four POST routes under `/api/devices/bulk/*`, `force-dynamic`, no-store).
- Adopted R-2 (gate with `tier:"user"` + `canBulk` → 422 before pool/body; take-back actor-member check up front).
- Adopted R-3 (validator in `src/lib/validate/device-bulk.ts`, reuse `validateAssign`, length before dedupe, malformed
  UUID invalidates the request, dedupe keeping first order).
- Adopted R-4 codes `invalid_request`, `bulk_empty`, `bulk_too_many`, `member_not_assignable`, `unavailable`; body cap
  set to 131,072 bytes (not 64 KB) so a moderately oversized list still gets `bulk_too_many`.
- Adopted R-5 response shape (200, no 207, request order, skip codes from the single-device vocabulary + `busy`).
  Rejected the optional `inventoryNumber` per item (not needed by the contract, R4).
- Adopted R-6 shared cores; named `assignLocked` / `takeBackLocked` / `deleteLocked` (`deleteDevice` gets a locked core
  too so the bulk tx can set limits first).
- Adopted R-7 per-device transactions, `lock_timeout` 5 s → `busy`, overall 25 s budget → `busy`. Changed: statement
  timeout stops the run with `busy` and returns 200 with the partial report instead of 503, so the done list is never
  lost. Rejected sorting ids (one device per tx; no deadlock benefit).
- Adopted R-8 one notification after the loop via `deviceImportAssigned`, accepted notification-loss window (logged).
- Adopted R-9 export filter in `export.ts` and `X-Export-Skipped` header.
- Open questions resolved here: Q1 → 422 (`readJson` cannot distinguish a stream error anyway); Q2 → no audit marker
  (AC: "same audit row(s)"); Q3 → accept window (D130 does not require atomicity, only "not all-or-nothing"); Q4 → stop
  and mark the rest `member_not_assignable`; Q5 → 25 s, rest `busy`, no extra flag; Q6 → header kept; Q7 → codes live
  in the plan and tests (see Assumptions).

## Assumptions
- `withAuth` resolves the D86 super-admin grant to `ctx.tier === "admin"` (consult finding 2); no change there.
- The existing single take-back route answers 403 to a Manager (`take-back/route.ts:19`, `tier: "admin"`); changing it
  is out of scope (R4). Follow-up: align it with R7 (422 `not_allowed`).
- Partial writes on a 500 mid-run are possible; a retry is safe because already-done devices come back as skips
  (`device_owned` / `device_unowned` / `not_found`). SIM-128.1 should state this.
- Skip codes (`busy` etc.) are not `ApiErrorCode`s; SIM-128.1 adds UI copy for them.
- Spec DEV-14 does not list the request/skip codes; follow-up for a spec note, not edited here.
- Hotspots: SIM-127 (state DONE) edited `src/server/devices/devices.ts` `assignDevice` (notification line 557); expect a
  rebase if it is not merged yet. SIM-129 (DONE) may touch `src/lib/api/error.ts` / `src/ui/copy/api.ts`; rebase
  conflicts there would be list additions only.
- 1,000 sequential short transactions are expected to take a few seconds; the DB test checks the run stays under the
  budget with mostly-unknown ids.

## Blocking questions
None.

## Split proposal
None. Production code is roughly 400-450 lines (validator, driver, service, four thin routes, small refactors); the
rest is tests. If the implementer finds it exceeds one cycle, move **Export selected** (route + `exportSelectedDevices`
+ its tests) to a follow-up SIM-128.2 and record it in impl-log.
