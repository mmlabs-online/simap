Status: READY

# Plan — SIM-126.1: Confirm device CSV import: transaction, audit, notification

> Slice 2 of SIM-126. Ming approved the split and A1 (422 `not_allowed` for non-Admins) on 2026-12-03, so this plan
> follows the design outline in `work/tickets/SIM-126/plan.md` → `## Split proposal`. Slice 1 (parser, validator,
> template, dry run) is merged on `main`. **High path:** `db/migrations/**` (the new migration), so the plan-approval
> gate applies. The plan also takes in the SIM-126 review and security follow-ups and settles every question the
> consultants left open (decisions D-1 to D-6 under Approach).

## Scope summary
From `docs/spec-v1.md` **DEV-13** (D128, D129):
- l.494: "Only an Admin (including the D86 super-admin grant) imports; a Manager or User gets 422 `not_allowed` ..."
- l.505: "Create-only: one row = one new device. Import never edits or deletes an existing device."
- l.509-513: "an optional value ... that fails its validator is stored as null and the row gets a warning ... A `mac` or `serial` that duplicates an existing device of the org or another row of the file counts as invalid: null and a warning (D129) ... `expiry_date` and `note` on a row that ends with no owner are stored as null with a warning."
- l.518-521: "An `owner_email` that matches an active member of the org (case-insensitive, trimmed) assigns the device to that member exactly as DEV-07: in their inventory, not placed, no confirmation, with the row's expiry date and note. An empty `owner_email`, or one that matches no active member (unknown, never visited simap, deactivated), puts the device in the org inventory."
- l.525-527: "**Confirm** applies every row in one transaction, or nothing if any row fails at write time (SYS-02). Re-checks (uniqueness, member status) run inside the transaction; domain refusals are 409/422, never 401/403 (R7). Every query is org-scoped (R6)."
- l.528-529: "Audit (SYS-03): one `device.create` row per device and, for an assigned device, one `device.assign` row, so the DEV-11 history reads as if the device had been created and assigned by hand."
- l.530-532: "Notifications (NTF-01): each member who receives devices from an import gets one in-app notification for that import ("N devices assigned to you"), linking to My Portal → My devices (POR-03), written in the same transaction. The importing Admin gets none for devices assigned to themselves."
- NTF-01 Devices bullet, l.1005-1006: "devices were assigned to me by a CSV import (DEV-13, D128: one notification per member per import, "N devices assigned to you", linking to My devices)".
- SYS-03 l.921: "Every change writes an audit row in the same transaction: actor `sub`, action, entity, id, small meta."
- `work/decisions.md` D128: "Dry run writes nothing; confirm is one transaction, all or nothing (SYS-02, R7, R6). Audit `device.create` + `device.assign`. Each receiving member gets one NTF-01 notification per import." D129 (1): duplicate MAC/serial "is stored as null with a warning, and the device is still created".
- CLAUDE.md R2 (forward-only, expand then contract), R6, R7.
- Follow-ups carried in from SIM-126:
  - `review.md`: "`finalizeImportRows` must return the final per-row values with D129 duplicates and `no_owner` expiry/note nulled ...; add tests that assert the nulled values at that point."
  - `security-review.md`: "set a local `statement_timeout`/`lock_timeout` and take the advisory lock ... Keep the same gate placement ... Keep the bulk insert on bound `unnest` arrays", and "no column names from the CSV header".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin (incl. D86) confirms. A Manager or User gets 422 `not_allowed` before the body is read or the DB is touched. 401/403 come only from the wrapper. | `import-routes.test.ts` › "confirm: User and Manager get 422 not_allowed with no database access and the body unread", › "confirm: Admin and the D86 grant pass the gate (503 without a database)", › "no Authorization -> 401 on every handler", › "handlers are wrapped (WITH_AUTH_MARK)" |
