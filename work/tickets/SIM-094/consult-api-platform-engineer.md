## Findings
- The DEV-13 device import already exists and is the model to copy. The shared CSV parser is also done, so SIM-094 reuses it and does not write it (spec line 524, "whichever lands first"):
  - `src/lib/csv/parse.ts` has `decodeCsv` (UTF-8 fatal, BOM dropped) and `parseCsv(text, {maxRows})`. Its records carry a spreadsheet `row` number (header = row 1). It handles quotes, CRLF and BOM. Its codes are `bad_csv`, `too_many_rows`, `no_rows`.
  - `src/lib/export/csv.ts` has `toCsv`, which the device template uses (BOM + CRLF).
  - `src/lib/devices/import.ts` has the limits (`maxRows` 1000, `maxBytes` 1 MiB), the column list, the template builder, and the issue, report and refusal types.
  - `src/lib/validate/device-import.ts` holds the pure row validation (`mapImportHeader`, `normalizeImportRows`, `finalizeImportRows`).
  - `src/server/devices/import.ts` has `dryRunImport`. It uses `withTx` with `set transaction read only` and loads org facts with `orgQuery`.
  - The same file has `confirmImport`. It sets a statement timeout and a lock timeout, takes a per-org `pg_advisory_xact_lock`, re-checks the file inside the transaction, bulk-inserts with `unnest`, then does a bulk audit insert. It maps lock timeouts to 409 `import_busy` and statement timeouts to 503.
  - Three routes: `src/app/api/devices/import/{route,dry-run/route,template/route}.ts`.
    - Each is `withAuth(..., {tier:"user"})` with `if (!canCreate(ctx.tier)) return apiError(422,"not_allowed")` as the first line, before the pool, the body or any query (R7).
    - Body reading is `readBytes(req, maxBytes, ["text/csv","text/plain"])`, mapped to 422 `import_too_large` or `import_not_csv`, and to 400 `invalid_request` on a read error.
- Single-form validators to reuse:
  - Room: `src/lib/validate/room.ts`. `validateRoomCreate({code,name,description,floor})` uppercases and trims the code (`^[A-Z0-9._-]+$`, max 32), applies NFC and trim to the name (max 120), and treats a blank floor as null (max 40). It rejects unknown keys and returns `{ok:false, field}`.
  - Seat count: `validateSeatAdd` and `SEAT_LIMITS.addMax = 50` (`src/lib/seats/types.ts`) are the SEA validator. The row's `seats` cell should go through the same limit.
- Write paths to mirror:
  - `createRoom` in `src/server/rooms/rooms.ts` inserts the room with `orgQuery`, writes a `room.create` audit with meta `{code}`, and maps a unique violation to 409 `room_code_taken` through `roomConflict` (`src/server/rooms/pg-error.ts`).
  - `addSeats` in `src/server/seats/seats.ts` locks the room, calls `allocateSeatSeq` once per seat (D30 counter, `src/server/rooms/rooms.ts`), builds codes with `formatSeatCode(room.code, n)`, bulk-inserts seats, and writes one `seat.create` per seat with meta `{code, room, seatSetId}` (D124).
  - Calling `addSeats` or `createRoom` per row would work but is slow, and each one opens its own `inTx`. For a 1000-row file that is too many round trips, and it cannot join one outer transaction.
- Spec ROO-04 is in `docs/spec-v1.md` at lines 325-338. It requires:
  - Admin only, including the D86 grant. Other tiers get 422 `not_allowed`.
  - Dry run lists row, field and reason, and writes nothing.
  - Confirm re-checks inside the transaction and writes all or nothing.
  - A room code that already exists in the org, or repeats within the file, is a row error.
  - Seats get default geometry.
- `canCreate` (`src/lib/devices/rules`) is the device Admin gate. Check whether a room-specific one exists before reusing it. If `src/lib/rooms/` has none, add a small `canImportRooms(tier)` instead of importing from devices.

## Recommendations
1. **Lib (pure, `src/lib/`)**
   - Add `src/lib/rooms/import.ts`. It holds `ROOM_IMPORT_COLUMNS = [code, name, floor, seats]`, the limits (reuse 1000 rows and 1 MiB), the template (via `toCsv`, one example row), the filename, and the report and refusal types. Mirror the DEV-13 shapes and code names (`import_not_csv`, `import_bad_csv`, `import_bad_header`, `import_no_rows`, `import_too_many_rows`, `import_too_large`, `import_invalid`).
   - Add `src/lib/validate/room-import.ts`. For each row it:
     - Calls `validateRoomCreate({code,name,floor})`, mapping a failed `field` to the row error `column`.
     - Validates `seats` as an integer within bounds (see open question 1). Accept plain digits only, with no `1e2` or `3.5`.
     - Flags repeated codes after upper-casing. Mark the second and later occurrences `code_repeated` and keep the first valid.
     - Flags `code_taken` from the DB facts.
   - Keep the same two-phase split as the device import: `normalize` is pure and produces keys, `finalize` takes the facts and produces the report and rows.
   - Header mapping should accept exactly the four columns, ignore case, and require all of them. A header problem is a whole-file 422 `import_bad_header`.
   - Report every row error, not just the first one per row. Report the row number as the spreadsheet row from `parseCsv`.
