Verdict: PASS
## Attempt 1 — 2026-12-03

### Checks (run by reviewer)
Run on `ticket/SIM-122` at 356b7eac. All results match the impl-log.
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0 ("Types generated successfully", `tsc --noEmit` clean)
- `pnpm check:layers`: exit 0, "check-layers: 1340 files, no violations"
- `pnpm test`: exit 0, "Test Files 521 passed | 1 skipped (522); Tests 5199 passed | 7 skipped (5206)"
- `pnpm build`: exit 0, "Compiled successfully"
- `pnpm test:db` / `pnpm schema:check`: not applicable (no SQL or migration in the diff)

### Acceptance criteria
- [x] The (N+1)th member stream for the same `org:member` gets 503; another member, and the same id in another org, can still subscribe. Evidence: hub.ts:139; `hub.test.ts › per-caller cap › member per-caller cap` (3rd `O1:M1` is null, `O1:M2` and `O2:M1` are accepted); `stream.test.ts › openMemberStream returns null at the per-caller cap`. The me/events route already maps null to 503 and is not changed.
- [x] The (N+1)th room stream for the same caller in the same room gets 503; another caller can still subscribe. Evidence: hub.ts:124-125 (key `org:room:caller`, checked before the process cap and before any state change); `hub.test.ts › room per-caller cap` (u2/r1, u1/r2 and u1/o2 are accepted); `stream.test.ts › passes callerSub to the hub; null at the per-caller limit`; route passes `callerSub: ctx.sub` (rooms/[id]/events/route.ts:29), asserted by `route.test.ts` (`subscribe.mock.calls[0][2] === "s1"`). The null-to-503 mapping before the Response is unchanged.
- [x] Closing a stream frees its per-caller slot, and `closeAll` resets the counts. Evidence: hub.ts:111-114 runs only after `set.delete(e)` succeeds, so it is idempotent. hub.ts:184 handles closeAll. Tests: `› unsubscribe frees the per-caller slot, twice frees only one` (room and member), `› closeAll resets per-caller counts`, `› a refused per-caller subscribe does not consume the process cap`.
- [x] A reader that stops reading is closed once its queue is full; normal streams are unaffected. Evidence: stream.ts:103 (guard) and :139 (`highWaterMark: 16`); `stream.test.ts › closes a stream whose reader never reads` (17 sends: unsub called once, no timers left, at most 16 frames delivered); `› a reading client with signals and pings stays open`. All existing stream tests pass.
- [x] Existing behaviour and tests are unchanged apart from the limits. Evidence: the full suite is green. The changes to existing tests are call-site `caller`/`callerSub` arguments, unique callers or members in the two 500-cap loops, and the two time-stepped 60-min tests. Each change is assessed below.

#### Focus 1: the two 60-min tests now step time in 20 s increments
- Why they had to change: `fakeTimers().advance` fires every due timer synchronously. The old single 60-minute jump queued 143 pings with no read in between. Under the new guard the queue fills at 16 and the stream closes early (correctly), so `isDone()` would already be true at `at - 1`. A real reader reads between pings, which are 25 s apart. The 20 s step with a settle models that and allows at most one ping per step.
- Same total time: room test 179 × 20 000 + 19 999 = 3 599 999 = 60 min − 1 ms. Member test `floor((at−1)/20 000) × 20 000 + (at−1) % 20 000 = at − 1` for both `at` values (100 000 and 3 600 000).
- Same assertions, unchanged: not done at `at − 1`, done after `+1 ms`, `hub.size() === 0`, `tm.pending() === 0`.
- Not weakened: because the reader drains every step, the queue never goes above 1. A close before `at` from any cause, including backpressure, still fails the `isDone() === false` check. A missing or late end timer still fails the `isDone() === true` check. Both tests still pin the close to the exp/60-min timer exactly.
- The 500-cap loops in hub.test.ts (unique `u${i}` / `m${i}`, then a fresh `u-extra` / `m-extra`) still prove that the process cap refuses the 501st. The fresh caller cannot be stopped by the per-caller limit. "room and member caps are separate" keeps its meaning: its 3rd `u1` refusal comes from `cap: 2`, because the per-caller default is 8.

#### Focus 2: can `highWaterMark: 16` plus the `desiredSize` guard close a healthy stream?
I found no realistic path.
- Producers: `send` is called only from the hub's `flush`, which runs on the merge timer (250 ms). It sends at most one frame per pending kind: 2 kinds for rooms (`presence`, `chat`), 1 for members. Pings come every 25 s. The only frame written synchronously at open is `ready`, written while the queue is empty (desiredSize 16). A burst of NOTIFYs at open is therefore merged into at most 2 frames per subscriber per 250 ms.
- Consumer: Next drains the body with `pipeTo` into a writer that only waits when `res.write` returns false (node_modules/next/dist/server/pipe-readable.js:80-90). That happens only once the socket's ~16 KB buffer is full, which is about 400 frames of ~40 B. A slow but live client is absorbed there long before the 16-chunk ReadableStream queue fills. A drained queue means desiredSize is back at 16.
- Empirical check (scratch script with the same guard and a `pipeTo` consumer, not committed):
  - HWM 16 with 2 sync frames per tick over 200 ticks: stays open.
  - 15 sync frames per tick: stays open.
  - The guard trips only at ≥16 synchronous frames on top of `ready` in one tick, which the hub cannot produce.
  - With the default HWM 1, a single signal before the first pull closes the stream. This confirms plan decision 3: the larger queue is needed.
- A stalled reader with no signals is closed after about 16 pings (~6.7 min). The queue it leaves is bounded at 16 small chunks until the socket goes away. This is acceptable and meets the criterion.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: all changes are in `src/server/**` and `src/app/api/**`, with no new cross-layer imports (`check:layers` is clean).
- R6: both keys include `org`, and `caller` is the verified `ctx.sub`; no client input is used.
- R7: a refusal is still a null before the Response, so it maps to 503 `unavailable`. No 401/403 is added.
- R3: the cap is a `HubDeps` default, not env.
- R4: every changed file is in the plan's file list. `me/events/route.ts` is not touched, as planned.
- R5: the new logic has tests.

### Blockers from review agents
None (to be filled by the orchestrator if a security review for SIM-122 reports any 🔴).

### Nits (do not block)
- 💭 No test pins `highWaterMark: 16`. `› a reading client … stays open` starts its reader before any signal, so it would also pass with HWM 1. A test that sends 1-2 signals before the first `read()` and expects the stream to stay open would lock in plan decision 3.
- 💭 The guard's safety relies on the hub merging (at most `kinds` frames per flush). A short comment at stream.ts:103 saying so would protect against a future producer that writes synchronous bursts.
- 💭 When the guard trips, `cleanup()` calls `controller.close()`, so the frames already queued (up to 16) are still delivered before the stream ends. This is fine and only worth knowing.

### Follow-ups (out of scope)
- Room streams are limited per caller per room only. One caller who can see many rooms can still hold up to 8 per room, up to the 500 process cap (plan A1). Consider a per-`org:sub` limit across rooms.
- D93 (3) addendum wording for Ming is in plan.md decision 4. `work/decisions.md` was not edited. Ming should add the line or reject it.

### Ming verification after merge
- Optional manual check: open several tabs on one room and the bell, and confirm all stay live. A loop of 9 `curl -N` with one token on `/api/me/events` should get 503 on the 9th.
