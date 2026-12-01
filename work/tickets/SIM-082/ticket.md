# SIM-082: Room chat panel on the check-in view (tabs, list, polling, unread)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-081.2 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-01 |
| Claimed by | claude@2026-12-01T03:34Z |
| PR | — |

## Goal
Members read and post in the shown room's chat from the check-in view, with history and an unread count.

## Scope reference
`docs/spec-v1.md` §6 PRE-01 (side panel), PRE-06 (Who's here tab), PRE-08 (Side panel; Polling). Decisions: D92,
D76, D35/D79, D36.

## Scope
- Side panel with two tabs, "Chat" (default) and "Who's here"; unread count on Chat, present count on Who's here;
  works at 390 px.
- Message list: pixel head, name, UTC+7 time, own messages right-aligned, "Message deleted", day separators,
  load older on scroll up.
- Composer: Enter sends, Shift+Enter newline; disabled with "Check in to this room to chat" and a Check in button
  for members not checked in to the room.
- Delete for the author and Admin.
- Polling 3–5 s while the Chat tab is open, 30–60 s otherwise, paused while the browser tab is hidden; throttled
  read marking.

## Out of scope
- Speech bubbles on the map (SIM-083).

## Acceptance criteria
- [ ] The check-in view opens with the Chat tab selected; the Who's here tab keeps the existing list and shows the
      number of people present; the Chat tab shows the unread count of the shown room.
- [ ] Opening a room shows its latest 50 messages; scrolling up loads older ones; messages are grouped by UTC+7 day.
- [ ] A checked-in member sends with Enter (Shift+Enter adds a newline); 422 and 429 show the copy from
      `src/ui/copy/`; a member not checked in sees the disabled composer with a Check in button.
- [ ] New and deleted messages appear within one poll interval at the cadence above; switching rooms switches the
      channel.
- [ ] Reading messages with the Chat tab visible clears the unread count (read marking throttled).
- [ ] The author and Admin can delete a message; it then shows "Message deleted".

## Technical notes
- Files: `src/ui/checkin/**` (panel, `RoomChat`, `useRoomChat`), `src/ui/copy/chat.ts`, pure helpers in `src/lib/`.
- Risks: polling cost; keyboard and screen-reader order of the two tabs.

## Test plan
- Unit: day grouping, unread/poll cadence helpers, composer key handling, view tests for the tabs and disabled state.
- Manual: two browsers in the same room, 390 px.

## Notes / answers from Ming
Ming agreed every PRE-08 point in the 2026-12-01 brainstorm (D92).

## Handoff
