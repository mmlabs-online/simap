## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2499 files, no violations".
- `pnpm test` — exit 0; "Tests 10386 passed | 7 skipped (10393)".
- `pnpm build` — exit 0.
- `pnpm test:db` (local Postgres 16, temporary login role dropped afterwards, cluster stopped) — exit 0; "Test Files 90 passed (90), Tests 1456 passed (1456)". `pnpm test:db src/server/presence/lobby-read.db.test.ts --reporter=verbose` — L1–L11 all passed (11 passed).
- Results match impl-log.md.

### Acceptance criteria
- [x] No presence query in `src/server/**` derives the room through `seats.room_id` — evidence: grep 1 hits only `src/server/presence/sql.ts:10` (the `left join seats s`), `src/server/positions/positions.ts:48` (roomVersion stamp over the room's seats, not a presence read) and `src/server/presence/presence.ts:363` (checkOut seat-code lookup; room now taken from `presence.room_id`, `returning ... room_id` at :351). Grep 2 files: emotes, disable, lottery/near, positions, sql, presence, read, lounge — all in the plan's Files table, none selects or filters `s.room_id`. Grep 3 (`seat_id in (select` in presence): no hit. No other `src/server` module queries `presence` directly.
- [x] Seated rows: existing unit and DB tests pass unchanged — evidence: `pnpm test` / `pnpm test:db` green; diffs of existing test files are fixture-only (`roomId` added to stamps in `realtime/positions.test.ts:33`, `lottery/buy.db.test.ts:127`, `lottery/near.test.ts:50`; `seatId`/`roomLobby` in `rules.test.ts` `ok`) or type-annotation-only (`seat-presence.test.ts`, `whos-here.test.ts`, `own-entry.test.ts`, justified in impl-log); new cases are additions. L11 adds the seated "seat taken by someone else" regression.
- [x] Seatless lobby row: active, ended by deactivation / disable / delete with `system`, can set status, counted in disable impact — evidence: `lobby-read.db.test.ts` L1, L2 (active, null seat fields), L4 (deactivateMember, reason `member_deactivated`, `meta.seat` null), L5 (impact `activeCheckIns` 1, disableRoom `room_disabled`), L6 (deleteRoom force, `room_deleted`, row cascaded), L7 (status set and cleared, `seatId` null); L8/L9 cover emote, positions and lounge gate.
- [x] Seatless row in a non-lobby room is never active — evidence: L3 (getMyPresence null, list empty, impact 0, setPresenceStatus and sendEmote 409 `not_checked_in`); `rules.test.ts` "isActive: seatless row outside a lobby is never active".
- [x] Positions keyed by `(id, roomId, seatId, checkedInAt)` — evidence: `src/lib/presence/stamp.ts` `samePresence`; `stamp.test.ts`; `positions.unit.test.ts` "an entry stamped with another room is dropped by the list"; `near.test.ts` stale loop gains `{ ...active, roomId: "r2" }`; `rg "seatId: string; checkedInAt" src` → no hit.

Ming verification after merge: none (plan).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `stamp.ts`/`types.ts` in `src/lib`, UI imports only lib (`check:layers` clean). R6: every join in `PRESENCE_FROM`, the `setPresenceStatus` subquery and the disable impact subquery repeats `org_id`; L10 covers cross-org. R7: no new auth codes; refusals stay 409/422. R2: no schema change. R4: out-of-plan `src/lib/sprites/move-input.ts` (type widening) and three test type annotations are justified in impl-log.

### Blockers from review agents
None (to be filled by the orchestrator if `security-review.md` has a 🔴).

### Nits (do not block)
- AC1 grep 1 has two hits beyond the one the plan predicted (`positions.ts:48`, `presence.ts:363`); both are legitimate and explained in impl-log, but the plan's expected output was too strict.
- Plan L9 also listed "checkKioskReach with a stored position near the kiosk is ok"; the test only covers the no-position 422 `too_far` case. The stored-position path is covered indirectly by `memberTile`/`samePresence` unit tests.
- L10 does not exercise "an org-B token sees nothing of org A" as a full token scenario; it checks org-A scope with org-B's sub, which is the same guarantee.
- `rooms/disable.ts` impact subquery shadows the outer `seats s` alias with `PRESENCE_FROM`'s `s`; correct SQL scoping, but a short comment would help the next reader.

### Follow-ups (out of scope)
- SIM-229.1: remove the two `isSeated` filters (`CheckinPage.tsx`, `useFindColleague.ts`) and the `my.seatId !== null` move gate.
- SIM-228: kiosk reach spawn-tile fallback for seatless members; end lobby rows on unmark.
