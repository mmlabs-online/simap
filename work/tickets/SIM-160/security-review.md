# Security review — SIM-160

## Attempt 1

Verdict: no 🔴 blockers, no 🟡. Four 🟢 notes.

Checked clean: R6 (every lounge query via `orgQuery` scoped to the token org; tier/access only from `accessFromToken`; D86 super-admin → 422 `not_allowed`); in-memory store keyed `${orgId}:${roomId}` built from `scope.orgId` at every call site, no cross-org leak (foreign room → 404 before memory access; foreign item id → 200 unchanged); R7 (DELETE refuses non-Admin with 422 as first line; services never return 401/403); R3 (only log is `{event:"lounge_sync_failed"}`, no ids); memory bounded (50/room, 10/member, empty key deleted); disabled room refuses add via ended presence, and disable's `stopRoomMusic` takes the same per-room lock.

### Notes (🟢)
1. `src/server/music/lounge.ts:255-258` — a refused add can still save lazy cleanup (drop/rollover) and signal before `planAdd` refuses with 409. Legit cleanup, no R7 issue, but contradicts plan.md:134 test wording "no memory write and no signal on any refusal"; word the test to exclude cleanup or keep the test setup clean.
2. `src/server/music/lounge.ts:253-262` with `src/server/music/library.ts:276` — narrow race: a hide committing between the add's commit and its save can miss the new item in `syncLounges` (room list taken before save); one stale hidden track until the next read trims it. Possible close: re-check `hidden` for the new track in `normalizeLocked`'s fact query before `planAdd`. Known gap, not a blocker.
3. `src/server/music/lounge.ts:52` — `addedBy.memberId` and display name go to members who can see the room; matches plan `LoungeItemDto`, same-org data; note for the PRE-15 "never in exports/search/Dashboard" trail.
4. Super-admin POST writes the `access.super_admin` audit row in with-auth, then gets 422 `not_allowed` — expected D86 behaviour.

### Follow-ups
- Slice 2 (SIM-166, Admin lounge toggle on `PATCH /api/rooms/[id]`) needs its own R7 check of the planned Manager 403 → 422 change.