| 2a | Confirm creates every device in one transaction. | `import-confirm.db.test.ts` › "Admin confirm creates every row: matched owner assigned with expiry and note, others in inventory with null holding" |
| 2b | Any row error at confirm time → 422 `import_invalid`, nothing written. | › "any row error at confirm time -> 422 import_invalid; devices, device audit rows and notifications unchanged" |
| 2c | A unique-constraint race → 409 after rollback, nothing written. | › "a concurrent single create of the same inventory_no -> 409 inventory_number_taken; nothing from the file written" |
| 3a | `owner_email` matching an active member assigns as DEV-07; otherwise inventory. | Test 2a, plus `device-import.test.ts` › "final rows: matched owner -> ownerId with expiry and note; unmatched, ambiguous or empty -> ownerId null, expiry and note null" |
| 3b | A member deactivated since the dry run → inventory, with a warning in the 201 response. | `import-confirm.db.test.ts` › "member deactivated after the dry run -> inventory, owner_not_found (+ no_owner) warnings in the 201 report" |
| 3c | D129 duplicates and no-owner expiry/note are stored as null (security/review follow-up). | `device-import.test.ts` › "final rows: …" cases (Tests table); `import-confirm.db.test.ts` › "stored values: D129 duplicate mac/serial and no-owner expiry/note are null in devices" |
| 4 | One `device.create` per device and one `device.assign` per assigned device; DEV-11 history shows create before assign. | › "audit: one device.create per device, one device.assign per assigned device, meta as createDevice/assignDevice, actor_sub = importer"; › "DEV-11 history pages assign then create (limit 1 cursor); holder_since = the assign row" |
| 5 | Each receiving member other than the importer gets exactly one notification per import, linking to My devices. | › "notifications: one device_import_assigned per receiving member with count and first device; none for a self-assigning importer; a super-admin importer notifies every receiver"; `notifications-state.test.ts` › "device_import_assigned links to the portal devices tab"; `notifications.test.ts` › "deviceImportAssigned event" and › "toNotificationDto keeps a positive integer count only" |
| 6 | Migration is expand-only (old kinds still pass, unknown kinds rejected) and has a README rollback note. | `pnpm schema:check` › "23 device_import_assigned accepted", › "23 every previous kind still accepted", › "23 unknown kind still refused"; `import-confirm.db.test.ts` asserts the stored kind; README entry present (read) |
| — | Concurrency: two imports serialize; lock wait over the limit → 409 `import_busy` (D-3). | › "two confirms of the same file in parallel: one 201, the other 422 import_invalid; devices created once"; › "import lock held by another session past lock_timeout -> 409 import_busy, nothing written"; › "member row locked by another session past lock_timeout -> 409 import_busy"; `pg-error.test.ts` › "txTimeout maps 55P03 and 57014" |
| — | R6: every query is org-scoped. | › "another org's member email does not assign and its inventory_no does not conflict"; reviewer reads that every new query goes through `orgQuery` |
| — | No SQL column or identifier comes from the CSV (security follow-up). | Reviewer reads `src/server/devices/import.ts`: the insert SQL is a module constant. The only `${…}` interpolations stay the two from slice 1 (the `taken` column union and the constant lock clause). |

