# SIM-126: Bulk import devices from CSV: template, parse, dry run and apply API

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | api, db, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/260 |

## Goal
An Admin creates many devices at once from a CSV file, optionally assigning each to a member by email, and sees every
row error and warning before anything is saved.

## Scope reference
- `docs/spec-v1.md` DEV-13 (D128, D129); DEV-01 (fields, validators), DEV-07 (assign), NTF-01 Devices bullet, §9.
- D61 (free-text type), D86 (super-admin grant), R1, R6, R7, SYS-02, SYS-03.

## Scope
- Template endpoint: CSV, UTF-8 with BOM, CRLF, header + one example row; columns `name, type, inventory_no, mac,
  serial, manufacturer, brand, owner_email, expiry_date, note`.
- Shared CSV parser in `src/lib/` (RFC 4180: BOM, CRLF, quotes, quoted newlines; 1,000-row and 1 MB caps), reusable by
  SIM-094 (ROO-04).
- Row validator in `src/lib/validate/` reusing DEV-01/DEV-07 validators, returning errors and warnings per row/column.
- Dry run endpoint (writes nothing) and confirm endpoint (one transaction, all or nothing, re-validates inside).
- Owner by active-member email (DEV-07 assign) else org inventory; audit `device.create` (+ `device.assign`).
- NTF-01: one notification per receiving member per import (not for the importing Admin's own devices); forward-only
  migration adding the new notification kind.

## Out of scope
- The import page (SIM-126.2); notification on manual assign (SIM-127); editing or deleting existing devices; `.xlsx`;
  adding device types to the catalog; placing devices at seats.

## Acceptance criteria
- [ ] Only an Admin (incl. the D86 grant) can download the template, dry run or confirm; a Manager or User gets 422
  `not_allowed` before any write (R7).
- [ ] A file over 1,000 data rows or 1 MB is refused whole with 422; the template round-trips through the parser.
- [ ] Row errors: `name`, `type` or `inventory_no` missing/invalid, or `inventory_no` already in the org or repeated in
  the file. Invalid optional values (incl. duplicate MAC/serial, D129) become null with a warning; a type outside the
  catalog and a non-empty unmatched `owner_email` are warnings; `expiry_date`/`note` without an owner become null with a
  warning.
- [ ] The dry run returns every error and warning (row number, column, reason) and writes nothing.
- [ ] Confirm creates every device in one transaction or none; an `owner_email` matching an active member
  (case-insensitive, trimmed) assigns the device as DEV-07, otherwise it lands in the org inventory; every query is
  org-scoped (R6).
- [ ] Each created device has a `device.create` audit row and each assigned one a `device.assign` row, so DEV-11
  history shows them; each receiving member (other than the importer) gets exactly one NTF-01 notification per import.

## Technical notes
- Files: `src/lib/csv/` (parser), `src/lib/validate/device.ts` (row validator), `src/server/devices/` (import service),
  `src/app/api/devices/import/**` (route handlers), `src/lib/notifications/types.ts`, `db/migrations/` (notification
  kind check).
- Architect consult (2026-12-03): reuse `normalizeMac`, `createDevice`/`assignDevice` SQL, `inTx`/`deviceConflict`,
  `writeNotifications` (batched); bulk insert and audit via `unnest`; per-org advisory lock so two imports serialize;
  lock matched members `for share`; confirm re-sends the file and re-validates; strip the export's leading `'`
  formula guard; set a local `statement_timeout`.
- Risks: request body size for 1 MB upload; unique-constraint races with single creates (map to 409, roll back);
  members deactivated between dry run and confirm (device goes to inventory with a warning on confirm).

## Test plan
- Unit: parser (BOM, CRLF, quotes, embedded newlines, diacritics, caps), row validator (errors vs warnings, duplicates in
  file), tier check.
- DB (`pnpm test:db`): all-or-nothing confirm, DB duplicate inventory, owner assign vs inventory, audit rows,
  notifications per member, migration.

## Notes / answers from Ming
- 2026-12-03 claude: renumbered from the SIM-124/125 range (those IDs were taken on `main` by another session); commits before the rename say SIM-124.
- Plan approved (2026-12-03): Ming "duyệt plan SIM-126, đồng ý chia và A1" — slice 1 only; confirm/migration/audit/notifications moved to SIM-126.1; non-Admin gets 422 `not_allowed`.
- 2026-12-03 Ming: Admin imports; downloadable template; `owner_email` assigns, else inventory; unmatched email → inventory;
  invalid values → null; notify; P1 do now (D128). OQ-94 ok (duplicate MAC/serial → null), OQ-95 yes (D129).

## Handoff
- 2026-12-03 — claude — BACKLOG; created from DEV-13 (D128, D129).

### 2026-12-03 — claude — BLOCKED
- Agent calls: 3 (api-platform-engineer×1 25k, database-optimizer×1 24k, planner×1 108k; default models)
- Done: consults saved; plan.md READY covering slice 1 (CSV parser, template, row validator, read-only dry run, template + dry-run routes; no migration). Slice 2 (confirm, migration, audit, notifications) proposed as SIM-126.1 in `## Split proposal`.
- In progress / next: Ming approves the plan (incl. A1: non-Admin gets 422 `not_allowed` via in-handler check, and the split); then create SIM-126.1 and continue IMPLEMENT.
- Gotchas: 1 MB body limit through Next.js/proxy must be tested; UI must send `Content-Type: text/csv`.

### 2026-12-03 — claude — DONE
- Agent calls: 7 (api-platform-engineer×1 25k, database-optimizer×1 24k, planner×1 108k, implementer×1 91k, reviewer×1 68k, security-ai-generated-code-auditor×1 59k; default models)
- Done: slice 1 implemented (parser, template, row validator, dry-run service, template + dry-run routes); review PASS attempt 1; security 0 🔴; PR opened.
- In progress / next: Ming merges the PR; then SIM-126.1 (confirm, migration, audit, notifications; plan approval needed).
- Gotchas: ticket renumbered from SIM-124 (ID collision with another session on main); SIM-126.1 must extend `finalizeImportRows` to return final row values.

