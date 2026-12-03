# SIM-093.4: Notifications: member SSE stream (`GET /api/me/events`)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-093 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T03:44:43Z |
| PR | — |

## Goal
An open tab learns about a new notification at once: the `simap_member_events` signal that SIM-093 writes reaches the
recipient's browser over a per-member stream.

## Scope reference
- `docs/spec-v1.md` NTF-01 ("New notifications reach an open tab over the D93 signal mechanism … falls back to
  polling"); D93 (signal rules, stream limits), D118.
- Split from SIM-093 (plan.md "Split proposal", slice 2; Ming 2026-12-03: "tách SIM-093.4").

## Scope
- Second `LISTEN` on `simap_member_events` in `src/server/realtime/listener.ts` (same connection, no new env).
- `parseMemberSignal` in `src/lib/validate/` (payload: org, member, kind; ids only).
- Second key space `org:member:<id>` in `src/server/realtime/hub.ts`.
- `GET /api/me/events` (every tier): member resolved from the token `sub` + `org`; same 503 / connection cap /
  token-expiry / 60-minute rules as the D93 room stream.
- Decide and document the connection budget with the check-in room stream (two streams per tab; A8 cap 500; browser
  ~6 per origin): e.g. close on hidden tabs as D93 (4), or one multiplexed stream.

## Out of scope
- The bell UI (SIM-093.2); new notification kinds.

## Acceptance criteria
- [ ] A notification written for member X reaches X's open `/api/me/events` stream and no other member's stream.
- [ ] The stream carries ids and the kind only; it follows the D93 limits (503 when the listener is down, cap,
      token expiry, 60 minutes).
- [ ] A member of another org or with another `sub` never receives X's signal.
- [ ] The connection-budget choice is written in the plan and covered by a test where it is code.

## Test plan
- Unit: signal parser, hub routing per member, route limits.
- Manual: two browsers, approve a request, the requester's stream fires.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt plan SIM-093, tách SIM-093.4".

## Handoff
- 2026-12-03 — claude — BACKLOG; split from SIM-093 (slice 2).
