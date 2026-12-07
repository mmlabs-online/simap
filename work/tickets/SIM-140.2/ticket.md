# SIM-140.2: Catalog-driven item spec for the renderer and the layout editor (no behaviour change)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | architecture, ui |
| Gate | none |
| Depends on | SIM-140.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/330 |

## Goal
Use the SIM-140.1 item spec lookup in the map renderer and the layout editor, so a catalog row without a library frame can later be drawn, placed and rotated. Existing maps and editor behaviour stay identical.

## Scope reference
- `docs/spec-v1.md` LAY-07 "Phase 3: New item kinds"; OQ-109 to OQ-117 (answered at their defaults).
- `work/decisions.md` D151 (amends D66 (1)); D66, D67 (catalog rows, placed fixtures keep `sprite_key`), R2, R6, R7.

## Scope
- `src/lib/sprites/placement.ts` (`libraryOf`, `addRowItem` layer/tiles/blocks, `hosts`) and `item-art.ts` (`resolveItemArt` takes `libraryKey: string | null`; null = image → package sprite → placeholder).
- Editor: `src/lib/layout-editor/draft.ts`, `palette.ts`, `place-tool.ts` read directional, rotations and fixture group from the lookup.
- Clients get what the lookup needs from the catalog read they already have.

## Out of scope
- Custom rows, migration, APIs (SIM-140.3, SIM-140.4).

## Acceptance criteria
- [ ] Golden tests: `buildDrawList` output for the existing fixtures and the library is identical before and after; editor palette and place/rotate tests unchanged.
- [ ] An entry with `libraryKey: null` draws: its image 1:1 bottom-left, else the package frame bottom-aligned, else the footprint-sized placeholder; never rotated art (D66 / OQ-48); sort tier by its kind.
- [ ] The editor places and rotates such an entry by its `directional` (rotation 0 only when false).
- [ ] All checks pass.

## Technical notes
- Architect consult: `placement.ts:312-337,397,586`, `item-art.ts:67`, `draft.ts:215,251`, `palette.ts:27,36,102`, `place-tool.ts:53`.
- Kinds wall and floor (D151) must map to the wall layer and the floor (zone) path; check `FloorPicker` / floor zones use the lookup.

## Test plan
- Unit / DB tests as in the acceptance criteria.
- Manual: Ming checks after merge where the ticket changes what Admins or members see.

## Notes / answers from Ming

## Handoff

### 2026-12-07 — claude — DONE
- Agent calls: 6 (software-architect×1 opus 123k, frontend-developer×1 opus 66k, planner×1 opus 168k, implementer×1 opus 190k, reviewer×2 opus 82k + one run lost to API 529 before writing anything).
- Done: consult → plan (READY, no High path) → implement attempt 1 → review PASS; merged latest main (GAME-025 walk grid, no conflicts) and re-ran all checks green with goldens unchanged; PR https://github.com/mmlabs-online/simap/pull/330.
- In progress / next: Ming reviews and merges; then SIM-140.3 (Gate plan-approval: migration).
- Gotchas: goldens from 4a0bc40e (old code) must never be regenerated; a sprite repack (`public/sprites/office.json`) would move the renderer golden. Follow-ups F1–F3 (delete legacy wrappers, nextRotation/rotationAllowed, paletteEntries).
