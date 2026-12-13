Status: READY

# Plan — SIM-094: Bulk import rooms and seats from CSV: parse, dry run and apply API

## Scope summary
`docs/spec-v1.md` lines 325-338, **ROO-04 Bulk import of rooms and seats from CSV** (Admin; D119, Ming 2026-12-03):
> - Only an Admin (including the D86 super-admin grant) imports; a Manager or User cannot (422 `not_allowed`) and sees no import entry.
> - Input is a CSV file only: no `.xlsx` and no new dependency. One row = one room: code, name, floor and number of seats.
> - Each row creates one room and that number of seats. Seat codes come from the room counter (ROO-02, D30); seats get default geometry (placed later in the layout editor, LAY-02).
> - Create-only: a row whose room code already exists in the org (or repeats another row's code) is a row error. Import never edits or deletes an existing room.
> - Every row is checked with the same validators as the single room and seat forms (ROO-01, SEA-01; `src/lib/validate/`).
> - **Dry run** first: lists every invalid row (row number, field, reason) and writes nothing.
> - **Confirm** applies every row in one transaction, or nothing if any row fails at write time (SYS-02). Re-checks run inside the transaction; domain refusals are 409/422, never 401/403 (R7).
> - Every created room and seat is audited (SYS-03) and org-scoped (R6).

ROO-02 (spec lines 320-323): "A new seat's code is `<room code>-<NN>` ... the room keeps a counter of the highest number ever issued (D30)." `work/decisions.md` D30: "Seat numbers are never reused (per-room counter)." D124 (via ticket): one `seat.create` row per seat.
Ticket notes, Ming M-113 (2026-12-03): "build it, CSV only; one row = one room with a seat count; create-only (existing room = row error)."
Ticket scope: a downloadable template (code, name, floor, seats); parser reuse; size and row limits. Out of scope: updating rooms, members/devices/layouts, .xlsx, the page (SIM-094.2).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Admin only (incl. the D86 grant); a Manager or User gets 422 `not_allowed` and nothing is written | `src/app/api/rooms/import/import-routes.test.ts` › "Manager and User get 422 not_allowed on template, dry run and confirm, before getPool / the server functions are called" and › "D86 super-admin grant reaches dryRunImport / confirmImport"; `src/server/rooms/import.db.test.ts` › "D86 grant admin imports" |
| 2 | A dry run reports every invalid row with its reason and writes nothing | `src/lib/validate/room-import.test.ts` (every row error with row, column, code; several errors in one row all reported); `src/server/rooms/import.db.test.ts` › "dry run reports code_taken and writes nothing" (row counts of rooms, seats, audit_log unchanged) |
| 3 | Apply creates all rooms and seats in one transaction or none; an existing room code is a row error | `src/server/rooms/import.db.test.ts` › "confirm creates every room and seat", › "a code taken between dry run and confirm → 422 import_invalid, zero rooms/seats/audit rows written", › "a forced unique violation mid-insert → 409 room_code_taken, nothing written", › "same code in another org is not taken" |
| 4 | Seat codes follow ROO-02/D30; each created room and seat is audited | `src/server/rooms/import.db.test.ts` › "seat codes are <CODE>-01..NN and seat_counter = n", › "addSeats on an imported room continues at n+1", › "one room.create per room and one seat.create per seat, room row first by created_at" |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db` |

## Ming verification after merge
None (API only; the page is SIM-094.2).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/rooms/import.ts` | create | Columns `ROOM_IMPORT_COLUMNS = ["code","name","floor","seats"]`, `ROOM_IMPORT_LIMITS = { maxRows: 1000, maxBytes: 1_048_576, maxSeats: 5000 }`, filename `rooms-import-template.csv`, `roomImportTemplate()` (via `toCsv`, one example row with a Vietnamese name), `canImportRooms(tier) = tier === "admin"`, issue/report/row/refusal types | Pure shared definitions (mirror `src/lib/devices/import.ts` 1-103) | No |
| `src/lib/rooms/import.test.ts` | create | Template round trip, `canImportRooms` | R5 |
| `src/lib/validate/room-import.ts` | create | `mapRoomImportHeader`, `normalizeRoomImportRows` (phase 1, pure), `finalizeRoomImportRows(phase1, facts)` (phase 2) | ROO-04 row validation with ROO-01/SEA-01 validators |
| `src/lib/validate/room-import.test.ts` | create | Unit tests below | R5, Domain focus |
| `src/server/rooms/import.ts` | create (`import "server-only"`) | `loadRoomImportFacts`, `dryRunRoomImport`, `confirmRoomImport` (mirror `src/server/devices/import.ts` 37-207) | Server write path |
| `src/server/rooms/import.db.test.ts` | create | DB integration tests below | Ticket test plan (`pnpm test:db`) |
| `src/app/api/rooms/import/route.ts` | create | `POST` confirm (mirror `src/app/api/devices/import/route.ts`) | API |
| `src/app/api/rooms/import/dry-run/route.ts` | create | `POST` dry run (mirror devices dry-run route) | API |
| `src/app/api/rooms/import/template/route.ts` | create | `GET` template (mirror `src/app/api/devices/import/template/route.ts`) | Ticket scope "downloadable template" |
| `src/app/api/rooms/import/import-routes.test.ts` | create | Gate and mapping tests (pattern of `src/app/api/devices/import/import-routes.test.ts`) | R7 |
| `src/lib/api/error.ts` | modify (list near lines 106-113) | Add `import_too_many_seats` to the known codes | New whole-file refusal |
| `src/ui/copy/api.ts` | modify (near lines 125-132) | Copy for `import_too_many_seats` ("The file has more than 5,000 seats in total. Split it into smaller files.") | D36; every API code has copy |

No High path is touched (no `src/server/http/**`, no `*.sql`, no auth or config files).

## Data model / migration
None. Uses existing `rooms` (`seat_counter integer not null default 0`, `rooms_org_code_key unique (org_id, code)`) and `seats` (`x`, `y`, `rotation` default 0 = default geometry; `w`, `h` null; `seats_org_code_key`) from `db/migrations/20261120150000_init.sql` lines 60-97.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/import/template` | — | `text/csv; charset=utf-8`, BOM + CRLF, header `code,name,floor,seats` + one example row; `Content-Disposition: attachment; filename="rooms-import-template.csv"`, `no-store`, `nosniff` | 200; 422 `not_allowed` | Admin (incl. D86) |
| POST | `/api/rooms/import/dry-run` | Body = CSV bytes, `Content-Type: text/csv` or `text/plain`, max 1 MiB | 200 `RoomImportReport` `{ okToImport, rows, errors: [{row, column, code}], summary: { rooms, seats } }`, `no-store` | 200; 400 `invalid_request` (body read error); 422 `not_allowed`, `import_not_csv`, `import_too_large`, `import_bad_csv`, `import_bad_header`, `import_no_rows`, `import_too_many_rows`, `import_too_many_seats`; 503 `unavailable` | Admin (incl. D86) |
| POST | `/api/rooms/import` | Same body | 201 same `RoomImportReport` (of what was written), `no-store` | 201; 400/422 as dry run plus 422 `import_invalid` (any row error at write time); 409 `room_code_taken` (race unique violation), 409 `import_busy` (lock timeout); 503 `unavailable` (no pool or statement timeout) | Admin (incl. D86) |

Row error codes (`column` is `code`/`name`/`floor`/`seats`, or null for a row-level issue): `required`, `invalid`, `code_repeated`, `code_taken`, `bad_columns`. `summary` counts rooms and seats of the valid rows; `okToImport = errors.length === 0`.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/validate/room-import.test.ts` › header: exact four columns, any order, case-insensitive, trimmed; missing, unknown (e.g. `description`) or repeated column → null | Header strictness |
| › name with Vietnamese diacritics (NFD input → stored NFC, e.g. "Phòng họp Tầng 1") and a quoted comma in `name` pass | Domain focus: diacritics |
| › code lower-case/space-padded is upper-cased and trimmed; bad code (`A B`, 33 chars, blank) → `code` `invalid`/`required` | ROO-01 validator reuse |
| › blank name → `required`; 121-char name → `invalid`; blank floor → null; 41-char floor → `floor` `invalid` | ROO-01, empty fields |
| › seats: `0` ok (room only), `1`, ` 3 ` and `50` ok; `""` → `required`; `-1`, `51`, `abc`, `2.0`, `1e2`, `3.5` → `invalid` | SEA-01 bound, input validation |
| › duplicate codes differing only in case: first occurrence valid, later ones `code_repeated` (column `code`) | Duplicate detection |
| › several errors in one row are all reported; row numbers are spreadsheet rows (header = 1, blank line counted) | AC 2 |
| › extra non-blank cells beyond the header → `bad_columns` | Parity with DEV-13 |
| › formula-guard: a cell `'=X` is read as `=X` (unguard as DEV-13) | Re-import of exported data |
| › finalize: code in `facts.taken` → `code_taken`; summary counts only valid rows; rows output only when no errors | Phase 2 |
| `src/lib/rooms/import.test.ts` › template parses with `parseCsv`, maps with `mapRoomImportHeader` and yields zero errors | Template round trip |
| › `canImportRooms`: admin true, manager/user false | Gate |
| `src/server/rooms/import.db.test.ts` › confirm creates every room and seat (codes `<CODE>-01..NN`, geometry x=y=rotation=0, `seat_counter = n`, seats 0 → room with no seats and counter 0) | AC 3, 4 |
| › `addSeats` on an imported room continues at n+1 | D30 |
| › one `room.create` (meta `{code}`) per room and one `seat.create` (meta `{code, room, seatSetId: null}`) per seat; each room's `room.create` sorts before its seats by `created_at` | AC 4, D124 |
| › dry run reports `code_taken` for an existing room (also a disabled one) and writes nothing | AC 2, AC 3 |
| › code taken between dry run and confirm → 422 `import_invalid`, zero rooms, seats and audit rows from the file | All-or-nothing |
| › forced unique violation inside the transaction (e.g. a seat code clash planted so `seats_org_code_key` fires) → 409 `room_code_taken`, nothing written | All-or-nothing, race mapping |
| › same code in another org is not taken; rows land only in the scope org | R6 |
| › total seats > 5000 → 422 `import_too_many_seats`, nothing written | Limit |
| › lock timeout while another import holds the advisory lock → 409 `import_busy` (pattern of `src/server/devices/import-confirm.db.test.ts`) | Busy mapping |
| `src/app/api/rooms/import/import-routes.test.ts` › Manager and User get 422 `not_allowed` on all three routes; `getPool` and the server functions are not called | AC 1, R7 |
| › Admin and D86 super-admin reach `dryRunRoomImport` / `confirmRoomImport`; 200 / 201 with `no-store` | AC 1 |
| › body too large → 422 `import_too_large`; wrong content type → 422 `import_not_csv`; read error → 400 | Body handling |
| › template GET returns CSV headers and attachment filename | Template |

## Approach
1. **Lib definitions** (`src/lib/rooms/import.ts`): copy the shape of `src/lib/devices/import.ts` 1-103 with room columns. Report type has no `warnings` (no lenient optionals for rooms). Refusal codes: `import_not_csv | import_bad_csv | import_bad_header | import_no_rows | import_too_many_rows | import_too_many_seats`. `canImportRooms` lives here (do not import from `@/lib/devices/rules`).
2. **Validator** (`src/lib/validate/room-import.ts`), pure:
   - `mapRoomImportHeader`: same rules as `mapImportHeader` in `src/lib/validate/device-import.ts` 26-37.
   - `normalizeRoomImportRows(records, header)`: per record, check extra cells (`bad_columns`), read cells with a local `unguard` copy (device-import.ts 63-65); call `validateRoomCreate({ code, name, floor })` from `src/lib/validate/room.ts` once, mapping a failed `field` to that column (`required` when the trimmed cell is blank, else `invalid`); to report every bad field in a row, re-validate each field independently by calling `validateRoomCreate` with a known-good placeholder for the other required fields (or an equivalent per-field helper that delegates to the same function) — do not re-implement the rules. Seats: trimmed cell must match `/^\d+$/`, then `n === 0` is allowed, otherwise `validateSeatAdd({ count: n })` from `src/lib/validate/seat.ts` 18-29 must pass (1..`SEAT_LIMITS.addMax` = 50). Upper-cased code duplicates → `code_repeated` on the 2nd+ occurrence. Output keys = distinct valid codes.
   - `finalizeRoomImportRows(phase1, { taken: Set<string> })`: add `code_taken`, build summary, return rows only when there are no errors.
3. **Server** (`src/server/rooms/import.ts`, starts with `import "server-only"`):
   - `prepare`: `decodeCsv` → `parseCsv(text, { maxRows: 1000 })` → header → phase 1 → sum of valid seats > 5000 → `import_too_many_seats` (whole-file, after parsing).
   - `loadRoomImportFacts`: `orgQuery(c, scope, "select code from rooms where org_id = $1 and code = any($2::text[])", [keys])`. Exact match is correct: codes are stored upper-cased by the validator and the unique key is `(org_id, code)`; disabled rooms keep their row and so their code.
   - `dryRunRoomImport`: `withTx` + `set transaction read only` (as devices/import.ts 107-110).
   - `confirmRoomImport`: inside one `withTx`: `set_config` statement/lock timeouts (30 s / 5 s), advisory lock `hashtextextended('simap.room_import:' || org_id, 0)`, reload facts, finalize; any error → throw abort → 422 `import_invalid`. Pre-generate room ids with `randomUUID`. Bulk insert rooms with `unnest(ids, codes, names, floors, seat_counts)` setting `seat_counter = seats` (equivalent to n calls of `allocateSeatSeq`, D30). Bulk insert seats with `unnest(room_ids, seqs, codes)` where seq = 1..n and code = `formatSeatCode(roomCode, seq)` (`src/lib/rooms/seat-code.ts`); geometry uses column defaults. Bulk insert audit rows (`room.create` at `now()`, `seat.create` at `now() + 1 microsecond`, entity `room` / `seat`), the same columns `writeAudit` writes (`src/server/audit/write.ts` 19-31 is a plain insert with no side effects, so a bulk insert is parity). All SQL uses the select-from-subselect `org_id = $1` form required by `orgQuery`; every CSV value travels as a bound array element.
   - Error mapping in a local wrapper: abort → its refusal; `roomConflict(err)` (`src/server/rooms/pg-error.ts`) → 409 `room_code_taken`; `txTimeout(err)` (`src/server/devices/pg-error.ts` 36-41) → 409 `import_busy` / 503 `unavailable`. Do not reuse `inTx` from `rooms.ts` (its `Abort` is private and its Refusal has no 422).
   - No other side effects: `createRoom` (`src/server/rooms/rooms.ts` 100-126) writes only the room and its audit row, so no layout/music rows are needed.
4. **Routes**: each handler is `withAuth(..., { tier: "user" })` with `if (!canImportRooms(ctx.tier)) return apiError(422, "not_allowed")` as the first statement, before `getPool`, the body and any query (R7; note `POST /api/rooms` uses `tier: "admin"`, which would answer 403, so do not copy that). Body via `readBytes(req, maxBytes, ["text/csv", "text/plain"])` with the devices mapping. A static `import` segment takes precedence over `src/app/api/rooms/[id]/**` in the App Router.
5. **Error copy**: add `import_too_many_seats` to `src/lib/api/error.ts` and `src/ui/copy/api.ts`.
6. Run all Checks; `pnpm test:db` locally if a DB is available.

Rules: R1 (routes → server, lib; lib stays pure; `pnpm check:layers`), R3 (no new env), R6 (every query `org_id = $1` via `orgQuery`), R7 (gate first; refusals 409/422/503 only), R2 not applicable (no schema change), R5 (tests above).

## Specialist input used
`consult-api-platform-engineer.md`:
- Adopted: reuse `src/lib/csv/parse.ts` and the DEV-13 two-phase shape, routes and refusal codes; facts query; one-transaction confirm with timeouts, advisory lock, re-check, bulk inserts; `seat_counter` set in the room insert plus a D30 continuation test; audit meta parity and 1 µs ordering; `roomConflict` and `txTimeout` mapping; gate first (422); unit and DB test lists; error-code copy.
- Adopted with change: blank `seats` cell is a `required` error, not 0 (a forgotten cell is more likely a mistake than an intended empty room; `0` stays allowed explicitly). Reversible.
- Adopted: open questions 1-6 resolved with the consult's defaults (except the blank-seats point above); confirm returns the report without ids (SIM-094.2 can add ids later).
- Checked and closed: `writeAudit` has no hooks (plain insert); the unique key is `(org_id, code)` on stored upper-case codes, and disabled rooms keep their code; `createRoom` has no extra rows.
- Not adopted: changing `toCsv` neutralisation — the template is a fixed string and room export is out of scope.

## Assumptions
- Limits: 1000 rows, 1 MiB, 0-50 seats per row, 5000 seats per file (keeps confirm well inside the 30 s statement timeout). Reversible code constants.
- Header is exactly `code,name,floor,seats`; `description` is not imported (spec lists only code, name, floor, seats).
- `import_no_rows` / `import_busy` copy in `src/ui/copy/api.ts` is worded for devices ("no device rows", "device change"); rewording to neutral text is left to SIM-094.2 (the page), not this ticket.
- Hotspots: SIM-120 (PLANNING, same batch) edits seat-changing paths in `src/server/rooms/**` and `src/server/seats/**`, but this plan only creates new files there; no overlap expected. `src/lib/api/error.ts` and `src/ui/copy/api.ts` are append-only lists often edited by API tickets (e.g. SIM-193 may add `price_changed`); expect a trivial rebase.
- Size: roughly 350-450 changed non-test lines plus tests; kept as one slice because every part mirrors existing DEV-13 code.

## Blocking questions
None. Reversible defaults taken (Ming can override in the batch approval round):
1. Seats per row 0-50 and per file 5000 total (`import_too_many_seats`, 422). Default as stated.
2. Blank `seats` cell = `required` row error (consult suggested 0). Default: error.
3. Header strict, no `description` column. Default: strict.

## Split proposal
None.
