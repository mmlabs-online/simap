# SIM-289: Tug-of-war match rules and simulation (GAM-19)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | S |
| Areas | architecture |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/603 |

## Goal
The match exists once, as pure code that the browser and the server share, and a simulation shows that every opponent can be beaten.

## Scope reference
`docs/spec-v1.md`: GAM-19. OQ-378, OQ-383, OQ-386. D256, D257.

## Scope
- The match function: seed, opponent and press/release list in, rope positions and result out; fixed time steps, whole numbers, seeded random.
- The five opponents with their warnings, the 10 taps a second limit, Hold to play, the fee and reward constants, the ladder rule.
- A repeatable balance simulation.

## Out of scope
- Database, API, UI, art.

## Acceptance criteria
- [x] The same seed and input always give the same rope positions and result; golden cases are pinned in tests.
- [x] A match ends when the marker crosses a line, or after 15 s for the side that has the marker; exactly in the middle the machine wins.
- [x] Each opponent shows its warning before it acts, and holding braces against a yank.
- [x] Taps above 10 a second do not count.
- [x] The simulation shows: 6 taps a second with the right reactions beats every opponent, 4 a second beats the cat, and fast tapping without bracing loses to the buffalo and the dragon. Its result is in the PR.
- [x] The ladder rule (cat open, each next one after a win over the one before in the same UTC+7 week) is a tested pure function.

## Technical notes
- Layer `src/lib/**` (R1). No floats, `Math.random`, `Math.sin` or clock reads. Seeded random pattern: `src/lib/pet-battle/attack-style.ts`; week: `src/lib/points/week.ts`.
- Give the rules a version number, so a match that runs across a deploy is replayed with the rules it started with.

## Test plan
- Unit: golden cases, both lines, time-up on each side and in the middle, tap limit, brace, each opponent, ladder. Balance simulation.

## Notes / answers from Ming
Ming 2026-12-29 (D256): "ý tôi là game 1 người chơi với máy chứ k phải 2 đội chơi"; "làm luôn không thử, các mức thưởng sẽ
lần luọc là 50 100 200 300 500 cookie, 1 lượt chơi tốn 50 cookie. Có thể đặt nhiều máy trong sảnh". Same day (D257), all
defaults accepted and these tickets approved: "Duyệt & tạo 8 ticket".

## Handoff

### 2026-12-29 — claude — DONE
- Agent calls: 3 (planner×1 sonnet 71k tokens, implementer×1 sonnet 61k, reviewer×1 opus, usage not reported here)
- Done: match rules, opponents, ladder and balance simulation in `src/lib/tug/`; review PASS on attempt 1; PR open.
- In progress / next: Ming merges. SIM-290 waits for SIM-280.
- Gotchas: the elephant is beaten by steady tapping without bracing (Ming to decide); count at most one tap per tick before release; SIM-290 needs `rules_version` and a `bigint` seed; SIM-293 needs `hold`.
