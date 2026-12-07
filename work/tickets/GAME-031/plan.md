Status: READY

# Plan — GAME-031: `positions` room signal

## Scope summary
Ticket Scope (`work/tickets/GAME-031/ticket.md`):
- "Add `positions` to the room signal kinds (`src/lib/realtime/signal.ts`, validator)."
- "A local fan-out in the hub (`deliverLocal(org, room, kind)`) called by the position write, without going through Postgres NOTIFY; normal 250 ms coalescing."
- "Expose the per-member open-stream count the store needs for the 60 s clear." -> **already delivered by GAME-030** (see Assumptions).
- Spec PRE-09 *Shared positions*; D93 (signals carry only ids and kind, never row data), D152. Out of scope: client reaction (GAME-032).

Today: `ROOM_SIGNAL_KINDS = ["presence", "chat"]` (`src/lib/realtime/signal.ts` l.4); `parseRoomSignal` (`src/lib/validate/room-signal.ts` l.29) validates against that list, so the validator follows the constant automatically; `hub.deliver(payload)` (`hub.ts` l.164-170) parses a NOTIFY string and calls `queue(e, kind)`, whose 250 ms `mergeMs` timer coalesces per subscriber and kind (l.74-77); `stream.ts` l.112 sends `{kind}` only.

## Acceptance criteria -> verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | A position write sends one `positions` signal to every open stream of that org's room, coalesced per 250 ms. | `hub.test.ts` > "deliverLocal sends positions to every subscriber of the room" and "deliverLocal coalesces N calls inside 250 ms into one send" (fake timers, `mergeMs` default). `positions.unit.test.ts` > "accepted move calls deliverLocal(org, room, 'positions') once", "reset that removed an entry signals", "own-seat move that removed an entry signals". |
| 2 | The signal carries no member data; streams of other rooms and orgs receive nothing. | `hub.test.ts` > "deliverLocal: other room and other org receive nothing", "same room id in another org receives nothing"; `signal.test.ts` > "buildRoomSignal('positions') payload is exactly {org, room, kind}"; `stream.test.ts` (existing event encoding) unchanged: frame is `{"kind":"positions"}`. `deliverLocal` takes only `(org, room, kind)`, so no member id can reach it (code review). |
| 3 | When a member's last room stream closes, the store is told and clears the position after 60 s. | **Satisfied by GAME-030**: `hub.callerStreams(org, room, sub)` (`open`, `closedAt`) plus the store's lazy 60 s liveness rule, tested in GAME-030 `hub.test.ts` ("callerStreams ...", "closeAll records closedAt") and `positions.test.ts` ("60 s after last stream closed -> gone", "open stream keeps it past 60 s"). This ticket adds one regression case only: `hub.test.ts` > "deliverLocal does not disturb callerStreams/closedAt" and a check in the final review that `git diff` of this ticket does not touch `callerStreams`/`closed` code. If GAME-030 is not merged first, the ticket is BLOCKED (Depends on GAME-030). |
| 4 | Existing `presence` and `chat` signals behave as before (hub tests pass). | Existing `hub.test.ts`, `room-signal.test.ts`, `signal.test.ts`, `notify.test.ts`, `useRoomEvents` tests pass unchanged; `pnpm test`. |
| 5 | Checks green. | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI `pnpm test:db`. |

