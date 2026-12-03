Status: READY

# Plan — SIM-122: Realtime streams: per-caller stream cap and backpressure

## Scope summary
- ticket.md Scope: "member streams: at most N per `org:member` key (security review proposes 8); room streams: at most N per caller (`org` + token `sub`) per room. The limit is a `HubDeps` value with a default, not env config." and "Both routes map a refused subscription to the existing 503 `unavailable`, before the stream opens (R7 unchanged)."
- ticket.md Scope: "Backpressure in the shared stream writer: when `controller.desiredSize !== null && controller.desiredSize <= 0`, the stream cleans up and closes instead of enqueueing."
- D93 (3): "503 when the DB/listener is unavailable or above 500 streams per process". The per-process caps stay.
- security-review.md (SIM-093.4) finding 1 (fix: `memberPerKeyCap = 8`, return null at the limit; same limit for rooms keyed per caller) and finding 7 (check `desiredSize` in `write`).

## Decisions made in this plan
1. **N = 8 for both streams**, as one `HubDeps` value `perCallerCap` (default 8), not two.
   - The review proposes 8 for members. A room view is one stream per open tab, and hidden tabs already close theirs (D93 (4)). 8 visible plus background tabs is generous, and one caller still can't take more than 8/500 (1.6%) of a process.
   - Both streams get the same multi-tab pattern, so one value keeps the contract simple. Tests pass a small value.
2. **Room route passes `sub` as a required `caller` argument.** `ctx.sub` is the verified token subject (with-auth.ts:75-85, already used by `me/events`). The signature becomes `hub.subscribe(org, room, caller, sub)` and `StreamDeps` gets a required `callerSub: string`.
   - Required, not optional: a future route that forgets it fails typecheck instead of silently skipping the limit (fail closed).
   - No client input is read (R6). The hub key is `${org}:${room}:${caller}`. `org` and `room` are UUIDs, so a `sub` containing ":" cannot collide, because it is the last segment.
   - The member route needs no change: the per-key limit is the size of the existing `members.get("org:member")` set.
3. **Backpressure uses a larger queue.** The stream gets a queuing strategy `{ highWaterMark: 16 }` (counts chunks). With the default of 1, the `ready` frame enqueued in `start()` would already leave `desiredSize` at 0, so a signal arriving before the first pull would wrongly close a healthy stream. At 16, only a reader that is 16 frames behind is closed (about 1 KB; a stalled reader no longer grows a queue).
4. **D93 note: yes, recommended.** The per-caller limit adds a new 503 condition and backpressure adds a new server-side close, and D93 (3) lists the 503 conditions. No response code or client behaviour changes. Exact one-line wording for Ming to add to `work/decisions.md` (this plan does not edit it):

   > D93 (3) addendum (SIM-122): `GET /api/rooms/[id]/events` and `GET /api/me/events` also answer 503 `unavailable` above 8 open streams per caller (room: org + token sub + room; member: org + member), and the server closes a stream whose reader stops reading (queue of 16 frames full); the per-process caps of 500 are unchanged.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | (N+1)th member stream for the same `org:member` gets 503; another member and the same id in another org can still subscribe | `hub.test.ts › member per-caller cap`; `stream.test.ts › openMemberStream returns null at the per-caller cap`; `me/events/route.test.ts` existing 503-on-null case |
| 2 | (N+1)th room stream for the same caller in the same room gets 503; another caller in that room still subscribes | `hub.test.ts › room per-caller cap`; `rooms/[id]/events/route.test.ts › passes the token sub as caller` plus existing 503-on-null case |
| 3 | Closing a stream frees its per-caller slot; `closeAll` resets the per-caller counts | `hub.test.ts › unsubscribe frees a slot (idempotent twice)`; `› closeAll resets per-caller counts` (resubscribe N after closeAll) |
| 4 | A stream whose reader stops reading is closed once its queue is full; normal streams unaffected | `stream.test.ts › closes a stream whose reader never reads` (unsub called, no timers left); `› a reading client with signals and pings stays open`; existing stream tests green |
| 5 | Existing behaviour and tests unchanged apart from the limits | `pnpm test` green; only call-site updates in existing tests for the new `caller` arg |

Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