## Ming verification after merge
None. The page is SIM-126.2. After SIM-126.2 ships, Ming can import a real file in the hosted app and check the bell
notification as the receiving member.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `db/migrations/20261204090000_notification_device_import.sql` (new) | `set local lock_timeout = '5s'`; drop and re-add `notifications_kind_check` with the 11 kinds from `20261203150000_notifications.sql:18-21` plus `device_import_assigned` | NTF-01 kind, R2 | **yes** |
| `db/migrations/README.md` | Entry after l.148 in house style: ticket, file, rule IDs, "Forward-only, expand-only", rollback note | R2 | **yes** (`db/migrations/**`) |
| `scripts/schema-check.mjs` | New section `// 23 notification device import (SIM-126.1)` before `// extras` (l.2008), reusing `ntfIns` (l.1815) | migration check | no |
| `src/lib/notifications/types.ts` | Add `"device_import_assigned"` to `NOTIFICATION_KINDS` (l.2-14); `count?: number` on `NotificationPayload` (l.43) | NTF-01 | no |
| `src/lib/notifications/build.ts` | `deviceImportAssigned(memberId, deviceId, count)` builder; `toNotificationDto` (l.163) keeps `count` only when it is a positive integer | NTF-01, DTO allow-list | no |
| `src/lib/notifications/notifications.test.ts` | Builder and DTO `count` tests | R5 | no |
| `src/ui/copy/notifications.ts` | `device_import_assigned` sentence in `kinds` (forced by `satisfies` at l.56) | D36 | no |
| `src/ui/notifications/notifications-state.ts` | `case "device_import_assigned": return portalTabHref(PORTAL, "devices");` in `notificationHref` (l.26-48) | spec l.531 | no |
| `src/ui/notifications/notifications-state.test.ts` | Link test for the new kind (the text test at l.92 iterates `NOTIFICATION_KINDS` and covers it already) | R5 | no |
| `src/lib/devices/import.ts` | Add `ImportCreateRow` (final per-row values) and `ImportOutcome = { report, rows }` | shared type for the validator and the service | no |
| `src/lib/validate/device-import.ts` | `finalizeImportRows` (l.157-217) returns `ImportOutcome`: the existing report plus the final rows to write | review follow-up | no |
| `src/lib/validate/device-import.test.ts` | `run` helper (l.32-35) unpacks `{report, rows}`; new "final rows" cases; the l.95 case also asserts the nulled values (review nit) | R5 | no |
| `src/server/devices/pg-error.ts` | `txTimeout(err): "lock" \| "statement" \| null` (`55P03` → lock, `57014` → statement) | D-3 | no |
| `src/server/devices/pg-error.test.ts` | Mapper test | R5 | no |
| `src/server/devices/tx.ts` | Add `"import_invalid"` to the `Refusal.code` union (l.15-26), so `refuse(422, "import_invalid")` aborts inside `inTx` | 422 inside the transaction | no |
| `src/server/devices/import.ts` | Extract `prepareImport(bytes, now)` (shared decode/parse/header/phase 1, used by `dryRunImport` and confirm). Add `confirmImport(...)`, `IMPORT_TX_LIMITS`, and a constant SQL for the bulk inserts. `dryRunImport` uses `.report`. | the confirm service | no |
| `src/server/devices/import-confirm.db.test.ts` (new) | `pnpm test:db` cases for confirm | R5 | no |
| `src/app/api/devices/import/route.ts` (new) | `POST /api/devices/import`: gate → pool → `readBytes` → `confirmImport` → 201 | the endpoint | no |
| `src/app/api/devices/import/import-routes.test.ts` | Mock `confirmImport` in the `vi.mock` at l.9; add the confirm route cases | R5, R7 | no |
| `src/lib/api/error.ts` | Add `"import_busy"` after `import_invalid` (l.95) | D-3 | no |
| `src/ui/copy/api.ts` | `import_busy: "Another import or device change is in progress. Try again in a moment."` (forced by `satisfies`) | D36 | no |

`src/server/http/**` stays unchanged. The gate lives in the route handler, as in slice 1.

## Data model / migration
`db/migrations/20261204090000_notification_device_import.sql`. The name sorts after the latest file,
`20261203200000_seat_set_art.sql`. The runner wraps each file in its own transaction and refuses `begin`/`commit`
(consult-database-optimizer).
```sql
-- SIM-126.1 (DEV-13, D128, NTF-01): notification kind for devices assigned by a CSV import. Expand-only: the check
-- accepts a superset of the previous kinds, and the previous image never writes the new one.
set local lock_timeout = '5s';
alter table notifications drop constraint notifications_kind_check;
alter table notifications add constraint notifications_kind_check check (kind in (
  'seat_request_approved', 'seat_request_rejected', 'seat_assigned', 'seat_released',
  'device_transfer_waiting', 'device_return_confirmed', 'device_extension_approved', 'device_extension_rejected',
  'work_seat_request', 'work_device_return', 'work_device_extension',
  'device_import_assigned'));
```
- No new table or column. `entity_type 'device'` is already allowed. The payload `{"count": n}` with n ≤ 1,000 is far
  below the 1024-byte check.
