## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/lib/validate/member-signal.ts (+ .test.ts) | `parseMemberSignal`, mirror of room parser (plan) |
| src/server/realtime/hub.ts (+ hub.test.ts) | member key space, separate 500 cap, `subscribeMember`/`deliverMember`; midnight timer counts rooms only |
| src/server/realtime/listener.ts (+ listener.test.ts) | second LISTEN on same connection; route by channel |
| src/server/realtime/stream.ts (+ stream.test.ts) | shared `openSignalStream`; `openMemberStream` |
| src/server/notifications/read.ts (+ read.test.ts) | export `myMemberId` |
| src/app/api/me/events/route.ts (+ route.test.ts) | `GET /api/me/events` |
| src/lib/realtime/client.ts (+ client.test.ts) | type-only generic over signal kind |

### Tests added / changed
- member-signal.test.ts: happy path, rejections, boundary inputs
- hub.test.ts › member signals (7 tests: routing, other org, key spaces, burst merge, separate caps, midnight, closeAll)
- listener.test.ts › member channel routing, failing second LISTEN; existing LISTEN expectations updated to both channels
- stream.test.ts › openMemberStream (frames, exp / 60 min, cap + closeAll)
- read.test.ts › myMemberId (super_admin, scoped query, no row)
- route.test.ts › 503/404/org+sub scoping/headers/exp/wrapper 401+403/never 401/403
- client.test.ts › member-kind client hidden/visible

### Checks (actual output summary)
- typecheck: pass (`next typegen && tsc --noEmit`); check:layers: "1296 files, no violations"
- format:check: "All matched files use the correct format."
- test: 503 files passed | 1 skipped; 4955 tests passed | 7 skipped
- build: exit 0, `/api/me/events` listed as dynamic

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- Ming: check public origin protocol (HTTP/2 vs HTTP/1.1); if HTTP/1.1, follow-up for cross-tab sharing before SIM-093.2.
- SIM-093.2 must treat a stream 404 as "poll only, no reconnect".

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +230 product lines, +420 test lines.
