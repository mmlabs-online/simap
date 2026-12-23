# SIM-255: Tết decor items and floors for the room map (LAY-07 Tết decor)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/570 |

## Goal
Admins can decorate rooms for Tết from the layout editor: a mai tree, a đào branch, bánh chưng, red lanterns,
câu đối scrolls and two Tết floors.

## Scope reference
- `docs/spec-v1.md` LAY-07 *Tết decor*, SHL-07 *Decor* and *Art*; §10.
- D229 (OQ-335, OQ-336, OQ-337, OQ-339, OQ-342 defaults); SIM-250 (Christmas decor) is the model; D138 (original
  art); style guide §2, §3, §7, §8.

## Scope
- Code-drawn pixel art in `scripts/sprites/tet.mjs` (`pnpm sprites:tet`, `--export` to
  `assets/art/export/decor.tet.*.png` and `floor.tet.*.png`, review sheet in `.cache/`), packed with
  `pnpm sprites:pack --keep-atlas`; CLAUDE.md Commands lists the script.
- Keys `decor.tet.mai` (2 × 2 footprint drawn 2 × 4 tall, blocking, fixed size, like `decor.xmas.tree`),
  `decor.tet.dao` and `decor.tet.banhchung` (1 × 1, blocking, resizable like `plant.tall`), `decor.tet.lantern` and
  `decor.tet.caudoi` (wall-mounted like `picture.wall`, 1 × 1, not blocking, n/e/s/w art), floors `floor.tet.red`
  and `floor.tet.blossom`.
- A forward-only, expand-only migration seeding the catalog rows per org (and for orgs created later), based on the
  newest `map_items` seed body (as `20261217200100_map_items_xmas.sql`).
- Generalise the `decor.xmas.` prefix filters (`src/lib/layout-ai/brief.ts`, `scripts/schema-check.mjs`) so seasonal
  decor (`decor.tet.*` too) is never offered to the LAY-08 AI generator and is checked by schema:check.
- Style guide §3 "seasonal: Tết" palette row and §7 inventory; spec LAY-07 amended if the plan changes anything.

- **Added by Ming, 2026-12-18 ("Merge both lists"):** the scope above stays, and these join it, drawn as in the draft
  sheet `work/tickets/SIM-255/draft-art/preview.png` (script `draft-art/tet.mjs`, test `draft-art/tet.test.ts`; move
  them to `scripts/sprites/` in this ticket):
  - `decor.tet.dao` uses the draft's big potted peach tree (64 x 128, 2 x 4 tall like `decor.tet.mai`) instead of a
    1 x 1 branch; the draft `decor.tet.mai` replaces any earlier mai sketch.
  - `decor.tet.quat` kumquat tree, `decor.tet.goat` 2027 Year of the Goat mascot (original design), `decor.tet.mam`
    five-fruit tray table with a bánh chưng, `decor.tet.phao` decorative firecracker string: 1 x 1, blocking, 32 x 48
    like `decor.xmas.snowman`.
  - `decor.tet.banhchung`, `decor.tet.lantern`, `decor.tet.caudoi` and the two floors are still to be drawn, in the
    same style as the draft.
  - Spec LAY-07 / SHL-07 and the OQ-335 default ("extras out of scope") are amended by the plan; a new decision row
    records Ming's choice.

## Out of scope
- Showing or hiding decor with the season switch (OQ-337: the items stay until an Admin removes them).
- A "Phúc" hanging, animation, sit spots, readable Hán or Nôm characters.

## Acceptance criteria
- [ ] The atlas holds the new keys with the committed art; existing frames are unchanged (committed-atlas test).
- [ ] Every org has the new catalog rows after the migration and a new org gets them too; the migration is
      forward-only and expand-only (R2).
- [ ] The layout editor palette lists the items and floors with previews; an Admin can place, move and save them,
      wall items on all four walls; the room map draws them with the right anchor and depth (mai like the Christmas
      tree).
- [ ] Blocking items block walking on their footprint; wall items and floors do not.
- [ ] The AI generator never places `decor.tet.*` (nor `decor.xmas.*`); catalog reads and writes stay org-scoped (R6)
      and audited.
- [ ] Ming approves the art review sheet (committed under `work/tickets/SIM-255/screenshots/`) before merge
      (OQ-339).

## Technical notes
- Files (from SIM-250 #544): `db/migrations/<ts>_map_items_tet.sql`, `src/lib/sprites/keys.json`,
  `src/lib/sprites/item-spec.ts`, `src/lib/map-items/art.ts`, `scripts/sprites/tet.mjs` (+ test),
  `scripts/sprites/committed-atlas.test.ts` (+ fixture), golden snapshots, `src/lib/layout-ai/brief.ts`,
  `scripts/schema-check.mjs`, `package.json`, `CLAUDE.md`, `docs/art/style-guide.md`.
- High path (migration): plan approval required.
- Risk: four directions of wall art for two items; the tall mai overhang and depth order.

## Test plan
- Unit: item specs and anchors; palette lists the keys; placement / layout goldens; committed atlas unchanged after
  re-pack; `tet.test.ts` pins the art; AI brief excludes seasonal decor.
- DB: `pnpm test:db` map-items test sees the rows per org; `pnpm schema:check`.
- Manual: a dev page with every item placed; screenshots in `work/tickets/SIM-255/screenshots/`.

## Notes / answers from Ming
Ming accepted every SHL-07 default (OQ-328 to OQ-342) on 2026-12-18: "Chốt mặc định" (D229).

- 2026-12-18 — Ming picked mai, đào, quất, the Goat 2027, mâm ngũ quả + bánh chưng and firecrackers (draft drawn,
  `draft-art/`), then "Merge both lists": keep this ticket's items and floors and add the drafted ones.

Plan approved (2026-12-23, batch 2026-12-23-1, Ming: "Duyệt hết, cho merge"). Split into slices 1 and 2 (SIM-255.1), đào as a fixed 2 × 2 tree, AI generator skips Tết decor and floors: accepted.

- 2026-12-23: bánh chưng, lanterns, câu đối and the two floors move to SIM-255.1. This ticket ships mai, đào, kumquat, goat,
  five-fruit tray and firecrackers; its plan.md holds the narrowed acceptance criteria.

## Handoff

### 2026-12-23 — claude — DONE
- Agent calls: 6 (consults ×2 210k, planner×1 195k, implementer×1 157k, reviewer×1, security×1 79k); totals as reported by the agents
- Done: six items, migration, dev page; review PASS on attempt 1, no security blockers; PR opened
- In progress / next: Ming approves the art and merges (High); then the batch continues with SIM-260
- Gotchas: SIM-260 must copy this ticket's 95-row seed body; atlas is now 740 frames; people seated behind tall items are painted over them (older bug)
