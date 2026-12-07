# SIM-135: More built-in floors for rooms: pastel colours and Christmas / New Year 2027 themes

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, ui |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-06 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/306 |

## Goal
Give Admins more floors to choose from for a room, beyond today's four (`floor.wood`, `floor.carpet`,
`floor.carpet.alt`, `floor.lavender`): plain pastel colours so rooms and zones can be told apart at a glance, and
seasonal Christmas / New Year 2027 floors.

## Scope reference
- Spec LAY-04 (catalog seeded with "every `floor.*` key"), LAY-07 (floors are 1 × 1 fixed-size map items, custom art
  rules), the pixel-art map section ("pastel floors per zone", D46).
- D73: new **built-in** map library items may be added as new registry keys with per-org catalog rows seeded by a
  forward-only migration, for existing and new orgs (first use SIM-042).
- SIM-075: the layout editor's floor picker lists the catalog's non-hidden floors (`floorOptions`).
- Style guide `docs/art/style-guide.md` §3 (palette) and the Floors row ("draw (simple)").
- Ming 2026-12-06: "tôi muốn có thêm nhìu loại màu nền" → clarified: floor of the room ("Sàn phòng (floor)");
  "tôi muốn thêm vài nền với chủ đề Christmas và New Year 2027" (with three watercolour references: holly/berries/bows
  on cream, frosty blue pine/snowflakes with "2027", a gingerbread man in a Santa hat); "làm tất cả" = all 18 drafts.

## Scope
- 18 new `floor.*` registry keys in `src/lib/sprites/keys.json`, each a drawn 32 × 32 tile packed into the committed
  atlas. The approved drafts and the exact pixel recipes (colours, motif maps, positions) are in `preview/`
  (`preview.js`, `xmas.js`, `ref.js` and their PNGs); port them to the sprite pack step (`scripts/sprites/`), keeping
  the look. Keys (names are a proposal; the plan may adjust them):
  - Pastel (`preview.js`, lavender tile pattern recoloured, 3 tones): `floor.mint`, `floor.sky`, `floor.sand`,
    `floor.peach`, `floor.grey`.
  - Seasonal set 1 (`xmas.js`): `floor.xmas.plaid`, `floor.xmas.snow`, `floor.xmas.candycane`, `floor.xmas.pine`,
    `floor.newyear.night`, `floor.newyear.confetti`, `floor.newyear.gold2027`.
  - Seasonal set 2, from Ming's references (`ref.js`): `floor.xmas.holly`, `floor.xmas.holly.sparse`,
    `floor.winter.frost`, `floor.newyear.frost2027`, `floor.xmas.gingerbread`, `floor.xmas.gingerbread.house`.
- Readable default catalog names (English, D36), e.g. "Mint", "Christmas plaid", "Frost 2027", instead of the
  key-derived name, if the seed allows it; otherwise the key-derived name like today's floors.
- Style guide §3 gains the new floor colours (a "Floors (seasonal)" row for the festive reds, golds, navy and browns)
  and `SECTION3` in `scripts/sprites/recolour.mjs` stays in parity; the Floors row lists the new keys.
- Forward-only, expand-only migration seeding catalog rows (group `floor`, 1 × 1, not hidden, no custom art) for
  **existing** orgs and in the new-org seed function (R2), like SIM-042.
- The new floors appear in the Map items page and in the layout editor's floor picker with no picker code change
  beyond what the catalog gives. Admins hide seasonal floors after the holidays with the existing Hide toggle.

## Out of scope
- Admin-defined floor colours (a colour picker that creates new floor kinds): Admin-created item kinds stay a later
  phase (D66, D73). Admins can already replace a floor's art with a custom 32 × 32 PNG (LAY-07).
- App/theme background colours, the empty area around the room map.
- Using Ming's reference images as art: they are inspiration only (watercolour, licence unknown); every tile is
  redrawn as pixel art.
- Several tile variants per floor to break the 32 px grid repeat (a renderer change): follow-up ticket if wanted.
- Time-limited floors (auto show/hide by date).

