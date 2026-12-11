# Implementation log — SIM-166

## Attempt 1

Plan followed; both [confirm] assumptions took their defaults (Manager PATCH of any room field -> 422 `not_allowed`, User stays 403; exactly one `music` signal per lounge flag change).

### Files touched
- `src/lib/validate/room.ts`: `musicLounge?: boolean` on the patch only (`PATCH_KEYS`); create still rejects it. Required because: ticket scope.
- `src/lib/rooms/types.ts`: `RoomDto.musicLounge`. Required because: dialog needs the current value.
- `src/server/rooms/rooms.ts`: `music_lounge` in `RoomRow`/`toDto`/`ROOM_SELECT`; `lockRoom` reads it; `updateRoom` is now `async`, writes `music_lounge = $n` only on change, audit `room.music_lounge {from,to}` only on change, `room.update` audit only when text fields are in the patch, `setLoungeMark` after commit. Required because: AC 1c, 2.
- `src/server/music/playback.ts`: new `setLoungeMark` (one room task, exactly one `music` signal). Required because: AC 2a/2b.
- `src/app/api/rooms/[id]/route.ts`: PATCH wrapper `tier: "manager"` plus first-line `atLeast(ctx.tier, "admin")` else 422 `not_allowed`. DELETE unchanged. Required because: AC 1b, R7 (refusal before any side effect).
- `src/ui/rooms/room-form.ts`, `src/ui/rooms/RoomFormDialog.tsx`, `src/ui/copy/rooms.ts`, `src/ui/copy/audit.ts`: form flag, edit-mode-only checkbox with hint, audit label. Required because: AC 1a, D36. `rooms-api.ts` needed no change (already takes `RoomPatchValue`).
- Tests: `src/app/api/rooms/route.test.ts`, `src/lib/validate/room.test.ts`, `src/ui/rooms/room-form.test.ts`, `src/server/rooms/rooms.test.ts` (lock select widened, mocks `@/server/music/playback`), `src/server/rooms/rooms.db.test.ts`, `src/server/music/playback.unit.test.ts`.
- `musicLounge: false` added to RoomDto literals: `src/lib/room-switcher.test.ts`, `src/ui/dashboard/DashboardView.test.tsx`, `src/ui/devices/PlaceDeviceDialog.test.tsx`, `src/ui/rooms/RoomsView.test.tsx`, `src/ui/RoomSwitcher.test.tsx`, `src/ui/seats/seat-view.test.ts`, `src/ui/seats/SeatsView.test.tsx` (and `room-form.test.ts`). Required because: new required field.

### Tests added
Validator (patch accepts/rejects, create rejects), room-form (flag carried, flip-only patch, flip plus name, create never sends it), route (User 403, Manager 422, no DB), rooms.test.ts (5 fake-db cases), playback.unit (3 `setLoungeMark` cases), rooms.db (5 cases: mark/unmark + audit + DTO, unchanged flag, other org 404, unmark empties queue + signal, failed tx keeps column/queue/no signal).
Not added: the dialog render assertion (checkbox in edit mode only). No existing test renders `RoomFormDialog` (it uses a modal dialog); edit-only rendering is the `{room && ...}` guard. Left to review.

### Checks
- `pnpm format:check`: clean (after `pnpm format`)
- `pnpm typecheck && pnpm check:layers`: pass; "check-layers: 1834 files, no violations"
- `pnpm test`: 7483 passed, 1 failed = the known flake `stream.test.ts > closes at 60 min`; everything else green
- `pnpm test:db` (local Postgres): "Test Files 52 passed (52), Tests 804 passed (804)"
- `pnpm build`: success

### Out-of-plan files
None. Plan adaptation: SIM-159/SIM-161 did not move any named file in a way that needed changes (the `RoomDto` literal list matched what typecheck reported).

### Follow-ups
- Add a render test for `RoomFormDialog` (create vs edit checkbox) if a dialog test harness exists later.

### Scope self-check
Only plan files touched; no migration, no `.env*`.

## Attempt 2 (REWORK)

Files touched
- `src/server/rooms/rooms.db.test.ts`: audit rows now `order by created_at, id` (was random-uuid `id` only) -- required by Issue 1 (flaky order).
- `src/ui/rooms/RoomFormDialog.test.tsx` (new): `renderToStaticMarkup` proves the "Music lounge" checkbox shows (checked) in edit mode and is absent in create mode -- required by Issue 2.

Checks
- `pnpm format:check`: all matched files use the correct format.
- `pnpm typecheck && pnpm check:layers`: pass (1835 files, no violations).
- `RoomFormDialog.test.tsx`: 2 passed.
- `pnpm test:db` (whole suite, includes rooms.db.test.ts), 3 runs: run 1 804/804 pass; run 2 804/804 pass; run 3 804/804 pass.
- `pnpm test`: 7485 passed, 1 failed (known flake `stream.test.ts > closes at 60 min`, outside this ticket).
- `pnpm build`: succeeds.

Out-of-plan files: none. Follow-ups: none.
Scope self-check: only the two review issues were changed.
