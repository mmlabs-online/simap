# SIM-102.1 security review

## Attempt 1

Auditor: security-ai-generated-code-auditor. Read-only (no shell; no checks or build run). No .env* file read.

**Verdict: FAIL**

### 1. BLOCKER: SSRF allow-list (A5) bypass through a URL parser mismatch
- `src/lib/validate/push.ts:32`, `:38-41` parse the endpoint with WHATWG `new URL()`, but `:70` stores the raw client string.
- web-push 3.6.7 sends with Node's legacy `url.parse()` (`web-push-lib.js:348`, `:369`; VAPID `aud` at `:274`). The legacy parser ends the hostname at `;`, `*`, `!`, `$`, `&`, `(`, `,`, `=`, `~` and similar characters, which WHATWG allows inside a domain.
- Example: `https://attacker.example;.notify.windows.com/x` passes the allow-list as `*.notify.windows.com`, but web-push connects to `attacker.example:443`.
- Impact: any member can make the server send a blind POST to any host on port 443 with a trusted TLS certificate whenever someone mentions them. This also reveals the server's egress IP.
- Fix:
  - Require a strict hostname pattern `^(?:[a-z0-9-]+\.)+[a-z0-9-]+$`.
  - Check that the raw authority matches `u.hostname`.
  - Store the normalized `u.href`.
  - Add tests that refuse each of these characters.
  - Optionally, also check that `url.parse(raw).hostname === u.hostname`.

### 2. SHOULD-FIX: the 15 s deadline does not stop the fan-out
- `src/server/push/send.ts:111-135`: after the deadline wins `Promise.race`, the workers keep taking rows and sending. Late 404/410 replies are never cleaned up, and `timedOut` undercounts.
- Fix: add a `stopped` flag, set it after the race, and use `while (!stopped && next < rows.length)`.

### 3. NOTE: a valid but unusual endpoint gives 500 instead of 422
- `HTTPS://…` or a leading space passes WHATWG parsing but fails the DB check `endpoint like 'https://%'` (`db/migrations/20261202160000_push_subscriptions.sql:19`), so the request returns a 500.
- The `u.href` normalization from finding 1 fixes this too.

### 4. NOTE: cross-org endpoint takeover (A1) works as designed
- `src/server/push/subscriptions.ts:31-44`: this is the accepted A1 trade-off.
- It stays safe only while endpoints never appear in a response or a log.

### Checked and clean
- **VAPID private key:** it is server-only and is never under a `NEXT_PUBLIC_` name. Config errors name variables only, and the key route returns only the public key.
- **Endpoints and keys:** no route returns them and the logs never contain them.
- **R6:** every query uses `orgQuery`, except the A1 upsert, which writes only the caller's own org and member.
- **R7:** every route goes through `withAuth`. Refusals are 409/422/400/503, and push runs in `after()`.
- **Partial VAPID config:** it is treated as off, and the sender never rejects.
- **Fan-out:** bounded to 5 mentions × 10 subscriptions, concurrency 5, 5 s per send.
- **Deactivated or left members:** their subscriptions are deleted, and the sender also filters them out.
- **Payload:** minimal, with an 80-code-point excerpt. The message and room are re-checked before sending.

### Follow-up (SIM-102.2)
- After `pnpm build`, grep `.next/static` for `VAPID_PRIVATE_KEY` and `web-push`.
