# SIM-084: Realtime room updates over SSE with Postgres LISTEN/NOTIFY

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | L |
| Areas | architecture, api, db, ui, security |
| Gate | plan-approval |
| Depends on | SIM-082 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/194 |

## Goal
Members on the check-in view see others check in, check out, move seat and chat within about a second instead of
the next 45 s / 3–5 s poll, with less server and DB load than polling.

## Scope reference
Ming 2026-12-01 (chat in this session): one ticket for the three items, one PR when all are done (size L on Ming's
call, no split). It changes `docs/spec-v1.md` §6 PRE-06 / PRE-08 *Polling* ("no websockets or SSE"), D76 (presence
cadence) and D92 (chat cadence): the ticket records a new decision (D93) and amends the spec in the same PR. Stack
stays as is (Next.js route handlers, `pg`, no new dependency or service); R1, R6, R7 apply.

## Scope
1. **Server event stream.** Every presence write (check-in, check-out, move seat, end-of-day and seat-loss check-outs)
   and every chat post or delete sends `NOTIFY` with a small payload `{org, room, kind}` (no member or message data).
   One dedicated `LISTEN` connection outside the request pool fans signals out in-process. New route
   `GET /api/rooms/[id]/events` streams Server-Sent Events: auth through the existing wrapper (bearer, read with
   `fetch` streaming since `EventSource` cannot send headers), room checked against the token's `org` (R6), signal
   only (`kind`, no data), heartbeat about every 25 s, `Cache-Control: no-cache, no-transform` so the Cloudflare tunnel
   does not buffer, and the stream closes when the token expires.
2. **Check-in map client.** The check-in view subscribes for the shown room and refetches presence (existing API) on
   a presence signal. While the stream is up, the presence poll slows to a 2–5 min safety net; when it is down it
   reconnects with backoff and polling returns to the D76 cadence until it is back.
3. **Chat client.** The room chat panel (SIM-082) refetches with `after=<id>` and the unread count on a chat signal
   instead of polling every 3–5 s; same fallback as item 2.

## Out of scope
- WebSockets, a custom server, Redis or a hosted realtime service (stack change, D1/D2).
- Sending row data over the stream; other pages (rooms, devices, approvals) going realtime.
- Chat speech bubbles (SIM-083), beyond them reading the same refreshed data.

## Acceptance criteria
- [ ] Each presence write and each chat post/delete sends one `NOTIFY` after its transaction commits, payload only
  `{org, room, kind}` with `kind` in `presence | chat`; DB integration test shows a listener receives it.
- [ ] `GET /api/rooms/[id]/events` answers auth errors only from the auth wrapper (R7), 404 for a room outside the
  token's org (R6), and otherwise streams `text/event-stream` with `Cache-Control: no-cache, no-transform`, a
  heartbeat at most every 30 s, only signals for that org and room, and closes when the token's `exp` passes.
- [ ] One `LISTEN` connection per server process, outside the `max: 5` pool, reconnects after a drop; a closed stream
  removes its subscriber (no leak), covered by unit tests.
- [ ] A second browser sees a check-in, check-out or move on the check-in map within 2 s (plus the walk animation);
  with the stream down, presence still updates at the D76 cadence; with it up, the poll runs every 2–5 min.
- [ ] A new chat message or deletion appears in another member's open Chat tab within 2 s without the 3–5 s poll;
  the unread count updates on the Who's here tab; fallback as above.
- [ ] D93 recorded in `work/decisions.md`; `docs/spec-v1.md` PRE-06, PRE-08 *Polling*, the D76 cadence text and a
  change-log row amended.

## Technical notes
- Files: `src/server/presence/*`, `src/server/chat/*` (NOTIFY), new `src/server/realtime/*` (listener, fan-out),
  `src/app/api/rooms/[id]/events/route.ts`, `src/ui/checkin/usePresencePoll.ts` + new stream hook,
  `src/lib/presence/poll.ts`, the SIM-082 chat hooks, `src/ui/apiFetch` streaming use, `docs/spec-v1.md`,
  `work/decisions.md`. May touch `src/server/http/**` (auth wrapper for a streaming response) → High path.
- Risks / open questions: wrapper support for long-lived responses and token expiry; the listener connection needs
  `DATABASE_URL` only (no new env); Cloudflare idle timeout (~100 s) → heartbeat; Next standalone streaming must not
  be buffered; each open tab holds one connection (HTTP/2 via Cloudflare, so no 6-per-host limit); NOTIFY inside a
  transaction is delivered on commit only.

## Test plan
- Unit: fan-out subscribe/unsubscribe, heartbeat timer, token-expiry close, SSE frame encoding, client reconnect and
  poll-cadence switch (injected timers), payload builder.
- DB (`pnpm test:db`): NOTIFY sent on each presence and chat write, not on a rolled-back one.
- Manual: two browsers on the same room through `pnpm dev`; check-in/move/check-out and chat show within 2 s; kill
  the stream (offline) → fallback polling; token expiry → reconnect.

## Notes / answers from Ming
- 2026-12-01: one big ticket for all three items, open the PR only when everything is done.

Waiting for Ming: plan approval (High tier) — M-105.
- Plan approved (2026-12-01): Ming "duyệt plan SIM-084 theo mặc định" — defaults A1–A15 as proposed, including the [AC] changes (A1, A2, A6, A8, A9, A12) (M-105).

## Handoff

### 2026-12-01 — claude — BLOCKED
- Agent calls: 3, tokens ~216k total (software-architect×1 default 70k, api-platform-engineer×1 default 31k, planner×1 default 115k; in/out split not reported)
- Done: consult (architecture, api) saved; plan.md READY, one ticket / one PR as Ming asked. 15 defaults A1–A15 (6 marked [AC] change or clarify acceptance criteria). Commit order (a) notify → (b) exp in verify/with-auth (High) → (c) realtime server + route → (d) client → (e) D93 + spec.
- In progress / next: Ming approves the plan and A1–A15 (M-105), then `/run SIM-084` resumes at IMPLEMENT.
- Gotchas: second High path `src/server/identity/verify.ts` (A10); end of day is not a DB write, so a midnight boundary signal replaces it (A1); provider check-ins in a quiet room show at the 3-min safety net at worst (A2).

### 2026-12-01 — claude — DONE
- Agent calls: 3, tokens ~304k total (implementer×1 default 156k, reviewer×1 default 95k, security-ai-generated-code-auditor×1 default 53k; in/out split not reported)
- Done: commits (a)–(e): pg_notify on every presence/chat write that changes a row; optional `exp`/`expiresAt` in verify/with-auth (High); realtime listener, hub (500 cap, 250 ms merge, midnight boundary signal), stream and `GET /api/rooms/[id]/events`; client SSE parser, connection state machine, poller safety net 180 s + reschedule + trailing re-run, `useRoomEvents` wired into the check-in page and chat; D93 and spec amendments. Review PASS on attempt 1; security no 🔴 (two 🟡: per-user stream cap, reconnect jitter).
- In progress / next: Ming does the 8 manual checks in review.md (browser, curl, tunnel, Postgres connection limit) and merges the PR.
- Gotchas: scripted smoke test against local Postgres (not committed) confirmed ready frame, cross-org isolation, ~260 ms signal latency, one listener connection and hub cleanup. No browser or tunnel check possible here.
