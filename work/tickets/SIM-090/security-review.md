# Security review — SIM-090

## Attempt 1
Agent: security-ai-generated-code-auditor (2026-12-08). **No 🔴 blockers.** (Run without Bash; files read from impl-log list.)

- 🟡 Rate budget is spent before the room/check-in checks (`src/app/api/rooms/[id]/emote/route.ts:23-31`): a request later refused (404/409/422/503) still uses a slot; contradicts the store comment "Only attempts that pass are recorded" (`src/server/realtime/emotes.ts:51`). Low risk (own budget only). Deliberate per PRE-11 "limit before DB work". Fix if wanted: split limiter into read-only `check` + `record` after `r.ok`; document and test either way.
- 🟢 R6 passes: all queries via `orgQuery` with `org_id = $1` from `ctx.scope.orgId` (`src/server/emotes/emotes.ts:25-30,55-60,63-71`); store keys `${org}:${room}`, limiter `${org}:${sub}`; cross-org test `emotes.test.ts:41`; no `members.tier` read (D127).
- 🟢 R7 passes: 401/403 only via `withAuth`; refusals 404/409/422, 429, 503; `store.set` + `signalRoomLocal` only after checks (`server/emotes/emotes.ts:76-77`); test `emote/route.test.ts:85`.
- 🟢 R3 passes: no secrets, env reads or logging.
- 🟢 Input: body capped 256 bytes; strict allowlist parser; canonical UUID room id; `no-store`.
- 🟢 Memory bounded (limiter + 60 s unref'd sweep); single-instance assumption (§8).
- 🟢 `memberId` exposure same as positions/presence, org-internal.
- Follow-ups: shared check-in gate helper; route test for budget after refusals.
