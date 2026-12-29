# SIM-286: Play sheet and reveal for xì dách (GAM-16)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-281, SIM-284, SIM-285 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-29 |
| Claimed by | |
| PR | — |

## Goal
Players and the banker can draw, stand and see clearly who won what.

## Scope reference
`docs/spec-v1.md` §6 GAM-16 *Play sheet*, reduced motion; GAM-14; GAM-15 drawing and reveal. D254, D255.

## Scope
- Own hand with total, other people's card counts, phase and countdown, Draw and Stand, the reveal.

## Out of scope
- The map view (SIM-287), sounds.

## Acceptance criteria
- [x] A player sees their own cards and total and only card counts for others; the banker also sees each player's bet.
- [x] Stand is disabled under 16 and Draw when the hand cannot draw, each with the reason.
- [x] The phase and the countdown are clear, and a member who returns in time plays on.
- [x] The reveal shows all hands, each result by name and the viewer's own cookies won, lost or returned.
- [x] Reduced motion shows cards without dealing or flipping; new own cards and the result are each read once by a screen reader.
- [x] The sheet works by keyboard and at 390 px with seven people.
- [x] (SIM-285 review) A sheet reopened while its request is unanswered shows the numbers that were sent, also in "You can lose up to".
- [x] (SIM-285 review) A locked request appears and can be sent again only in the room and round it belongs to.

## Technical notes
- From the SIM-285 review: the repeated `/me` read after a lost answer also runs in a hidden tab and after a permanent access refusal, every 10 s; stop it there.
- Deal, draw and stand can answer 503 `unavailable` with `Retry-After: 1`; use `isBusyAnswer` (SIM-285).
- Patterns: the match sheet of SIM-265.1. While the stream is down players poll every 2 s.

## Test plan
- Unit: view states per phase and role. Manual: screenshots with 1 and 6 players.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

2026-12-29, Ming: "Duyệt hết, cho merge". Plan approved (2026-12-29, batch 2026-12-29-2), every default accepted. Merge approved (2026-12-29, batch 2026-12-29-2).

## Handoff
- 2026-12-29 07:39 — built and reviewed in batch 2026-12-29-2: REWORK once, then PASS. One rare wrong text is an acceptance criterion of SIM-288. Next: SIM-287.
- 2026-12-29 07:49 — merged by the agent as [#617](https://github.com/mmlabs-online/simap/pull/617) (CI green, review PASS, Ming: "Duyệt hết, cho merge").
