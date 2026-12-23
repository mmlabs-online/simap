# SIM-265.1: Match and result sheet for the two fighters (GAM-10, GAM-11)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-265 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/585 |

## Goal
A fighter can choose moves, give up, see the result and return to a running match, by mouse, touch or keyboard.

## Scope reference
`docs/spec-v1.md` §6 GAM-10, GAM-11 *Fighter's sheet*, *Updates*, *Reduced motion and accessibility*. D236, D36.

## Scope
- The second part of SIM-265, split by its plan: the match and result sheet. SIM-265 keeps its acceptance criteria 1, 2 and 6.

## Out of scope
- What other viewers see on the map (SIM-266), history labels (SIM-267), rematch button, sounds.

## Acceptance criteria
- [ ] The match sheet shows both pets, HP as hearts with a number, the round, the countdown, three moves with what each beats, "Choosing" or "Ready" for the opponent, past moves, the pot and **Give up** with a confirmation.
- [ ] The end shows the result and the cookies won, lost or returned; a fighter who reloads during a match returns to it.
- [ ] Keys 1, 2, 3 choose a move while the sheet has focus; each round's start and result are announced once; moves differ by icon and word; it works at 390 px and with reduced motion.

## Technical notes
- Consults: `work/tickets/SIM-265/consult-*.md`. Exact cut: `work/tickets/SIM-265/plan.md` → Split proposal. The PR needs screenshots.
- From the SIM-265 review (attempt 2, issue 5), fix here with a test: press **Challenge**, close before the answer, reopen
  before that answer arrives, and the sheet stays on "Loading battle…". Clear a `match` intent whose id is in `flowState.cancelling`.
- `resumeIntent` reopens only the own waiting challenge today; extend it for a running match.

## Test plan
- Unit: sheet phases, countdown, keyboard, announcements, resume.
- Manual: two dev members play a full match, one of them at 390 px.

## Notes / answers from Ming
The split was proposed by the SIM-265 plan and approved in the batch round.

- 2026-12-23 — Ming: "Duyệt hết, cho merge".
- Plan approved (2026-12-23, batch 2026-12-23-2)
- Merge approved (2026-12-23, batch 2026-12-23-2)

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls: 5 in BUILD, tokens as reported (last total of each resumed agent): implementer×3 259k, reviewer×2 166k after the first run; planned by the SIM-265 planner (237k in total)
- Done: match and result sheet; attempt 1 REWORK (held or modified keys chose a move, moves cut off on short screens), attempt 2 PASS.
- In progress / next: merge when CI is green (Ming approved), then SIM-266.
- Gotchas: two signed-in members, Firefox and a real screen reader were not tested.
