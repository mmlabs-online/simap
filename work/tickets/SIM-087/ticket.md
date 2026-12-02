# SIM-087: Admin temporarily disables a room (hide from Users, release all seats)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | L |
| Areas | architecture, db, api, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-01 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/205 |

## Goal
An Admin can take a room out of use for a while without deleting it: the room disappears for Users, every seat is
freed, nothing new can land in it, and the Admin can bring it back later with empty seats.

## Scope reference
`docs/spec-v1.md` §6 ROO-03 (new), with ROO-01, DEV-06, PRE-05, PRE-08 and DSH-01 cross-references and the §4 Room
entity. Decision: D96 (Ming's answers to OQ-72 to OQ-78, 2026-12-01). Related: D34 (release on deactivation), D74,
D82, D86, D92, D93, R6, R7.

## Scope
- Forward-only, expand-only migration: `rooms.disabled_at timestamptz null` and `rooms.disabled_by text null` (the
  actor's `sub`), with a check that both are set or both are null. An optional DB backstop (no occupant in a
  disabled room) is a plan choice.
- `POST /api/rooms/[id]/disable` and `POST /api/rooms/[id]/enable` (Admin tier), plus the impact preview (occupied
  seats, members, placed devices, pending requests, active check-ins), reusing the delete-impact pattern.
- The disable transaction locks the room first, as `deleteRoom` and `deactivateMember` do. It then:
  - releases the seats (primaries demoted);
  - returns placed devices to their owners' inventory;
  - rejects pending requests with the note "Room disabled";
  - ends check-ins as `system` (new end reason `room_disabled`);
  - deletes the room's chat messages and read states;
  - sets the columns, writes the audit rows and sends a realtime `presence` notify.
- Write guards: assign, request, approve, device placement, check-in (self, move, provider) and chat post are
  refused with 422 `room_disabled`, checked under the existing room lock.
- Read filtering:
  - For a User, the room, seat, layout, presence, chat and events APIs of a disabled room return 404, and the room
    is left out of `/api/rooms`, search, the Dashboard and pickers.
  - For Manager+, `RoomDto` carries the disabled flag.
  - The Dashboard and the CSV export never count a disabled room.
- UI:
  - Admin "Disable room" action with an impact dialog, and an "Enable room" action.
  - A "Disabled" mark (text and icon) on the Rooms page and room view for Manager+, read-only.
  - The check-in view and room page handle a room that turns into a 404: they leave it and close the stream.
  - Copy in `src/ui/copy/`.

## Out of scope
- A reason field or a planned end date; automatic re-enable; background jobs.
- Restoring occupants, devices, requests or chat on re-enable.
- Manager disabling rooms; notifications (§9).

## Acceptance criteria
- [ ] Only an Admin (incl. the D86 grant) disables or enables a room. A Manager gets 422 `not_allowed`, and another
      org's room returns 404.
- [ ] The Admin sees the impact counts before confirming.
- [ ] Disable is one transaction, and its outcomes are:
  - [ ] every occupied seat is released and primary devices are demoted;
  - [ ] devices placed in the room go back to their owners' inventory;
  - [ ] pending requests are rejected with "Room disabled";
  - [ ] active check-ins end as `system`;
  - [ ] the room's chat messages and read states are deleted;
  - [ ] one `room.disable` audit row lists the released (seat, member) pairs and the counts.
- [ ] Disable and enable are idempotent: a repeat returns 200 and writes nothing.
- [ ] While the room is disabled, a User never sees it: its room, seat, layout, presence, chat and events APIs return
      404, and it is absent from the Rooms page, the check-in view, search, the Dashboard and pickers.
- [ ] While the room is disabled, Manager+ see it marked "Disabled" and read-only.
- [ ] Assign, request, approve, device placement, check-in and chat post in a disabled room are refused with 422
      `room_disabled` for every tier, inside the write transaction. A concurrent assign racing a disable never leaves
      an occupant behind.
- [ ] The Admin can still edit the room's fields, seats and layout, and can delete the room.
- [ ] The Dashboard totals, room cards and CSV export leave a disabled room out.
- [ ] Re-enable makes the room visible again with empty seats, restores nothing, and is audited as `room.enable`.
- [ ] Auth codes come only from the auth wrapper (R7), every query is org-scoped (R6), and copy is in `src/ui/copy/`
      (D36).

## Technical notes
- Files:
  - `db/migrations/` (High path);
  - `src/server/rooms/` (`rooms.ts` and a visibility helper);
  - under `src/server/`: `seats`, `requests`, `devices`, `presence` (`end.ts` EndReason), `chat`,
    `realtime/room.ts`, `dashboard`, `search` and export;
  - `src/app/api/rooms/[id]/disable|enable`;
  - the rooms UI under `src/app/**` and `src/ui/**`, with copy in `src/ui/copy/rooms.ts`;
  - tests beside them, plus `*.db.test.ts`.
- Software-architect consult (from the `/idea` round, 2026-12-01):
  - Every writer already locks the room row first (`rooms.ts:214-227`). A `for update` lock in disable, plus a check
    of `disabled_at` under each writer's share lock, is race-free.
  - Reuse `endPresenceForRoom`.
  - Always notify `presence`, so open clients refetch and get the 404.
- Risk: a disabled room's data leaking to the User tier through any read path. Keep the rule in one helper.
- Rollout: the previous image ignores the new columns, but an old pod could still assign into a room that a new pod
  has disabled. The plan should weigh a DB backstop and its pg-error mapping (so it is not a 500).

## Test plan
- Unit: validators, the visibility helper, impact and audit-meta shaping, and the UI views (Disabled mark, dialog
  copy, actions by tier).
- DB (`pnpm test:db`):
  - disable releases seats, returns devices, rejects requests, ends check-ins and deletes chat;
  - disable and enable are idempotent;
  - every write guard refuses;
  - a User gets 404 on every read path, while Manager+ still see the room;
  - the Dashboard and export leave the room out;
  - a concurrent assign racing a disable;
  - a super-admin actor.
- Manual: disable an occupied room, then check:
  - as a User: the room is gone, the seat is gone from My Portal, and the request shows as rejected;
  - as a Manager: the room is marked Disabled;
  - then re-enable the room.

## Notes / answers from Ming
2026-12-01 (/idea, OQ-72 to OQ-78):
- Devices go back to inventory.
- No restore on re-enable.
- Admin only.
- Requests are rejected ("Room disabled").
- The Dashboard does not count disabled rooms.
- No reason or date ("tắt là disable vậy thôi").
- Chat is deleted.
- One ticket.

Plan approved (2026-12-01, Ming: "duyệt plan SIM-087 theo mặc định"): assumptions 1–10 as written; one PR.

## Handoff

### 2026-12-01 — claude — BLOCKED (plan approval)
- Agent calls: 3, about 310k subagent tokens in total (database-optimizer×1 default model 37k; software-architect×1 default model 92k; planner×1 default model 181k).
- Done: consult notes from both agents. Plan READY: one PR in five ordered commits, about 2,000 lines, roughly 900 of them tests.
- In progress / next: Ming approves the plan (M-107), then `/run SIM-087` continues from IMPLEMENT.
- Gotchas:
  - The High path is the migration `20261201150000_room_disable.sql`, which adds columns and 3 immediate backstop triggers.
  - Existing unit-test mocks match the text `select id, code from rooms` and need updating.

### 2026-12-02 — claude — DONE
- Agent calls: 7 after approval, about 480k subagent tokens in total (implementer×2 default model 227k + 25k; reviewer×2 default model 100k + 28k; security-ai-generated-code-auditor×2 default model 77k + 24k). Planning-phase calls are in the entry above.
- Done:
  - Attempt 1 got REWORK: the `'UTC+7'` fixture made a DB test depend on the time of day, and the `moveSeat` guard had no test.
  - Attempt 2 passed, with all checks green, including `test:db` 435/435.
  - main was merged in (no conflicts), and typecheck and tests re-ran green.
  - PR: https://github.com/mmlabs-online/simap/pull/205
- In progress / next: Ming reviews and merges. After merge, check the migration and do the disable/enable walkthrough.
- Gotchas:
  - Postgres reads `'UTC+7'` as UTC−7; use `workDateUtc7()` in JS.
  - The usage limit stopped both reviewers mid-run; they were resumed after the reset.
  - The local Postgres was started in this container for `test:db`.
