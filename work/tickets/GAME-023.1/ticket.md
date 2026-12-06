# GAME-023.1: Wardrobe upload: worn preview

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-023 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-05 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/297 |

Track: GAME (runs on `main`, D144). Slice 2 of GAME-023. Branch `ticket/GAME-023.1` from `origin/main`; PR into `main`.

## Goal
The upload dialog previews the item worn by the sample character in every pose, and uploaded items preview in the Items list.

## Scope reference
Spec VIS-07 (preview). Design approved with `work/tickets/GAME-023/plan.md` → *Split proposal* (slice 2), U-G and U-H (Ming, 2026-12-05, batch 2026-12-05-1).

## Scope
- Pure helper `src/lib/sprites/wardrobe-sheet-frames.ts` (template cells → frames under `itemKeyPrefix` keys; head-group cells cropped from the head anchor; empty optional cells omitted so `w` mirrors `e`).
- Draft atlas from the picked file; `PreviewCanvas` gains an optional `overlay` atlas.
- Static grid in the dialog: rows s/e/n/w × stand, walk 0–3, sit, type, at 1× and 2× (no animation, U-H).
- `canPreviewItem` extended for uploaded rows: sheet fetched by `GET [id]/sheet` (blob → object URL), cached by id, dropped after a replace (U-G).

## Out of scope
- Drawing uploaded items on room maps or in the member picker (GAME-024).

## Acceptance criteria
- [ ] The dialog shows the item on the sample character in every template pose and direction at 1× and 2×.
- [ ] Uploaded items preview from the Items list.
- [ ] Builtin preview behaviour is unchanged.

## Test plan
- Unit: frame mapping per slot; overlay draw selection.
- Manual: upload a top and a headwear item; check every pose.

## Notes / answers from Ming
Design approved with the GAME-023 plan (2026-12-05, batch 2026-12-05-1).
Plan approved (2026-12-06, batch 2026-12-06-1); open questions answered "theo mặc định" (all defaults).
Merge approved (2026-12-06, batch 2026-12-06-1).

## Handoff
2026-12-05 — claude — BACKLOG; created from the approved GAME-023 split.

### 2026-12-06 — claude — DONE
- Agent calls: 4, tokens ~215k (implementer×2 opus 96k + 21k, reviewer×2 opus 72k + 27k)
- Done: worn preview grid, uploaded item keys, multi-image atlas (`Atlas.sources`, `frame-source.ts`). Attempt 1 REWORK: a runtime `@/` import in `wardrobe.ts` broke `sprites:contact`, fixed inline. PR #297.
- In progress / next: auto-merge under batch 2026-12-06-1 (Merge approved), then GAME-023.2.
- Gotchas: `src/lib/sprites/{character,palette,wardrobe}.ts` are loaded by plain Node in `scripts/sprites/contact-sheet.mjs`, so they must keep type-only imports.
