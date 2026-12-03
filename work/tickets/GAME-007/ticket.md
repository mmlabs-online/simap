# GAME-007: Draw heads, blink and hair styles

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | GAME-005 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/269 |

Track: GAME (D136). Branch `ticket/GAME-007` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Heads per direction with blink, and at least 6 hair styles that cover every direction.

## Scope reference
Spec VIS-02 (blink), VIS-03 (D130).

## Scope
- Head per direction and a `blink` head frame per direction.
- At least 6 built-in hair styles from MetroCity (side/back frames drawn where missing).
- Stored styles 1–3 map to three of them.

## Out of scope
- `trim` hair variants (with the first brimmed hat, GAME-016).

## Acceptance criteria
- [ ] Every hair style has frames for all directions used by stand, walk and sit.
- [ ] Blink frames exist for every direction.
- [ ] Existing looks with style 1–3 still show a hair style.
- [ ] Ming approved the contact sheet.

## Technical notes
- Files: `assets/art/sprite-map.json`, `src/lib/sprites/avatar.ts` (style mapping), `keys.json`.
- Risks / open questions: —

## Test plan
- Unit: style 1–3 mapping, key completeness.
- Manual: room with several looks.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
2026-12-03 — Claude Code — IN_PROGRESS; GAME-007 attempt 1 implemented (7 hair styles, blink frames); checks green; AC 4 awaits Ming (contact sheet in .cache/sprites).

### 2026-12-03 — claude — DONE
- Agent calls: 5 (frontend-developer×1 ~57k, ux-architect×1 ~36k, planner×1 ~132k, implementer×1 ~118k, reviewer×1 ~83k)
- Done: hair styles 4–7 from Hairs.png rows 0/6/2/1; blink head frames in 4 directions; 218 existing frames unchanged; review PASS attempt 1; PR #269 into feature/change-game-ui.
- In progress / next: Ming approves the contact sheet; GAME-008 (head off the map) and GAME-016 (wardrobe) build on this; styles 4–7 become selectable with the v2 look.
- Gotchas: HAIR_ROWS 1–3 must never change; new rows get their own HAIR_ROW_MAP; pack only with `--keep-atlas`.
