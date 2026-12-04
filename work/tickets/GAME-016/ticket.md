# GAME-016: Starter wardrobe art

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-007 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-04T03:51:34Z |
| PR | — |

Track: GAME (D136). Branch `ticket/GAME-016` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
A bundled starter set of tops/outfits, headwear (with hair trim variants) and glasses.

## Scope reference
Spec VIS-03, VIS-06 items (D45, D132).

## Scope
- Outfits and hats from MetroCity (2.0 hats cut out) and Claude-drawn items.
- `trim` variants for every hair style with the first brimmed hat.
- Headwear hair modes set.

## Out of scope
- Hand-slot items (SIM-089).

## Acceptance criteria
- [ ] Each item has all required frames or valid fallbacks.
- [ ] Brimmed hats draw trimmed hair.
- [ ] Ming approved the contact sheet.

## Technical notes
- Files: `assets/art/`, `sprite-map.json`, `keys.json`.
- Risks / open questions: —

## Test plan
- Unit: key completeness per item.
- Manual: preview each item on several looks.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D128–D137).
