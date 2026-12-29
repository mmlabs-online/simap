# SIM-281: Draw the xì dách table and cards (GAM-13, GAM-16)

| Field | Value |
|---|---|
| State | REVIEW |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-279, SIM-280 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-29 |
| Claimed by | claude@2026-12-29T01:12:16Z |
| PR | — |

## Goal
The game has its own table on the map and readable cards in the sheets.

## Scope reference
`docs/spec-v1.md` §6 GAM-13 *Fixture*, GAM-16; LAY-07; D138. D254, D255.

## Scope
- The `table.xidach` sprite (3 × 2) and the card art: 52 faces and a back, for the map and the sheets.

## Out of scope
- Animation of dealing, map behaviour (SIM-287), sheets (SIM-286).

## Acceptance criteria
- [ ] The table fits its 3 × 2 footprint and reads as a card table at map scale.
- [ ] Every rank and suit is readable at the sheet size at 390 px; suits differ by shape, not colour alone.
- [ ] The art is original, credited like the other generated art, and passes the sprite checks.
- [ ] Ming approves the review sheet in the PR before merge.

## Technical notes
- Follow the art tooling and style guide used for the pet arena (SIM-262). Cards may be drawn in code instead of sprites if that reads better: the plan decides.

## Test plan
- Unit: sprite checks. Manual: review sheet and screenshots.

## Notes / answers from Ming
Ming 2026-12-28: "thêm idea làm game xì dách". 2026-12-29 (D254): "1. Làm 2. Cho cho người chọ user làm cái người mở đầu
ván game sẽ làm cái. Tối đa 7 người chơi cho 1 ván bao gồm cái 3. có. ngũ linh ăn gấp đôi 4. không tối đa cược. Rank cược
cho cái quy định". Same day (D255), all defaults accepted and these tickets approved: "Duyệt & tạo 10 ticket".

- 2026-12-29 — Ming: "Duyệt hết, cho merge" (the five plans, both questions with their defaults, merge of SIM-279, SIM-282 and SIM-283).
- Plan approved (2026-12-29, batch 2026-12-29-1)

- 2026-12-29 — Ming, on the first pixel cards: "là bài khó nhìn quá vẽ theo phong cách thường đi": the cards are drawn in the normal, smooth style; the table stays pixel art.

## Handoff
