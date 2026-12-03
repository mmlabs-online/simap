# SIM-093.5: Notifications bell: live updates over the member SSE stream

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-093.2 |
| Needs Ming | M-134 (done) |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/248 |

## Goal
The bell updates within about a second when a notification is written, over the member SSE stream from SIM-093.4,
with polling kept as the fallback.

## Scope reference
- `docs/spec-v1.md` NTF-01 ("New notifications reach an open tab over the D93 signal mechanism … falls back to
  polling"); D93, D118.
- Split from SIM-093.2 (its plan.md "Split proposal", slice 2; Ming 2026-12-03: "Tách SIM-093.5").
- Follow-ups from SIM-093.4 review/security-review: stream 404 = poll only, no reconnect; refetch on every `ready`;
  poll while down; back off on 503.

## Scope
- `StreamUnavailableError` in `src/lib/realtime/client.ts`: a 404 stops the client (no retry timers).
- Shared `openEventStream({apiFetch, url, parseKind})` extracted from `useRoomEvents`; `memberKindOf` accepts
  `"notification"` only.
- `useMemberEvents` hook; the notifications provider refetches the count (and page 1 when the panel is open) on every
  `signal` and `ready`.
- Poll cadence: 180 s while live, 60 s while down, none while hidden. 503 keeps the D93 (4) 1–30 s backoff.
- Polite live-region announcement of new arrivals.
- If M-134 says the origin is HTTP/1.1: one member stream shared across same-origin tabs (Web Locks /
  BroadcastChannel leader).

## Out of scope
- New notification kinds (SIM-093.3); per-member stream cap (security follow-up from SIM-093.4).

## Acceptance criteria
- [ ] A notification for member X updates X's bell within about a second while the tab is visible.
- [ ] A stream 404 leaves the bell on polling with no reconnect; 503 and drops reconnect with backoff and poll meanwhile.
- [ ] Every `ready` refetches the count, covering signals missed while down.
- [ ] Hidden tabs hold no member stream.

## Test plan
- Unit: client 404 → stopped; `openEventStream` with a fake stream; `memberKindOf`; poll cadence.
- Browser: approve a request as Manager, the requester's bell updates.

## Notes / answers from Ming
- 2026-12-03 M-134: https://simap.mmlabs.online/ serves HTTP/2 (ALPN h2, real Let's Encrypt cert; checked by Claude at Ming's request). One member stream per visible tab is fine; the cross-tab leader is not needed.
- 2026-12-03 Ming: split from SIM-093.2.

## Handoff
- 2026-12-03 — claude — BACKLOG; split from SIM-093.2 (slice 2).

### 2026-12-03 — claude — DONE
- Agent calls: 7, about 357k tokens in total (frontend-developer×1 41k, api-platform-engineer×1 45k, planner×1 86k, implementer×2 94k, reviewer×2 90k; each agent on its default model)
- Done: the bell now follows the member SSE stream (opener shared with rooms; a 404 stops the member stream, a 503 backs off); polling is 180 s while live, 60 s while down and off while hidden; a polite live-region announcement; refresh gate, keepRead and countThenFirst race fixes. Attempt 1 was sent back for rework (route change skipped the gate, page 1 raced the count); attempt 2 passed. PR https://github.com/mmlabs-online/simap/pull/248.
- In progress / next: Ming merges, then runs the browser checks listed in the PR (bell rises within about 1 s, one pending stream per visible tab, announcement, proxy buffering).
- Gotchas: provider wiring has no hook tests (D2) and was checked by reading the code. Follow-ups: per-member stream cap and backpressure; room streams stopping on 404; Retry-After on 429; a stopped stream stays stopped across an org switch.
