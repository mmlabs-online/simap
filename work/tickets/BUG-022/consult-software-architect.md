# Consult — software-architect (BUG-022)

Read-only consult on the server position store. **No blocker found.** The fix is mostly code deletion. Every clear rule except the 60 s stream expiry lives outside the store's `alive`, so all of them survive the change. No checks were run.

## Findings

**F1. Where the 60 s rule lives.**
- `src/server/realtime/positions.ts:48-53` `alive()` = "work date is not earlier than today" AND "a stream is open, or less than `graceMs` has passed since max(closedAt, updatedAt)".
- The stream state comes in through the `streams` dependency (`:37`, `:42`). It is wired to `hub.callerStreams` at `:176-181`.
- `graceMs` is defined at `src/lib/realtime/position-rate.ts:5-6`.
- `callerStreams` (`hub.ts:222-229`) and the `closed` map, `markClosed` and `closedKeepMs` (`hub.ts:60-61, 111-117, 128, 144, 205`) have one production consumer: the position store. The entry's `sub` field (`positions.ts:16-17`, "Only for the hub liveness lookup") has no other use either.

**F2. The other clear rules stay, and none of them depend on `alive`:**
- **Check-out, check-in, move seat, D82 seat loss, deactivation.** These are lazy. Nothing clears the store at the moment of the presence write. `listRoomPositions` (`src/server/positions/positions.ts:255-261`) drops an entry whose member is no longer actively checked in with the same presence row (`activeInRoom` with `m.status='active'`, `sameActive` on id, seatId and checkedInAt).
  - On the write path, `decideSit` handles the same case with the `isStale` callback (`positions.ts:160-170, 199-209`; `src/lib/realtime/sit-spots.ts:15-27`).
  - A check-in or seat move creates a new presence row or seat, so the old entry no longer matches.
- **End of presence / earlier work date.** The `e.workDate < today` check in `alive` (`realtime/positions.ts:49`) and `sweepAll` every 60 s (`:103-111, 184-187`). This must stay.
- **Layout invalidation.** A grid-key re-check against the new layout in `listRoomPositions` (`:264-293`) and in `setOwnPosition` before sit arbitration (`:191-198`). Independent of `alive`.
- **Own seat / reset.** `clearAndSignal` (`:83-87, 176-185`). After the fix, `reset` is still sent by the client for "Back to my seat" (`ownMove.ts:101, 118`), so the `reset` write kind stays in the API.
- **One position per member per org:** the `where` map (`realtime/positions.ts:46, 73-80`).
- **Restart:** the `globalThis.__simapPositions` singleton (`:164-190`). Memory only.

**F3. Memory bound after the change.** At most one entry per (org, member) who wrote a position today, because of `where`. Earlier work dates are dropped by the 60 s sweep. What is new:
- An entry of a member who checked out or moved seat now stays in memory until someone reads that room or the day rolls over. Before, the grace dropped it after 60 s.
- Clients never see it: the read filters it, and `decideSit` treats it as stale.
- The worst case is the number of members per org per day, a few hundred bytes each. Nothing more is needed.
- The hub's `closed` map is self-limiting (`hub.ts:114-115`), so whether it is kept or removed does not affect memory.

**F4. Sit-spot occupancy.**
- `decideSit` blocks only on an active, same-presence holder. With no expiry, a member who sits on a sofa or `chair.public` and then closes the laptop without checking out holds that spot until they check out, move seat, check in again, the layout invalidates the spot, or day end (PRE-05).
- So yes: a hidden or absent member can block a sit spot all day. This is exactly what Ming's "Keep until check-out" implies. The OQ-120 alternative already named the opposite trade-off ("a long sofa meeting would snap back").
- Impact is limited: there are few sit spots, and a refused sitter is walked to a free tile next to the spot.
- No Admin action can free a spot. Only a layout save that removes the spot frees it.

**F5. SSE payload and readers: no contract change.**
- The `positions` room signal carries no data (D152).
- `GET` returns `RoomPositionsResponse` `{roomId, workDate, layoutVersion, positions[{memberId,x,y,sit}]}` (`positions.ts:295-305`). Its shape is unchanged.
- The 60 s expiry never sent a signal; the entry vanished silently on the next read. Removing it removes a class of silent clears, so nothing that readers subscribe to needs to change.
- Hiding a tab now leaves server state alone, so other viewers see nothing change. That is the expected behaviour.

**F6. Tests that encode the old rule and must be inverted or rewritten:**
- `src/server/realtime/positions.test.ts:86-112`: "open stream keeps", "gone 60 s after the last stream closed", "no stream ever opened, gone 60 s after write". Invert one into the required regression test (alive at, say, 10 min with no stream ever and with a closed stream).
- `src/server/realtime/positions.test.ts:114-122`: `sweepAll` uses `advance(61_000)` as "dead". Switch it to an earlier work date.
- `src/server/positions/positions.unit.test.ts:442-458`: "frees after 60 s without a stream". Rewrite it as "still `spot_taken` after 61 s with no stream; frees on a new work date, check-out or presence change".
- The `streams:` stubs at `positions.unit.test.ts:140, 445, 453` and `positions.db.test.ts:31` go away if the dependency is removed.

