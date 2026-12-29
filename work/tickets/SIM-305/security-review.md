# Security review — SIM-305

## Attempt 1
Result: no blockers (static read; no tests run, no live Cloudflare call). Summary of the agent's reply, recorded by the orchestrator.

- 🟡 1. Token replay, `src/server/chat/post-check.ts:61-73`: single use is left to siteverify, and repeats sent within about
  5 s may all pass, also across members and orgs. Fix: claim `sha256(token)` in a process-wide map, synchronously after
  the limiter and before the outbound call; TTL at least 300 s; never release a claim; prune in the existing timer.
- 🟢 2. `src/server/turnstile/verify.ts:50-54`: a refused secret and a Cloudflare error both log `refused`. Fix: log
  `secret_refused` from a fixed allowlist.
- 🟢 3. `images/route.ts:27-35`: up to 1 MB per request is held up to 5 s longer. Optional: cap checks in flight per member.
- 🟢 4. `src/server/turnstile/verify.ts:57`: the test-secret bypass relies on the config guard alone. Optional:
  `if (testSecret && !production)`.
- No finding: posting without a token, fail-open, action and hostname, leaks, R6, R7.
