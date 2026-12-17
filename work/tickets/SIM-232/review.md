## Attempt 1 — 2026-12-17
Verdict: PASS

Diff base: `claude/sim-231-system-sender-179748944628729...HEAD` (stacked on SIM-231).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2501 files, no violations".
- `pnpm test` — exit 0; Test Files 989 passed | 1 skipped (990); Tests 10403 passed | 7 skipped (10410). Matches impl-log.
- `DATABASE_URL=postgres://postgres@127.0.0.1:5433/postgres pnpm test:db src/server/points/bulk-grants.db.test.ts src/server/points/grants.db.test.ts` — exit 0; Test Files 2 passed; Tests 22 passed (includes the 1,000-member `all` test under the 5 s statement timeout).
- `pnpm build` — not verifiable in this worktree: Turbopack fails with "Could not find the Next.js package (next/package.json)" because `node_modules` is a symlink outside the workspace root (environment, not code; the implementer also did not run it). typecheck covers the new route's types; CI `build` must be green before merge.

### Acceptance criteria
- [x] Only an Admin (incl. D86 super-admin); Manager/User 422 `not_allowed`; points off 409; no 401/403 after a side effect — `route.ts:17` and `:46` tier check is the first statement (before `readJson`/pool); route.test.ts "Manager and User get 422 not_allowed on POST and GET; getPool and the service not called", "Admin and super-admin reach the service…"; bulk-grants.db.test.ts "amount above adminGrantCap … points off -> 409, nothing written".
- [x] Amount above Admin cap refused as a whole (422 `grant_limit`), nothing written; > 1,000 ids 422 — `bulk-grants.ts` cap check before member resolution and any insert; DB test counts `[0,0,0]`; points.test.ts "ids: 1 and 1,000 ok; 0 -> bulk_empty; 1,001 (also with duplicates) -> bulk_too_many"; route.test.ts "1,001 ids -> 422 bulk_too_many".
- [x] Self / inactive / not_found skipped with reason; others granted; pending invitations never included — bulk-grant.test.ts `classifyGrantTarget`, `planBulkGrant ids mode`; DB test "memberIds: skip codes for self, deactivated, left, removal-pending, unknown and other-org ids…" (granted 1, six skips in request order, other org `[0,0,0]`); `all` mode never reports the caller (`planBulkGrant` + `sub <> $2` in SQL).
- [x] `all: true` grants every active member (Admins/Managers incl.) except the caller — DB tests "all: every active member except the caller…" (Manager- and Admin-tier rows granted; deactivated, left, removal-pending, other-org and an `invitations` row get nothing), "all with a super-admin caller (no member row)", "all in an org whose only active member is the caller -> granted 0".
- [x] One transaction for ledger, audit and notification rows; re-send writes nothing new and reports as granted — single `withTx` in `bulkGrantPoints`; DB tests "3 recipients…" (ledger `source=grant, ref=requestId, actor=caller`; audit `points.grant` meta `{memberId, amount, bulkRequestId}` without reason; notification `points_granted` payload `{amount, excerpt}`), "a failure at pg_notify rolls back ledger, audit and notification rows" (`[0,0,0]`), "re-send: same report, 0 new rows; partial replay writes only new members", "same request id by another Admin -> not_allowed".
- [x] Every query scoped to the token's org (R6) — every new statement goes through `orgQuery` with `org_id = $1` (`ledger.ts` `insertGrantLedgerRows`/`findLedgerRowsByRef`, `audit/write.ts` `writeAuditMany`, `bulk-grants.ts` member select and preview); other-org assertions in DB tests above.
- [x] (settled) Preview `GET` `{recipients, ownMemberId}` — DB test "readBulkGrantPreview: recipients excludes caller, inactive and other-org; ownMemberId = caller row / null; points off -> 409"; route.test.ts "GET returns {recipients, ownMemberId}; points_off -> 409".
- [x] (settled) `all` uncapped, chunked by 500, measured at 1,000 — DB test "all with 1,000 members -> granted 1000, 1000 rows in each table" passed; impl-log records 64 ms.
- [x] Single grant unchanged after the shared classifier — `grants.db.test.ts` green; status/code mapping in `grants.ts:141-153` matches the old inline checks (404, 422 `self_grant`, 409 `not_allowed`, 200 replay, 422 `member_not_assignable`).

Ming verification after merge (carry into the PR): with SIM-233 or curl with a real Admin token on the hosted app, grant to a few ticked members and to all; check one recipient's notification reads "The system gave you N cookies: "<reason>"" and re-sending the same request id adds nothing.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: route imports only `@/lib/*` and `@/server/*`; new server file starts with `import "server-only"`; lib module is pure (check:layers clean). R2/R3: no migration, no config. R4: changed files match the plan's file list exactly (plus ticket work files). R5: new logic has unit, route and DB tests. R6/R7 as above. No High path touched.

### Blockers from review agents
None (`security-review.md` attempt 1: no 🔴; its two 🟡 are listed under Follow-ups below).

### Nits (do not block)
- `src/server/points/ledger.ts:35` the edited doc comment line now exceeds the 120-column wrap used by the rest of the comment.
- `src/server/points/grants.ts:144,147` the `|| !member` / `&& prior` guards exist only for type narrowing; fine, but a short comment would make that clear.

### Follow-ups (out of scope)
- Cap check runs before the replay lookup in the bulk path (accepted in plan Assumptions): a re-send after an Admin lowers `adminGrantCap` below the amount gets 422 `grant_limit` instead of the replay report; the single grant replays first. Consider moving the cap check after `planBulkGrant` when `toInsert` is empty (security-review 🟡 1).
- Re-sending an `all` request with the same request id after a new member joined grants that new member (the set is re-resolved per OQ-293). Consider treating an `all` re-send with any prior row by the caller as a pure replay, or documenting the behaviour in PTS-15 (security-review 🟡 2).
- A re-send with the same request id but another amount/reason is reported as granted (same as the single grant); could be written down in the spec.
