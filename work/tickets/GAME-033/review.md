## Attempt 1 — 2026-12-07
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format" (1763 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1659 files, no violations".
- `pnpm test` — exit 0; Test Files 658 passed | 1 skipped; Tests 6810 passed | 7 skipped (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — run by the reviewer against a throwaway local PostgreSQL 16 cluster (scratchpad, 127.0.0.1): Test Files 47 passed (47), Tests 720 passed (720). Verbose run of `positions.db.test.ts`: 12/12, including the 4 new "sit spot occupancy (GAME-033)" cases. A "Connection terminated unexpectedly" after the summary came from the sandbox cluster losing access to its data directory at teardown (pg log: `could not open file .../global/pg_control: Permission denied`), not from the tests; a second full run exited 0.

### Acceptance criteria
- [x] AC1 two near-simultaneous sits: one 200, one 409 `spot_taken` — `positions.unit.test.ts` › "two sit writes run together: exactly one ok, the other 409 spot_taken, one holder"; `positions.db.test.ts` › "two members POST the same sofa spot together: one ok, one 409 spot_taken" (real pg, passed). Arbitration is in the synchronous block `src/server/positions/positions.ts:189-209`, which has no await between `decideSit` and `store.set`. `sit-spots.test.ts` covers the decider.
- [x] AC2 spot frees on move / check-out / clear — unit: "frees when the holder moves, resets or sits elsewhere", "frees when the holder checked out or moved seat (stale fingerprint)…", "frees after 60 s without a stream and on a new work date"; db: "a holder who checked out or moved seat frees the spot". The ticket's "a claim of a member no longer active moves to the caller" is covered by the stale-fingerprint test (`holderOf()` becomes `[B]`).
- [x] AC3 removing or moving the item clears its sitters (spec wins: only positions made invalid) — unit: "after the item moved away the sitter is cleared…", "a sitter whose tile is now a plain free tile is dropped…", "after a layout version bump a still-valid sitter keeps the spot and is re-keyed"; db: "a layout save removing the sofa drops the sitter and keeps a standing member". Question 1 default (spec l.1591) is applied.
- [x] AC4 refused client stands beside the spot with the cue, no toast — `CheckinPage.tsx:252-255` routes `spot_taken` to `moveHandle.spotTaken`; `RoomMap.tsx:250-260` runs `fallbackTile` → `goto` (or `seat`) and sets the "Seat taken" cue on the spot. `sit-fallback.test.ts` (5 cases) and `MoveCue.test.tsx` cover the pure parts. `usePositions`/`positions-api` never toast or throw (`positions-api.ts:47`; existing `positions-api.test.ts:58` covers the `spot_taken` code). The two-browser check is Ming's (below).
- [x] AC5 no regression — `route.test.ts` adds `[409, "spot_taken"]` to the pass-through table; the route maps status/code generically, so it needs no change. Refusal order is `not_checked_in` → `not_checked_in_here` → `position_invalid` → `spot_taken` (`positions.ts:180-208`). The full suite is green.
- [x] AC6 memory only, no leak — no migration and no audit in the diff; unit "spot_taken never logs"; "the loser keeps its previous position and no positions signal is sent".
- [x] AC7 checks green — see above.

Ming verification after merge (carry into the PR): two real browsers on one sofa spot, both clicking it at once; one sits, the other stands beside it with the "Seat taken" cue and no toast. Then the sitter leaves and the spot can be clicked again, and an Admin removes the sofa in the editor and the sitter returns to their seat at the next read.

### Judgement of the impl-log adaptations
- No `holderOf`/`peekSitHolder` in the store; the service filters `store.list` instead. Accepted. This is the derived occupancy the plan asked for, and `src/server/realtime/positions.ts` is untouched (fewer files).
- Revalidation keyed by `gridKey`, own seat from `e.presence.seatId`. Accepted. It mirrors `listRoomPositions` (`positions.ts:263-293`) and `store.set` keeps `updatedAt` from `...e`, so a re-key does not extend the 60 s liveness.
- No GAME-030 gap fix was needed. Verified: `listRoomPositions` already requires `(t.kind === "sit") === e.sit`. The `activeInRoom` extraction (`positions.ts:90-108`) is a behaviour-neutral refactor that keeps `org_id = $1` on both joins (R6).
- `usePositions.ts` is untouched. Verified: `usePositions.ts:83,173` already reports `(code, write)` through a ref and re-reads after a refusal.
- `takenSitSpots` comes from `remote`. Accepted. `positionsBySeat` (`src/lib/sprites/remote.ts:11-24`) already leaves out the viewer's own seat, so the viewer's own sit is never marked taken.
- New file `src/lib/realtime/sit-spots.ts` instead of extending `src/lib/sprites/sit-spots.ts`. Accepted (it is plan-listed under that path).
- No RoomMap component test for `spotTaken`. Accepted. `RoomMap.test.tsx` only renders static markup and has no harness for effects or handles. The handler is glue around the tested `fallbackTile`, and Ming's manual check covers it.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `check:layers` clean, the new lib files are pure, and the UI imports only lib/ui. R6: every store and query key uses the token org (`scope.orgId`), and `activeInRoom` filters by `org_id`. R7: `spot_taken` is a 409 domain refusal and no 401/403 is added. R2/R3: no schema or env change. R4: every changed `src/` file is in the plan; the `work/` board, batch and GAME-032 rows are orchestrator bookkeeping.

### Blockers from review agents
Security trigger fires (`src/server/` changed); the orchestrator fills this from `security-review.md`.

### Nits (do not block)
- `positions.ts:203`: the `e.updatedAt >= readAt` branch (a holder written after the peek counts as active) has no dedicated unit case. It errs on the safe side (it refuses), so a gap only lets a holder stay longer than needed.
- `positions.ts:191-198`: a write that is then refused with `spot_taken` still re-keys or clears version-stale entries of other members. This is the same lazy housekeeping a GET does, and the clears send no signal. Harmless, but the plan's "a refused write changes nothing" holds only for the caller's own entry.
- `RoomMap.tsx:255-256`: `from` takes `walk.path[0]` (the start of the walk, not the tile the character is on now) when choosing the nearest neighbour. Only the tie choice is affected, because the `goto` re-routes from the real position.
- `sit-fallback.test.ts` "skips out-of-room neighbours" allows `null` or any in-room tile, which is a weak assertion.

### Follow-ups (out of scope)
- None.

### Blockers from review agents (added by orchestrator)
None. security-review.md Attempt 1: no 🔴; one 🟡 (a `spot_taken` write still tidies stale-layout entries without a signal) and two notes, carried as follow-ups.
