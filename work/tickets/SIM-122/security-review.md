# SIM-122 security review

## Attempt 1

## Security review: SIM-122, attempt 1 (per-caller stream cap and backpressure)

**Verdict: PASS from security. No 🔴 and no 🟡.** Finding 1 is closed for the member stream and partly closed for the room stream (per room, as the ticket scoped it). Finding 7 is closed. The per-caller keys cannot collide or cross orgs (R6). Refusals happen before any state change or Response (R7). The counts are freed on every exit path. There is one 💭 about lingering sockets after a backpressure close, and one 💭 about the room residual.

**Limits of this review:** I had no Bash, so I could not run `git diff origin/main...HEAD` or any of the checks. I read the current files on disk: `hub.ts`, `stream.ts`, the room route, and the new test cases in `hub.test.ts`, `stream.test.ts` and `route.test.ts`. R5 (green checks) still needs the check output from the impl log or CI.

### Findings

**Finding 1 (per-caller exhaustion, CWE-770/CWE-400): closed**
- **Member stream:** `/home/user/simap/src/server/realtime/hub.ts:139` refuses a subscribe when the existing `org:member` set already holds `perCallerCap` (default 8) streams. This check runs before the process cap check and before any state change.
  - The count is the size of the live set, so it can never drift. `removeMember` shrinks the set, and `closeAll` clears it.
  - The route already maps null to 503 `unavailable`.
- **Room stream:** `hub.ts:124-128` counts per `${org}:${room}:${caller}` in `callers`. A refused call returns null before the entry exists, before `callers.set`, and before `count++`.
  - The route passes `ctx.sub` (`/home/user/simap/src/app/api/rooms/[id]/events/route.ts:29`), and `route.test.ts:121` asserts it.
  - `callerSub` is a required field in `StreamDeps` (`stream.ts:18`), so a future caller that leaves it out fails typecheck instead of skipping the limit.
- **Tests:** they cover the 3rd-of-2 refusal, another member, the same member in another org, another caller, another room, release on unsubscribe (calling it twice frees only one slot), `closeAll` reset, and that a refusal does not use the process cap (`hub.test.ts:277-334`).

**R6 key collision and cross-org bypass: holds**
- `/home/user/simap/src/server/identity/verify.ts:143,157` rejects any token whose `sub` or `org` is not a canonical UUID, and the room id is checked with `isCanonicalUuid` at `route.ts:19`.
- Every part of `org:room:caller` and `org:member` is therefore a fixed-format UUID with no `:`, so two different tuples cannot produce the same key.
- No query string, header or body value reaches either key. The org comes from `ctx.scope` (the verified token), and the member id from the org-scoped `myMemberId`.
- Room keys, member keys and caller keys live in three separate maps.

**R7: holds**
- The only new refusal path is the hub returning null. `openSignalStream` returns null at `stream.ts:115` before it builds a ReadableStream, and the route answers 503 at `route.ts:36` before it creates the Response.
- Nothing is written to the database, and 401/403 still come only from `withAuth`.
- A backpressure close happens after the Response has been sent, so it only ends the stream (`stream.ts:32` documents this).

**Count leaks and drift: none found**
- `remove` (`hub.ts:106-119`) decrements the caller count only when `set.delete(e)` succeeds, so a second unsubscribe frees nothing.
- An old entry's late unsubscribe after `closeAll` also frees nothing. Its key is gone, or the new set does not contain it, so the new subscribers' counts are untouched.
- Every stream end runs one idempotent `cleanup`, which calls `unsub` once: abort, cancel, a failed enqueue, backpressure, exp/60 min, and hub `closeAll`.
- If subscribe returns null, nothing is registered and no timers are started.

**Finding 7 (no backpressure on a stalled reader): closed**
- `stream.ts:103` calls `cleanup()` instead of enqueueing when `desiredSize <= 0`, and the stream uses `{ highWaterMark: 16 }` (`stream.ts:139`). The server-side queue is now capped at 16 frames.
- This does reach real stalled clients. Next's `pipe-readable.js:37-90` waits for `res` `drain`, so a full socket stops the pulls and the ReadableStream queue fills.
- The first `ready` write leaves `desiredSize` at 15, not 0. That avoids the false close that a high-water mark of 1 would cause.
- Tests: `stream.test.ts:283-307`.

**💭 2. A stream closed by backpressure keeps its socket open; the hub slot is freed (CWE-400, low)**
- **Where:** `cleanup` calls `controller.close()` (`stream.ts:95`). The spec for `close()` keeps queued chunks until a reader takes them, so the stream never finishes while the reader stays stalled.
- **Risk:**
  - Next's pipe stays parked on `drain` and the TCP socket stays open. The ping and end timers are already cleared, and Node sets no socket timeout on responses by default.
  - Meanwhile the hub slot is free again. A client that never reads can therefore hold more open sockets than the 500 cap or the 8-per-caller limit allows.
  - This is mostly not new: the 60-minute `endTimer` close had the same lingering-socket behaviour before. It also needs the kernel and Node send buffers to fill first, which takes a long time with ~10–40 byte frames.
  - Memory per stalled socket is bounded (16 frames plus the OS buffers), so this is a note, not a blocker.
- **Fix (one commit, optional):** in the backpressure branch only, call `controller.error(new Error("backpressure"))` instead of `close()`. That drops the queue, and the pipe can then tear down the response.
  - Check in a test or by hand that Next destroys `res` when the source stream errors.
  - Keep `close()` for the normal ends, so a reading client still receives its last frames.

**💭 3. The room stream exhaustion gap is only narrowed, not removed (accepted in the plan, A1)**
- The room limit is per caller **per room**. A caller who can see 63 or more rooms can still hold 8 × 63 ≥ 500 streams and fill the process cap for every org.
- Likewise, one Identity user who belongs to several orgs gets 8 member streams per org.
- This follows the ticket's scope. Finding 1's original wording ("keyed per caller") is only fully met by a cross-room limit, so this belongs in the follow-ups.

**💭 4. The backpressure test exercises the queue, not a real socket**
- `stream.test.ts:283` calls `send` 17 times on a stream nobody reads. That proves the in-stream guard, but not the real path through Next and Node. The manual `curl -N` check in the plan does not cover a stalled reader either.
- No change is needed for this ticket.

### Follow-ups (out of scope)
- **Cross-room limit:** add a per-caller limit across rooms for room streams, keyed `org:sub` (for example 16–32 in total). Optionally add a per-org share of the 500 cap, so one org's users together cannot starve other orgs.
- **Error instead of close on backpressure:** switch the backpressure close to `controller.error(...)`, or add a server-side socket idle timeout for SSE responses, so a stalled peer's socket ends once its hub slot is freed (💭 2).
- **D93 note:** Ming should add the D93 (3) addendum the plan proposes to `work/decisions.md` (plan.md, decision 4). The plan leaves this to Ming and does not edit the file itself.

### Files
- /home/user/simap/src/server/realtime/hub.ts
- /home/user/simap/src/server/realtime/stream.ts
- /home/user/simap/src/app/api/rooms/[id]/events/route.ts
- /home/user/simap/src/server/realtime/hub.test.ts
- /home/user/simap/src/server/realtime/stream.test.ts
- /home/user/simap/src/app/api/rooms/[id]/events/route.test.ts
- /home/user/simap/src/server/identity/verify.ts (the UUID checks on sub and org that rule out key collisions)
- /home/user/simap/node_modules/next/dist/server/pipe-readable.js (Next waits for drain, so backpressure reaches the stream)
