## Attempt 1 — 2026-12-03
Verdict: PASS

Scope judged: slice 1 of the approved plan (parser, template, row validator, dry run; ticket AC 1-4). Confirm,
migration, audit and notifications are SIM-126.1 (split approved by Ming; A1 = 422 `not_allowed` approved 2026-12-03).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1417 files)
- `pnpm typecheck` — exit 0 (next typegen + tsc --noEmit)
- `pnpm check:layers` — exit 0, "check-layers: 1361 files, no violations"
- `pnpm test` — exit 0, "Test Files 530 passed | 1 skipped (531); Tests 5292 passed | 7 skipped (5299)"
- `pnpm build` — exit 0
- `pnpm test:db` — run against a throwaway local Postgres 16 cluster started by the reviewer: "Test Files 34 passed
  (34); Tests 551 passed (551)". After the summary, the reviewer's own scratch cluster shut down on teardown (data dir
  permission in the scratch area), which made the process exit 1. That is a reviewer-environment artefact, not a test
  failure. Numbers match impl-log.md.

### Acceptance criteria
- [x] 1. Admin only (incl. D86); Manager/User get 422 `not_allowed` before body/DB; 401 and wrapper codes from the
  wrapper — evidence: `src/app/api/devices/import/template/route.ts:11`, `dry-run/route.ts:14` (gate is the first
  line, before `getPool`/`readBytes`); `import-routes.test.ts` › "User and Manager get 422 not_allowed with no
  database access and the body unread" (stream throws if read, `getPool` not called), › "Admin and the D86
  super-admin grant pass the gate", › "no Authorization -> 401 on both handlers", › "handlers are wrapped
  (WITH_AUTH_MARK)" — all pass.
- [x] 2a. Over 1 MB → 422 `import_too_large` (declared and streamed) — `import-routes.test.ts` › "over 1 MB -> 422
  import_too_large (declared content-length and streamed)".
- [x] 2b. Over 1,000 data rows → 422 `import_too_many_rows` before any row is checked — `src/lib/csv/parse.ts:57`
  (aborts while parsing); `parse.test.ts` › "1,000 rows ok, 1,001 -> too_many_rows"; route mapping in
  `import-routes.test.ts` › "1,001 rows -> 422 import_too_many_rows; bad header …"; service maps the parser code at
  `src/server/devices/import.ts:87`.
- [x] 2c. Template round-trips through the parser — `src/lib/devices/import.test.ts` › "template round-trips through
  parseCsv"; template headers/BOM/CRLF in `import-routes.test.ts` › "template: BOM, CRLF, headers …".
- [x] 3. Row errors and warnings (required/invalid, inventory taken/repeated, invalid optional → warning, D129
  duplicate MAC/serial, type outside catalog, unmatched owner, no_owner for expiry/note) —
  `src/lib/validate/device-import.ts` phase 1/phase 2; every case in the plan's test table exists in
  `device-import.test.ts` and passes; DB facts in `import.db.test.ts` › "DB facts: taken inventory/mac/serial,
  catalog match via device_type_key …" and › "deactivated member's email -> owner_not_found". Uniqueness lookups use
  exact equality, which matches the unique indexes (`db/migrations/20261120150000_init.sql:131,136`,
  `20261125120000_device_lifecycle.sql:22`), and the import uses the same `normalizeMac`/`text` validators as DEV-01.
- [x] 4. Dry run lists every error and warning (row, column, code) and writes nothing — `import.db.test.ts` › "report
  lists every error and warning with row and column for a mixed file", › "dry run writes nothing (devices, audit_log,
  notifications counts unchanged)"; facts are read inside `set transaction read only` (`src/server/devices/import.ts:91-94`).
- [x] R6. Org scoping — every query goes through `orgQuery` with `org_id = $1` (`src/server/devices/import.ts:37-64`);
  `import.db.test.ts` › "another org's inventory_no, MAC, email and type are ignored".

Ming verification after merge: none (per plan; real Excel CSV check comes with SIM-126.2).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: lib files import only lib; `src/server/devices/import.ts` starts with `import "server-only"`; only the route
  imports it; `check:layers` clean.
- R7: 422 `not_allowed` in-handler before any side effect; 401/403 only from `withAuth`.
- R2: no schema change. R3: no new env, no logging of emails or cell values. R4: implementation commit `26dcc44`
  touches exactly the plan's file list. R5: checks green, new logic tested.
- Diff note: `docs/spec-v1.md`, `work/decisions.md`, `work/ming-todo.md`, `work/backlog.md` and the SIM-126.1/.2 and
  SIM-127 ticket files in `origin/main...HEAD` come from the pre-ticket commits `7cbd8ae` (spec DEV-13, D128/D129) and
  `c6febdb` (ticket creation), not from the implementer. They will ride in this PR; Ming should know the PR carries
  the DEV-13 spec text.

### Blockers from review agents
None reported to the reviewer (`security-review.md` is triggered by `src/server/`; the orchestrator copies any 🔴).

### Nits (do not block)
- `device-import.test.ts:95` is named "… -> null + duplicate warning" but asserts only the warnings; phase 2 does not
  null `mac`/`serial` (or `expiresOn`/`note` on `no_owner`) in the returned rows, because `finalizeImportRows` returns
  only the report. Harmless for the dry run (the report is the only output), but the name over-claims.
- `src/lib/csv/parse.ts` doc comment on `CsvRecord.row` says "first record of the file is row 1"; the plan and the
  report talk about "header = 1". Same thing when the header is on the first line; a blank line before the header
  shifts both, which is consistent with Excel.

### Follow-ups (out of scope)
- SIM-126.1: `finalizeImportRows` must return the final per-row values with D129 duplicates and `no_owner`
  expiry/note nulled (already noted in impl-log); add tests that assert the nulled values at that point.
