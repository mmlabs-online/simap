Status: READY

# Plan — SIM-124: Bulk import devices from CSV: template, parse, dry run and apply API

> **Split (see `## Split proposal`).** This plan covers **slice 1 only**: shared CSV parser, row validator, template
> endpoint and dry run endpoint (reads only, no schema change). Confirm, the migration, audit and notifications move to
> a proposed follow-up **SIM-124.1**, outlined at the end so Ming approves the whole design in one round.
>
> **Decision for Ming's approval (auth status for non-Admins):** a Manager or User gets **422 `not_allowed`**, as the
> spec says. It is not the wrapper's 403 `forbidden`. See Approach step 1 and Assumption A1.

## Scope summary
From `docs/spec-v1.md` **DEV-13** (D128, D129):
- l.494: "Only an Admin (including the D86 super-admin grant) imports; a Manager or User gets 422 `not_allowed` and sees no import entry on the Devices page."
- l.496-498: "A template is downloadable: CSV, UTF-8 with BOM and CRLF line endings (as the DSH-02 export, D27), a header row and one example row. Columns, in order: `name`, `type`, `inventory_no`, `mac`, `serial`, `manufacturer`, `brand`, `owner_email`, `expiry_date`, `note`."
- l.499-500: "Input is a CSV file only: no `.xlsx` and no new dependency (D119, D120). At most 1,000 data rows and 1 MB per file; a larger file is refused as a whole (422) before any row is checked."
- l.501-502: "CSV parsing uses one shared helper in `src/lib/` (pure code, R1), shared with ROO-04 (SIM-094); whichever ticket lands first writes it."
- l.505-506: "Create-only ... Every value is checked with the same validators as DEV-01 and DEV-07 (`src/lib/validate/`)."
- l.507-508: "**Row errors**: `name`, `type` or `inventory_no` missing or invalid; `inventory_no` already used by a device of the org, or repeated in another row of the file."
- l.509-513: "an optional value (`mac`, `serial`, `manufacturer`, `brand`, `expiry_date`, `note`) that fails its validator is stored as null and the row gets a warning ... A `mac` or `serial` that duplicates an existing device of the org or another row of the file counts as invalid: null and a warning (D129) ... `expiry_date` and `note` on a row that ends with no owner are stored as null with a warning."
- l.514-515: "A `type` not in the org's device type catalog is accepted as free text (D61) with a warning."
- l.518-521: "An `owner_email` that matches an active member of the org (case-insensitive, trimmed) assigns the device ... An empty `owner_email`, or one that matches no active member ..., puts the device in the org inventory. A non-empty unmatched email gets a warning, not an error."
- l.524: "**Dry run** first: lists every row error and warning (row number, column, reason) and writes nothing."
- l.526-527: "domain refusals are 409/422, never 401/403 (R7). Every query is org-scoped (R6)."
- `work/decisions.md` D129: "a `mac` or `serial` in a device import that duplicates an existing device of the org or another row is stored as null with a warning, and the device is still created".
- CLAUDE.md R7: "Route handlers return 401/403 auth codes ... only from the auth wrapper, before any side effect ... Domain refusals use 409/422 (e.g. `not_allowed`)."

