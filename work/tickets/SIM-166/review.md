# Review — SIM-166

## Attempt 1 — 2026-12-09
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1834 files, no violations".
- `pnpm test` — exit 1: "Tests 2 failed | 7475 passed | 12 skipped (7489)". Failures: `src/server/realtime/stream.test.ts › closes at 60 min` (known flake) and `scripts/dev-process.test.ts › root exits first; the orphan grandchild is still stopped` (file untouched by this branch; passed on re-run). Not caused by this ticket.
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres) — exit 1: "Tests 2 failed | 802 passed (804)". Failures: `src/server/members/manage.db.test.ts › getMember as user ...` (untouched file; passed on re-run) and **`src/server/rooms/rooms.db.test.ts › music lounge mark (db) › mark then unmark sets the column, returns it in the DTO and audits {from, to}`** (new in this ticket). Re-running `rooms.db.test.ts`: run 1 failed again, run 2 passed. It is order-dependent, see Issue 1.
- Mismatch with impl-log: impl-log reports `pnpm test:db` "804 passed (804)". The new test passes only when the random uuid order happens to match, so the claim is not reproducible.

### Acceptance criteria
- [x] 1a Admin marks/unmarks in the room edit dialog — evidence: `room-form.test.ts › musicLounge` (3 cases pass); `rooms.db.test.ts` mark/unmark column and DTO assertions (pass up to the audit ordering line); `RoomFormDialog.tsx:130-139` renders the checkbox only when `room` is set. The planned render assertion was not written (Issue 2).
- [x] 1b Manager 422 `not_allowed`, User 403 — evidence: `route.test.ts › User gets 403 and Manager 422 not_allowed on PATCH, with no database access` (pass); `src/app/api/rooms/[id]/route.ts:16` is the first handler line, before `params`/pool/body.
- [ ] 1c The change is audited — fake-db evidence passes (`rooms.test.ts › false -> true ...`, `flag plus name ...`), but the DB evidence test is flaky (Issue 1).
- [x] 2a Unmark empties the queue, one signal — `rooms.db.test.ts › unmark empties a stored lounge queue and signals`; `playback.unit.test.ts › setLoungeMark(false) ...` (pass).
- [x] 2b Mark stops the jukebox, keeps the resume entry, one signal — `playback.unit.test.ts › setLoungeMark(true) stops a playing jukebox ...` and `... with nothing stored still signals once` (pass).
- [x] 2c Unchanged flag writes nothing — `rooms.test.ts › flag equal to the current value alone ...`, `equal flag plus another field ...`; `rooms.db.test.ts › an unchanged flag leaves updated_at and the audit log alone` (pass).
- [ ] 3 Checks green — `pnpm test:db` fails intermittently on the new test (Issue 1).

Ming verification after merge: none beyond the local run in the plan (Rooms → Edit → tick "Music lounge" → Save → reopen shows it ticked).

### Issues
#### Issue 1 — 🔴 blocker — flaky test (R5 checks green)
- **Where**: `src/server/rooms/rooms.db.test.ts:432` (query) and `:435-438` (assertion).
- **Expected**: the test asserts the two `room.music_lounge` audit rows deterministically.
- **Actual**: the query uses `order by id`, but `audit_log.id` is `uuid default gen_random_uuid()` (`db/migrations/20261120150000_init.sql:210`), so the order is random. Observed: received `[{from:true,to:false},{from:false,to:true}]`; failed 2 of 3 runs. CI would fail about half the time.
- **Fix instruction**: make the assertion order-independent. Either change the query to `order by created_at` (the two updates are separate, awaited transactions, so `now()` differs), or keep the query and assert `expect(metas).toHaveLength(2)` plus `expect(metas).toEqual(expect.arrayContaining([{ from: false, to: true }, { from: true, to: false }]))`. Prefer `order by created_at`, which also proves the sequence. Run `pnpm test:db src/server/rooms/rooms.db.test.ts` at least 3 times and record the results in impl-log.

#### Issue 2 — 🟡 should-fix — planned test not written
- **Where**: plan `## Tests to write`, last row; impl-log "Not added: the dialog render assertion".
- **Expected**: one assertion that edit mode shows the "Music lounge" checkbox and create mode does not.
- **Actual**: not written. The impl-log says no test renders `RoomFormDialog` because it is a modal dialog. But `EntityFormDialog` only calls `showModal()` in an effect, which does not run under `renderToStaticMarkup`. Dialog tests such as `src/ui/devices/DeviceFormDialog.test.tsx` already use `renderToStaticMarkup`.
- **Fix instruction**: add `src/ui/rooms/RoomFormDialog.test.tsx`. Use `renderToStaticMarkup(<RoomFormDialog open room={room} .../>)` and expect the HTML to contain `roomsCopy.fields.musicLounge` and `type="checkbox"`. Then render with `room={null}` (create mode) and expect neither. Pass no-op props for the API and callbacks.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean, and the UI imports only `@/lib`. R6: every new SQL goes through `orgQuery` with `org_id = $1`, and the in-memory key is scoped by `scope.orgId`. R7: the Manager refusal is 422 on the handler's first line, before any side effect, and 401/403 still come only from `withAuth`. R2: no schema change. R3: not touched. R4: changed files match the plan's file list.

### Blockers from review agents
None.

### Nits (do not block)
- `src/server/music/playback.unit.test.ts` › `setLoungeMark(false) ...` does not seed a lounge queue, so it does not show the clear itself. The DB test covers it. Seeding `lounge.set(...)` and asserting `lounge.get(...)` is undefined would make the unit test match its name.
- `src/ui/rooms/RoomFormDialog.tsx:137`: the hint `<p>` is not tied to the checkbox. An `aria-describedby` with a `useId` id would let screen readers announce it.

