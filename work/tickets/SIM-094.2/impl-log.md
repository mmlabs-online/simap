# Implementation log — SIM-094.2

## Attempt 1

### Files touched
- `src/ui/copy/import.ts` (new): rooms import copy (D36); typed with `satisfies` against the server column and error codes.
- `src/ui/rooms/room-import-api.ts` (new): template, dry-run and confirm client plus `isRoomImportReport`; mirrors `device-import-api.ts`.
- `src/ui/rooms/room-import-state.ts` (new): state machine, errors only; `import_too_many_seats` is whole-file; confirm re-runs the dry run on `import_invalid` and `room_code_taken`; `roomImportErrorMessage` gives room wording for `import_no_rows` / `import_busy`.
- `src/ui/rooms/ImportRoomsDialog.tsx` (new): dialog, mirror of `ImportDevicesDialog.tsx` without Severity column and warnings.
- `src/ui/rooms/RoomsPage.tsx`, `src/ui/rooms/RoomsView.tsx` (modified): Admin-only "Import rooms" button (`onImport` set only when `canImportRooms(session.tier)`), result notice, list reload on done.
- Tests: `room-import-api.test.ts`, `room-import-state.test.ts`, `ImportRoomsDialog.test.tsx` (new); `RoomsView.test.tsx` (button and notice cases).

### Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck`: clean. `pnpm check:layers`: 2330 files, no violations.
- `pnpm test`: Test Files 917 passed | 1 skipped; Tests 9556 passed | 7 skipped (includes `src/ui/devices`, unchanged).
- `pnpm build`: exit 0.

### Out-of-plan files
None. `src/ui/copy/api.ts`, `src/ui/devices/**`, server, migrations, env untouched.

### Deviations
None.

### Follow-ups
- A valid-rows preview table needs client CSV parsing or an API change (plan question 2).
- `src/ui/copy/api.ts` still words `import_no_rows`/`import_busy` for devices; rooms override locally.

### Scope self-check
Only plan files changed; no refactors.
