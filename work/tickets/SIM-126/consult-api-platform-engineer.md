# Consult: api-platform-engineer (2026-12-03)

**Findings**
- Existing patterns: `withAuth(handler, {tier})` in `src/server/http/with-auth.ts`; `apiError(status, code)`; `readBytes(req, maxBytes, type|types[])` in `src/server/request/read-bytes.ts` (checks content-type, content-length, then caps while streaming; returns reason `type|too_large|empty|read`). Binary upload precedent: `device-types/[id]/image/route.ts` (PUT, raw `image/png`, reason mapped to 422 codes). CSV download precedent: `api/export/[kind]/route.ts` (`text/csv; charset=utf-8`, no-store, attachment filename, nosniff, BOM).
- Conflict with the ticket: `withAuth({tier:"admin"})` returns **403 `forbidden`** to a Manager/User (line 81), while the AC says 422 `not_allowed`. R7 allows 403 from the wrapper, and the D86 grant is already handled there. Simplest: follow the repo (403 `forbidden`) and fix the AC wording.

**Recommendations**
1. Routes (all `tier: "admin"`, `force-dynamic`, `Cache-Control: no-store`): `GET /api/devices/import/template` (BOM + CRLF CSV, `Content-Disposition: attachment; filename="devices-import-template.csv"`, `nosniff`; reuse the export route's header block); `POST /api/devices/import/dry-run`; `POST /api/devices/import` for confirm (or `/import/confirm`). Both POSTs take the same body.
2. Body: raw `text/csv`, not multipart: `readBytes(req, 1_048_576, ["text/csv","text/plain"])`. Reasons: `too_large` → 422 `import_too_large`, `type`/`empty` → 422 `import_not_csv`, `read` → 400 `invalid_request`. Cap = 1 MB body bytes, same as the parser cap. Check the Next.js route-handler body limit and `proxy.ts`. Decode UTF-8 with `fatal:true`; invalid → 422 `import_not_csv`.
3. Whole-file refusals are 422 `{code}`: `import_too_many_rows`, malformed quoting, `import_bad_header`. Row problems are not HTTP errors.
4. Dry-run 200: `{ok_to_import, rows, errors:[{row,column,code}], warnings:[{row,column,code}], summary:{create,assign,inventory}}`. `row` 1-based over data rows (header = row 0). Stable codes; UI copy supplies text. Errors → `ok_to_import:false`, confirm must refuse.
5. Confirm: 201 `{created, assigned, inventory, warnings}`; re-validation errors → 422 `import_invalid` with `errors`; unique race → 409 (reuse `deviceConflict`) after rollback; domain refusals before writes (R7).
6. Layers (R1): `src/app/api/devices/import/**` → `src/server/devices/import.ts`; parser and row validator pure in `src/lib`. Add `import-routes.test.ts`.

**Risks**
- Next.js/proxy body buffering or limits: test with a 1 MB file.
- No idempotency key: a double confirm serializes on the advisory lock and the second fails on duplicate `inventory_no` (409/422); UI must map it.
- Dry run not tokenised: confirm re-parses the same body.

**Open questions**
- 403 `forbidden` or 422 `not_allowed` for non-Admins?
- `/import/dry-run` + `/import`, or `?dry_run=1` on one POST?