- Lock: `ACCESS EXCLUSIVE` on `notifications` for the validation scan. The table is small (30-day retention), so this
  is acceptable. `not valid` + `validate` would gain nothing here, because the runner holds the lock until the file
  commits.
- Downgrade/rollback: the migration is forward-only. The previous image keeps working, because it never writes the new
  kind and its reader shows unknown kinds as generic text with no link (`notifications-state.ts:46,59`). If the feature
  is withdrawn, a later migration narrows the check after deleting those rows.
- README entry (after l.148): "Notification kind device_import_assigned (SIM-126.1,
  `20261204090000_notification_device_import.sql`, DEV-13, D128, NTF-01): `notifications_kind_check` re-created with
  the 11 previous kinds plus `device_import_assigned`. Forward-only, expand-only. Rollback note: the previous image
  never writes the kind and shows unknown kinds as generic text."
- No schema change to `devices` or `audit_log`. The rows use existing columns. Inventory rows have null holding values,
  which satisfies `devices_unowned_no_holding_check` (`20261125120000_device_lifecycle.sql:29`).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/devices/import` | As the dry run: raw body, `Content-Type: text/csv` or `text/plain`, ≤ 1 MB, UTF-8 (BOM optional) | **201** `ImportReport` recomputed inside the transaction: `{ okToImport: true, rows, errors: [], warnings: Issue[], summary: { create, assign, inventory } }`, `Cache-Control: no-store` | 401/403 (wrapper only); 422 `not_allowed`; 503 `unavailable` (no DB, or statement timeout, D-3); 400 `invalid_request` (stream read failed); 422 `import_not_csv` / `import_too_large` / `import_bad_csv` / `import_bad_header` / `import_no_rows` / `import_too_many_rows` (same as the dry run); **422 `import_invalid`** (any row error at confirm time; no row detail); **409 `inventory_number_taken` / `mac_taken` / `serial_taken`** (unique race, after rollback); **409 `import_busy`** (lock wait over `lock_timeout`, D-3) | Admin (incl. the D86 grant): `withAuth({tier:"user"})` + `canCreate(ctx.tier)` as the first line |

- Response naming (D-5): the 201 body has the same type as the dry-run report (`ImportReport`,
  `src/lib/devices/import.ts:58`). SIM-126.2 then renders one summary and warnings type for both steps.
  `summary.create` = devices written, `assign` = devices assigned, `inventory` = `create - assign`. `warnings` is the
  in-transaction list, so it includes `owner_not_found` (plus `no_owner` for dropped expiry/note) for a member
  deactivated since the dry run.
- Every refusal writes nothing. The 401/403 codes stay before every side effect (R7), and `apiFetch` re-sends only on
  401/403 (`src/lib/api/fetch.ts:57`), so a 409/422/503 is never replayed.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/device-import.test.ts` › "final rows: rows with any error are excluded; name, type and inventory_no are non-null strings" | AC2b input, types |
