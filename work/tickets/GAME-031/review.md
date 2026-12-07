## Attempt 1 — 2026-12-07
Verdict: PASS

Scope reviewed: `git diff origin/main...HEAD -- . ':!work'` (8 files: `signal.ts`, `hub.ts`, `realtime/index.ts`, `positions/positions.ts` + 4 test files), plan, impl-log attempt 1. GAME-030 is merged on this branch; AC3 is delivered by it per the approved plan (D155 defaults).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0; "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 1643 files, no violations" (matches impl-log)
- `pnpm test`: exit 0; "Test Files 649 passed | 1 skipped (650)", "Tests 6741 passed | 7 skipped (6748)"
- `pnpm build`: exit 0
- `DATABASE_URL=postgres://simap@127.0.0.1:55432/simap pnpm test:db`: exit 0; "Test Files 47 passed (47)", "Tests 716 passed (716)" (matches impl-log)

### Acceptance criteria
- [x] AC1 a position write sends one `positions` signal to every open stream of that org's room, coalesced per 250 ms. Evidence: `hub.test.ts` › "hub deliverLocal" › "reaches every subscriber of org:room, once per 250 ms window, and again after the flush" (3 calls → one send per subscriber; later call sends again); "merges per kind"; `deliverLocal` reuses `queue` (`src/server/realtime/hub.ts:189-193`), same `mergeMs` path as `deliver`. Write side: `positions.unit.test.ts` › "positions signal" › "an accepted move signals once with (org, room, positions)", "reset and own-seat move signal only when an entry was removed", "a refused move does not signal"; call sites `src/server/positions/positions.ts:138,144,162` (synchronous, no await after validate).
- [x] AC2 no member data; other rooms/orgs get nothing. Evidence: `deliverLocal(org, room, kind)` / `signalRoomLocal(org, room, kind)` signatures carry no member id (`hub.ts:189`, `realtime/index.ts:56`); stream frame is `{kind}` only (stream.ts unchanged); `signal.test.ts` › "accepts positions: exactly {org, room, kind}"; `hub.test.ts` › "other room and other org get nothing; no subscribers arms no timer" (O1:R2 and O2:R1 receive nothing). Key is `${org}:${room}` from the verified token scope (`scope.orgId`) and the route-validated room id.
- [x] AC3 last stream closes → position cleared after 60 s. Delivered by GAME-030 (pull model, accepted in plan Assumptions): `hub.test.ts` › "is open while any stream is open; closedAt is set when the last one closes", "subscribe clears closedAt", "closeAll records closedAt = now for every open caller"; `realtime/positions.test.ts` › "is gone 60 s after the last stream closed (59.999 s kept)", "an open stream keeps the entry past 60 s". Regression: `hub.test.ts` › "a throwing subscriber does not stop the others; callerStreams is unchanged". Diff of `hub.ts` is additive only (7 lines); `callerStreams`/`closed` untouched.
- [x] AC4 `presence`/`chat` unchanged. Evidence: all existing `hub.test.ts`, `room-signal.test.ts`, `signal.test.ts`, `notify`, `useRoomEvents` tests pass; client `kindOf` (`src/ui/checkin/useRoomEvents.ts:16-23`) ignores `positions` until GAME-032. New `room-signal.test.ts` › "accepts kind positions"; unknown-kind rejection still tested.
- [x] AC5 checks green (above).

Ming verification after merge: none for this ticket alone (plan); end to end with GAME-032 (`{"kind":"positions"}` on the room `events` stream after a position POST).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: service imports the hub via `@/server/realtime` (server → server), layers check clean. R6: signal key from verified `scope.orgId`. R7: no auth codes; signal is sent only after a successful store change. R3/R2: no env, no schema. R4: only plan files changed; `stream.ts` and route left unedited as the plan states. R5: new logic tested.

### Blockers from review agents
None: `security-review.md` attempt 1 is **Security: PASS** (no 🔴, no 🟡).

### Nits (do not block)
- The plan's "signal is called after store.set in the same tick" case has no dedicated test; it holds by code inspection (`positions.ts:136-162`, no await after the reset/move branch).
- `signalRoomLocal` has no direct test for "no hub → no-op, does not create one" (plan made it optional; one-line `?.` call, `realtime/index.ts:57`).

### Follow-ups (out of scope)
- Server-side 60 s expiry (and other lazy drops) sends no `positions` signal, so other viewers may see a ghost until the next signal or reload (plan question 1 default).
- `positions` signals reach only streams on the same process (plan question 3 default; single instance).
