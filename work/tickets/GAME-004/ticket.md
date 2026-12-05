# GAME-004: Furniture palette pass

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/261 |

Track: GAME (D142). Branch `ticket/GAME-004` from `origin/feature/change-game-ui`; PR into `feature/change-game-ui`.

## Goal
Recolour the Imersa and 2dPig furniture to the style guide §3 palette so furniture and characters read as one set.

## Scope reference
Spec VIS-04; style guide §3, §8b; D45 (both licences allow modification).

## Scope
- Colour map from each pack's colours to the §3 palette, applied in the pack step or as exported PNGs.
- 2dPig keeps its 2× scale; no key changes.
- Before/after contact sheet for Ming.

## Out of scope
- Drawing the 13 code-drawn furniture placeholders (OQ-99, D143).

## Acceptance criteria
- [ ] Every Imersa and 2dPig sprite uses only §3 palette colours (checked by a script or test).
- [ ] Keys and frame geometry are unchanged.
- [ ] Ming has reviewed the before/after sheet (noted in the ticket).

## Technical notes
- Files: `assets/art/sprite-map.json`, `scripts/sprites/pack.mjs` or `assets/art/export/`, `public/sprites/office.png/json`.
- Risks / open questions: Imersa source sheets are git-ignored (licence); the packed atlas is the committed output.

## Test plan
- Unit: palette check over packed frames.
- Manual: check-in map and editor at 1× and 2×.

## Notes / answers from Ming
—

## Handoff
2026-12-03 — Claude Code — BACKLOG; created from the VIS spec (/idea, D134–D143).

### 2026-12-03 — claude — DONE
- Agent calls: 7 (frontend-developer×1 ~41k, planner×1 ~78k, implementer×2 ~75k/~41k, reviewer×2 ~64k/~38k)
- Done: recolour table + pack-step recolour + in-place atlas remap tool; atlas recoloured; review REWORK on attempt 1 (glass, meeting-table grain, desk shading), PASS on attempt 2; PR #261 into feature/change-game-ui.
- In progress / next: Ming reviews the before/after sheet (AC 3) and runs M-G1 (Imersa reproduction) on a machine with the sheets.
- Gotchas: review.md line 1 still reads the attempt-1 verdict; the latest section is PASS. Re-run `pnpm sprites:recolour` from the base atlas after any table change.
