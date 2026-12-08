# Security review — SIM-089

## Attempt 1
Agent: security-ai-generated-code-auditor (commit 436b0bca). **Verdict: no blockers** — no 🔴 or 🟡 findings.

- 🟢 Org scoping (R6): `setPresenceStatus` runs both queries through `orgQuery` (`src/server/http/org-scope.ts:21-24`), member lookup `org_id = $1 and sub = $2` (`src/server/presence/presence.ts:437`), update `p.org_id = $1 and p.member_id = $2` with `s.org_id = p.org_id` (presence.ts:445-449); read paths read.ts:33, sql.ts:5-7; clear paths presence.ts:155, :325, end.ts:41-43. DB test presence.db.test.ts:560-562 covers cross-org.
- 🟢 Auth wrapper / R7: `withAuth(..., { tier: "user" })` (`src/app/api/me/presence/status/route.ts:13-30`); handler returns only 400/422/503/409 `not_checked_in`; PUT is idempotent so an `apiFetch` re-send is harmless.
- 🟢 Input validation: `validateStatus` rejects non-objects, extra keys, missing key (`src/lib/validate/presence.ts:29-40`); exact key match (`src/lib/presence/status.ts:4-8`); 16 KiB body cap; DB CHECK (migration l.8-9); bound parameter, no free text.
- 🟢 Migration expand-only (nullable column + CHECK satisfied by existing nulls); rollback-safe (R2).
- 🟢 Status cleared on check-out (presence.ts:325), same-day reopen (presence.ts:155), D82 system end (end.ts:41).
- 🟢 Deactivation race: wrapper `memberGate` plus `for no key update` (presence.ts:437) ordering → 409, no write.
- 🟢 No secrets, env vars or logging added; `Cache-Control: no-store`, `force-dynamic`.
- 🟢 Note: every successful PUT calls `notifyRoom` even when unchanged (presence.ts:453) — a checked-in user could spam room refreshes; low impact, same pattern as other presence writes.

Follow-up (out of scope): skip `notifyRoom` when the status did not change (`and p.status_key is distinct from $4`), or a shared per-user rate limit on presence write routes.
