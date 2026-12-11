# Security review — SIM-197

## Attempt 1
## Security review: SIM-197, attempt 1 (worktree /home/user/wt-SIM-197)

**Verdict: no blockers and nothing to fix.** All six points you asked me to check hold. I only read files (Read/Grep/Glob); I ran no commands or checks.

### Findings

🟢 **Only Admin can write, and auth runs before any side effect (R7).** `/home/user/wt-SIM-197/src/app/api/admin/points/settings/route.ts:21-37`
- PUT and GET are both wrapped in `withAuth(..., { tier: "admin" })`, so a 401/403 can only come from the wrapper.
- Domain refusals happen before the transaction: 400 `invalid_request` for a bad shape or type, 422 `invalid_points` for a bad range.
- This branch does not change the route file. The new price keys go through the same Admin-only path as before.

🟢 **Server-side 0–1000 check matches the DB constraint.**
- `/home/user/wt-SIM-197/src/lib/points/settings.ts:79-80` sets `MUSIC_PRICE_MIN = 0` and `MUSIC_PRICE_MAX = 1000`.
- `/home/user/wt-SIM-197/src/lib/validate/points.ts:98-100` applies `inRange`, which uses `Number.isInteger`, so fractions are rejected and the response is 422.
- `/home/user/wt-SIM-197/src/lib/validate/points.ts:76-89`: the price keys are all three or none. Exact key sets are enforced (14/16/17/19 keys), so unknown keys are rejected. A non-number price gets 400.
- This matches the DB check in `/home/user/wt-SIM-197/db/migrations/20261211120000_points_music_costs.sql:47-49` (`between 0 and 1000` on all three columns). The DB constraint stays as a backstop.

🟢 **Every query is scoped to the token's org (R6).**
- `/home/user/wt-SIM-197/src/server/points/settings-write.ts:59-82` and `/home/user/wt-SIM-197/src/server/points/settings.ts:14` run every query through `orgQuery(..., scope)` with `where org_id = $1`, inside one transaction.
- The update's SET list comes from the fixed `POINTS_SETTINGS_COLUMNS` map, not from request keys, and all values are bound parameters. There is no SQL injection path.

🟢 **One audit row per save, with no PII.** `/home/user/wt-SIM-197/src/server/points/settings-write.ts:72-89`
- The row holds `actorSub` (an id), `entityId: null`, and `meta.changed` with the old and new value of each changed key. Those are all integers or booleans.
- If nothing changed, it writes no audit row (line 75).
- A previous client that omits the prices keeps the stored values (line 71), so it does not cause a false audit diff.

🟢 **The member read shows only public values.**
- `/home/user/wt-SIM-197/src/app/api/points/settings/route.ts:12-20` is `tier: "user"` and returns `toPublicSettings(s)`.
- `/home/user/wt-SIM-197/src/lib/points/history.ts:73-74` removes `managerGrantCap`, `managerMonthlyBudget` and `adminGrantCap`. The prices are meant to be public (PTS-12).
- The Admin GET also returns `updatedBy` as a display name only, never the sub (settings-write.ts:24-44, unchanged).

🟢 **No secrets.** Nothing in the touched lib, server, ui or copy files is a credential, an env read or a logged value. The client-side `readSettings` check (`/home/user/wt-SIM-197/src/ui/points/points-member-api.ts:55-60`) only validates the response shape.

### Notes (not defects)

💭 `/home/user/wt-SIM-197/src/ui/points/points-member-api.ts:57-60`
- `readSettings` now rejects any response that lacks valid prices, so the member settings call fails if it ever reaches a server older than SIM-197.
- This is not a security issue. The UI and API ship in one Next.js image, so a browser normally talks to the server that served its JS. The one exception is a tab opened before the deploy, which keeps old JS. That is harmless: old JS ignores the extra keys.

💭 The previous image can still save after this one deploys. Its column map does not include the price columns, so its UPDATE leaves the prices alone. This follows R2 expand-then-contract.

### Follow-ups
None.
