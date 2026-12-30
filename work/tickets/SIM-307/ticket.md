# SIM-307: Quick lines in the xì dách sheets (GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-306, SIM-305 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-30 |
| Claimed by | — |
| PR | [#649](https://github.com/mmlabs-online/simap/pull/649) |

## Goal
Players react to the round with one press, also on a phone, where the sheet covers the chat.

## Scope reference
`docs/spec-v1.md`: GAM-16 *Chatting while playing*; PRE-08. D273.

## Scope
- One row of six fixed lines in the waiting, play and result sheets; a press posts an ordinary chat message to the round's room.
- Waiting time, refused and lost lines, members who may not post.

## Out of scope
- Lines edited by an Admin, lines in other games, a new endpoint.

## Acceptance criteria
- [ ] A press posts exactly that line, once, to the chat of the round's room, also while another room is shown; it appears in the chat and as a bubble like a typed message.
- [ ] After a press the row waits 3 s; the server's chat limit still applies.
- [ ] A refused or lost line is shown beside the row, is not sent again by itself, and never delays Draw or Stand.
- [ ] A member who may not post in the room sees no row.
- [ ] The row fits at 390 px and does not push Draw and Stand out of view.
- [ ] With the chat's Turnstile check on, a quick line passes the same check as a typed message.

## Technical notes
- Reuse the chat's post path (`chat-api.ts`, `useChatPanel.ts`), with a request id per press.
- PR #630 (SIM-305) adds a Turnstile token to every chat post; build after it is merged, or decide with Ming if it is dropped.

## Test plan
- Unit: one post per press, waiting time, refusals, room of the round. Manual: 390 px and the panel of SIM-306.

## Notes / answers from Ming
2026-12-30, Ming, after a first test on production ("làm sao user có thể vừa chơi vừa chat được?") and three options: "làm A và C".
2026-12-30, Ming, after reading the spec: "Duyệt, mở PR & plan". OQ-398 to OQ-401 at their defaults.
Plan approved (2026-12-30): "Duyệt theo đề xuất": choices 1 and 3 at the default; choice 2: all six lines visible, wrapped over about three rows, no sideways scroll.

## Handoff
- 2026-12-30 — Claude Code — PLANNING. Done: plan.md READY (branch `claude/eloquent-gauss-sh9mba`), medium, size S. Next: Ming answers its three choices, then build. Usage: 1 agent call, about 169k tokens.
- 2026-12-30 — Claude Code — DONE, PR [#649](https://github.com/mmlabs-online/simap/pull/649). Done: six quick lines, room guard for posts, demo stub; review PASS (attempt 1). Next: Ming looks at the pictures and approves the merge; after the release, one line with the real security check on a phone. Follow-up: `src/lib/chat/post-token.ts` ends all waits when one times out. Usage: 2 agent calls, about 280k tokens (implementer 164k, reviewer 116k); ticket total about 450k.
- 2026-12-30 — Claude Code — MERGED (#649) by Ming. Next: after the release Ming sends one quick line on a phone with the real security check. SIM-310 is free to start.
