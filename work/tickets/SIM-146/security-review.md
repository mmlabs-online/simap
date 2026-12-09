# SIM-146 security review (security-ai-generated-code-auditor)

(Saved by the orchestrator from the auditor's read-only report, 2026-12-09. Files read directly; no checks run by the auditor.)

**Verdict: no 🔴, no 🟡.**

## Checked (pass)
- Route tiers: user (`points/settings`, `points/me`, `points/me/history`), manager (`points/limits`, `points/granted`, `points/grants`), admin (`admin/points/settings` GET/PUT, `admin/points/members/[id]` and `/history`, `admin/points/reversals`); all via `withAuth`; `ctx.tier` mapping in `grants/route.ts:29`, `limits/route.ts:18` cannot widen; super-admin = admin with access-audit before the handler (`with-auth.ts:101-112`).
- D127: no `members.tier` in `src/server/points/*`.
- R6: every query via `orgQuery` `org_id = $1` (ledger insert `ledger.ts:47-49`, replay `ledger.ts:68`, member lookups `grants.ts:114`, `history.ts:145`, locked original `reversals.ts:42`, budget sum `grants.ts:31-32`, history/cursor `history.ts:76-81, 206-216`); foreign ids → 404, foreign cursor → empty; own reads by verified `sub`; reversal member/amount from the locked row (`reversals.ts:70-78`) + DB trigger.
- Manager visibility: `listGrantedBy` filters `l.actor = $2` and `source in ('grant','mission')` (`history.ts:212`).
- Self-grant 422 before any write (`grants.ts:120`); amount positive safe integer (`validate/points.ts:98-101`); per-grantor `pg_advisory_xact_lock` (`grants.ts:96-102`); Admin cap only; reversal never refunds budget.
- Replay: other actor's stored row → 409 `not_allowed` (`grants.ts:121-127`); different payload returns the first entry (D168); replay after self-grant and points_off.
- Reversal: Admin only; purchase/reversal 422 (`reversals.ts:60-62`); already-reversed under `for update`; lost insert on `points_ledger_org_reverses_key` → 409 (`reversals.ts:79`); trigger error → 422 (`reversals.ts:94-99`).
- PTS-04/PTS-10: `HISTORY_COLUMNS` (`history.ts:28-32`) never selects `ref`; `checkin_early` → `work_date`, `created_at` null (`lib/points/history.ts:59`); cursor = uuid v4 id; actors by display name; audit meta ids/amounts only.
- R7: no `apiError(401|403)` in points routes; all refusals before `insertLedgerRow`; failures after it roll back → 500.
- Input validation: strict keys (`hasExactKeys`), canonical UUIDs, NFC reason 1–200 code points, `\p{Cc}`/`\p{Cf}` refused; settings PUT types → ranges → cross-field; strict list query.
- SQL injection: all values bound; interpolations are code constants (`settings-write.ts:73` columns from `POINTS_SETTINGS_COLUMNS`).
- Notifications: payload `{amount}` only (`build.ts:169,184,251`); migration lists are a superset of `20261204120000_notification_chat_mention.sql`.
- Error leakage: 500 `internal`, log only the code (`with-auth.ts:115-118`); `grant_limit` body shows only the caller's own cap/remaining.

## Findings (💭 only)
1. Reversal replay does not check the replay is for the same row (`reversals.ts:48-59`): same requestId with a different `ledgerId` returns 200 with the earlier reversal. Fix: `if (prior.reverses !== original.id) → 409 not_allowed` + DB test.
2. Two actors racing the same requestId for the same member → 500 (`grants.ts:160`); needs a UUID collision. Optional: re-run `findLedgerRowByKey` and return 409.
3. History order can bracket check-in time (`history.ts:81`) for the member/Admin; optional: order `checkin_early` by work date.
4. Member sees the reversing Admin's display name (`lib/points/history.ts:60`); product choice (PTS-05 lists granter only for grants/missions/kudos).
5. Settings read without a lock during a grant (`grants.ts:103`); negligible.
6. U+2028/U+2029 pass the one-line reason rule (`validate/points.ts:19`); follows `device.ts` precedent.

## Follow-ups
- Mission approvals must take the same advisory lock before `usedInMonth` (budget bypass otherwise).
- Manager-to-Manager collusion allowed by spec; maybe an Admin report later.
- `sum(amount)::int` overflow unreachable in practice.
