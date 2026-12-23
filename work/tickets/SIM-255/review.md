Verdict: PASS

## Attempt 1 — 2026-12-23
Reviewed: `bc16b6e7` against `origin/main`, plan slice 1.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, 2753 files, all correctly formatted
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, 2611 files, no violations
- `pnpm test` — exit 0, 11171 passed | 7 skipped (11178)
- `pnpm build` — exit 0
- `pnpm test:db` — exit 0, 1657 passed (1657)
- `pnpm schema:check` — exit 0, `schema check ok`, includes "11 SIM-255 tet decor keys on pre-existing orgs"
- `pnpm migrate:smoke` — exit 0, `migrate smoke ok`

All results agree with impl-log.md.

### Acceptance criteria (plan.md, slice 1)
- [x] 1 Atlas — both new `committed-atlas.test.ts` tests pass. Checked separately: the 734 fixture digests equal the atlas on `origin/main` (0 mismatches), and no old frame's metadata changed apart from x/y.
- [x] 2 Catalog rows — `sql-sync.test.ts`, both SIM-255 tests in `map-items.db.test.ts`, and schema:check pass. SQL read and diffed against the SIM-250 file: the seed body differs only by the six rows; no DDL on tables, no update or delete. SIM-250 is the newest earlier seed body, and `20261223100000` sorts after every migration on `origin/main`.
- [x] 3 Palette, place, move, save, draw — SIM-255 cases in `palette.test.ts`, `layout.test.ts`, `layout.db.test.ts` and `placement.test.ts` pass; snapshots only add lines (210 / 276 / 216, 0 removed); `screenshots/dev-tet-decor.png` viewed. Mai and đào have the same anchor and depth line as the Christmas tree (see *Open point*).
- [x] 4 Blocking — `item-spec.test.ts` (blocks true) and `layout.test.ts` (overlap on all four tree tiles and on each 1 x 1 item) pass.
- [x] 5 AI exclusion, org scope, audit — `brief.test.ts` and the SIM-255 case in `map-items-edit.db.test.ts` pass; the backfill clash lookup has `m.org_id = c.org_id`.
- [x] 6 Review sheet — `screenshots/tet-sheet.png` has the same pixels as `previewSheet()` in `tet.mjs`, and the six exports have the same pixels as their drawings. The PR body must still show the sheet.
- [x] 7 Docs — spec LAY-07, SHL-07, §10, OQ-335 and OQ-336, style guide §3, §7 and §8, and D238 match what ships. The §3 row lists every fill colour `tet.mjs` uses.

### Open point from impl-log: seated characters over the tree crowns
**It is wrong for the back-desk characters, but it is an existing engine limit and not a defect of this ticket.**

- **Those characters are behind the trees, not in front.** Their chair row is 2 (depth line y = 96); the trees stand on rows 3 and 4 (depth line y = 160). Spec PRE-09 *Drawing* (`docs/spec-v1.md:2277`) says characters, sitting ones included, are depth-sorted by tile row, so the crown should cover them. The front-desk characters are drawn correctly.
- **Static canvas:** `buildDrawList` sorts ops by layer first (`furniture` before `avatar`). A seated character is an `avatar` op, so it is painted after all furniture whatever its row. Only a south-facing seat with a desk is ranked with the furniture.
- **Live room map: same result, by reading and by running its painters.** With idle animation on, a seated character goes on the overlay canvas above the static one, and its mask holds only its own desk (`placement.ts`, `idle.push`; `idle.ts`, `idlePainters`). With idle off, the static order above applies. I did not view the live map in a browser.
- **Walking or standing characters (own and others') are right:** `characterPainter` masks them with every occluder whose line is below their feet, trees included.
- **The Christmas tree behaves the same.** I ran `buildDrawList` and `layerPainters` with a desk at (1,1) and the item at (1,3), for `decor.xmas.tree`, `decor.tet.mai`, `decor.tet.dao` and `plant.tall`: in all four the seated character is drawn after the item (idle off) or with an empty mask (idle on), while a walker on that row is masked by it. The demo page has no desk behind its Christmas tree, so the screenshot does not show this.
- This branch changes no file with paint-order logic (`placement.ts`, `depth.ts`, `idle.ts`, `src/ui/roomlayout/**`). The tall trees make the limit easier to see.

### Issues
None.

### Scope
Every changed file is in the plan's file list, apart from the ticket's own work files. The only High path is the migration, which the plan names. The plan expected 638 frames and D237; 734 frames and D238 follow from GAME-055 landing first, as impl-log explains.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
For the orchestrator to fill in from `security-review.md`.

### Ming verification after merge (from plan.md, for the PR body)
- **Before merge:** approve the art review sheet (OQ-339).
- **Before the production migration:** run the name-clash query in the migration header; it must return no row.
- After deploy: in a real org, open the layout editor, check the "decor" group and place mai and đào near a wall.

### Nits (do not block)
- `docs/art/style-guide.md` §8: "(see Pets, GAME-038) the `decor.xmas.*` exports" lost its "and"; a comma is needed.
- `docs/spec-v1.md` LAY-07: the `decor.tet.banhchung`, lantern, câu đối and floor text does not say it ships in SIM-255.1.

### Follow-ups (out of scope)
- New bug: a seated character behind a tall item is painted over it, on the static canvas and on the idle overlay, against PRE-09 *Drawing*. Seated characters need the occluder masking walkers already have. Until then, a tall tree directly in front of an occupied desk looks wrong.
