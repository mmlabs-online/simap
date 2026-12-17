# Security review: SIM-244

## Attempt 1

**Verdict: no blockers and nothing that should be fixed.** On security grounds this can pass; it still needs green checks (R5). I read the working-tree files named in the plan's file table; I could not run `git show` or the checks.

### Findings
- 🟢 **Org scoping (R6): OK.** Every new or changed query goes through `orgQuery`, which requires `org_id = $1` and binds `$1` to the org from the token (org-scope.ts:21-24). The queries checked:
  - `anchor.ts:14`, `anchor.ts:26-27` and `anchor.ts:47` (an update only, never an insert);
  - `admin-settings.ts:105` and `admin-settings.ts:129-140`;
  - `settle.ts:93-95` and `settle.ts:305-331`.

  No query reads across orgs, and none uses an org or role from the request.
- 🟢 **Who can change the anchor: OK.** Only two paths write `schedule_anchor_at`, and both are Admin-only:
  - `saveLotterySettings`, reached only from `PUT /api/lottery/settings` (`tier: "admin"`);
  - `reanchorOnPointsOn`, reached only from `PUT /api/admin/points/settings` (`tier: "admin"`).

  Settle never writes the anchor. No request field becomes the anchor: it is either the DB `clock_timestamp()` rounded up or an open draw's `draw_at`. The interval is validated and also bounded by the DB check. `nextDrawAt` is closed-form, so a large interval cannot cause a long loop.
- 🟢 **Locks and transactions: OK.**
  - The lottery save runs its lock, `for update`, reads and upsert in one `withTx`.
  - The re-anchor runs inside the points save's transaction, after the points row lock, and takes the lottery advisory lock first.
  - Lottery code only reads `points_settings` with plain selects, and no foreign key references that table. The lock order therefore cannot form a cycle.
- 🟢 **R7: OK.** No new 401 or 403 responses. The `points_off` 409 still happens before any write.
- 🟢 **Secrets and exposure: OK.** No new env vars, no new logging, and no client-bundle changes.
- 💭 **No cross-org regression test for the new write paths.** The anchor tests in `admin-settings.db.test.ts:419+` and `settings-write.db.test.ts:171+` never check that another org's anchor stays the same. `orgQuery` already prevents this, so the risk is low; adding the test is optional.
- 💭 **The anchor is not audited.** This is deliberate (plan Approach 4). The points audit row still records the `enabled` change that caused the re-anchor.

### Follow-ups (not part of SIM-244)
- **Race between points-off and a SiLoteri enable.** This existed before SIM-244. If they run at the same moment, SiLoteri can end up enabled while points are off. Buys and settle are still blocked by their `pointsOn` checks. Fix it by taking the lottery lock on any `enabled` change in `savePointsSettings`.
- **Rollout drift between the old and new image.** Accepted by OQ-322; note it in the PR body.