2. **Server (`src/server/rooms/import.ts`, with `import "server-only"`)**
   - Add `dryRunImport` and `confirmImport` as copies of the device versions. Facts are: `select code from rooms where org_id=$1 and code = any($2)`.
   - Compare codes case-insensitively. Check whether the DB unique index is on `code` or on `lower(code)`, and whether a disabled room still holds its code. Take the existing index as the truth and make the facts query match it.
   - Confirm runs one transaction with the timeouts, the advisory lock (`simap.room_import:<org>`), the facts re-check, a bulk room insert that returns ids with `seat_counter` preset, a bulk seat insert, and bulk audit rows.
   - Seat bulk insert: generate `seq` 1..n per room, `code = formatSeatCode(room.code, n)`, and set `rooms.seat_counter = n` in the room insert itself. This is the same result as n calls to `allocateSeatSeq` and keeps D30 consistent. Add a DB test that a later `addSeats` on an imported room continues at n+1.
   - Audit: one `room.create` per room (meta `{code}`, as `createRoom`) and one `seat.create` per seat (meta `{code, room, seatSetId: null}`, as `addSeats`). Put the room's audit rows before its seats' rows by `created_at`, as DEV-13 does with a 1 microsecond offset.
   - Map a unique violation raised by a race to 409 `room_code_taken`. Map lock timeout and statement timeout as DEV-13 does.
   - Check `writeAudit` in `src/server/audit/write.ts` for any hooks (event counters, notifications) that a bulk raw insert would skip. If it does more than insert, either loop `writeAudit` (up to about 1000 rooms plus their seats, so cap total seats) or replicate its fields exactly.
3. **Routes:** add `src/app/api/rooms/import/{route.ts, dry-run/route.ts, template/route.ts}`.
   - Put the Admin gate as the first statement of each handler (R7).
   - Check that `[id]` routing does not catch `rooms/import`. A static `import` segment beats the dynamic `[id]` in Next, but test it.
   - Return 201 for confirm and 200 for dry run, both with `Cache-Control: no-store`.
4. **Tests**
   - Unit:
     - The shared parser already has tests. Add cases only for room-specific input: diacritics in `name`, quoted commas in `name`, `seats` as `""`, `0`, `-1`, `51`, `abc`, `2.0`, ` 3 `.
     - Duplicate codes that differ only in case.
     - The template round trip (parse the template and get zero errors).
     - Route gate tests (Manager and User get 422 `not_allowed`, and nothing is read or queried).
   - DB (`pnpm test:db`):
     - Apply is all or nothing (inject a bad row, or a taken code planted between dry run and confirm, and check zero rooms, seats and audit rows remain).
     - Seat codes and counter.
     - Audit row counts.
     - The org scope: the same code in another org is not "taken".
     - The D86 grant is allowed.
5. **Docs and config:** add the new error codes to the client message map used for DEV-13 (`src/lib/api/error.ts`, `src/ui/copy/api.ts`), which the SIM-094.2 page will need. Update `.claude/loop.config.md` only if a new check is added (none is expected).

## Risks
- **Seat insert volume.** 1000 rooms at 50 seats each is 50k seat rows and 50k audit rows, which could exceed the 30 s statement timeout. Mitigation: cap the total seats per file (see question 1) and use bulk inserts.
- **Race between dry run and apply.** Re-checking inside the transaction, with the advisory lock and a unique-violation to 409 mapping, covers it. Do not trust the dry run result.
- **Auth-code rule (R7).** Any 401 or 403 after the pool is touched can repeat a write because `apiFetch` resends on 401 or 403. Keep the gate before the body read. Refusals are 409, 422 or 503 only.
- **Seat counter drift.** If the bulk insert does not set `seat_counter` to the seat count, the next manual seat add would reuse numbers (D30 breach).
- **Audit parity.** If `writeAudit` does more than a plain insert, the raw bulk audit insert would silently drop that behaviour.
- **`room.create` side effects.** `createRoom` does nothing else today (no layout row, no music or lounge row). Re-read it again before coding in case a layout default or other row is expected for a room without geometry.
- **CSV injection and encoding.** Cells beginning with `=`, `+`, `-` or `@` are only a risk when the data is exported again. Check that `toCsv` in `src/lib/export/csv.ts` already neutralises them (the room export may re-emit `name`). Quoting only matters for the template.

## Open questions
1. **Seats per row and per file.** The default is to accept `seats` from 0 to 50 per row (`SEAT_LIMITS.addMax`), reject anything else per row, and cap a file at 5,000 seats in total (`import_too_many_seats`, 422, whole-file), since confirm must finish within the timeouts. Seats = 0 creates the room alone, because ROO-01 allows an empty room; otherwise require at least 1. A blank `seats` cell would default to 0.
2. **Case rule for existing codes.** The default is to compare upper-cased codes (validators already store uppercase). Verify the DB unique index and match it exactly, including disabled rooms still holding their code.
3. **Header strictness.** The default is to require exactly `code,name,floor,seats` (case-insensitive, order free) and refuse unknown columns, as DEV-13 does (`import_bad_header`), so `description` is not imported in this ticket.
4. **Optional `floor`.** The default is that a blank floor means null, and an invalid floor (longer than 40) is a row error. DEV-13's "lenient optionals" rule does not apply to rooms, because the spec says every row is checked with the single-form validators.
5. **Response of confirm.** The default is the same report as the dry run (`okToImport`, `rows`, `errors`, `summary {rooms, seats}`) plus nothing else. Return created ids only if SIM-094.2 needs them.
6. **Rate or size of audit.** Whether 5,000 `seat.create` rows in one request should be exempt from any audit rate limit. The default is no limit, as SIM-102-style tools do not throttle audit.