### Follow-ups (out of scope)
- Pre-existing flakes seen during this review, in files this branch does not touch: `scripts/dev-process.test.ts › root exits first; the orphan grandchild is still stopped` and `src/server/members/manage.db.test.ts › getMember as user: ... paging pick the same ids as manager`. Both passed on re-run.

## Attempt 2 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1835 files, no violations".
- `pnpm test`: exit 1, "Tests 2 failed | 7471 passed | 12 skipped (7485)". The failures are the known flakes `src/server/realtime/stream.test.ts › closes at 60 min` and `scripts/dev-process.test.ts › root exits first; the orphan grandchild is still stopped`. Neither file is touched by this branch. Re-running both files plus `src/ui/rooms/RoomFormDialog.test.tsx` gave exit 0, "Tests 42 passed (42)".
- `pnpm build`: exit 0.
- `pnpm test:db` (local Postgres; the script runs the whole DB suite even when given a file filter): 11 runs. Runs 1-9 and 11: "Tests 804 passed (804)". Run 10: "1 failed | 803 passed". The failure was a timeout in `src/server/devices/import-confirm.db.test.ts › member row locked by another session past lock_timeout -> 409 import_busy` ("Hook timed out in 60000ms" / "Test timed out in 15000ms"). This branch does not touch that file. The new `music lounge mark (db) › mark then unmark ...` test passed in all 11 runs. In attempt 1 it failed 2 of 3 runs.
- impl-log attempt 2 matches what I saw (3x 804/804; unit suite red only on the known stream flake).

### Issue 1 (attempt 1): determinism check
- The query is now `order by created_at, id` (`src/server/rooms/rooms.db.test.ts:432`).
- `audit_log.created_at` is `timestamptz not null default now()` (`db/migrations/20261120150000_init.sql:217`). `writeAudit` (`src/server/audit/write.ts:22`) does not set it, so it takes the transaction start time.
- Each `updateRoom` call runs its own `withTx` (`src/server/rooms/rooms.ts:153` → `inTx` → `src/server/db/tx.ts` BEGIN/COMMIT). The test awaits the mark call (transaction 1 commits) before it starts the unmark call (transaction 2 begins). So the two `room.music_lounge` rows have strictly increasing `now()` values at microsecond resolution and never tie. The `id` tiebreak is never needed.
- One transaction can write both a `room.update` row and a `room.music_lounge` row with the same timestamp. The test filters on `action = 'room.music_lounge'`, so that tie does not matter here.
- Result: deterministic. Resolved.

### Acceptance criteria
- [x] 1a Admin marks/unmarks in the room edit dialog. Evidence: `room-form.test.ts › musicLounge` (3 cases), `rooms.db.test.ts › mark then unmark ...` (11/11), and the new `src/ui/rooms/RoomFormDialog.test.tsx` (2 passed). That file checks that edit mode renders `roomsCopy.fields.musicLounge`, `type="checkbox"` and `checked`, and that create mode renders neither.
- [x] 1b Manager gets 422 `not_allowed`, User gets 403. Evidence: `route.test.ts › User gets 403 and Manager 422 not_allowed on PATCH ...`. Unchanged since attempt 1.
- [x] 1c The change is audited. Evidence: `rooms.test.ts › false -> true ...` and `flag plus name ...`, plus the DB audit `{from,to}` assertion, which is now deterministic (see above).
- [x] 2a Unmark empties the queue and sends one signal. Evidence: `rooms.db.test.ts › unmark empties a stored lounge queue and signals` and `playback.unit.test.ts › setLoungeMark(false) ...`.
- [x] 2b Mark stops the jukebox, keeps the resume entry and sends one signal. Evidence: `playback.unit.test.ts › setLoungeMark(true) ...` (2 cases).
- [x] 2c An unchanged flag writes nothing. Evidence: `rooms.test.ts` (2 cases) and `rooms.db.test.ts › an unchanged flag leaves updated_at and the audit log alone`.
- [x] 3 Checks green. The only red results are known flakes or timeouts in untouched files, and each passed on re-run.

Ming verification after merge (run locally): Rooms → Edit → tick "Music lounge" → Save → reopen shows it ticked.

### Issues
None. Attempt 1 Issue 1 (blocker) and Issue 2 (should-fix) are both resolved. Attempt 2 changed only `src/server/rooms/rooms.db.test.ts` (1 line), the new `src/ui/rooms/RoomFormDialog.test.tsx` and work files, so there is no scope drift.

### Rules (CLAUDE.md)
No violations found. R1: the new test imports only `@/lib`, `../copy` and sibling UI files, and `check:layers` is clean. R5: green checks, and the new logic has tests.

### Blockers from review agents
None. `security-review.md` attempt 2 reports no findings. That section is currently an uncommitted change in the worktree, so the orchestrator should commit it with this review.

### Nits (do not block)
- Both attempt 1 nits are still open: `playback.unit.test.ts › setLoungeMark(false)` does not seed a lounge queue, and `RoomFormDialog.tsx:137` has no hint `aria-describedby`.
- `RoomFormDialog.test.tsx:31`: `toContain("checked")` is loose because any attribute containing "checked" would match. `'checked=""'` would be stricter.

### Follow-ups (out of scope)
- New flake seen during this review: `src/server/devices/import-confirm.db.test.ts › member row locked by another session past lock_timeout -> 409 import_busy` timed out once in 11 full DB-suite runs (hook 60 s, test 15 s). The file is untouched by this branch.
