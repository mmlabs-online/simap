## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, exit 0; "check-layers: 1975 files, no violations".
- `pnpm test`: exit 0. Test Files 773 passed, 1 skipped (774). Tests 7878 passed, 7 skipped (7885). This matches impl-log.
- `pnpm build`: exit 0.
- `pnpm migrate` (local DB): exit 0, "up to date". The new migration was already applied.
- `pnpm schema:check`: exit 0. All 3 section 37 checks pass, then "schema check ok".
- `pnpm test:db`: exit 0. Test Files 62 passed (62). Tests 961 passed (961). This matches impl-log.

### Acceptance criteria
- [x] Approving a claim writes exactly one approved-kind notification to the claimant, and rejecting writes one rejected-kind notification. The decider is never notified. Evidence: `missions-api.db.test.ts:587` "approve writes one mission_claim_approved row per decided claim" checks 3 claims → 3 rows with claimant `member_id`, and none for the creator. `:607` "reject writes one mission_claim_rejected row" uses an exact `toEqual`. `:659` "an Admin rejecting their own claim writes no notification" shows the claim was `done` with 0 rows. Code: `src/server/points/missions.ts:671-677` adds an event only on the `replay:false` branch. `:680` makes one `writeNotifications(c, scope, ctx.sub, events)` call, which filters out the actor (`write.ts` `m.sub <> $2`).
- [x] A replay and a skipped claim write no notification, and the write is in the same transaction. Evidence: `:625` "a replayed decide writes no second notification". `:634` "skipped claims write none" covers not_found, member_not_assignable, over_budget and own_claim. `:691` is a rollback test: a TxPool wrapper throws on `pg_notify`, which leaves 0 notification rows, the claim `pending`, and no ledger or audit row. All are green in my `test:db` run. By code inspection, every skip/replay branch (`missions.ts:592-637`) calls `continue` before the push.
- [x] The bell shows clear English text for both kinds, copy is in `src/ui/copy/`, the approve text includes the amount, and both link to My Portal → Points. Evidence: `src/ui/copy/notifications.ts:76-78`. `notifications-state.test.ts:301-326` pins the exact strings, the fallbacks and `/portal?tab=points`. Code: `notifications-state.ts:47-49`.
- [x] Notifications are org-scoped (R6), carry ids only beyond the title and amount, and nothing is written while points are off. Evidence: `missions-api.db.test.ts` "another org's claim id is skipped and its claimant gets nothing" and "points off: decide refused and no notification" (409 `points_off`, 0 rows). The builder payload is exactly `{mission, amount?, excerpt?}` (`notifications.test.ts:354-396`, including a test that the 4-byte-char payload stays ≤ 1024 bytes). The DTO whitelist is at `build.ts:263`. `excerpt` (the decision note) is the approved plan decision D-2.
- [x] The migration is expand-only and `pnpm schema:check` passes; `test:db` covers both kinds, replay and skip. Evidence: `20261210150000_mission_claim_notifications.sql` re-adds the check with exactly the 15 kinds from `20261209130000` plus 2 new ones. There is no data change. Its timestamp is later than the latest on origin/main (`20261210120000`). Section 37 passes. The kind-list unit test now reads the latest migration that contains each constraint (`notifications.test.ts:335-351`) and is green.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the server imports only server/lib. `check:layers` is clean.
- R2: there is a new forward-only migration, no applied migration was edited, and a README entry was added.
- R6: the writer joins `members` on the scope org.
- R7: the route is unchanged and no auth code is added after the write.
- R4: every changed file is in the plan except `work/ming-todo.md`, which is loop bookkeeping (M-182 plan approval) and not code scope.
- R5: the checks are green and the new logic has unit and DB tests.

### Blockers from review agents
None. `security-review.md` gives PASS with no blockers.

### Nits (do not block)
- `missions-api.db.test.ts:634` "skipped claims write none": the plan listed `not_pending` among the covered skip codes. However, the `done` claim is re-sent with the same decision (approve), so it is a replay, not `not_pending`, and the asserted codes rightly leave `not_pending` out. Re-sending `done` with `"reject"` would exercise the real `not_pending` branch. The branch `continue`s before the push, so behaviour is correct by inspection.
- The new `missionClaimDecided` import in `notifications.test.ts:10` is not in alphabetical order with its neighbours. oxfmt accepts it.

### Follow-ups (out of scope)
- A claimant whose `members.sub` is null gets no row (`m.sub <> $2` is not true for null). This applies to every kind and was already noted in the plan.
