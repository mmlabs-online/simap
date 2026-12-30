# SIM-306: Play xì dách in a panel that leaves the chat usable (GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-304.1 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | [#646](https://github.com/mmlabs-online/simap/pull/646) |

## Goal
On a wide screen a member can chat, look at the map and play xì dách at the same time.

## Scope reference
`docs/spec-v1.md`: GAM-16 *Chatting while playing*; PRE-08. D273.

## Scope
- Waiting, play and result sheets as a non-modal panel in the lower right corner of the map area from the `lg` width; dialog below it.
- Focus, keys, announcements, folding, closing, and changing width during a round.

## Out of scope
- Open and bet sheets (stay modal), pet battle and tug-of-war sheets, phones.
- Quick lines: SIM-307.

## Acceptance criteria
- [ ] From 1024 px, with the play sheet open, a member can type and send a chat message, scroll the chat and click the map.
- [ ] The deal, the banker's turn and the result open or change the panel without moving the focus; keys typed in the chat never draw or stand.
- [ ] The panel covers neither the chat, the zoom control nor the page's fixed buttons; folded, it shows phase, countdown and, on the viewer's turn, Draw and Stand.
- [ ] Closing keeps today's rules: the chip comes back; before the first bet the banker's round is cancelled, and the panel says so beforehand.
- [ ] Below 1024 px and for the open and bet sheets nothing changes.
- [ ] Changing the width during a round loses nothing and sends nothing twice.
- [ ] Keyboard and screen reader can reach the panel, act in it and leave it.

## Technical notes
- `src/ui/xidach/XidachHost.tsx`, `useXidach.ts` (`autoOpen`, `isBusyHere`), `src/ui/gaming/LotteryDialog.tsx` (shared with other games: do not change their behaviour), `CheckinPage.tsx`.
- The arrival line is announced in the open sheet or on the map, never both (SIM-304).

## Test plan
- Unit: focus and key rules, panel or dialog by width, one round across a width change. Manual: chat while playing at 1024 px and 1440 px, folded and open; 390 px unchanged.

## Notes / answers from Ming
2026-12-30, Ming, after a first test on production ("làm sao user có thể vừa chơi vừa chat được?") and three options: "làm A và C".
2026-12-30, Ming, after reading the spec: "Duyệt, mở PR & plan". OQ-398 to OQ-401 at their defaults.
Plan approved (2026-12-30): "Duyệt plan, mặc định"; the four choices at their defaults.
Merge approved (2026-12-30): "Hình được, cho merge".

## Handoff
- 2026-12-30 — Claude Code — PLANNING. Done: UI and UX consults, plan.md READY (branch `claude/eloquent-gauss-sh9mba`, PR #645), medium, upper end of M. Next: Ming approves the plan and answers its four choices, then build. PR #630 does not touch `CheckinPage.tsx`. Usage: 3 agent calls, about 433k tokens (UX 85k, UI 132k, planner 216k).
- 2026-12-30 — Claude Code — DONE, PR [#646](https://github.com/mmlabs-online/simap/pull/646). Done: panel, folding, focus rules, demo `/dev/xidach/map?panel=1`; review PASS (attempt 1), its should-fix fixed. Next: Ming looks at the pictures and approves the merge; then a real round in two browsers. Follow-ups: a test for the celebration wait. Usage: 2 agent calls, about 379k tokens (implementer 248k, reviewer 131k); ticket total about 812k.
- 2026-12-30 — Claude Code — MERGED (#646) by the agent; CI (ci, image, tier) green on the merged head. Next: Ming tries a real round in two browsers after the release; SIM-307 waits for #630.
