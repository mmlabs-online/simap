# SIM-103: Show the unread chat count in the browser tab title

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | — |
| Needs Ming | M-122 (done) |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/221 |

> Recorded from the 2026-12-02 brainstorm session. Scope decided by Ming (M-122, D104); spec PRE-08 amended. Runnable.

## Goal
When there are unread room chat messages, the browser tab title starts with the count, e.g. "(1) simap", so members notice new messages while working in another tab.

## Scope reference
PRE-08 'Read state and unread count'. Requested by Ming in the 2026-12-02 brainstorm. PRE-08 'Browser tab title' (D104, amends D74 for the title only).

## Scope
- Prefix the document title with (n) when n > 0 on every page of the signed-in app; restore the plain title at 0.
- The count is the unread count of the shown room only: the room last shown on the check-in view in this browser
  tab, else the room the view would show first (PRE-01).
- On the visible check-in view it follows the chat updates; elsewhere and while the tab is hidden it refreshes
  every 60 s.

## Out of scope
- Favicon badge, counts for other rooms or all rooms, mention counts (SIM-101), nav badges (D74).

## Acceptance criteria
_Draft; refine after Ming's scope decision._
- [ ] With n unread messages the tab title reads "(n) <page title>"; at 0 the prefix disappears.
- [ ] The title shows the count on every signed-in page, not only the check-in view.
- [ ] The count is for the shown room only (last shown on the check-in view, else the PRE-01 first room); a member with no room shows no prefix.
- [ ] On the visible check-in view the count follows chat updates; off that view and while the tab is hidden it refreshes every 60 s.
- [ ] Reading the chat (read state advances) clears the prefix.
- [ ] Counts above 99 show as (99+).

## Technical notes
- Decided (D104): shown room only; every page. Reuse the existing unread-count endpoint of the room chat API.
  The shown room id is shared between the check-in view and the shell in client state (sessionStorage may keep it
  across navigations; try/catch). Hidden-tab refresh at 60 s is a cadence exception to PRE-08's pause rule for the
  count only; the chat list and stream stay paused.
- Keep each page's own title: only prefix it.

## Test plan
- Unit: to define at refinement.
- Manual: to define at refinement.

## Notes / answers from Ming
- 2026-12-02 Ming: "SIM-103 chỉ đếm phòng đang xem, hiện trên mọi trang" (D104). The 60 s refresh off-view and while hidden is claude's default, stated to Ming.

## Handoff
- 2026-12-02 — claude — BACKLOG; M-122 answered (D104), spec amended, ticket runnable.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-122.

### 2026-12-02 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 53k, implementer×2 default 50k + 34k, reviewer×2 default 51k + 33k; about 221k total, in/out split not reported). Fast lane: no consult.
- Done: tab-title prefix on every signed-in page; attempt 1 REWORK (R5: hook logic untested), attempt 2 PASS after moving polling and first-room logic into tested pure modules. PR https://github.com/mmlabs-online/simap/pull/221.
- In progress / next: Ming reviews and merges the PR and runs the 8 manual browser checks listed in it.
- Gotchas: no DOM test environment in the repo (vitest node); hook wiring is covered only by code read.
