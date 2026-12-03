# Implementation log — SIM-126 (slice 1)

## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| `src/lib/csv/parse.ts` (new) | shared RFC 4180 parser + `decodeCsv` (spec l.501) |
| `src/lib/csv/parse.test.ts` (new) | R5 |
| `src/lib/devices/import.ts` (new) | columns, limits, template, report and code types |
| `src/lib/devices/import.test.ts` (new) | template tests |
| `src/lib/validate/device.ts` | exports `deviceText`, `deviceOptText`, `deviceNote`, `deviceExpiry` (one `export {}` block, bodies unchanged) |
| `src/lib/validate/device-import.ts` (new) | header mapping, phase 1 and phase 2 row validator |
| `src/lib/validate/device-import.test.ts` (new) | R5 |
| `src/server/devices/import.ts` (new) | `loadImportFacts`, `dryRunImport` (read-only tx, org-scoped `orgQuery`) |
| `src/server/devices/import.db.test.ts` (new) | DB cases |
| `src/app/api/devices/import/template/route.ts` (new) | GET template, admin gate |
| `src/app/api/devices/import/dry-run/route.ts` (new) | POST dry run, admin gate |
| `src/app/api/devices/import/import-routes.test.ts` (new) | route tests |
| `src/lib/api/error.ts` | 7 new `import_*` codes |
| `src/ui/copy/api.ts` | English messages for them |

### Tests added / changed
- `parse.test.ts`: BOM/encoding, line ends, quoting, diacritics, malformed, caps, row numbers.
- `import.test.ts`: template shape, round trip.
- `device-import.test.ts`: all cases listed in the plan.
- `import-routes.test.ts`: 401, 422 not_allowed (no pool, body unread), admin and D86 grant, template headers, not_csv, too_large (header and streamed), refusal mapping, 200 report, WITH_AUTH_MARK.
- `import.db.test.ts`: facts, deactivated member, org scoping, mixed report, writes nothing, 1,000 rows.
- No regression-first needed (feature ticket). `device.test.ts` unchanged and green.

### Checks (actual output summary)
- typecheck: exit 0 (after adding `@ts-expect-error` for `duplex`, as `read-bytes.test.ts` does)
- format:check: exit 0 ("All matched files use the correct format.")
- check:layers: "1361 files, no violations"
- test: Test Files 530 passed | 1 skipped; Tests 5292 passed | 7 skipped
- test:db (local throwaway Postgres 16): Test Files 34 passed; Tests 551 passed
- build: exit 0 ("Compiled successfully")

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- "1,001 rows -> too_many_rows; bad header" in the route test only checks the route's mapping of refusals (service mocked); the parser cap itself is covered in `parse.test.ts`.
- `finalizeImportRows` returns the `ImportReport` only; SIM-126.1 needs the final per-row values (owner id, nulled fields), so it will extend the return value.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git show --stat` of the commit.
