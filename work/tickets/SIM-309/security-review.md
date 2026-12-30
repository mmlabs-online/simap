# Security review — SIM-309 slice 1, attempt 1 (2026-12-30)

Code read only, no tests run. No blockers.

| # | Severity | Finding | Outcome |
|---|---|---|---|
| 1 | 🟡 | `mute-vote.ts` pause: a flooder's friend can start a vote that fails, and for 10 minutes nobody can start another about the flooder in that room | Asked Ming 2026-12-30: pause only those who agreed to the failed vote? Rule unchanged until answered |
| 2 | 🟢 | `lockVoter` does not check that the caller is still active | Attempt 2 |
| 3 | 🟢 | No request limit on the vote routes; refused requests still lock the target's row and hold a pool connection | Attempt 2: 30 requests a minute per member |
| 4 | 🟢 | The list shows a vote in a disabled room, which nobody can agree to | Attempt 2 |

Checked without findings: org scoping, bypassing a mute, double or self votes, super-admin grant, voter privacy, audit, R7.
Follow-up: the same active check inside the two post transactions (older than this ticket).
