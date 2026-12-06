# GAME-023.2: Wardrobe upload: preview uploaded items in the Items list

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-023.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/300 |

Track: GAME (runs on `main`, D144). Slice 2 of GAME-023.1 (proposed split W-A, batch 2026-12-06-1). Branch `ticket/GAME-023.2` from `origin/main`; PR into `main`.

## Goal
Uploaded items preview from the Admin Items list, with their own sheet.

## Scope reference
Spec VIS-07 (preview). Design: `work/tickets/GAME-023.1/plan.md` → *Split proposal* (slice 2); GAME-023 plan U-G.

## Scope
- `src/ui/roomlayout/wardrobe-sheet-api.ts`: shared (not admin-scoped) `getSheet(id)` → Blob.
- `src/ui/roomlayout/wardrobe-sheets.ts`: React-free store on the `catalog-images.ts` pattern, keyed by `{id, version}`, one request per key, ≤ 4 in flight, atomic publish of `{image, present}`, size mismatch = failure, failed stays failed until dropped / new version.
- `useItemSheet`: fetch only the selected uploaded item; client generation bumped on replace (no server change).
- `canPreviewItem` accepts uploaded rows; `CharacterPreview` shows loading / failed states, never the base look; draw with `withSheets(atlas, [sheetLayer(…)])` (GAME-023.1 helpers).

## Out of scope
- Maps, heads and the member picker (GAME-024). Server changes.

## Acceptance criteria
- [ ] Uploaded items preview from the Items list.
- [ ] Loading and failed sheets show a busy / failed state, never the base look.
- [ ] Builtin preview behaviour is unchanged.

## Test plan
- Unit: store (dedupe, version gate, failure, size mismatch, atomic publish); `canPreviewItem`; preview states.

## Notes / answers from Ming
Plan approved (2026-12-06, batch 2026-12-06-1); open questions answered "theo mặc định" (all defaults).
Merge approved (2026-12-06, batch 2026-12-06-1).

## Handoff
2026-12-06 — claude — PLANNING; created from the GAME-023.1 split proposal (W-A), pending Ming's approval in batch 2026-12-06-1.

### 2026-12-06 — claude — DONE
- Agent calls: 3, tokens ~167k (planner×1 sonnet 73k, implementer×1 opus 72k, reviewer×1 opus 49k)
- Done: Items-list preview of uploaded items through the generic sheet store (`wardrobe-sheets.ts`, `wardrobe-sheet-api.ts`, `useWardrobeSheets.ts`); PASS on attempt 1; PR #300.
- In progress / next: auto-merge (Merge approved, batch 2026-12-06-1), then GAME-024.
- Gotchas: the store keeps old sheets until unmount; GAME-024 can call `drop(id)`.