| › "final rows: D129 duplicate mac/serial (org or file, every occurrence) are null; the row is still created" | AC3c, D129, A4 of SIM-126 |
| › "final rows: matched owner -> ownerId with expiry and note; unmatched, ambiguous or empty -> ownerId null, expiry and note null" | AC3a/3c |
| › "final rows: invalid optional values are null (mac, serial, manufacturer, brand, expiry_date, note)" | spec l.509 |
| › "final rows: values kept as normalized (lower-case mac, note CRLF -> LF, unguarded name, type as typed)" | DEV-01/DEV-07 validators |
| › "final rows and summary agree: rows.length = summary.create; rows with ownerId = summary.assign" | no drift between report and write |
| existing › "mac or serial taken in the org or repeated in the file -> null + duplicate warning, row still imported (D129)" now also asserts the nulled `mac`/`serial` in `rows` | review nit |
| `src/server/devices/pg-error.test.ts` › "txTimeout maps 55P03 to lock and 57014 to statement; other codes and non-objects to null" | D-3 |
| `src/lib/notifications/notifications.test.ts` › "deviceImportAssigned: kind, device entity, payload {count}" | NTF-01 |
| › "toNotificationDto keeps a positive integer count only (drops 0, -1, 1.5, '3')" | DTO allow-list |
| `src/ui/notifications/notifications-state.test.ts` › "device_import_assigned links to the portal devices tab" (`/portal?tab=devices`, for any entity) | spec l.531 |
| (existing) › "every kind has text …" covers the new copy through `NOTIFICATION_KINDS` | D36 |
| `src/app/api/devices/import/import-routes.test.ts` › "no Authorization -> 401 on every handler" (extend to the confirm POST) | wrapper |
| › "confirm: User and Manager get 422 not_allowed with no database access and the body unread" | AC1, R7 |
| › "confirm: Admin and the D86 grant pass the gate (503 without a database)" | AC1, D86 |
| › "confirm: wrong content-type -> 422 import_not_csv; over 1 MB -> 422 import_too_large; service not called" | input |
| › "confirm: 201 report with no-store (service mocked)" | contract |
| › "confirm: service refusals pass through (422 import_invalid, 409 inventory_number_taken, 409 import_busy, 503 unavailable)" | contract |
| › "handlers are wrapped (WITH_AUTH_MARK)" (extend to the confirm POST) | R7 |
| `src/server/devices/import-confirm.db.test.ts` › "Admin confirm creates every row: matched owner assigned with expiry and note, others in inventory with null holding" | AC2a, AC3a |
| › "stored values: D129 duplicate mac/serial and no-owner expiry/note are null in devices" | AC3c |
| › "any row error at confirm time -> 422 import_invalid; devices, device audit rows and notifications unchanged" | AC2b |
| › "member deactivated after the dry run -> inventory, owner_not_found (+ no_owner) warnings in the 201 report" (dry run → deactivate → confirm) | AC3b |
| › "audit: one device.create per device, one device.assign per assigned device, meta as createDevice/assignDevice, actor_sub = importer" | AC4 |
| › "DEV-11 history pages assign then create (limit 1 cursor); holder_since = the assign row" (`listDeviceHistory`) | AC4 |
| › "notifications: one device_import_assigned per receiving member with count and first device; none for a self-assigning importer; a super-admin importer notifies every receiver" | AC5 |
| › "a concurrent single create of the same inventory_no -> 409 inventory_number_taken; nothing from the file written" | AC2c, all-or-nothing at write time |
| › "two confirms of the same file in parallel: one 201, the other 422 import_invalid; devices created once" | serialization, D-4 |
| › "import lock held by another session past lock_timeout -> 409 import_busy, nothing written" | D-3 |
| › "member row locked by another session past lock_timeout -> 409 import_busy" | D-3, the `for share` wait |
| › "another org's member email does not assign and its inventory_no does not conflict" | R6 |
| › "1,000-row confirm (all assigned to 3 members) completes; 3 notifications, 2,000 audit rows" | size, statement timeout |
| `scripts/schema-check.mjs` › "23 device_import_assigned accepted", › "23 every previous kind still accepted", › "23 unknown kind still refused (23514 notifications_kind_check)" | AC6 |

## Approach
1. **Validator returns the final values** (review follow-up). In `src/lib/devices/import.ts` add:
   ```ts
   export type ImportCreateRow = { row: number; name: string; type: string; inventoryNumber: string;
     mac: string | null; serial: string | null; manufacturer: string | null; brand: string | null;
     ownerId: string | null; expiresOn: string | null; note: string | null };
   export type ImportOutcome = { report: ImportReport; rows: ImportCreateRow[] };
   ```
   - In `finalizeImportRows`, record per row whether mac/serial got a `duplicate` warning, and the resolved `ownerId`
     (exactly one id in `facts.owners`, else null).
   - After the error pass, map the error-free rows, in file order, to `ImportCreateRow`:
     - a duplicated mac/serial → null;
     - `ownerId === null` → `expiresOn` and `note` null.
   - The required fields are non-null for an error-free row. Narrow them with a guard, not `!`, so a future change
     cannot write null.
   - The summary is computed from `rows`, so the report and the write cannot disagree.
   - `dryRunImport` returns `.report`; its behaviour is unchanged.
