## Attempt 1 — 2026-12-06
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0.
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 1544 files, no violations".
- `pnpm test` — Test Files 608 passed | 1 skipped (609); Tests 6104 passed | 7 skipped (6111). Same as impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` (throwaway local Postgres 16 cluster, Docker unavailable) — Test Files 44 passed (44); Tests 680 passed (680). Same as impl-log.
- `pnpm schema:check` (same cluster) — "schema check ok", including "11 orgs seeded before SIM-042 get 77 map items", "11 org created after the migration gets 77 map items on first member", "11 SIM-135 rows are present on pre-existing orgs (group floor, 1x1, not hidden)".

### Acceptance criteria
- [x] All 18 new floor keys are in the registry and the committed atlas, each 32 × 32, matching the drafts, using only the extended palette; recolour parity passes — evidence: `keys.json` diff is 18 pure additions (no removed lines); `scripts/sprites/floors.test.ts` (32 × 32 opaque, FURNITURE_PALETTE only, spot pixels, deterministic) passes; `committed-atlas.test.ts` "every pre-SIM-135 frame is unchanged" checks 387 + 18 frames, new frames are only `floor.*`; `recolour.test.ts` parity passes; `registry.test.ts` SECTION_7 has the 18 keys. I compared `scripts/sprites/floors.mjs` line by line with `preview/xmas.js` and `preview/ref.js`: same rects, motif maps, offsets, `% 32` wrap and house-border order. The only change is the confetti teal `#14b8a6` → `#4fb3ac` (A4, approved). Pastel `[base, line]` values match `preview.js` NEW tones 0 and 2. The review sheet `.cache/sim-135-floors.png` shows all 22 floors as drafted.
- [x] Every existing org and every new org has one catalog row per new key (floor, 1 × 1, not hidden, no art); a second run adds no duplicates — evidence: `db/migrations/20261206120000_map_items_more_floors.sql` (77-row seed + 18-row backfill with `on conflict (org_id, builtin_key) do nothing` and the "(built-in)" clash guard); `sql-sync.test.ts` (latest seed == LIBRARY_ITEMS; SIM-135 backfill == the 18 library rows); `map-items.db.test.ts` "a new org gets the SIM-135 floors …" and "the SIM-135 backfill adds the 18 floors once … second run adds none … (built-in)" pass in my `test:db` run; schema:check passes.
- [x] Floor picker and Map items page show the new floors with swatches; choosing one and saving draws it — evidence: `floor-options.test.ts` "lists all 22 non-hidden catalog floors in catalog order"; `FloorPicker.test.tsx` "many floors render inside one scroll list …"; the picker and save path take the catalog and registry as they are, so the new keys go through unchanged. Nobody has picked a floor in a running app yet (impl-log Follow-ups), so it is in Ming's after-merge checks below.
- [x] Existing rooms and floors draw exactly as before — evidence: `committed-atlas.test.ts` "every pre-SIM-135 frame is unchanged" (frame digest, size, anchor, source for all 387 earlier frames) plus the existing keep-atlas tests; the migration has no update or delete; `floors.test.ts` "the 4 existing floors still come from FLOORS unchanged".
- [x] The previous image keeps working on the migrated schema — evidence: the migration's only DDL is `create or replace function map_items_seed(p_org uuid)` with the same signature; everything else is inserts. The old image ignores rows whose key is not in its library (existing test "a row with a builtin_key not in the library is not listed").

Ming verification after merge (not verified by the reviewer, for the PR):
- Readability on the real map of the dark chair, the teal chair and the "mine" tint on `floor.xmas.plaid`, `floor.xmas.candycane`, `floor.newyear.night` and `floor.xmas.gingerbread.house`, including the evening/night tint. The implementer saw weaker contrast on `newyear.night` and `gingerbread.house` and did not check the evening/night tint.
- Taste check that each tile matches its approved draft.
- Manual run: layout editor → pick e.g. `floor mint` / `floor xmas plaid` → Save → the room shows the tile; the floor picker scroll list (22 rows) feels right.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `FloorPicker` stays ui → lib, check:layers is clean. R2: the new migration is forward-only and expand-only, and no applied migration was edited. R6: the rows are per `org_id` and no query path changed. R4: every changed file is in the plan's file list. The extra files (`work/backlog.md`, `work/ming-todo.md`, `work/tickets/SIM-135/**`) are workflow files. High path: only the planned migration, and the plan was approved (M-144). R5: the new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `work/tickets/SIM-135/impl-log.md:3` says "Not committed (working tree only)", but the work is committed in cf7a177.
- `src/ui/roomlayout/FloorPicker.test.tsx` new case: `const start = h.indexOf("max-h-64 flex-col") >= 0 ? h.indexOf("max-h-64") : -1;` is roundabout; `h.indexOf("max-h-64")` alone would do.
- `scripts/sprites/committed-atlas.test.ts`: `SIM_135_FLOORS = Object.keys(SEASONAL_FLOORS).length + 5` hardcodes the pastel count. A future seasonal tile would quietly change the expected total.

### Follow-ups (out of scope)
- `assets/art/palette/simap-style2.png` swatch is not regenerated (no generator, A8).
- Possible flaky DB test: on my first `pnpm test:db` run (a cluster that later crashed on a scratchpad permission problem), `src/server/members/manage.db.test.ts` › "getMember as user: B null/[]; A full; filters and paging pick the same ids as manager" failed once (user list had 1 id, manager list 2). It passed on the clean re-run, and SIM-135 does not touch members code. Worth watching in CI.
