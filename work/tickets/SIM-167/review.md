# Review — SIM-167

## Attempt 1 — 2026-12-09
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format" (1945 files).
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1839 files, no violations".
- `pnpm test` — exit 0; "Tests 7546 passed | 7 skipped (7553)", 733 files (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm test:db` — run by the reviewer against a throwaway local Postgres 16 (binaries in the sandbox, compose uses 17;
  stopped and deleted afterwards): exit 0, "Test Files 52 passed (52), Tests 806 passed (806)", 0 skipped, so both
  SIM-167 DB tests ran.
- `pnpm schema:check` (same throwaway Postgres) — exit 0, "schema check ok", 328 pass lines, including "11 orgs seeded
  before SIM-042 get 84 map items", "11 org created after the migration gets 84 map items on first member" and
  "11 SIM-167 decor keys on pre-existing orgs (...)".
- Extra: recomputed `frameDigest` for every frame of `origin/main:public/sprites/office.{png,json}` and compared with
  `scripts/sprites/fixtures/atlas-before-sim-167.json`: 406 frames, 406 fixture keys, 0 mismatches. So the
  "pre-SIM-167 frame is unchanged" guard was built from the real base atlas, not the repacked one.

### Acceptance criteria
- [x] Five new keys in the registry and in `LIBRARY_ITEMS` with the right footprints, blocking and directions;
  the validator accepts them — evidence: `src/lib/sprites/keys.json` (`rug` layer floor, tiles [2,1], blocks false;
  `picture.wall.{e,n,s,w}` tiles null, blocks false), `item-spec.ts` FIXTURE_GROUPS + counter/picture/rug;
  `library.test.ts › SIM-167 decor keys …`, `item-spec.test.ts › SIM-167 specs …`, `layout.test.ts › SIM-167 decor
  items › all five keys save at rotation 0; picture.wall also at 90/180/270`, `registry.test.ts` (§7) — all green.
- [x] `pnpm sprites:pack` gives a frame for every new key (four for the picture), no existing frame changes —
  evidence: `committed-atlas.test.ts › every pre-SIM-167 frame is unchanged` (406 + 8) green; fixture independently
  verified against `origin/main` (above); `placeholders.test.ts › SIM-167 drawers` green; impl-log pack output 414 frames.
- [x] Every existing and new org has exactly one catalog row per new key, shown in Add items; second run is a no-op —
  evidence: seed body diffs from `20261208170000_music.sql` by exactly the five inserted rows; `sql-sync.test.ts › the
  SIM-167 backfill rows equal …` green; `map-items.db.test.ts › SIM-167: a new org gets …` and `› SIM-167 backfill
  adds the five rows once … second run adds none; a name clash gets (built-in)` green (reviewer `test:db` run);
  `schema:check` SIM-167 section green; `palette.test.ts › SIM-167 decor in the palette` green.
- [x] The rug never blocks walking and draws under furniture and avatars — evidence: `walk-path.test.ts › a rug never
  blocks the walk grid`; `placement.test.ts › the rug draws on the floor layer … adds no occluder`;
  `layout.test.ts › the rug overlaps table.coffee, sofa and a plant without layout_overlap`.
- [x] The wall picture places on a wall like `clock.wall` and draws in all four directions — evidence:
  `layout.test.ts › picture.wall on wall.face cells gives no overlap`; `placement.test.ts › picture.wall draws
  picture.wall.<s,w,n,e> at rotation 0/90/180/270`; `item-spec.test.ts` rotations `[0,90,180,270]`; atlas has the four frames.
- [x] Style guide §7 lists the new keys; all checks pass — evidence: `docs/art/style-guide.md:168-170`; checks above.

Ming verification after merge (not verified here, carry into the PR):
- Run the pre-deploy clash query from `db/migrations/README.md` (SIM-167 entry) against production before deploying.
- Look at the new placeholders in a real room, especially the e/w picture views; the `pnpm sprites:contact` sheet
  (`.cache/sprites/contact.png`) goes on the PR.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: no new cross-layer imports; check:layers clean.
- R2: new forward-only migration, expand-only (function body replaced with the same signature + `on conflict do
  nothing` inserts), no applied migration edited; README entry with rollback note. High path named in the plan and
  approved by Ming (ticket notes, 2026-12-09).
- R6: backfill writes one row per org from that org's own `map_item_catalogs` row; no cross-org read.
- R4: every changed file is in the plan's file list (generated fixture/atlas/snapshots included); snapshot diffs are
  additive only (175 + 338 + 180 insertions, 0 deletions).
- R5: new logic (drawers, `spriteAllowedFor` group rule, migration) has tests.

### Blockers from review agents
None.

### Nits (do not block)
- The plan's rug overlap test named "a seat's chair spot"; the test covers table.coffee, sofa and two plants only
  (disclosed in impl-log). By `layout.ts:277` non-blocking items never enter `taken`, so a chair spot cannot clash,
  but a one-line case would lock that in.
- `spriteAllowedFor` now lets a non-floor fixture pick the floor-layer `rug` frame as art, and the rug pick any fixture
  frame. The draw layer still comes from the item's own library key, so a rug with plant art draws a plant on the
  floor layer. Harmless, just worth knowing.
- The impl-log says the snapshot `-u` run covered the whole suite; only the three planned `.snap` files changed.

### Follow-ups (out of scope)
- Rugs under desks (D61 amendment, A1); rotatable rug (A3); editor selection preferring non-floor items over a rug (A4).
- `pnpm schema:check` is not in CI (`.github/workflows/ci.yml` runs only `test:db`); migration tickets rely on a local run.
