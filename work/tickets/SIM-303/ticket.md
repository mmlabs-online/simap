# SIM-303: Xì dách chairs belong to the people in the round (GAM-16, PRE-09)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | api, security, architecture |
| Gate | plan-approval |
| Depends on | SIM-302, SIM-298 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | claude@2026-12-29T13:49:34Z |
| PR | — |

## Goal
The server lets only the right participant sit on each chair, so a member who bets always has a chair.

## Scope reference
`docs/spec-v1.md`: GAM-16 *One owner per chair*, *When the round ends or is cancelled*, *Check-out and layout changes*; PRE-09 destinations and occupancy; R6, R7. D269; OQ-395 (default).

## Scope
- Chair ownership in the position rules: the banker chair 0, player seats 1 to 6 their own chairs.
- Freeing a chair for its new owner; clearing chairs on a table move, a removal and check-out.

## Out of scope
- The automatic walk and every control (SIM-304).
- Storing who sits where: positions stay in server memory.

## Acceptance criteria
- [ ] During a round, until the reveal is over, only the participant a chair belongs to can sit on it; anyone else, and everyone when no round is on, gets 409 `not_your_chair`, before any write.
- [ ] Two bets at once give two seat numbers, so two chairs.
- [ ] When the owner sits down on a chair held by someone of an earlier round, the owner gets it and the other stands on the nearest free tile beside it, or returns to their own seat when there is none.
- [ ] After a round ends or is cancelled everyone stays seated until they walk away or their chair is needed; once they leave they cannot sit down again without a new round.
- [ ] Moving or removing the table, check-out and every other PRE-09 clearing rule empty the chairs; the round, its cards and its cookies are not changed.
- [ ] Every read is scoped by the token's org; a refusal shows nothing about the round beyond what the room already sees.

## Technical notes
- Consult: the rule belongs in `setOwnPosition` (`src/server/positions/positions.ts`), after the grid is read and before the part that must not wait; a holder who is not the current owner counts as stale in `decideSit`.
- Do not cache ownership in the walk grid. Read the round from a small module of its own: importing `xidach/rounds` would make an import cycle.
- Reuse the step that frees a held spot from SIM-298. Shared position rules change, so the plan is approved by Ming and a security review is requested.

## Test plan
- Unit: owner rule for banker, players, others and no round; freeing a chair with and without a free tile.
- DB: two parallel bets, a new round over old sitters, table moved and removed, another org.

## Notes / answers from Ming
2026-12-29, Ming: "tôi muốn bàn xì dách to hơn để chacter của người tham gia có thể ngồi xung quanh", then "Theo đề xuất, viết spec" (D269), then "Duyệt & tạo 3 ticket": OQ-394 to OQ-397 at their defaults and these tickets approved.

Plan approved (2026-12-29, batch 2026-12-29-3). Merge approved (2026-12-29, batch 2026-12-29-3): Ming "Duyệt hết, cho merge".
Defaults taken: someone still on their chair after the round stays there, also when their browser re-sends the position, until a new round needs the chair.

## Handoff