## Ming verification after merge
None for this ticket alone (no UI reacts yet; the signal is visible in DevTools > Network > the room `events` stream as `{"kind":"positions"}` after a position POST, which is end-to-end verified with GAME-032).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/realtime/signal.ts` | `ROOM_SIGNAL_KINDS = ["presence", "chat", "positions"]` (l.4) | Ticket scope | No |
| `src/lib/realtime/signal.test.ts` (modify or create if absent) | Cases for the new kind | R5 | No |
| `src/lib/validate/room-signal.test.ts` | Add `positions` accept case (validator code itself is unchanged; it reads the constant) | R5 | No |
| `src/server/realtime/hub.ts` | Add `deliverLocal(org, room, kind: RoomSignalKind): void` next to `deliver` (l.164): looks up `rooms.get(\`${org}:${room}\`)`, `queue(e, kind)` for each. Same coalescing path; no parsing, no NOTIFY. Additive only; GAME-030's `callerStreams`/`closed` untouched. | Ticket scope | No |
| `src/server/realtime/hub.test.ts` | New cases (below) | R5 | No |
| `src/server/realtime/index.ts` | Export `signalRoomLocal(org, room, kind)`: `globalThis.__simapRealtime?.hub.deliverLocal(...)`, no-op when the hub does not exist. Never calls `getRealtime()` (creating a LISTEN connection from a write is wrong; with no hub there is no stream to notify). Same lazy-read pattern GAME-030 uses for `streams`. | One place that routes handlers/services use, keeps `globalThis` access out of the service | No |
| `src/server/positions/positions.ts` (created by GAME-030) | Call `signalRoomLocal(scope.orgId, roomId, "positions")` after a `store.set`/`store.clear` that changed the store, in `setOwnPosition` only (not in `listRoomPositions`). Synchronous, after the validate+set block, so GAME-033's atomic block stays atomic. A reset/own-seat clear signals only when `store.clear` removed an entry. | Ticket scope: "called by the position write" | No |
| `src/server/positions/positions.unit.test.ts` (created by GAME-030) | Add signal cases (below); inject the signal function into the service (parameter or module mock) | R5 | No |
| `src/server/realtime/stream.ts`, `src/app/api/rooms/[id]/position/route.ts` | **Not edited.** Stream already forwards any kind from the hub; route calls the service which signals. (The ticket's "Files" list names `stream.ts`; no change is needed.) | R4 | No |
| `src/ui/checkin/useRoomEvents.ts` | **Not edited** (its `kindOf`, l.16-19, ignores unknown kinds, so `positions` is harmless until GAME-032 handles it) | Out of scope | No |

**High path prediction: none touched** (no `src/server/http/**`, `.env.example`, `*auth*`, `*config*`, `db/migrations/**`). Security review trigger fires (`src/server/`, area `security`) - expected. Gate is none.

## Data model / migration
None.

## API contract
None changed. The SSE `signal` event gains a third possible body, `{"kind":"positions"}`; clients must ignore unknown kinds (the existing client already does).

## Tests to write
| Test (file > name) | Covers |
|---|---|
| `src/lib/realtime/signal.test.ts` > "ROOM_SIGNAL_KINDS includes positions"; "buildRoomSignal(org, room, 'positions') is exactly {org, room, kind}"; "unknown kind still throws" | AC2, AC4 |
| `src/lib/validate/room-signal.test.ts` > "accepts kind positions"; existing malformed/extra-key/unknown-kind cases still null | AC4 |
| `src/server/realtime/hub.test.ts` > "deliverLocal reaches every subscriber of org:room"; "deliverLocal coalesces repeated calls within 250 ms into one send, a later call after the flush sends again"; "deliverLocal merges per kind (presence and positions both queued -> one of each)"; "other room and other org get nothing"; "no subscribers -> no-op, no timer armed"; "a throwing subscriber does not stop the others"; "deliverLocal leaves callerStreams/closedAt unchanged"; existing cases untouched | AC1, AC2, AC3 (regression), AC4 |
| `src/server/realtime/index.test.ts` (new only if the repo already tests `index.ts`; otherwise skip) > "signalRoomLocal is a no-op without a hub and does not create one" | R3/no listener side effect |
| `src/server/positions/positions.unit.test.ts` > "valid move signals once with (org, room, 'positions')"; "refused move (409/422) does not signal"; "429 never reaches the service (route test), so no signal"; "reset that removed an entry signals; reset with nothing stored does not"; "own-seat move clearing an entry signals"; "signal is called after store.set in the same tick (no await between validate, set, signal)"; "listRoomPositions (GET) never signals" | AC1, AC2 |
| `src/server/positions/positions.db.test.ts` (optional, only if GAME-030's harness makes it a 5-line addition) > "POST by member A, with a hub subscriber for room A and one for room B in the same org and one in org B, only A's subscriber receives positions" | AC1, AC2 end to end |

## Approach
1. Add `positions` to `ROOM_SIGNAL_KINDS`; the validator and `buildRoomSignal` follow the constant. Confirm TypeScript exhaustiveness: grep `RoomSignalKind` users (`useRoomEvents.ts`, `client.ts`, `notify.ts`, `stream.ts`); none switches exhaustively (checked: `kindOf` compares literals), so nothing else breaks.
2. Add `deliverLocal` to the hub, reusing `queue` so coalescing is identical to `deliver`. Not routed through `parseRoomSignal`: org/room come from the verified token scope and the route's `isCanonicalUuid` check, not from outside input.
3. Add `signalRoomLocal` in `src/server/realtime/index.ts` (lazy `globalThis.__simapRealtime`, no `getRealtime()`).
4. In GAME-030's `setOwnPosition`, call it once after the synchronous validate+set/clear block when the store changed. Never signal on refusal, never signal from GET, no log line (GAME-030 console-spy test must keep passing).
5. Single-instance caveat: `deliverLocal` reaches only streams on this process, consistent with positions living in this process (GAME-030 Assumptions, spec section 8). Presence/chat keep using NOTIFY across instances.
6. Rules: R1 service (`src/server/**`) imports hub through `src/server/realtime/index.ts`; no UI/lib layering change. R6 key is `${org}:${room}` from the token scope. R7 no auth codes; the signal is sent after a successful write, and nothing after it can fail. R3 no env. R5 tests above. R2 no schema.

## Specialist input used
None (fast lane, no consult files).

## Assumptions
- **Builds on the GAME-030 plan (not yet implemented, same batch 2026-12-07-3, runs before this ticket).** Names relied on: `callerStreams(org, room, sub)` in `hub.ts`; `src/server/realtime/positions.ts` store (`getPositions()`, synchronous `set/get/clear/list/clearRoom/sweepAll`); `src/server/positions/positions.ts` service `setOwnPosition(db, scope, sub, access, tier, roomId, input, now)`; `positions.unit.test.ts`. If GAME-030 lands with different names, the implementer adapts and records it in `impl-log.md`; the behaviour above does not change.
- **Ticket item 3 and AC3 are done by GAME-030** (`callerStreams` + lazy 60 s check on read; GAME-030 AC4 and AC7). This ticket adds no store/hub liveness code. AC3 is verified by pointing at GAME-030's tests plus the regression case above. Note the wording "the store is told": GAME-030 chose pull (store asks the hub on read) instead of push, so nothing is sent to the store when the last stream closes; the observable behaviour (cleared 60 s later) is the same.
- **Hotspots (rebase/same-branch expected, batch is sequential):** `src/server/realtime/hub.ts` (GAME-030 before, this ticket after), `src/server/positions/positions.ts` and `positions.unit.test.ts` (GAME-030 creates; GAME-033 edits later). `src/server/realtime/index.ts` is also touched by no other open ticket known to the planner.
- **Signal trigger.** One signal per accepted write (including a clearing write that removed an entry). Entries dropped lazily (check-out, move seat, 60 s expiry, layout re-validation) send no `positions` signal: check-out/move/D82 already send `presence`, and GAME-032's client refetches positions on `presence` and on open. See question 1.
- The signal is not sent to the writer's own streams differently: the writer also gets it (cheap, idempotent refetch; client may ignore, GAME-032).
- 250 ms coalescing comes from the existing `mergeMs` default; it is not changed. Worst-case latency to a viewer is about 250 ms plus a client refetch, inside "about a second".
- The `positions` kind is accepted by `parseRoomSignal`, so a NOTIFY with that kind from another instance would also fan out; nothing sends one (accepted, harmless).
- Size: about 30 production lines, 120 test lines. One slice.

## Questions for Ming (non-blocking; the plan proceeds on the defaults)
1. **Ghost after the 60 s clear.** When the server clears a position by itself (60 s after the member's last stream closed), other viewers are not notified, so they keep seeing the character away from the seat until the next signal or reload. *Default: do not signal for server-side expiry in this ticket; viewers' next presence/chat signal or reload fixes it. A follow-up can add one signal from the periodic sweep.*
2. **Signal on a no-op reset.** A reset when the member has no stored position. *Default: no signal.*
3. **Cross-instance.** Position signals reach only streams on the same server process, like the positions themselves. *Default: accept (single instance, spec section 8).*

## Blocking questions
None.

## Split proposal
None.
