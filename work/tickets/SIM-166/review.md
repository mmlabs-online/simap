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