2. **Shared prefix** (api consult). `prepareImport(bytes, now)` in `src/server/devices/import.ts` holds the current
   `dryRunImport` lines 84-90 (decode → parse → header → phase 1). It returns the refusal or `phase1`, so the two
   endpoints share every whole-file 422 code.
3. **`confirmImport(pool, scope, actorSub, bytes, now, limits = IMPORT_TX_LIMITS)`**, with
   `IMPORT_TX_LIMITS = { statementTimeoutMs: 30_000, lockTimeoutMs: 5_000 }`. Tests pass a short `lockTimeoutMs`.
   - `prepareImport`; a refusal returns before any connection is taken.
   - `inTx(pool, async (c) => …)`, in this order (D-2):
     1. `select set_config('statement_timeout', $1, true), set_config('lock_timeout', $2, true)` with bound strings
        from the numbers. This is transaction-local and overrides the pool's 5 s default (`src/server/db/pool.ts:18`).
     2. Advisory lock through `orgQuery`:
        `select pg_advisory_xact_lock(hashtextextended('simap.device_import:' || o.org_id::text, 0)) from (select $1::uuid as org_id) o where o.org_id = $1::uuid`.
        This is the same form as `src/server/chat/chat.ts:83`.
     3. `loadImportFacts(c, scope, phase1.keys, { lock: true })`: members `for share of m`, ordered by id. This is
        the same lock order as `assignDevice` (member, then device), so a concurrent `deactivateMember` waits for the
        import, or the import waits ≤ 5 s and gets `import_busy`.
     4. `finalizeImportRows(phase1, facts)`. If there are any errors, `throw refuse(422, "import_invalid")` and
        nothing is written.
     5. Pre-generate ids with `randomUUID()` from `node:crypto`. One devices insert on bound arrays (constant SQL,
        no interpolation):
        ```sql
        insert into devices (id, org_id, name, type, inventory_number, mac, serial, manufacturer, brand,
                             owner_id, holding_note, holding_expires_on)
        select r.id, o.org_id, r.name, r.type, r.inv, r.mac, r.serial, r.manufacturer, r.brand,
               r.owner_id, r.note, r.expires_on
        from (select $1::uuid as org_id) o
        cross join unnest($2::uuid[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[],
                          $9::text[], $10::uuid[], $11::text[], $12::date[])
          as r(id, name, type, inv, mac, serial, manufacturer, brand, owner_id, note, expires_on)
        where o.org_id = $1::uuid
        ```
        `seat_id` stays null and `role` takes its default `secondary`, so the deferred primary-owner trigger does not
        fire and the device sits "in their inventory, not placed" (spec l.519). The FK `devices_owner_fkey (org_id,
        owner_id)` also pins owners to the scope org.
     6. One `audit_log` insert on bound arrays, using the same subselect guard as `writeAudit`
        (`src/server/audit/write.ts:22-24`):
        `insert into audit_log (org_id, actor_sub, action, entity, entity_id, meta, created_at) select o.org_id, $2::uuid, a.action, 'device', a.entity_id, a.meta, now() + case when a.action = 'device.assign' then interval '1 microsecond' else interval '0' end from (select $1::uuid as org_id) o cross join unnest($3::text[], $4::uuid[], $5::jsonb[]) as a(action, entity_id, meta) where o.org_id = $1::uuid`.
        - Create meta = `{ inventoryNumber, ownerId: null }` (as `devices.ts:422`).
        - Assign meta = `{ memberId, note, expiresOn, inventoryNumber }` (as `devices.ts:547-552`).
        - The `+1µs` makes DEV-11 (`order by created_at desc, id desc`, `.US` cursor at `history.ts:16,82`) list
          create before assign. `holder_since` (`max(created_at)` of `device.assign`) stays correct (database
          consult).
     7. Group the created rows that have an `ownerId`, in file order, and build one `deviceImportAssigned(memberId,
        firstDeviceId, count)` per member. Call `writeNotifications(c, scope, actorSub, events, now)` last
        (`src/server/notifications/write.ts:17`). It drops the importer's own row (`m.sub <> $2`) and sends
        `pg_notify` on commit. A super-admin importer has no member row, so every receiver is notified.
     8. Return the outcome's `report`.
   - Wrap the `inTx` call: on a thrown error, `txTimeout(err)` → `"lock"` gives `{status: 409, code: "import_busy"}`,
     `"statement"` gives `{status: 503, code: "unavailable"}`, anything else is rethrown (the wrapper logs `{event,
     code}` and returns 500). `inTx` already turns `Abort` into the refusal, and 23505 on the three device unique
     indexes into 409 `inventory_number_taken` / `mac_taken` / `serial_taken` via `deviceConflict` after the rollback
     (`tx.ts:39-50`).
