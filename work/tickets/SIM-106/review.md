# Review — SIM-106

## Attempt 1
Verdict: PASS

Date: 2026-12-03. Branch `claude/amazing-faraday-pm9e1x`, diff `git diff origin/main...HEAD` (20 files, +1183/-20).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1323 files, no violations".
- `pnpm test` — exit 0, "Test Files 513 passed | 1 skipped (514); Tests 5069 passed | 7 skipped (5076)".
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16, throwaway DB) — exit 0, "Test Files 32 passed (32); Tests 513 passed (513)".
- All numbers match impl-log.md attempt 1.

### Acceptance criteria
- [x] Any member lists; only an Admin (incl. D86) creates or edits; others get 403 from the wrapper — evidence: `seat-sets-routes.test.ts` › "GET as simap:user -> 200 {sets}, no-store", "POST and PATCH as simap:user -> 403 forbidden; service not called", "POST and PATCH without a token -> 401", "super_admin grant -> POST 201 and PATCH 200". Code: `route.ts` GET `tier:"user"`, POST `tier:"admin"`; `[id]/route.ts` PATCH `tier:"admin"`.
- [x] Name unique per org (case/space-insensitive, <= 60); desk = group `desk` 2x1, chair = group `chair`; missing required item -> 422 — evidence: `validate/seat-sets.test.ts` (name 60/61 code points, Vietnamese; `seatSetItemOk` group and footprint; `nextSeatSet` required by mode); DB `seat-sets-edit.db.test.ts` › "name taken on create and rename; renaming to own name in other case is fine", "missing item -> 422 required; wrong group/size/unknown/other-org-only key -> 422 invalid". Uniqueness uses `device_type_key` in `checkNameFree` (edit.ts) with the unique index as backstop (`pg-error.ts`).
- [x] Changing mode or desk of a used set -> 409 `item_in_use` with room count; rename, chair swap, hide/show allowed — evidence: DB › "used set (2 rooms, one seat unplaced): mode change -> 409 rooms 2; row unchanged, no audit", "used set: rename, chair swap, hide, show -> 200, one update audit row each"; route › "service refusals map to status and code; item_in_use body carries rooms". Desk change: covered at unit level only (`mayBreakSeats` test) because the library has a single desk item (`desk.single`); recorded in impl-log, accepted.
- [x] Hiding the default set -> 422; nothing is ever deleted — evidence: DB › "default Standard: hide -> 422 not_allowed, rename ok; seats with no set count as using it"; route › "no DELETE export in either route module"; `grep -rn -i "delete from seat_sets" src` returns nothing.
- [x] Every query scoped by the token's org; one audit row per change — evidence: `edit.test.ts` › "every statement binds scope.orgId as $1", "no-op patch writes and audits nothing", "refusals (422, 409 in use, 409 name) issue no update and no audit"; DB › "id of another org -> 404, its row unchanged; list is own org only", create test asserts one `seat_set.create` row each. Every statement in `edit.ts` goes through `orgQuery`.
- Manual (Standard room unchanged): not run in a browser. The diff touches no layout, map or rendering code; `listSeatSets` refactor (`seat-sets.ts`) is behaviour-preserving (same SQL columns and order via `COLS`/`toDto`); `pnpm test:db` layout suites pass. Accepted on that evidence.
- Ming verification after merge: none (plan).

### SIM-105 lock-order follow-up (work/tickets/SIM-105/security-review.md, Follow-ups)
- Respected. SIM-105 save order: room `for update` -> seats `for update` -> seat_sets `for share` -> map_items `for key share`.
- `updateSeatSet` (`src/server/seat-sets/edit.ts`) locks only the `seat_sets` row (`... where org_id = $1 and id = $2 for update`), then reads `map_items` and `seats` with no row locks (`count(distinct room_id)`), updates the already-locked set row and inserts the audit row. It never waits on a seat or room lock while holding the set, so no cycle with the save (which holds seats and waits on the set). This is the follow-up's option "lock only `seat_sets` and read seats without row locks".
- No trigger on `seat_sets` touches seats (migration `20261203120000_seat_sets.sql`: triggers only on `members` and `seats` insert). The FK check on a changed desk/chair key takes `for key share` on `map_items`, which does not conflict with the save's `for key share`.
- The `for update` conflicts with the save's `for share` and with a seat insert's FK `for key share` (incl. the `seats_default_seat_set_trg` path), so the in-use count cannot miss a concurrent seat. `edit.test.ts` asserts no `for ...` clause on seats.
- "Default switch" follow-up: not applicable (out of scope per Ming's Q7 answer; no `isDefault` in the API).

### Scope
- Every product/test file is in the plan's file list. `work/backlog.md`, `work/batches/2026-12-03-2.md`, `work/tickets/SIM-105/ticket.md`, `work/tickets/SIM-106/*` are orchestrator bookkeeping (SIM-105 MERGED, SIM-106 claimed). No High path changed.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: routes import `@/server/**` and `@/lib/**`; `edit.ts`, `pg-error.ts` start with `import "server-only"`; `check:layers` clean. R2: no schema change. R6: every statement via `orgQuery` with `$1 = scope.orgId`; other-org ids -> 404, other-org keys -> 422. R7: 401/403 only from `withAuth`; domain refusals 404/409/422 are thrown before any write inside the tx (`Abort`), DB constraint backstops map to 409/422 and roll back. R3: no config. R5: tests added for all new logic.

### Blockers from review agents
None from this reviewer's run (security-review.md for SIM-106 is the orchestrator's to add if triggered).

### Nits (do not block)
- `src/server/seat-sets/edit.ts` `createSeatSet` insert uses `select o.org_id, ... from (select $1::uuid as org_id) o where o.org_id = $1::uuid` only to satisfy `orgQuery`'s guard; a short comment would explain the odd form.
- Error order on create is 409 `seat_set_limit` before 422 item checks (matches plan Approach 3 step order, differs from the plan's general "422 before 409" line); harmless.

### Follow-ups (out of scope)
- `item_in_use` copy in `src/ui/copy/api.ts` speaks of item size; SIM-107 needs a seat-set message using `rooms` (already in impl-log).
- Optional `pnpm test:db` race case (layout save holding `for share` vs set edit `for update`) per SIM-105 security review.
- A DB test for desk change -> 409 once the library has a second 2x1 desk item.
