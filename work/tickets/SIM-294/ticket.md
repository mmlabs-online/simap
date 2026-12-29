# SIM-294: Tug-of-war play sheet and match (GAM-19, GAM-21)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-289, SIM-291, SIM-293 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/618 |

## Goal
A member can pick an opponent, pay and play the match with the keyboard, a finger or Hold to play.

## Scope reference
`docs/spec-v1.md`: GAM-19, GAM-21 *Sheet*, *Hold to play*, *Accessibility*, *Phone*; GAM-20 *Leaving*. OQ-382, OQ-383, OQ-386. D256, D257.

## Scope
- The sheet: opponents, fee, balance, 3-2-1, match, result.
- Hold to play; a dev demo page and a single-file demo for Ming.

## Out of scope
- The map button and what others see (SIM-295), sounds.
- The real API client, re-sending, the leave question and the refusal words: split into SIM-294.1 (plan, *Split proposal*).

## Acceptance criteria
- [x] The sheet shows each opponent as open, locked or beaten this week, and says before paying that a beaten one pays nothing.
- [x] Space and the big button both work: tap to pull, hold to brace; key repeat is not a tap.
- [x] The result shown is the one from the server.
- [x] Hold to play pulls at 6 taps a second and braces on release, and the browser remembers it.
- [x] With reduced motion nothing shakes, warnings show as word and icon, and time and result are announced once.
- [x] At 390 px one thumb is enough, and tapping never zooms, scrolls or selects text.

## Technical notes
- Ming tries the feel on the demo page in this PR, before the switch is shown (OQ-383). Changing the numbers means changing SIM-289 code and its golden cases.
- Words in `src/ui/copy/tug.ts` (D36). Drawing may smooth between steps but must not change the result.
- From SIM-291: this ticket draws the warning icons and words (GAM-19). The poses come from `tugPose()` in `src/lib/sprites/tug.ts`; the member is on the left, the opponent on the right.
- From SIM-293 (D261): offer no new start while a result is still being sent; retry the same result body on a network error, 429 and 5xx, and stop on 404, 409 `play_closed` and 422; send the client's rules version with a start and ask for a reload on 409 `tug_rules_changed`; lock Hold to play during a match.

## Test plan
- Unit: input capture, sheet states, re-send, Hold to play. Manual: Playwright on the demo page with desktop and phone screenshots and a GIF.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 8, tokens as reported (highest total of a resumed agent): frontend-developer 105k, ux-architect 106k, planner 218k, implementer×3 337k, reviewer×2 179k
- Done: sheet, match, Hold to play, dev page and single-file demo (slice 1); review REWORK on attempt 1 (a beaten opponent still said it pays), PASS on attempt 2.
- In progress / next: Ming plays the demo and judges difficulty (OQ-383), then merges; SIM-294.1 after that.
- Gotchas: number changes belong in SIM-289 code, best before SIM-294.1; the slack-rope hump needs new SIM-291 frames.