4. **Route** `src/app/api/devices/import/route.ts`: a copy of `dry-run/route.ts`, with `confirmImport(pool, ctx.scope,
   ctx.sub, body.bytes, new Date())`, 201 and `no-store`. `dynamic = "force-dynamic"`. The gate stays the first line
   (R7).
5. **Notification plumbing**: kind, payload `count`, builder, DTO allow-list, copy and link. Copy:
   `(p) => p.count === 1 ? "1 device was assigned to you." : p.count ? \`${p.count} devices were assigned to you.\` : "Devices were assigned to you."`.
6. **Migration + README + schema-check section 23.** Run `pnpm migrate` and `pnpm schema:check` against the compose DB.
7. **Rules.**
   - R1: no new cross-layer import. Only the route imports `src/server/devices/import.ts`; the lib files import only
     lib.
   - R2: the migration is expand-only, never edits an applied file, and has a README rollback note.
   - R3: no new env.
   - R6: every query goes through `orgQuery`, and `members.tier` is not read.
   - R7: step 4; no 401/403 after the gate.
   - Logs: none added. Never log emails, cell values or notes.
   - Security: no CSV header or cell ever reaches SQL text. Header names map only to the fixed
     `DEVICE_IMPORT_COLUMNS` index (`device-import.ts:25-36`). Every value travels as a bound array element.
