# Consult — frontend-developer (BUG-022)

## Findings

1. **The reset rule is in `src/ui/checkin/usePositions.ts` in three places.**
   - `Room.reset` and `Room.gate` (`:22-25`) hold the open-time reset.
   - `open(id, steer)` (`:121-141`) queues `{kind:"reset"}` when `steer` is true and gates the first read behind it. `refresh` returns early while `gate` is set (`:64`).
   - `steer(on)` (`:144-151`) queues a reset when steering turns on after the room opened. This is the case where the check-in arrives after the room.
   - Several comments also describe the reset rule: `:23`, `:32`, `:120`, `:143` and `:184`.

2. **Removing the reset alone is not enough for a reloaded tab to start from its server entry.**
   - `ownForeign` (`src/lib/realtime/own-entry.ts:36`) returns null while `ack === null`, with the comment "only once this tab has an acknowledged write".
   - After a reload, `ack` is `null` until the tab writes. Today the open reset sets `ack` (`usePositions.ts:102`), so the adopt path works. Once the reset is gone, `ownRemote` stays null, `RoomMap.tsx:241-247` never calls `adoptRemote`, and the own motion stays at the seat.
   - Meanwhile the server and other viewers show the character at the stored position. The member's own tab would be wrong.
   - The member's first walk would then write from the seat. That overwrites the entry (last write wins), which is wrong visually but not a data fault.

3. **The adopt path animates instead of placing the character.**
   - `adoptRemote` (`src/ui/roomlayout/ownMove.ts:264-268`) calls `applyRemote` (`:115-137`). That uses `moveTo`, so the own character would walk from the seat to the entry.
   - A `reset` entry is the only case that jumps (`:118-123`).
   - That is the flicker or walk the ticket wants to avoid. There is no "place without walk" variant.
   - Other viewers' remote store probably has the same first-load question. I did not read `useRemoteSync`.

4. **Other consumers of `ack` and `stable`.**
   - `CheckinPage.tsx:316-329` computes `ownRemote` from `positions.own`, then calls `positions.adopt`. This sets `ack` and `onAdopt` (`usePositions.ts:158-162`).
   - `hold`/`holdCleared` (`CheckinPage.tsx:294-304`) keeps cleared entries until a presence answer arrives. It is unaffected.

5. **Existing tests that encode the reset rule, all in `src/ui/checkin/usePositions.test.ts`.**
   - `:59` "steering at open: POST reset, GET only after it settles (also after a failed reset)".
   - `:71` "open not steering, then steering turns on: one POST reset, then one GET; again: no second reset".
   - `:199-206` "ack is the last ok write, including the open reset". It expects `ack: {kind:"reset"}`.
   - `:266-278` "adopt sets the base". It asserts the ack is a reset at `:273`, so its setup depends on the open reset.
   - Other tests that assume `ack` is already set from the open reset need a re-check. Likely candidates are `:213-287`, and `:235` and `:249-263` for sure.
   - Server side, `src/server/realtime/positions.test.ts:86-105` encodes the grace rule. The test at `:94` is "gone 60 s after the last stream closed". The test at `:105` is "no stream ever opened, gone 60 s after the write". The `streams:` dependency stub is at `:22`.
   - Other places that use `graceMs`/`closedAt`: `src/server/realtime/hub.ts`, `positions.ts`, `index.ts`, `hub.test.ts` (15 hits), `listener.test.ts`, `src/server/positions/positions.unit.test.ts`, `positions.db.test.ts`, `src/lib/realtime/position-rate.ts`.

## Recommendations

Tied to the acceptance criteria "After a reload…" and "Regression tests".

1. **Remove the reset.**
   - Delete `reset`, `gate` and `steer()` from `Room`, and `queue` starts as `EMPTY_QUEUE`.
   - `open` always calls `refresh()`.
   - `steer(on)` becomes a no-op, or is removed together with its effect at `:217-219`.
   - `idle()` and the `gate` branch in `pump` go away.

2. **Add an initial adoption.**
   - Change `ownForeign` or the `Room` state so that the first stable snapshot for a steering tab with `ack === null` yields the entry as an adopt write.
   - A reset write is returned when the entry is null, and the null case is a no-op in `applyRemote` when the character is already at the seat.
   - This is a small pure change in `own-entry.ts` and is easy to unit test. For example, `ack === null` with a stable read and entry `{x,y}` gives `{kind:"move",…}`.
   - Do not treat an `ack === null` tab as having written. Set `ack` via `adopt` as today, so a later foreign write is still detected.

3. **Make the first adoption instant.**
   - Add a flag to `adoptRemote`, for example `adoptRemote(w, {instant: true})`.
   - It places the motion at the tile or sit spot without a walk. Mirror what the reset branch does with `atSeat`, but with a rest pose at the target.
   - Use the instant path only for the initial adoption. Later other-tab writes keep walking (OQ-126).
   - Check `reduced`-motion handling.
   - Also make sure the first paint is not drawn at the seat. Hold the own character until the first stable read arrives, or accept one frame at the seat.

4. **Keep the existing GET timing.** The first read no longer waits for a write. `stable` is true when no write was sent (`:78`), so the first read can be adopted.

5. **Server side.**
   - Drop the `streams` dependency and the grace branch from `alive` (`positions.ts:47-52`).
   - Remove `graceMs` and the hub's `closedAt` plumbing if nothing else reads them (`hub.ts` and `index.ts`).
   - Rewrite `positions.test.ts:86-105` to assert "still alive after 10 minutes with no open stream", and add the regression test the ticket asks for.

6. **Test changes.**
   - Replace `:59` and `:71` with "open steering sends no POST, one GET".
   - Replace `:199-206` with a case where the ack is null until a write or an adopt.
   - Add a test for the initial adoption, once it exists.

## Risks

- If only the reset is removed, the member's tab is wrong after a reload (finding 2) and the first walk overwrites the server entry. This is silent, and the tests would not catch it.
- Last write wins across tabs now carries positions across reloads. A stale second tab that opens later adopts the first tab's entry. This is intended.
- A tab that reloads while another tab of the same member is mid-walk reads the walk's latest destination, not its in-progress tile. The destination is what the server stores.
- When an entry becomes invalid after a layout save, the server clears it. `applyRemote` returns without effect if `moveTo` fails (`:133`), so the character stays where it was. Make sure the instant placement also handles an unreachable or invalid tile by falling back to the seat.
- The bounded-memory claim in the ticket relies on `sweepAll`. Confirm that `sweepAll` still runs without the stream state.

## Open questions

- Should the initial adoption be instant in all cases, or only on first load (not after a reconnect)? I recommend instant only while `ack === null`.
- Does `useRemoteSync` already place other members' first-seen entries without a walk? I did not read it. Check it before the fix, because "other viewers" must see the same on reload.
- Can `steer()` and its effect be deleted outright, or does anything else need the "steering turned on later" signal? When the check-in arrives later, the server clears the position on check-in, so no client reset is needed.
