# SIM-291: Draw the tug-of-war machine and five opponents (GAM-19, GAM-21)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | SIM-290 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/609 |

## Goal
The machine and its opponents look like the rest of the office map, and each opponent shows what it is about to do.

## Scope reference
`docs/spec-v1.md`: GAM-18 *Fixture*, GAM-19 *Five opponents*, GAM-21; LAY-07 *Tug-of-war machine*. D138, OQ-383. D256, D257.

## Scope
- The machine sprite (2 × 1), free and busy.
- Cat, buffalo, monkey, elephant and dragon: pull, warning, win and lose poses, plus the nap of the cat and the dragon.

## Out of scope
- The sheet and map behaviour, sounds, a special dragon item.

## Acceptance criteria
- [x] The machine replaces the placeholder on the map and in the layout palette.
- [x] Every opponent has all its poses, and its warning pose differs clearly from its pull pose, also without colour.
- [x] The art follows the sprite style guide and the generator output is pinned by a test.
- [x] The PR shows a review sheet of all poses for Ming.

## Technical notes
- Follow the pet battle arena (SIM-262) and pet art tooling; pack with `pnpm sprites:pack --keep-atlas`.

## Test plan
- Unit: pinned generator output, sprite keys present. Manual: review sheet, machine on a demo map.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 4, tokens as reported: frontend-developer 127k, planner 164k, implementer 225k, reviewer 107k
- Done: machine (free and five busy frames), 29 opponent poses in `public/sprites/tug.png`, `tugPose()`; review PASS on attempt 1.
- In progress / next: Ming approves the art and merges.
- Gotchas: SIM-294 draws the warning icons and words; win and lose mean the opponent's result; if another ticket changes the atlas first, take main's atlas and re-pack.