8. Run the Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`), plus
   `pnpm test:db` and `pnpm schema:check` locally.

**Decisions on the consultants' open questions:**
- **D-1 Deactivated owner warning.** Reuse `owner_not_found`. No new code. The spec (l.520) groups "deactivated" with
  the other unmatched emails, the dry run already reports a deactivated member this way (SIM-126 DB test "deactivated
  member's email -> owner_not_found"), and the Admin's action is the same either way. Dropped expiry/note on that row
  also get `no_owner`, as in the dry run.
- **D-2 Order inside the transaction:** timeouts → advisory lock → facts (members `for share`) → validate → devices →
  audit → notifications.
- **D-3 Timeout mapping.**
  - `55P03` (`lock_not_available`, from the advisory lock or the member `for share` wait past 5 s) → **409
    `import_busy`**. This is contention with another import or a member/device change, and a retry later succeeds. The
    repo precedent is 409 `sync_in_progress` (`src/app/api/members/sync/route.ts:80`).
  - `57014` (`query_canceled`, statement timeout of 30 s) → **503 `unavailable`**, the existing code. That is a
    capacity problem, not a conflict the Admin can resolve.
  - Both come after the rollback, write nothing, are not 401/403 (R7), and are not re-sent by `apiFetch`.
- **D-4 Concurrent imports.** The per-org advisory lock serializes them. The second one re-reads its facts after the
  first commits, sees its own inventory numbers taken, and gets 422 `import_invalid`. If it waits past 5 s, it gets
  409 `import_busy`. The DB test asserts exactly one 201 and one 422 for a fast first import. There is no
  `Idempotency-Key` (out of scope). SIM-126.2 disables the button while the request runs and re-runs the dry run on
  `import_invalid`.
- **D-5 Response naming.** The 201 body is the recomputed `ImportReport` (see API contract) instead of a new
  `{created, assigned, …}` shape: one type for both steps.
- **D-6 Race codes.** Use the existing `inventory_number_taken` / `mac_taken` / `serial_taken` from `deviceConflict`,
  not the consult's `inventory_taken`. The UI already has copy for them, and the dry-run issue code `inventory_taken`
  is a row code, not an API error code.

## Specialist input used
- **api-platform-engineer** (SIM-126.1):
  - Adopted:
    - copy the dry-run route;
    - extract the shared parse prefix;
    - 422 `import_invalid` with no row detail, with the earlier codes unchanged;
    - `import_invalid` in the refusal union;
    - the R7 order;
    - no `Idempotency-Key`; the UI disables the button;
    - map `55P03` (D-3);
    - check the 30 s timeout on 1,000 rows (DB test).
  - Adjusted:
    - response naming: the `ImportReport` type, not `created/assigned` (D-5);
    - race codes: the existing `inventory_number_taken` (D-6).
  - Not adopted:
    - reading the importer's member id with `actorMemberId`. `writeNotifications` already drops the actor by `sub`,
      and that also covers super-admins.
- **database-optimizer** (SIM-126.1):
  - Adopted:
    - migration name and style, README entry, drop + add of the check;
    - explicit `unnest` casts;
    - the `orgQuery` subselect guard;
    - create `now()`, assign `now() + 1µs`;
    - `set local` timeouts first (via `set_config(..., true)` so the values are bound);
    - advisory lock, then members `for share`, then inserts;
    - pre-generated ids;
    - `writeNotifications` last;
    - the extra DB cases (history paging, migration, rollback leaves no notifications, two concurrent imports).
  - `55P03` → 409 `import_busy`, and `57014` → 503 (D-3).
- **SIM-126 consults** (database-optimizer, api-platform-engineer): the parent plan already folded them into the
  outline. Nothing new beyond the above.

## Assumptions
- A1 (approved by Ming 2026-12-03): non-Admins get 422 `not_allowed` from the in-handler gate.
- A2: the confirm request carries the same file as the dry run. The server keeps no dry-run state, and confirm trusts
  only its own in-transaction re-check (spec l.526).
- A3: a member who is both the importer and a receiver gets no notification. Their devices are still assigned and
  audited (spec l.532).
- A4: the notification's entity is the member's first device in file order (`entity_type 'device'`). The link ignores
  the entity and always opens My devices (spec l.531), so a later delete of that device does not matter.
- A5: the audit meta matches the manual paths exactly, with no `source: "import"` marker. The spec asks that history
  "reads as if the device had been created and assigned by hand". A marker would be a new requirement.
- A6: the D86 super-admin `access.super_admin` row the wrapper writes on every POST (SIM-126 A6) still happens before
  the handler. The DB tests count only domain rows (`devices`, `device.*` audit, `notifications`).
- A7: `IMPORT_TX_LIMITS` is a code constant, not env (R3: no config needed). The 5 s lock wait fits in the request.
- A8: the SIM-126 nit on the `parse.ts` doc comment ("row 1") is not fixed here (R4). It stays a follow-up for whoever
  next edits `src/lib/csv/parse.ts` (SIM-094).
- Hotspots: no ticket is `IN_PROGRESS`, `REVIEW` or `DONE`. Later conflicts to expect:
  - SIM-127 (BACKLOG, depends on this ticket) will edit `src/lib/notifications/types.ts`, `build.ts`,
    `src/ui/copy/notifications.ts`, `notifications-state.ts` and probably add another kind migration. It should start
    from this ticket's merged state.
  - SIM-126.2 consumes `POST /api/devices/import` and the new `import_busy` code.

## Blocking questions
None. A1 and the split are approved. D-1 to D-6 follow the spec and the approved outline. Ming can overturn D-3
(e.g. 503 for both timeouts) at the plan gate at the cost of one line in `confirmImport` and its test.

## Split proposal
None. This is slice 2 of SIM-126. Estimate: about 300 production lines (service ~150, validator ~40, notification
plumbing ~40, route ~30, migration/README ~25, schema-check ~30) plus about 450 test lines. That fits one cycle.
