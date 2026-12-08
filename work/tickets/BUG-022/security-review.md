# Security review — BUG-022

## Attempt 1
Agent: security-ai-generated-code-auditor (read-only, no checks run). **Verdict: PASS**: no 🔴 and no 🟡 findings.

- 🟢 **Org scoping (R6) is unchanged.**
  - Store keys are still `org:room` and `org:member` (`src/server/realtime/positions.ts` :42-47, :59-66, :73-83), and `sweepAll` (:89-97) splits them back into the same org and room.
  - Every caller passes `scope.orgId` from the verified token (`src/server/positions/positions.ts` :165, :191, :200, :211, :247).
  - The limiter stays keyed `org:sub` (:111).
  - Removing `PositionEntry.sub` takes away no scoping key.
- 🟢 **Stale positions are not served.**
  - `listRoomPositions` (:254-260) still drops any entry whose member has no matching active check-in (`activeInRoom` :90-108 plus `sameActive`). That covers check-out, re-check-in, seat move, D82 and deactivation.
  - An earlier work date is dropped by `alive()` (realtime/positions.ts:39).
  - Nothing serves an entry without this filter.
- 🟢 **Stale positions cannot block a sit spot.** The `isStale` callback (:202-206) and `decideSit` (`src/lib/realtime/sit-spots.ts:21-25`) free a spot held by a checked-out or deactivated holder. The old 60 s expiry was only a backstop.
- 🟢 **Memory stays bounded.**
  - The `where` map allows one entry per `org:member`, and a write needs an active check-in.
  - The 60 s `sweepAll` and `limiter.prune` timer still runs (:162-165) and drops entries from earlier work dates.
  - The hub loses the `closed` map, so its memory goes down; the `callers` count stays balanced.
  - No use of `graceMs`, `callerStreams`, `closedKeepMs`, `markClosed` or `StreamState` remains.
- 🟢 **No rate-limit regression.** `perSecond` and `per10s` are unchanged, the route still calls `limiter.check` (`src/app/api/rooms/[id]/position/route.ts:23`), and the SSE per-caller cap is unchanged.
- 🟢 **Nothing logs a member id together with a position.** The test "never calls console.*" still guards this (`positions.unit.test.ts:503`).
- 💭 **Product decision, not a vulnerability.** A sitter with no open page now holds the spot until check-out, seat move, re-check-in, an invalidating layout save or day end. This is accepted for D170.

Follow-up: if spot-holding is abused, add an idle cap (2-4 h since the last write) or an Admin "free spot" action.

## Attempt 2
The orchestrator did not dispatch a new security review. The rework commit 38596daa changes only `src/lib/realtime/own-entry.ts` and its test, `src/ui/checkin/CheckinPage.tsx`, and `impl-log.md` (`git show --stat`), so it touches none of the trigger paths (`src/server/`, `db/`, SQL, auth). The Attempt 1 verdict (PASS, no findings) still applies to the server change.
