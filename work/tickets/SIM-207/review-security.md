# SIM-207 security review

Security review of SIM-207 (src/server/layout-ai/generate.ts): no blockers (🔴) and no should-fix items (🟡). I read generate.ts lines 100-272 and impl-log.md. I did not read the tests, plan.md or lease.ts, and I did not run any checks, so the check results are the implementer's claims.

🟢 Verified, no issue:
- R6 (org scoping and roles): no auth or scoping change. renew() (line 115) still calls renewLease(pool, scope, roomId, leaseId), and refuse() records with the same scope.
- R7 (401/403 after a side effect): the lease-lost path (lines 160-167) returns aiFailureStatus(res.code). res.code is always ai_unavailable there, because the branch only runs after that code, so the status is 502. No 401/403 or auth code can come out of it.
- No extra provider call: when renew() returns false (lines 155-158), leaseLost is set and the enums = false; call() retry is skipped. res stays the first failed result and returns at line 160 before any second call.
- No leaked detail: lease_lost is a fixed internal reason code stored with reasonIsCode: true, like the existing deadline and lease_lost reasons. The client response carries only code ai_unavailable. The provider res.reason (bad_request) is used only in the branch condition and is not copied to the response or the audit record. I saw no new logging and no secret handling.
- Lease release: releaseLease runs in the finally block (line 267) on every return path, including the new one and the catch rethrow.
- Client abort: refuse() (lines 122-135) still maps an aborted request to client_aborted with a 502. The retry condition also requires !signal?.aborted (line 152), so the new branch cannot override that.

Follow-ups: none.
