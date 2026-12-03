## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/server/realtime/hub.ts | `perCallerCap` (default 8), per `org:room:caller` counts for rooms, per-key set size for members; counts freed in `remove`, cleared in `closeAll`. Criteria 1-3 |
| src/server/realtime/stream.ts | `callerSub` threaded to `hub.subscribe`; `desiredSize <= 0` guard in `write`; `highWaterMark: 16`. Criteria 2, 4 |
| src/app/api/rooms/[id]/events/route.ts | passes `callerSub: ctx.sub`. Criterion 2 |
| src/server/realtime/hub.test.ts | new `caller` arg at call sites; unique callers in the 500-cap loops; new "per-caller cap" describe |
| src/server/realtime/stream.test.ts | `callerSub` in setups; new backpressure and per-caller tests; two existing 60-min tests now advance in 20 s steps with a settle (a reader must keep reading, otherwise the new backpressure correctly closes the stream) |
| src/app/api/rooms/[id]/events/route.test.ts | asserts `subscribe` arg 2 is the token sub "s1" |

### Tests added / changed
- hub.test.ts › per-caller cap: member per-caller cap; room per-caller cap; unsubscribe frees the slot (twice frees one); closeAll resets counts; refused per-caller does not consume the process cap
- stream.test.ts › closes a stream whose reader never reads; a reading client with signals and pings stays open; passes callerSub to the hub, null at the per-caller limit; openMemberStream returns null at the per-caller cap
- route.test.ts › existing "subscribes with the token's org" now also checks the sub

### Checks (actual output summary)
- typecheck: `next typegen && tsc --noEmit` clean; `check:layers` ran clean
- format:check: All matched files use the correct format.
- test: Test Files 521 passed | 1 skipped (522); Tests 5199 passed | 7 skipped (5206)
- build: Compiled successfully in 3.5s (run after the last change)
- test:db: not run (no SQL touched)

### Out-of-plan files
None. work/decisions.md untouched (D93 addendum wording is in plan.md, for Ming).

### Follow-ups (noticed, not done)
- Room streams are limited per caller per room only; a caller with many rooms can still take 8 per room up to the 500 process cap (plan A1).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: see `git diff --stat` on the commit.