## Acceptance criteria
- [ ] All 18 new floor keys are in the registry and the committed atlas, each 32 × 32 and matching its draft in
      `preview/`; they use only the style guide's (extended) palette and the recolour palette parity test passes.
- [ ] After the migration, every existing org and every newly created org has one catalog row per new floor key
      (kind `floor`, size 1 × 1, not hidden, no custom art); applying the migration twice adds no duplicate rows.
- [ ] The layout editor's floor picker (SIM-075) and the Map items page show the new floors with their swatches;
      choosing one and saving draws the room with that floor.
- [ ] Existing rooms and their floors draw exactly as before (no change to saved layouts).
- [ ] The previous image keeps working against the migrated schema (expand only).

## Technical notes
- Files: `src/lib/sprites/keys.json`, `scripts/sprites/placeholders.mjs` / pack step, `public/sprites/office.png/json`,
  `scripts/sprites/recolour.mjs`, `docs/art/style-guide.md`, `assets/art/sprite-map.json`, new
  `db/migrations/<ts>_map_items_more_floors.sql` (High path), tests next to `library.test.ts`, `floor-options.test.ts`,
  `sql-sync.test.ts`, `registry.test.ts`.
- Risks: 18 keys is many for the floor picker (SIM-075) — check it still fits / scrolls. Busy or dark tiles
  (`floor.xmas.plaid`, `floor.xmas.candycane`, `floor.newyear.night`, `floor.xmas.gingerbread.house`) lower the
  contrast of dark chairs and the "mine" tint; check each. The atlas grows by 18 tiles (pack layout, fixtures in
  `scripts/sprites/fixtures/`).

## Test plan
- Unit: registry/library include the new keys as `floor` items; `floorOptions` lists them; sql-sync test keeps the
  seed function and the migration in step.
- DB (`pnpm test:db`): migration seeds existing orgs once; the new-org seed includes the new rows.
- Manual: layout editor → pick each new floor → save → map shows it; check readability of furniture on each.

## Notes / answers from Ming
Waiting for Ming: plan approval (High tier)
- Plan approved (2026-12-06), Ming: "duyệt plan SIM-135, chạy tiếp" — assumptions A1–A5 accepted as written.
- 2026-12-06: Ming reviewed three preview rounds (`preview/floor-preview.png`, `floor-xmas-preview.png`,
  `floor-ref-preview.png`) and answered "làm tất cả": all 18 floors.

## Handoff

### 2026-12-06 — claude — BLOCKED
- Agent calls: 3 (database-optimizer×1 ~33k, frontend-developer×1 ~79k, planner×1); per-call in/out split not reported.
- Done: ticket refined with Ming over three preview rounds (`preview/`); consult (db, ui); plan.md READY.
- In progress / next: Ming approves plan.md (M-145) and confirms assumptions A1–A5 (names key-derived per spec LAY-04,
  18 keys frozen, FloorPicker scroll container, confetti teal → #4fb3ac, tiles code-drawn); then `/run SIM-135` implements.
- Gotchas: this cloud session must push only to `claude/wizardly-edison-22ezdu`, so the board row lives on that branch,
  not on `main`; keys are permanent once released (layout_fixtures on delete restrict).

### 2026-12-06 — claude — DONE
- Agent calls: 3 this run (implementer×1 ~101k, reviewer×1 ~80k, security-ai-generated-code-auditor×1 ~40k; default models; in/out split not reported). Total ticket: 6 calls.
- Done: implemented per plan (attempt 1), review PASS, security review no findings; merged origin/main (#302–#304; resolved board / ming-todo conflicts, renumbered SIM-135 items to M-144/M-145); checks re-run green; PR #306 opened.
- In progress / next: Ming reviews and merges PR #306; after merge, check readability of the busy/dark floors and a manual floor pick + save.
- Gotchas: Docker unavailable — test:db / schema:check ran on a throwaway local Postgres; spec §10 (D146) lists seasonal map tiles as later items, flagged in the PR.

