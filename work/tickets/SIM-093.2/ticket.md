# SIM-093.2: Notifications bell in the app shell: unread count, list, mark read

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-093, SIM-093.4 |
| Needs Ming | M-112 (done) |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T04:01:42Z |
| PR | — |

## Goal
Every member sees a bell with an unread count in the app header and can open the list of their notifications.

## Scope reference
- `docs/spec-v1.md` NTF-01 (D118); §4 Notification; §9 Non-goals (amended).
- D93 (SSE signal), D105 (push stays chat-mentions only), R6, R7, R2.

## Scope
- Bell icon button in the shell header (every tier, desktop and 390 px) with the unread count (not colour alone).
- Panel/list: newest first, paginated, each item links to its seat, request or device; opening marks items read;
  "Mark all read".
- Refresh on the SSE signal (D93) with polling fallback. Copy in `src/ui/copy/notifications.ts`.

## Out of scope
- New event kinds (SIM-093.3); push.

## Acceptance criteria
- [ ] The bell shows the unread count for the signed-in member in the current org and updates without a reload
      (polling here; live updates on the SSE signal moved to SIM-093.5).
- [ ] The list shows the member's notifications with links; opening the list marks them read; "Mark all read" works.
- [ ] Works at 390 px and by keyboard.

## Technical notes
- No DOM test library (D2): pure helpers with tests; Playwright browser check at review.

## Test plan
- Unit: list/unread state helpers, link building per kind.
- Browser: approve a request as Manager, see the requester's bell update.

## Notes / answers from Ming
- 2026-12-03 Ming: split approved — this ticket is slice 1 (bell, panel, links, mark read, polling); live updates over
  the member SSE stream move to SIM-093.5, held until the public-origin protocol is confirmed (M-134).
- 2026-12-03 Ming: opening the panel marks only the shown unread items read (per id); "Mark all read" uses `read-all`.
- 2026-12-03 Ming: SIM-093.4 split out (member SSE stream); the bell uses it, with polling as fallback.
- 2026-12-03 Ming (M-112, idea round SIM-093–099): build it, P2.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-112 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-112.