Slice 1 implements ticket AC 1 (template and dry run), 2, 3, 4. AC 5 and 6 (confirm, audit, notifications) are SIM-124.1.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin (incl. the D86 grant) can download the template or dry run. A Manager or User gets 422 `not_allowed` before the body is read or the DB is touched. No auth → 401, deactivated → 403 `member_deactivated` (wrapper). | `import-routes.test.ts` › "User and Manager get 422 not_allowed with no database access and the body unread", › "Admin and the D86 super-admin grant pass the gate", › "no Authorization -> 401", › "handlers are wrapped (WITH_AUTH_MARK)" |
| 2a | A file over 1 MB is refused whole with 422 `import_too_large` (declared content-length and streamed). | `import-routes.test.ts` › "over 1 MB -> 422 import_too_large (header and streamed)" |
| 2b | A file over 1,000 data rows is refused whole with 422 `import_too_many_rows` before any row is checked. | `parse.test.ts` › "1,000 rows ok, 1,001 -> too_many_rows"; `import-routes.test.ts` › "1,001 rows -> 422 import_too_many_rows, service not called" |
| 2c | The template round-trips through the parser. | `src/lib/devices/import.test.ts` › "template round-trips through parseCsv (header and example row)"; `import-routes.test.ts` › "template: BOM, CRLF, headers (text/csv, attachment, nosniff, no-store)" |
| 3 | Row errors: `name`/`type`/`inventory_no` missing or invalid, `inventory_no` taken in the org or repeated in the file. Invalid optional values (incl. duplicate MAC/serial, D129) are nulled with a warning. Type outside the catalog → warning. Non-empty unmatched `owner_email` → warning. `expiry_date`/`note` with no owner → null + warning. | `device-import.test.ts` (row validator cases listed under Tests) + `import.db.test.ts` › "DB facts: taken inventory/mac/serial, catalog match via device_type_key, active-member email match" |
| 4 | The dry run returns every error and warning (row, column, code) and writes nothing. | `import.db.test.ts` › "dry run writes nothing (devices, audit_log, notifications counts unchanged)" and › "report lists every error and warning with row and column"; `import-routes.test.ts` › "Admin dry run -> 200 report, no-store" |
| — | R6: every query is org-scoped; another org's devices/members/types do not count. | `import.db.test.ts` › "another org's inventory_no, MAC, email and type are ignored" |

