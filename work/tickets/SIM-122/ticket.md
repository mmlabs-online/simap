# SIM-122: Realtime streams: per-caller stream cap and backpressure

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | S |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-093.4 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/251 |

## Goal
One caller can no longer exhaust a process's realtime stream slots, so other members and orgs keep their live
updates. A reader that stops reading no longer builds up a server-side queue.

## Scope reference
- D93 (3) (room stream: 503 above 500 streams per process) and the member stream contract from SIM-093.4 (NTF-01).
- SIM-093.4 `security-review.md`: finding 1 (🟡 one user can fill the per-process member cap, CWE-770/CWE-400) and
  finding 7 (no backpressure on a stalled reader). Its follow-ups extend the per-caller limit to the room stream.
- Adds a per-caller limit inside the D93 per-process cap. If the planner judges that this changes the D93 contract, it
  proposes a one-line D93 note for Ming. It changes no response code: a refused stream is still 503 `unavailable`.

## Scope
- Per-caller limit in the hub (`src/server/realtime/hub.ts`):
  - member streams: at most N per `org:member` key (security review proposes 8);
  - room streams: at most N per caller (`org` + token `sub`) per room.
  - The limit is a `HubDeps` value with a default, not env config.
- Both routes map a refused subscription to the existing 503 `unavailable`, before the stream opens (R7 unchanged).
- Backpressure in the shared stream writer (`src/server/realtime/stream.ts`): when
  `controller.desiredSize !== null && controller.desiredSize <= 0`, the stream cleans up and closes instead of
  enqueueing. One fix covers both stream types.

## Out of scope
- Client changes. The bell and room clients already treat 503 as backoff (SIM-093.5, D93 (4)).
- Changing the per-process caps of 500, `Retry-After` handling, and making room streams stop on 404.

## Acceptance criteria
- [ ] The (N+1)th member stream for the same `org:member` gets 503 `unavailable`. Another member, or the same member id
  in another org, can still subscribe.
- [ ] The (N+1)th room stream for the same caller in the same room gets 503. Another caller in that room can still
  subscribe.
- [ ] Closing a stream frees its per-caller slot. `closeAll` (listener lost) resets the per-caller counts.
- [ ] A stream whose reader stops reading is closed once its queue is full. Normal streams (ready, signals, pings) are
  unaffected.
- [ ] Existing room and member stream behaviour and tests are unchanged apart from these limits.

## Technical notes
- Files: `src/server/realtime/{hub,stream}.ts` and tests; maybe `src/app/api/me/events/route.ts` and
  `src/app/api/rooms/[id]/events/route.ts` (to pass `sub`). None is a High path.
- Risks / open questions: the room hub is keyed `org:room`, so a per-caller room limit needs the caller's `sub` at
  subscribe time. N must leave room for normal multi-tab use (hidden tabs already close their streams).

## Test plan
- Unit: hub per-key limits (member and room, cross-org isolation, release on close and `closeAll`); stream writer closes
  when `desiredSize <= 0` (fake controller).
- Manual: open several tabs. All stay live. A scripted loop of N+1 `curl -N` gets 503 on the last.

## Notes / answers from Ming

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 4, about 190k tokens (planner×1 sonnet 39k, implementer×1 50k, reviewer×1 55k, security-ai-generated-code-auditor×1 46k; fast lane, no consults).
- Done: per-caller cap (8) in the hub for member (`org:member`) and room (`org:room:sub`) streams; backpressure close in the stream writer (`highWaterMark: 16`); room route passes `ctx.sub`. Review and security both PASS on attempt 1. PR https://github.com/mmlabs-online/simap/pull/251.
- In progress / next: Ming merges and decides the proposed D93 (3) addendum (wording in plan.md and the PR).
- Gotchas: two 60-minute stream tests now step fake time in 20 s increments, because a single jump queues unread pings and trips the backpressure close. Follow-ups: a cross-room per-caller limit; `controller.error` instead of `close` on backpressure.
