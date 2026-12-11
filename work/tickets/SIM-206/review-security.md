# Security review: security-ai-generated-code-auditor (SIM-206)

SIM-206 security review (read-only; I read generate.ts, grepped the rest, and did not read the diff or .env*): no blockers.

🟢 Lease release. `src/server/layout-ai/generate.ts:256-258`: `releaseLease` is in the `finally` that wraps everything after `acquireLease` (l.96-98). The new `break` at l.181-184 only leaves the repair loop. It then falls through to the lease_lost run record, the return and the `finally`. Release still happens on every path: early refusals, the aborted-request return at l.204, the stale return, and a throw.

🟢 Log and audit content (R3). The new reason is the fixed literal `"lease_lost"`, set at l.182 and mapped at l.212. `reasonIsCode: degraded !== null` (l.216) makes `runs.ts:68` store it as a `code` field. No provider text, prompt, error message or lease id is added. The failing `renewLease` result is a bare boolean and is not logged. The repair-failed reason is unchanged, `repair_failed:${failCode}`. UI copy at `src/ui/copy/layout-ai.ts:82` is a static string. `AI_DEGRADED` at `src/lib/layout-ai/api.ts:64` only gains a literal.

🟢 Authorization (R6/R7). Nothing changed in the actor, scope or credential flow. The new path adds no 401/403 and returns 200 with `degraded`. The lease check stays scoped by `scope`, `roomId` and `leaseId`. Statuses stay within 200/409/422/502.

🟢 Deadline path. l.177-180 and l.145 are unchanged. The `renew()` check runs after the deadline check, so the deadline still takes precedence. The reason mapping for it is unchanged.

🟡 Minor, optional. After `lease_lost`, another run can already hold the lease. This run still records its result via `recordLayoutRun` (l.218) and returns a draft. The draft is not applied to the room layout (l.49-50), and `layout_stale` (l.219) covers version drift. So there is no integrity or security impact, and this is acceptable. Optionally note it in the follow-ups. The `renew()` at l.153 (enums retry) is not part of this change. If it returns false, that path falls through to `failed(res)` and not to `lease_lost`. This is existing behaviour and out of scope (R4).

🟢 Tests. `src/server/layout-ai/generate.test.ts:339-353` cover the reason and the release. `src/lib/layout-ai/api.test.ts:73` and `src/ui/roomlayout/LayoutAiDialog.test.tsx:218` cover the contract and the UI.

Follow-ups: none required.