**F7. Spec text that is now wrong:**
- `docs/spec-v1.md:156`: the data-model row says "reload … or 60 s without an open room stream (OQ-120)". The ticket does not list this line, but it must change too.
- `:1612-1616`: PRE-09 clearing rules.
- `:1623`: sit-spot "freed when … cleared". Still correct, but should say that a hidden or absent sitter keeps the spot.
- `:2471-2474`: OQ-120.
- `:2494-2496`: OQ-126, the "reload in any tab resets" clause.
- `:2614` (D152 change-log row): leave it as history and add a new row.
- `work/decisions.md`: the last row is D169, so the new row is D170 if no other branch takes that number first.

## Recommendations

**R1 (AC "alive > 60 s after last stream closed"; R4 scope).** Make `alive` depend on the work date only: `alive = e.workDate >= today`.
- Remove the `streams` and `graceMs` dependencies and the `StreamState` type from `createPositionStore` (`realtime/positions.ts:33-42`).
- Remove the `getPositions` wiring to the hub (`:175-182`) and update the comment at `:168-171`.
- Remove `graceMs` from `POSITION_LIMITS` (`position-rate.ts:5-6`) rather than leaving a dead constant.
- Option A, recommended: also remove `callerStreams`, `closed`, `markClosed` and `closedKeepMs` from `hub.ts`, plus their tests (`hub.test.ts:109-123` assertion, `:404-447`). The cost is a slightly larger diff in a shared file; the gain is no dead liveness tracking. Keep `callers`, which the per-caller cap still needs.
- Option B: keep the hub API and fix only its comment at `hub.ts:60` ("PRE-09, OQ-120"). This is a smaller diff but leaves an unused API. Choose A unless the reviewer wants hub.ts untouched.
- Either way, drop `PositionEntry.sub` (`:16-17`, and its write at `positions.ts:213`) or re-document it. Dropping it is cleaner, and the field is never returned.

**R2 (AC "still cleared on check-out … layout … restart").** Do not add eager clears to the presence routes. The lazy rules (F2) already enforce every listed clear before data reaches a client. The existing tests for presence mismatch, layout and work date cover them; keep them green.
- Add one store test: an entry survives `sweepAll` at +10 min on the same work date and is dropped on the next one.

**R3 (F4, spec PRE-09 sit-spot section).** Accept all-day holding as Ming's rule and state it in the spec, e.g. "A sitter keeps the spot while their position lives, also with no open page." Do not add an idle timeout in this ticket (R4).
- Log a follow-up in case it becomes a problem: a long idle timeout (for example 2-4 h since the last write) or an Admin "free spot" action.

**R4 (AC spec / decisions).** Amend `:156`, `:1612-1616`, `:1623` (one clause), OQ-120 and OQ-126. Mark OQ-120 and OQ-126 as re-answered "2026-12-08 Ming: Keep until check-out (D170)" and keep the old text struck or summarised. Add D170 to `work/decisions.md` and to the spec's change-log table (near `:2614`). Suggested PRE-09 clear list:
- check-out (the walk-out starts from the position);
- check-in;
- move seat;
- end of check-in (PRE-05 day end, D82, deactivation; an earlier work date counts as cleared when read);
- the member walking back onto their own seat or choosing "Back to my seat";
- a layout save that invalidates it;
- server restart.
- Also say: reloads, new page loads and hidden or closed tabs never clear it. Several tabs: last write wins, and a newly opened tab adopts the server position.

## Risks

- **Low: sit spots held all day by absent members (F4).** This is a product trade-off Ming accepted. Record it in the spec so it is not reported later as a bug.
- **Low: stale entries now stay in memory until a room read or day end (F3).** Bounded and never served. No action needed.
- **Low: a shared hub file changes under Option A.** The tests in `hub.test.ts` must be cut down to the remaining behaviour, so the per-caller cap tests at `:338-340` stay.
- **Client-side race (outside my focus, flagged for the client consult).** Once the reset-on-open is gone, a steering tab's first read is no longer gated (`usePositions.ts:131`, `gate: steer`). The adopt path must handle "own entry absent" (the character draws at the seat) and must not treat a stale snapshot as an own write.

## Open questions

1. Does Ming want any upper limit on how long a sit spot can be held by a member with no open page? The default is none until check-out or day end. If he wants one, it goes to a follow-up.
2. Option A (remove `callerStreams` and `closedAt` from the hub) or Option B (keep them unused)? Option A is recommended.
3. Should the decision number D170 be reserved now, since other branches may add decision rows at the same time?
