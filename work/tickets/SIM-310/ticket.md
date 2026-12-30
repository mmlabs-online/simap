# SIM-310: Make win, loss and the state of a xì dách round stand out (GAM-16)

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-306, SIM-307 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | — |

## Goal
A player sees at a glance whether they won, lost or drew, how everyone else did, and what is happening in the round now. Today the sheets are plain text in one colour.

## Scope reference
`docs/spec-v1.md`: GAM-16 *Play sheet* and *Chatting while playing*; D273. The spec names what the sheets show, not how strongly; the look Ming picks goes into GAM-16 with this ticket.

## Scope
- Result sheet: the viewer's own result, and each other person's.
- Waiting and play sheets: the phase, whose turn it is, the time left.
- Panel (from 1024 px, open and folded) and dialog (phones).

## Out of scope
- Rules, bets, server, API. The table and cards on the map. New sounds. Other games' sheets.

## Acceptance criteria
- [ ] Won, lost and drawn look clearly different in the result sheet, for the viewer and in each other person's row, by icon and word as well as colour.
- [ ] The viewer's own result and cookies are the first thing seen when the sheet opens, without scrolling, also at 390 px and at 1366 x 641.
- [ ] In the play sheet the current phase, "your turn" and the last seconds stand out from the rest, also when the panel is folded.
- [ ] Contrast meets WCAG AA in the light and the dark theme; with reduced motion nothing moves.
- [ ] Draw and Stand stay visible, the focus never moves by itself, and nothing is read out twice (as in SIM-306).

## Technical notes
- Files: `src/ui/xidach/RevealView.tsx`, `PlayView.tsx`, `WaitingView.tsx`, `HandRow.tsx`, `XidachPanel.tsx`, `src/ui/copy/xidach.ts`.
- Seen in Ming's screenshot of the result panel (a player who won): the title, the points and the other hands share one text colour; won or lost is only a word after the points; the row of a "Quắc" banker looks like any other; most other players are below the fold.
- The map already marks won and lost with a check and a cross; the sheet can use the same marks.
- After SIM-307, because both change the same views.
- Before the build Ming sees two or three pictures of the look and picks one.

## Test plan
- Unit: mark and word for won, lost, drawn, for player and banker. Manual: demo `/dev/xidach/sheets` and `/dev/xidach/map?panel=1`, both themes, 390, 1024 and 1366 px.

## Notes / answers from Ming
2026-12-30, Ming, with a screenshot of the result panel: "ghi nhận thêm 1 ticket UI của Trận đấu xấu quá chưa làm nổi bật thắng thua, trạng thái trong trận".
2026-12-30, Ming, after three mockups (A colour banner, B green table, C scoreboard): "chọn B".
Plan approved (2026-12-30, Ming: "Duyệt plan SIM-310").
Merge approved (2026-12-30, Ming: "Hình được, cho merge").

## Handoff
- 2026-12-30 — Claude Code — PLANNING. Done: three mockups on branch `claude/eloquent-gauss-sh9mba`, `work/tickets/SIM-310/mockups/` (A colour banner, B green table, C scoreboard), all six quick lines in two rows within 360 x 440. Next: Ming picks one, then consult and plan.
- 2026-12-30 — Claude Code — PLANNING. Done: look B chosen, both consults and `plan.md` (READY, no blocking questions, tier medium) on branch `claude/eloquent-gauss-sh9mba`. Agent calls: 3. Next: Ming approves the plan, then implement; the decision entry D276 is written on `main` then.
- 2026-12-30 — Claude Code — DONE. Built from plan.md, review PASS, both should-fixes fixed, PR https://github.com/mmlabs-online/simap/pull/651 (tier medium). Agent calls: 5. Next: Ming looks at the screenshots and approves the merge.
- 2026-12-30 — Claude Code — MERGED. PR #651 squash-merged by the agent as `10e46715` with Ming's approval; ci, image and tier green on the same head. Next: Ming plays one round on a laptop and one on a phone after the release.
