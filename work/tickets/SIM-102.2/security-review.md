# Security review — SIM-102.2

## Attempt 1

Agent: security-ai-generated-code-auditor (read files at HEAD; no shell, so checks are the implementer's/reviewer's results).

**Verdict from security: PASS, no blockers.**

### 🔴 Blockers
None.

### 🟡 Should-fix (follow-up ticket, Ming's call)
1. **Shared browser keeps showing the previous member's mentions after sign-out.** `src/ui/push/push-client.ts:122-136`; `disablePush` is reachable only from the Profile card (`src/ui/push/usePushOptIn.ts:112-115`); nothing in `src/ui/auth/**` touches `pushManager`. Server filters only on active membership (`src/server/push/send.ts:84-85`). On a shared/kiosk machine, A's mentions (room, sender, message start) keep appearing after A signs out (CWE-359). Matches D106 ("kept until unsubscribed, expired or deactivated"), so a design gap, not a code defect. Fix (new ticket): best-effort DELETE + `unsubscribe()` on explicit sign-out, never blocking it; or a copy line "Turn off before signing out on a shared device."
2. **Resync moves an existing browser subscription to whoever opens Profile next.** `src/ui/push/usePushOptIn.ts:82-89` → `resyncPush` (`src/ui/push/push-client.ts:139-148`) PUTs whenever permission is granted and a local subscription exists; server `on conflict (endpoint)` reassigns it (`src/server/push/subscriptions.ts:30-43`). Member B ends up subscribed without pressing "Turn on" (B only gets B's own mentions; A's stop). Fix: resync only when the server confirms the endpoint already belongs to the caller, or document as intended.

### 🟢 / 💭 Notes
3. Proxy matcher entries `sw.js|manifest.webmanifest|icons/` (`src/proxy.ts:26`) have an unescaped `.` and no end anchor, so e.g. `/swXjs` skips the proxy (only reaches 404 today; `favicon.ico` has the same style). Later: `sw\\.js$|manifest\\.webmanifest$` plus a `proxy.test.ts` case.
4. `/sw.js` is served without its own CSP (matcher skips it). Harmless today: no `importScripts`, `fetch`, `caches` or imports (`public/sw.js:1-113`, guarded by `service-worker.test.ts`). Optional hardening (High path `next.config.ts`): `Content-Security-Policy: default-src 'none'` on `/sw.js`.
5. Click handler trusts `notification.data.url` (`public/sw.js:60`); only same-origin code can set it, so exploitation needs XSS first. Defense in depth: always rebuild with `targetUrl(data.roomId, self.location.origin)`.
6. `scripts/check-headers.mjs:71-72` asserts `worker-src 'self'` but not `manifest-src` (covered in `headers.test.ts`). Optional one-liner.

### Verified safe
- CSP (`src/lib/security/headers.ts:40-41`): `worker-src 'self'`, `manifest-src 'self'`; no `blob:`; `script-src` unchanged; correct given `'strict-dynamic'`.
- No same-origin route serves attacker-controlled JS; API routes return JSON.
- `check-headers` asserts `/sw.js` and `/manifest.webmanifest` keep static security headers and carry no CSP.
- Worker: try/catch parse, payload untrusted, text capped and plain, URL only from strict lower-case UUID + `self.location.origin` (no open redirect), no token/network/cache, `postMessage` only to same-origin window clients.
- Opening a room (`src/lib/push/open-room.ts`, `src/ui/push/usePushOpenRoom.ts`, `src/ui/checkin/CheckinPage.tsx:147-155`): message validated; `?roomId=` exactly one UUID; resolved only against the signed-in org's offered rooms (server-scoped, R6); unknown/other-org/disabled ids dropped; no client-side authz decision.
- Opt-in (`src/ui/push/push-client.ts`): permission requested first inside the click; DELETE before local unsubscribe; UA capped at 256; VAPID public key from the key route (R3); no `innerHTML`, `eval`, `localStorage` or logging in push code.
- Manifest (`src/app/manifest.ts`): static fields, imports only UI copy (R1 ok).
- R7: no new route handlers.

### Follow-ups
Sign-out unsubscribe or shared-device warning (1); resync reassignment (2); tighter proxy matcher (3); optional CSP on `/sw.js` (4).