## Ming verification after merge
None. The import page is SIM-124.2. After SIM-124.2, Ming can try a real Excel-saved CSV (Windows, UTF-8 BOM) in the
hosted app.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/csv/parse.ts` (new) | `decodeCsv(bytes)` (UTF-8 `fatal: true`, strips BOM) and `parseCsv(text, {maxRows})`: RFC 4180 (quotes, `""`, quoted CR/LF, CRLF or LF line ends). Returns `{ok, header, records:{row, cells}[]}` or `{ok:false, code}`. Shared with SIM-094. | spec l.501 | no |
| `src/lib/csv/parse.test.ts` (new) | Parser unit tests | R5 | no |
| `src/lib/devices/import.ts` (new) | `DEVICE_IMPORT_COLUMNS`, `DEVICE_IMPORT_LIMITS {maxRows: 1000, maxBytes: 1_048_576}`, `deviceImportTemplate()` (via `toCsv` in `src/lib/export/csv.ts:24`), `DEVICE_IMPORT_FILENAME`, report types (`ImportIssue`, `ImportReport`, `ImportRow`) and issue code unions | template + shared types for SIM-124.1/.2 | no |
| `src/lib/devices/import.test.ts` (new) | Template tests | R5 | no |
| `src/lib/validate/device.ts` | Export the private single-value helpers `text` (l.86), `optText` (l.94), `noteText` (l.104), `expiry` (l.180) under the names `deviceText`, `deviceOptText`, `deviceNote`, `deviceExpiry`. Behaviour unchanged. | spec l.506: same validators as DEV-01/DEV-07 | no |
| `src/lib/validate/device-import.ts` (new) | Pure row validator: `mapImportHeader(header)`, `normalizeImportRows(records, today)` (phase 1, format), `finalizeImportRows(rows, facts)` (phase 2, DB facts, in-file duplicates, owner, holding) → `ImportReport` | spec l.505-521 | no |
| `src/lib/validate/device-import.test.ts` (new) | Row validator unit tests | R5 | no |
| `src/server/devices/import.ts` (new) | `import "server-only"`. `loadImportFacts(c, scope, keys, {lock})` (org-scoped `orgQuery` reads; `lock` unused in slice 1, used by SIM-124.1) and `dryRunImport(pool, scope, bytes, now)` → `Result<ImportReport>` or a whole-file refusal | dry run | no |
| `src/server/devices/import.db.test.ts` (new) | `pnpm test:db` cases | R5 | no |
| `src/app/api/devices/import/template/route.ts` (new) | `GET`, admin gate, CSV download | spec l.496 | no |
| `src/app/api/devices/import/dry-run/route.ts` (new) | `POST`, admin gate, `readBytes` → `dryRunImport` | spec l.524 | no |
| `src/app/api/devices/import/import-routes.test.ts` (new) | Route tests (auth, gate, caps, headers) | R5, R7 | no |
| `src/lib/api/error.ts` | Add `import_not_csv`, `import_too_large`, `import_too_many_rows`, `import_bad_csv`, `import_bad_header`, `import_no_rows` (and `import_invalid` now, used by SIM-124.1) | single error shape | no |
| `src/ui/copy/api.ts` | English messages for the new codes (`satisfies Record<ApiErrorCode, string>` at l.99 forces it; `auth.test.ts:78` checks non-empty) | typecheck, D36 | no |

No High path is touched in slice 1. `src/server/http/**` stays unchanged: the gate is in the route handlers.

## Data model / migration
None in slice 1. SIM-124.1 adds `db/migrations/<ts>_notification_device_import.sql` (High path); see Split proposal.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/devices/import/template` | — | 200 `text/csv; charset=utf-8`, body = BOM + header + one example row, CRLF. Headers: `Content-Disposition: attachment; filename="devices-import-template.csv"`, `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` | 401/403 (wrapper only), 422 `not_allowed` | Admin (incl. D86 grant); `withAuth({tier:"user"})` + in-handler `canCreate(ctx.tier)` |
| POST | `/api/devices/import/dry-run` | Raw body, `Content-Type: text/csv` or `text/plain` (parameters ignored), ≤ 1 MB, UTF-8 (BOM optional) | 200 `{ okToImport: boolean, rows: number, errors: Issue[], warnings: Issue[], summary: { create, assign, inventory } }`, `Cache-Control: no-store`. `Issue = { row: number, column: ImportColumn \| null, code: string }` | 401/403 (wrapper only); 422 `not_allowed`; 422 `import_not_csv` (wrong type, empty body, invalid UTF-8); 422 `import_too_large`; 400 `invalid_request` (stream read failed); 422 `import_bad_csv` (unterminated quote, stray char after closing quote); 422 `import_bad_header`; 422 `import_no_rows`; 422 `import_too_many_rows`; 503 `unavailable` (no DB) | Admin, as above |

Report details:
- `row` is the spreadsheet row number: header = 1, first data record = 2. Quoted newlines do not shift it, because it
  counts records, not physical lines. This matches the row Excel shows.
- `column` is the CSV column name (`name` … `note`), or `null` for a row-level issue (`bad_columns`).
- Error codes: `required`, `invalid`, `inventory_taken`, `inventory_repeated`, `bad_columns` (a row with more non-empty
  cells than header columns).
- Warning codes: `invalid` (value dropped), `duplicate` (MAC/serial taken in the org or repeated in the file, D129),
  `type_not_in_catalog`, `owner_not_found`, `owner_ambiguous`, `no_owner` (expiry/note dropped because the device goes
  to inventory).
- `okToImport` = no errors. `summary` counts the rows without errors: `create` = all of them; `assign` = rows with a
  matched owner; `inventory` = `create - assign`. Issues are sorted by row, then column order. The UI supplies the text
  for each code (SIM-124.2, D36).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/csv/parse.test.ts` › "strips a UTF-8 BOM; decodeCsv refuses invalid UTF-8 (not_csv)" | BOM, encoding |
| › "CRLF and LF line endings; trailing newline adds no record; fully blank lines are skipped" | line ends, empty rows |
| › "quoted comma, escaped quote, quoted CR/LF kept inside the cell" | RFC 4180 |
| › "Vietnamese diacritics survive (precomposed and decomposed input)" | Domain focus |
| › "unterminated quote or text after a closing quote -> bad_csv; quote inside an unquoted cell kept literally" | malformed input |
| › "1,000 rows ok, 1,001 -> too_many_rows (stops counting early); header only -> no_rows; empty -> no_rows" | caps (AC2b) |
| › "records carry their spreadsheet row number (header = 1) across quoted newlines" | row numbers |
| `src/lib/devices/import.test.ts` › "template: BOM, CRLF after every line, columns in spec order, exactly one example row" | spec l.496 |
| › "template round-trips through parseCsv (header and example row)" | AC2c |
| `src/lib/validate/device-import.test.ts` › "header: case-insensitive, trimmed, any order; blank header cells ignored; missing, unknown or duplicate column -> bad_header" | header |
| › "name/type/inventory_no missing -> required error; control char or over max length -> invalid error" | AC3 errors |
| › "inventory_no repeated in the file -> inventory_repeated on every occurrence" | AC3 |
| › "inventory_no in facts.takenInventory -> inventory_taken" | AC3 |
| › "mac in any accepted form is normalized; invalid mac -> null + invalid warning" | DEV-01 validators |
| › "mac or serial taken in the org or repeated in the file -> null + duplicate warning, row still imported (D129)" | AC3, D129 |
| › "manufacturer/brand/serial over max length -> null + invalid warning" | lenient optional |
| › "type not in facts.catalogTypes -> type_not_in_catalog warning, value kept as typed" | D61 |
| › "owner_email matched (case/trim) -> assign; unmatched -> owner_not_found + inventory; two active members -> owner_ambiguous + inventory; empty -> inventory, no warning" | AC3 owner |
| › "expiry_date: valid future day kept; past day or not YYYY-MM-DD -> null + invalid; today (UTC+7) accepted" | UTC+7, DEV-07 `expiry` |
| › "expiry_date and note with no owner -> null + no_owner warning; invalid value with no owner -> only the invalid warning" | AC3 holding |
| › "note keeps line breaks (CRLF -> LF)" | DEV-07 `noteText` |
| › "a leading ' before = + - @ is stripped (export formula guard); a ' before other text is kept" | technical note |
| › "short rows padded with empty cells; extra non-empty cells -> bad_columns error" | malformed rows |
| › "summary counts and okToImport; issues sorted by row then column" | report |
| `src/lib/validate/device.test.ts` (existing) — no new cases; must stay green after the helper export | no behaviour change |
| `src/app/api/devices/import/import-routes.test.ts` › "no Authorization -> 401 on both handlers" | wrapper |
| › "User and Manager get 422 not_allowed with no database access and the body unread" (`DATABASE_URL=""`, body is a stream that throws if read) | AC1, R7 |
| › "Admin and the D86 super-admin grant pass the gate (503 without a database on dry run, 200 template)" | AC1, D86 |
| › "template: BOM, CRLF, headers (text/csv, attachment filename, nosniff, no-store)" | spec l.496 |
| › "wrong content-type or empty body -> 422 import_not_csv" | input |
| › "over 1 MB -> 422 import_too_large (declared content-length and streamed)" | AC2a |
| › "1,001 rows -> 422 import_too_many_rows; bad header -> 422 import_bad_header; service not called" | AC2b |
| › "Admin dry run -> 200 report with no-store (service mocked)" | AC4 |
| › "handlers are wrapped (WITH_AUTH_MARK)" | R7 |
| `src/server/devices/import.db.test.ts` › "dry run writes nothing (devices, audit_log, notifications counts unchanged)" | AC4 |
| › "report lists every error and warning with row and column for a mixed file" | AC4 |
| › "DB facts: taken inventory/mac/serial, catalog match via device_type_key (case, spaces, diacritics), active-member email match (case/trim)" | AC3 |
| › "deactivated member's email -> owner_not_found" | spec l.520 |
| › "another org's inventory_no, MAC, email and type are ignored" | R6 |
| › "1,000-row dry run completes under the default statement timeout" | caps, performance |

## Approach
1. **Auth decision (R7, spec l.494).** The spec, the ticket and the parallel ROO-04 text (l.303) all say a Manager or
   User gets **422 `not_allowed`**. The scope sources win (CLAUDE.md: "If a ticket and the spec disagree, the spec
   wins"). Here the spec and the ticket agree, and R7 explicitly lists `not_allowed` as a 422 domain refusal. So each
   handler uses `withAuth(handler, { tier: "user" })`, and its first line is
   `if (!canCreate(ctx.tier)) return apiError(422, "not_allowed");` (`canCreate` = admin only,
   `src/lib/devices/rules.ts:18`). The check runs before `getPool()`, before `readBytes` and before any query, so the
   refusal happens before every side effect.
   - Repo precedent for the in-handler pattern: `src/app/api/rooms/[id]/disable/route.ts:13`, tested at
     `src/app/api/rooms/route.test.ts:124`. That route uses `tier: "manager"`, because ROO-03 l.251 names only the
     Manager.
   - 401, `org_required`, `member_deactivated` and 503 still come from the wrapper.
   - The D86 grant resolves to tier `admin` in the wrapper (`with-auth.ts:77-83`), so it passes.
   - Not chosen: `withAuth({tier:"admin"})`, which would return 403 `forbidden` (`with-auth.ts:81`). That is R7-legal,
     but it contradicts spec l.494 and the ticket AC. It would also need a spec and AC edit, which only Ming can make.
     If Ming prefers 403, the change is two lines per route plus the test expectations (Assumption A1).
2. **Parser** `src/lib/csv/parse.ts`. It is a single-pass state machine over code units, with no dependency.
   `decodeCsv` uses `new TextDecoder("utf-8", { fatal: true, ignoreBOM: false })`, which strips the BOM. The parser
   counts records and aborts with `too_many_rows` as soon as the count passes `maxRows`, so an oversized file is
   refused before any row is validated (spec l.500). The parser stays generic: it knows nothing about columns. SIM-094
   reuses it.
3. **Template** `src/lib/devices/import.ts`: `toCsv(DEVICE_IMPORT_COLUMNS, [EXAMPLE_ROW])`. `toCsv` already writes a
   BOM, CRLF and formula guards. Example row: `Dell Latitude 5440, Laptop, INV-0001, 00:1a:2b:3c:4d:5e, SN-0001, Dell,
   Latitude, someone@example.com, 2027-12-31, Example row: replace or delete`.
4. **Validator helpers.** Export the four private helpers from `src/lib/validate/device.ts` without changing their
   bodies. `validateDeviceCreate` and `validateAssign` keep calling them.
5. **Row validator** `src/lib/validate/device-import.ts`, pure (R1: lib → lib), in two phases:
   - **Phase 1** `normalizeImportRows(records, today)`:
     - Map cells by header.
     - Strip the export's `'` guard only when it precedes `[=+\-@\t\r]`.
     - Apply `deviceText` to name, type and inventory_no (missing → `required`, invalid → `invalid` error).
     - Apply `normalizeMac` and `deviceOptText` to serial, manufacturer and brand; apply `deviceNote` and `deviceExpiry`.
       An invalid optional value becomes null with an `invalid` warning.
     - Trim `owner_email`.
     - Output: normalized rows, phase-1 issues, and the keys to look up (inventory numbers, MACs, serials, types,
       emails).
   - **Phase 2** `finalizeImportRows(rows, facts)`, where `facts = { takenInventory, takenMac, takenSerial,
     catalogTypes, owners: Map<email, memberId[]> }`:
     - In-file duplicates: `inventory_repeated` on every occurrence. For MAC/serial, a `duplicate` warning and null on
       every occurrence (Assumption A4).
     - DB duplicates: `inventory_taken`; MAC/serial `duplicate`.
     - Catalog: `type_not_in_catalog`.
     - Owner: exactly one id → assign; otherwise inventory, with `owner_not_found` or `owner_ambiguous`.
     - No owner with a non-null expiry or note → null + `no_owner`.
     - Build the summary.
   The same two functions serve confirm in SIM-124.1, so dry run and confirm cannot drift.
6. **Service** `src/server/devices/import.ts`:
   - `dryRunImport` runs `decodeCsv` → `parseCsv` → `mapImportHeader` → phase 1.
   - It then opens one `withTx` transaction with `set transaction read only` and calls `loadImportFacts`. Every query
     goes through `orgQuery` with `org_id = $1` (R6):
     - devices `inventory_number = any($2::text[])` (and the same for `mac` and `serial`);
     - the catalog via `select t from unnest($2::text[]) t where exists (select 1 from device_types d where d.org_id = $1 and device_type_key(d.name) = device_type_key(t))`, which reuses the DB key function, the same one used at `src/server/layout/layout.ts:172`;
     - members via `select e.raw, m.id from unnest($2::text[]) e(raw) join members m on m.org_id = $1 and m.status = 'active' and lower(btrim(m.email)) = lower(btrim(e.raw))`, so JS and PG case folding cannot disagree.
   - Then phase 2 runs. Nothing is written.
   - `loadImportFacts` takes `{ lock: boolean }`. When true (SIM-124.1 only), the member select adds
     `order by m.id for share`.
   - The whole-file codes are returned as `{ ok:false, status:422, code }`.
7. **Routes.**
   - Template: gate, then `new Response(deviceImportTemplate(), { headers })`. The header block is copied from
     `src/app/api/export/[kind]/route.ts:16-21`.
   - Dry run: gate → `getPool()` (503) → `readBytes(req, DEVICE_IMPORT_LIMITS.maxBytes, ["text/csv", "text/plain"])`.
     Map `too_large` → 422 `import_too_large`, `type`/`empty` → 422 `import_not_csv`, `read` → 400 `invalid_request`.
     Then `dryRunImport`, and return `Response.json(report, no-store)`.
   - Both routes export `dynamic = "force-dynamic"`.
   - `src/proxy.ts` excludes `api/` from its matcher (l.26), so no proxy body limit applies and no High path changes.
   - The 1 MB streamed case is covered by the route test.
8. **Rules.**
   - R1: lib modules import only lib, and routes are the only importers of `src/server/devices/import.ts`.
     `pnpm check:layers` verifies this.
   - R3: there is no new env.
   - R6: every query uses `orgQuery`.
   - R7: step 1.
   - R2: no migration in slice 1.
   - Logs: none added. Never log emails or cell values (Domain focus: no PII in logs).
9. Run the Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`) and
   `pnpm test:db` against the local compose DB.

## Specialist input used
- api-platform-engineer:
  - **Adopted:**
    - Route shape `GET /import/template`, `POST /import/dry-run` (confirm later at `POST /api/devices/import`).
    - Raw `text/csv` body via `readBytes` instead of multipart, and its reason → code mapping.
    - UTF-8 `fatal: true`; whole-file 422 codes; stable issue codes with copy in the UI.
    - Export header block reused; `import-routes.test.ts`.
  - **Rejected:**
    - "Follow the repo (403 `forbidden`) and fix the AC wording". The spec (l.494) and the ticket both say 422
      `not_allowed`, R7 allows it, and the repo already has the in-handler pattern (step 1). Changing the spec is
      Ming's call (A1).
    - Row numbering "header = row 0". The plan uses spreadsheet numbering (header = 1), so the number matches what the
      Admin sees in Excel.
    - The `?dry_run=1` option. Separate paths keep the read-only and write handlers distinct.
- database-optimizer (most items apply to SIM-124.1):
  - **Adopted now:**
    - Org-scoped `any($2)` lookups and the `lower(btrim(email))` member match.
    - DB duplicates pre-checked (D129) with the unique constraints as the backstop.
    - Test cases for org scoping and the 1,000-row size.
    - `loadImportFacts` built with the `for share` option, ready for confirm.
  - **Deferred to SIM-124.1:** migration, advisory lock, `unnest` bulk inserts, `statement_timeout` / `lock_timeout`,
    audit and notification tests.
  - **Not needed for the dry run:** a raised `statement_timeout`. Its queries are indexed `any()` lookups.

## Assumptions
- **A1 (needs Ming's approval at the plan gate):** non-Admins get **422 `not_allowed`** (spec l.494, ticket AC1) via
  `withAuth({tier:"user"})` + an in-handler `canCreate` check. A User therefore gets 422, not 403. This also sets the
  precedent for ROO-04 (SIM-094, spec l.303, same wording). Alternative: 403 `forbidden` via `withAuth({tier:"admin"})`,
  if Ming amends DEV-13/ROO-04.
- A2: Header matching is case-insensitive and trimmed, columns may be in any order, and blank header cells are ignored.
  The template keeps the spec order.
- A3: An `owner_email` that matches more than one active member (emails are not unique in `members`,
  `db/migrations/20261120150000_init.sql:41`) is treated as unmatched, with an `owner_ambiguous` warning.
- A4: A MAC/serial repeated within the file is nulled on **every** occurrence, symmetric with `inventory_repeated`
  (spec l.508, l.512 "or another row of the file").
- A5: "Active member" = `members.status = 'active'`, the same test as DEV-07 `assignDevice`
  (`src/server/devices/devices.ts:518`).
- A6: For a D86 super-admin, the wrapper writes its `access.super_admin` row on every non-GET
  (`with-auth.ts:101-112`), including the dry-run POST. "Writes nothing" refers to domain data (devices, audit of
  devices, notifications).
- A7: SIM-124.2 sends the file with an explicit `Content-Type: text/csv`, because Windows browsers may label `.csv` as
  `application/vnd.ms-excel`.
- A8: The row validator lives in a new `src/lib/validate/device-import.ts`, not in `device.ts` as the ticket's technical
  note says. This keeps `device.ts` (258 lines) small. It is the same layer and the same validators.
- Hotspots: no ticket is `IN_PROGRESS`, `REVIEW` or `DONE` on the board. Later conflicts to expect:
  - SIM-125 (BACKLOG) will edit `src/lib/notifications/types.ts` and the notification copy, as will SIM-124.1.
  - SIM-094 will import `src/lib/csv/parse.ts`.

## Blocking questions
None. A1 is recorded for Ming's approval at the plan gate (Gate `plan-approval`). The plan follows the spec as written.

## Split proposal
The full ticket is roughly 900 production lines plus a similar amount of tests: parser, validator, two services,
three routes, migration, notification plumbing. That is well over one implement/review cycle.

- **Slice 1 = this plan (SIM-124):** parser, template, row validator, dry run. ACs 1-4. No High path.
- **Slice 2 = proposed SIM-124.1, "Confirm device CSV import: transaction, audit, notification":** ticket ACs 5-6, plus
  AC1 for the confirm route. Depends on SIM-124. Gate `plan-approval`: High path `db/migrations/**`. Outline for
  approval now:
  - `POST /api/devices/import` takes the same body and the same gate. It re-parses and re-validates inside one
    `inTx`:
    1. `set local statement_timeout = '30s'`, `set local lock_timeout = '5s'`.
    2. `pg_advisory_xact_lock(hashtextextended('simap.device_import:' || $1, 0))`.
    3. `loadImportFacts(..., { lock: true })` (members `for share`, ordered by id).
    4. Phase 1 + phase 2.
    5. Any error → 422 `import_invalid`, nothing written; the UI re-runs the dry run to show the rows.
  - One `insert … select from unnest(...)` for devices (owner and holding inline, pre-generated ids). One for
    `audit_log`: `device.create` with meta as `createDevice` (`devices.ts:417-423`), and `device.assign` with meta as
    `assignDevice` (`devices.ts:542-553`). The assign rows get `created_at = now() + interval '1 microsecond'`, so
    DEV-11 history (ordered by `created_at, id`) shows create before assign.
  - Then `writeNotifications` (`src/server/notifications/write.ts:17`): one event per receiving member, kind
    `device_import_assigned`, entity `device` = the first device for that member, payload `{ count }`. It already
    drops the importer's own row. The result is 201 `{ created, assigned, inventory, warnings }`.
  - Unique-constraint races → 409 via `inTx`/`deviceConflict` after rollback.
  - Migration `<ts>_notification_device_import.sql`: drop and re-add `notifications_kind_check` with the 11 kinds plus
    `device_import_assigned` (expand-only, the previous image never writes it). README entry with a rollback note.
    `schema-check.mjs` case.
  - Mirror the new kind in:
    - `src/lib/notifications/types.ts`, adding `count?: number` to the payload;
    - `toNotificationDto` (`build.ts:163`, keep a positive integer `count`);
    - `src/ui/copy/notifications.ts` ("N devices assigned to you.", forced by `satisfies` at l.56);
    - `notificationHref` → `portalTabHref(PORTAL, "devices")` (`notifications-state.ts:23`).
    Old images show unknown kinds as generic text (`notifications-state.ts:46,59`).
  - DB tests:
    - all-or-nothing (Nth row conflict → no devices, audit or notifications);
    - a concurrent single create → 409;
    - two imports serialize;
    - owner assign vs inventory, and a deactivated member → inventory;
    - audit counts and history order;
    - one notification per member, none for the importer;
    - migration accepts the new kind and rejects unknown kinds.
