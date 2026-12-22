# GAME-054: Draw the Dress girl and Suit boy pets

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | GAME-052 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-22 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/564 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Two more standing human pets in the 32 x 48 chibi style, packed into the sprite atlas so GAME-053 can seed them with the Chibi girl.

## Scope reference
Spec VIS-08 *Art*; D235; D223 as amended (32 x 48 human pet cell); D138 (Claude draws, Ming reviews); OQ-252 (frame set).

## Scope
- `dress_girl` and `suit_boy` in `scripts/sprites/pets.mjs` (the Chibi girl's drawing code takes a part set now, so the Dress girl reuses it); 32 exports; `pnpm sprites:pack --keep-atlas`; 32 registry keys; style guide.
- Looks and rest poses as in D235. Original art, not traced; the reference pictures are not committed.

## Out of scope
- Seeding (GAME-053). Renderer changes; the other 11 pets' frames.

## Acceptance criteria
- [x] 16 frames per pet (OQ-252 frame set) in the D223 cells, in the committed atlas.
- [x] Both stand and walk upright, taller than the owner's character, readable on light and dark; every pixel outlined.
- [x] No other atlas frame changes (fixture of the pre-GAME-054 atlas).
- [x] Ming reviews the preview and the in-map screenshot before merge (D138); the answer is recorded here.

## Test plan
- Vitest: `scripts/sprites/pets.test.ts`, `committed-atlas.test.ts`.
- Manual (Ming): `screenshots/pets-preview.png`, `screenshots/pets-map.png`.

## Notes / answers from Ming
- 2026-12-22: "thêm nhân vât này vào pet" (girl in a pink dress), then "thêm con này nữa" (man in a black suit with sunglasses).
- 2026-12-22 Ming, asked to approve the art and the names Dress girl and Suit boy (pets-preview.png, pets-map.png): "Duyệt hình, mở PR".

## Handoff
- 2026-12-22 — claude — REVIEW: drawn on `claude/epic-newton-sebipk` (restarted from `main` after PR #563 merged). Waiting for Ming's art review (D138); reviewer agent not run yet.
- Checks: format, typecheck, layers, `pnpm build` and `pnpm test` green (11077 passed). An earlier full run failed once in `src/server/identity/verify.test.ts:330`: the test computes `exp` twice and fails when the clock ticks over a second in between. Not touched by this ticket (possible `/bug`).
### 2026-12-22 — claude — DONE
- Agent calls: 1 (reviewer; default model). No planner or consult: drawn directly in the main session.
- Done: Ming approved the art; review PASS, all checks green; the review's nits fixed (comment and docs only).
- In progress / next: Ming merges the PR; then GAME-053 (seed migration for the three pets, plan approval).
- Gotchas: board rows for GAME-052, GAME-053 and GAME-054 still have to be added on `main`.
- 2026-12-22 — claude — MERGED: Ming merged PR #564 (verified on GitHub).
