# GAME-031 security review (security-ai-generated-code-auditor)

## Attempt 1 — 2026-12-07

**Security: PASS.** No 🔴, and no 🟡.

🟢 **1. The signal carries no member data.**
- `deliverLocal(org, room, kind)` takes no member id and no payload (hub.ts:189-193).
- The stream writes only `{kind}` (stream.ts:112).
- `buildRoomSignal` is unchanged except that `positions` is added to the allow-list (signal.ts:8-13).

🟢 **2. Only that org's room streams receive it (R6).**
- Both calls pass `scope.orgId` from the verified token (positions.ts:85,162).
- `roomId` is checked as a canonical uuid and as visible in the org (`r.org_id = $1`). The caller must be actively checked in to that room. All of this happens before any signal.
- The hub key `${org}:${room}` is the same key that `subscribe` uses.

🟢 **3. It cannot be triggered across orgs.**
- The only callers are in `setOwnPosition`, and they run only after a successful write or a clear that removed something.
- Refusals and the super_admin path return before the signal. GET never signals.
- `signalRoomLocal` never calls `getRealtime()`.

🟢 **4. It cannot be amplified.**
- The per-`org:sub` move limiter runs before any DB work.
- Each write sends at most one `deliverLocal`.
- Signals are merged per kind within 250 ms for each subscriber.
- The existing caps apply: 500 streams, 8 per caller.

🟢 **5. Nothing sensitive is logged, and R7 holds.**
- No new log lines, env names or config (R3).
- No 401/403 after a side effect (R7).

💭 `deliverLocal` skips `parseRoomSignal`. This is safe because of the types and the verified scope, and the contract is documented in the doc comment.

💭 Viewers of a room learn that someone moved and when. They are same-org members who can already GET positions.

Follow-ups (out of scope):
- No signal is sent when a position expires on the server (plan question 1).
- With several instances, positions would need NOTIFY. `parseRoomSignal` already accepts `positions`.
