# SIM-252: Vertical sofa on the room map

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | M-250 |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/548 |

## Goal
Let Admins place the sofa standing vertically (1 × 2 tiles, seat facing east or west), so rooms can have U-shaped
lounges, and let members sit on it facing the seat side.

## Scope reference
- `docs/spec-v1.md` LAY-07 *Sittable items* (PRE-09): "`sofa` (all variants): one sit spot per tile of its seating row,
  facing the sofa's direction; a resized sofa gets one per tile of its width; back-row tiles stay blocking (OQ-123)."
  Today the sofa is non-directional art and always faces south (`src/lib/sprites/sit-spots.ts`, `SIT_RULES.sofa`).
- LAY-01 placement and overlap rules; LAY-07 per-org `map_items` catalog (D64, D66).
- Art: `scripts/sprites/sofa-vertical.mjs` (solo, 2026-12-17) draws `sofa.e` (backrest west, seat open east) and
  `sofa.w` (its mirror), 32 × 64, same palette and 16 px grid at 2× as the committed `sofa` frame.
- Spec gap to settle in the plan: the spec does not say how the sofa gets a direction (rotation on the existing `sofa`
  row vs. new library keys), nor what a north-facing sofa looks like (no art for it). Spec text is updated in this
  ticket once the plan picks one.

## Scope
- Register the vertical sofa art in `src/lib/sprites/keys.json`; export it with
  `node scripts/sprites/sofa-vertical.mjs --export` and re-pack the atlas (`pnpm sprites:pack --keep-atlas`), updating
  the hard-coded atlas version / coordinates in `src/ui/announcements/officeScene.ts` and the committed-atlas fixtures.
- Make the sofa placeable vertically in the layout editor: either the existing `sofa` becomes directional
  (S = the current horizontal art, E/W = vertical art, footprint rotates to 1 × 2), or new library item(s) are added.
  The plan chooses one, says what N does (refused, or falls back), and keeps every placed sofa looking as it does now.
- Sit spots follow the direction: an east-facing sofa has one spot per tile of its east column facing east; west the
  mirror. The south-facing sofa keeps its current spots.
- Catalog change (directional flag or new seeded rows) ships as a forward-only migration with per-org backfill and the
  `map_items_seed` body kept in sync with `LIBRARY_ITEMS`, only if the chosen design needs it.
- `sprites:sofa-vertical` package script and the CLAUDE.md Commands line, like `sprites:xmas`.

## Out of scope
- A north-facing (back-to-viewer) sofa art.
- New sofa colours or sizes; changes to the horizontal sofa art.
- AI layout generator (LAY-08) placing vertical sofas, unless it comes for free.

## Acceptance criteria
- [ ] The atlas contains the vertical sofa frames (32 × 64, 1 × 2 footprint) and the pack/atlas tests pass.
- [ ] In the layout editor an Admin can place a sofa facing east and facing west; it renders with the vertical art and
  blocks its 1 × 2 footprint; existing placed sofas render and behave exactly as before.
- [ ] `sitSpotsOf` gives an east-facing vertical sofa two spots on its east column facing `e` (west: west column, `w`);
  unit tests cover both plus the unchanged south sofa.
- [ ] A member can sit on a vertical sofa in the lobby/room map and is drawn facing the seat side.
- [ ] If the catalog changes: a forward-only migration, `map_items_seed` matches `LIBRARY_ITEMS` (sql-sync test), and
  `pnpm test:db` / `pnpm schema:check` pass.
- [ ] Spec LAY-07 *Sittable items* says how the sofa gets its direction; the PR shows screenshots of a U-shaped lounge.

## Technical notes
- Files: `src/lib/sprites/keys.json`, `src/lib/sprites/item-spec.ts`, `src/lib/sprites/sit-spots.ts`,
  `scripts/sprites/sofa-vertical.mjs`, `assets/art/export/sofa.*.png`, `public/sprites/office.*`,
  `src/ui/announcements/officeScene.ts`, layout editor rotation handling, maybe `db/migrations/**`, `docs/spec-v1.md`.
- Precedent: `chair.public.{e,n,s,w}` (directional fixture with sit spots, `SIT_RULES` `dir: "rotation"`).
- Risks / open questions: making `sofa` directional changes the catalog row's `directional` flag, which LAY-07 phase 3
  says is fixed after creation for Admin-made items — check it applies to library rows too; a resized sofa (OQ-123)
  in vertical orientation; whether `--export` must run before the registry keys exist (the packer errors on unknown
  keys, so register first).

## Test plan
- Unit: sit spots per direction; registry / item-spec for the new frames; generator tests
  (`scripts/sprites/sofa-vertical.test.ts`); committed-atlas tests.
- DB (if migration): `pnpm test:db`, `pnpm schema:check`, `pnpm migrate:smoke`.
- Manual: dev demo page with a U-shaped lounge (horizontal sofa + `sofa.e` + `sofa.w`), Playwright screenshots, a member
  sitting on each side.

## Notes / answers from Ming
- 2026-12-17: Ming asked for vertical versions of the current sofa ("vẽ thêm sofa dọc cho sofa hiện tại"); art landed on
  `main` as a solo commit, this ticket wires it into the map ("Create sofa ticket").
- 2026-12-18: Renumbered SIM-251 → SIM-252 (SIM-251 was taken on main by the ranking boards ticket). Areas narrowed to `ui`: the plan needs no migration (D-1).
- Plan approved (2026-12-18): Ming, "Approve SIM-251 plan" (M-250), decisions D-1–D-5 as defaulted.

## Handoff

### 2026-12-17 — claude — BLOCKED
- Agent calls: 3 (frontend-developer×1 default 49k, database-optimizer×1 default 44k, planner×1 default 125k)
- Done: consults (both: make `sofa` directional with `sofa.e`/`sofa.w` frames, no migration, north refused); plan.md READY with decisions D-1–D-5.
- In progress / next: Ming approves the plan (M-250), then IMPLEMENT.
- Gotchas: no migration, so the `db` area is unused; registry.test.ts needs a named N exception for `sofa`; SIM-248.1 may touch the lobby demo files used for screenshots.

### 2026-12-18 — claude — DONE
- Agent calls: 3 (implementer×1 default 89k, reviewer×1 default 72k, security-ai-generated-code-auditor×1 default 34k)
- Done: renumbered from SIM-251; plan approved (M-250); implemented in 1 attempt; review PASS, security no findings; PR #548.
- In progress / next: Ming reviews and merges PR #548, then the post-merge checks in plan.md.
- Gotchas: sitter on the top tile of a vertical sofa is drawn behind it (depth by bottom row), follow-up ticket needed; no layout-editor screenshot (sign-in).