## Ming verification after merge
Manual, optional: open several tabs on one room and the bell, all stay live. A loop of 9 `curl -N` with one token on `/api/me/events` gets 503 on the 9th.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/server/realtime/hub.ts` | Add `perCallerCap` (default 8) to `HubDeps`. `subscribe(org, room, caller, sub)` counts per `org:room:caller` in a `Map<string, number>` (decrement in `remove`, delete at 0, clear in `closeAll`). `subscribeMember` returns null when `members.get(key)?.size >= perCallerCap`. Check the per-caller limit before the process cap check and before any state change. | Criteria 1-3 | No |
| `src/server/realtime/stream.ts` | `StreamDeps.callerSub: string`, passed to `hub.subscribe`. In `openSignalStream`, `write` calls `cleanup()` instead of enqueueing when `controller.desiredSize !== null && controller.desiredSize <= 0`. `new ReadableStream(src, { highWaterMark: 16 })`. Update doc comments. | Criteria 2, 4 | No |
| `src/app/api/rooms/[id]/events/route.ts` | Pass `callerSub: ctx.sub` to `openRoomStream`. A null stream is still 503 before the Response. | Criterion 2 | No |
| `src/server/realtime/hub.test.ts` | New cases below; update existing `subscribe` calls for the `caller` argument. | Tests | No |
| `src/server/realtime/stream.test.ts` | New cases below; add `callerSub` to existing room stream setups. | Tests | No |
| `src/app/api/rooms/[id]/events/route.test.ts` | Assert `subscribe.mock.calls[0][2]` is `"s1"` (the token sub). | Criterion 2 | No |

`src/app/api/me/events/route.ts` is not touched. No file matches a High path in `.claude/loop.config.md`, so the High-path gate does not apply (policy `high-paths+P1`: ticket is P2).
The security review trigger still runs (area `security`, path `src/server/`).

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/rooms/[id]/events` | unchanged | unchanged | 503 `unavailable` now also above 8 streams per caller per room | user tier |
| GET | `/api/me/events` | unchanged | unchanged | 503 `unavailable` now also above 8 streams per member | user tier |

No new codes. 401/403 still come only from `withAuth` (R7).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `hub.test.ts › member per-caller cap` | with `perCallerCap: 2`: 3rd subscribeMember for `o1:m1` is null; `o1:m2` and `o2:m1` still subscribe; process `memberCount` unaffected by a refused call |
| `hub.test.ts › room per-caller cap` | 3rd `subscribe("o1","r1","u1")` is null; `u2` in `r1`, `u1` in `r2` and `u1` in org `o2` still subscribe |
| `hub.test.ts › unsubscribe frees the per-caller slot` | unsubscribe then resubscribe works; double unsubscribe does not free a second slot |
| `hub.test.ts › closeAll resets per-caller counts` | after `closeAll`, the full N subscribe again for room and member |
| `hub.test.ts › refused per-caller does not consume the process cap` | `cap`/`size()` unchanged after refusals |
| `stream.test.ts › closes a stream whose reader never reads` | stub hub captures the subscriber; call `send` 17 times without reading; unsub called once, stream ends, no timers left |
| `stream.test.ts › a reading client stays open` | read as frames arrive over ready, signals and pings: not closed |
| `stream.test.ts › openRoomStream passes callerSub to the hub` and per-caller null gives null | wiring |
| `rooms/[id]/events/route.test.ts › subscribes with the token sub` | `subscribe` arg 2 is `"s1"` |

## Approach
1. hub.ts: add the cap and counts as above (R6: key includes org; no cross-org sharing).
2. stream.ts: thread `callerSub`; add the `desiredSize` guard and the strategy.
3. room route: pass `ctx.sub`.
4. Update existing tests' call sites, add the new cases.
5. Run the checks.

Rules: R1 holds (all in `src/server/**` and `src/app/api/**`; no new imports across layers). R3 holds (no env). R7 holds (refusal before the Response, no writes). R4: nothing outside this list.

## Specialist input used
None (fast lane).

## Assumptions
- A1: the per-room room limit leaves a residual gap. A caller who can see many rooms can still take 8 per room, up to the 500 process cap (about 63 rooms). The ticket scopes the limit per caller per room, so this plan follows it. A follow-up could key room streams per `org:sub` across rooms; this is not done here (R4).
- A2: the room route is a `withAuth` handler with `ctx.sub` always set (with-auth.ts:12).
- A3: hotspots: `hub.ts`, `stream.ts` and their tests are shared only with finished SIM-093.x work (no open ticket in IN_PROGRESS/REVIEW edits them; backlog shows none). No rebase expected.
- A4: the `highWaterMark: 16` value is my choice; the ticket only fixes the `desiredSize <= 0` check.

## Blocking questions
None.

## Split proposal
None. Estimated diff is about 150 lines including tests.
