# Review — SIM-089

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, all files formatted.
- `pnpm typecheck && pnpm check:layers` — exit 0; "Check-layers: 1672 files, no violations".
- `pnpm test` — exit 0; "Test Files 664 passed | 1 skipped (665); Tests 6851 passed | 7 skipped (6858)" (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db`, `pnpm schema:check`, `pnpm migrate:smoke` — not runnable here (no Postgres/Docker); judged by reading, CI runs them. The 9 new DB tests in `src/server/presence/presence.db.test.ts:463-569` and schema-check section 14b (`scripts/schema-check.mjs:1375-1402`) use the existing fixtures/helpers the same way as neighbouring tests (`world()`, `releaseSeat(pool, scope, xSub, "user", s99)` as at l.290, `tx(fn, false) === null`, `refused(..., "23514", ...)`). No reason found for them to fail, but they are unverified until CI is green.

Diff scope note: the branch also carries `work/tickets/SIM-140.6/*` from an earlier run; not part of this ticket, excluded from review.

### Acceptance criteria
- [x] AC1 pick one of four / clear from the check-in view — `PresenceStatusPicker.test.tsx` (3 tests: labels, `aria-pressed`, onPick(key)/onPick(null), busy disables, role=alert); `status.test.ts › showStatusPicker`; `presence-api.test.ts › setStatus sends PUT …`; picker wired in `CheckinPage.tsx` Online slot (`showStatusPicker({ myRoomId: my?.roomId, shownRoomId: roomId })`); DB test "set, change and clear" (read).
- [x] AC2 409 `not_checked_in` / 422 / no late 401/403 — `validate/presence.test.ts › validateStatus` (3); `route.test.ts` (6: 200, null, 422 `invalid_status` service not called, 400, 503, 409 passthrough, 401 before body). `setPresenceStatus` (`presence.ts:425-456`) aborts only with 409; route (`status/route.ts`) returns 401/403 only via `withAuth` (R7).
- [x] AC3 others see icon on map + icon/text in Online list — `setPresenceStatus` calls `notifyRoom(c, scope, room_id, "presence")` (same as check-in/move); `read.ts:30,49` returns `status`; `SeatOverlay.test.tsx` PRE-10 tests (icon in tag, aria-label); `WhosHere.test.tsx` (icon + text); `CheckinPage` `statuses` memo keyed by `statusKey` → `RoomMap` → `SeatOverlay`. The live two-browser check was not done (no DB in sandbox) — carried to Ming verification below.
- [x] AC4 gone after check-out / earlier work date; move keeps; new check-in none — `status_key = null` in reopen UPDATE (`presence.ts:155`), `checkOut` (`presence.ts:325`), `endWhere` (`end.ts:41`, also covers `rooms/disable.ts` via `endPresenceForRoom`); provider path only inserts; reads/setter use `activeWhere` (today only). DB tests "check-out clears", "reopen the same day starts with none", "move seat keeps it", "earlier work date …", "D82 system end clears" (read, CI-run).
- [x] AC5 org-scoped, display-only, no audit — all queries via `orgQuery` with `org_id = $1` and org repeated on the `seats` join; `grep status_key` hits only the migration, `src/server/presence/{presence,read,sql,end}.ts`, `scripts/schema-check.mjs`; no export/search/dashboard file changed; no `writeAudit` in the setter; DB tests "no audit row" and "org scope" (read).
- [x] AC6 screen-reader text, zoom, reduced motion — seat button `aria-label` ends with the status label (`SeatOverlay.test.tsx`), Online row `aria-label` includes it (`WhosHere.test.tsx`); icon is `aria-hidden` inside the screen-px name tag; `STATUS_W` reserved in `layoutTags` (`tag-layout.test.ts` 2 tests incl. no overlap with Vietnamese names); no animation added.

Ming verification after merge (from plan, not reviewer-verifiable):
- Production `pnpm migrate` applies `20261208120000_presence_status.sql` cleanly; previous image keeps running.
- Real phone (390 px): picker in the Online tab and tag icon read well.
- Two browsers in one room: status icon/list update within about a second and via the fallback poll; move keeps it; check-out and back in clears it (implementer could not run this; no DB/dev server here).
- CI green on `pnpm test:db` and `pnpm schema:check` (new tests not run locally).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: ui imports only `@/lib` and `../` ui; `check:layers` clean. R2: expand-only nullable column + CHECK, new file, ordered after the latest migration (`20261207150000`). R6/R7: see AC2/AC5. R3: no config. R4: all changed product files are in the plan's file list (type-fixup row covers the four fixture edits). R5: checks green, new logic has tests.

### Blockers from review agents
None (orchestrator to copy any 🔴 from `security-review.md`; the trigger applies: `src/server/`, `db/`, `**/*.sql`).

### Nits (do not block)
- `presence.db.test.ts` "org scope": `roomStatuses(o, NOW)` reads org B's own room `o.r1`, so `[]` is trivially true; it does not show org B cannot read org A's room (existing test at l.222 already covers the cross-org 404).
- `statusOutcome`'s `StatusResult` code type `"not_checked_in" | … | string` collapses to `string`; harmless.

### Follow-ups (out of scope)
- Contract migration: CHECK `status_key is null or checked_out_at is null` once this image is live (plan, Data model).
- Off-seat characters drawn by `FollowTags` show no status icon (plan assumption); consider when SIM-090 settles tag/emote stacking.
