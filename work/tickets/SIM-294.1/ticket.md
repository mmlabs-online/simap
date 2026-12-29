# SIM-294.1: Tug-of-war sheet on the real server: re-send, leaving and refusals (GAM-20, GAM-21)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-294 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/623 |

## Goal
The sheet of SIM-294 plays against the real server, and a bad connection or leaving by mistake costs the member as little as GAM-20 allows.

## Scope reference
`docs/spec-v1.md`: GAM-20 *Leaving*, *Re-sends*, *Refusals*; GAM-21 *Sheet*. D257, D261. Second slice of SIM-294 (its plan, *Split proposal*); no new scope.

## Scope
- The API client over `apiFetch`; re-sending a lost start and a lost result; the "Leave this match?" question; the sheet's own words for refusals.

## Out of scope
- The map button and what others see (SIM-295); changes to the match rules.

## Acceptance criteria
- [x] After a network loss the same input is sent again for up to 2 minutes; the result shown is the one from the server.
- [x] A start with a lost answer is sent again with the same request id and is paid once.
- [x] Leaving during a match asks first and says that the fee is lost; Escape pressed twice does not close the match.
- [x] No new start is offered while a result is still being sent, also when the sheet was closed.
- [x] Every refusal of GAM-20 has words that fit the machine; `tug_rules_changed` offers a reload.

## Technical notes
- Retry the same body on a network error, 429 and 5xx; stop on 404, 409 `play_closed` and 422 (D261).
- Needs a small optional prop on `src/ui/gaming/LotteryDialog.tsx`, which xì dách and the other games share: the browser can close the dialog on a second Escape.
- The two consult files and the plan of SIM-294 already settle the open questions.

## Test plan
- Unit: retry with a fake clock, every stop code, the 2-minute limit, same request id, leave question. Manual: Playwright with a failing fake API, desktop and 390 px screenshots.

## Notes / answers from Ming
Split from SIM-294 (2026-12-29) by the plan; the scope was approved with SIM-294 (D257).

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 5, tokens as reported (highest total of a resumed agent): planner×1 sonnet 175k, implementer×2 257k, reviewer×2 190k
- Done: API client, result sender, leave question, refusal words, demo "Connection" list; review REWORK on attempt 1 (words cut off on small phones), PASS on attempt 2.
- In progress / next: Ming merges; SIM-301 or SIM-295 after that.
- Gotchas: SIM-295 mounts one `TugHost` with a `key` of the owner; `runner.test.ts` is close to its 5 s limit.
