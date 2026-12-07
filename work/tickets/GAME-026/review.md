## Attempt 1 — 2026-12-07
Verdict: PASS

Reviewed: commit 5b528309 (`git show 5b528309`), branch `claude/quirky-allen-7ggpiy` (other branch changes under
`work/` are batch bookkeeping). High tier: `db/migrations/20261207120000_map_items_chair_public.sql`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1723 files)
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1619 files, no violations"
- `pnpm test` — exit 0, "Test Files 640 passed | 1 skipped (641)", "Tests 6624 passed | 7 skipped (6631)" (matches impl-log)
- `pnpm build` — exit 0
- Throwaway DB `simap_rev026` (dropped afterwards): `pnpm migrate` — exit 0, "applied 20261207120000_map_items_chair_public";
  `pnpm schema:check` — exit 0, "schema check ok", incl. "pass: 11 orgs seeded before SIM-042 get 78 map items",
  "pass: 11 GAME-026 chair.public on pre-existing orgs (group seating, 1x1, not hidden)"; `pnpm migrate:smoke` —
  "migrate smoke ok"; `pnpm test:db` — exit 0, "Test Files 45 passed (45)", "Tests 696 passed (696)" (matches impl-log).

### Migration (R2, High path)
- Expand-only: diffing against the template `20261206120000_map_items_more_floors.sql` (the newest earlier migration
  that defines `map_items_seed`) shows only header comments, one added seed row and the backfill values list changed.
  No DDL besides `create or replace function map_items_seed(p_org uuid)` with the same signature (l.8). No update or
  delete. No applied migration touched (`git diff --name-only origin/main...HEAD -- db/migrations` = the new file only).
- Seed body: 78 `(p_org, ...)` rows; `chair.public` at l.35 right after `screen.projector` (l.34), group `seating`, 1x1;
  equality with `LIBRARY_ITEMS` order is pinned by `sql-sync.test.ts` "latest map_items_seed equals LIBRARY_ITEMS" (passes).
- Backfill (l.95-108): one values row `('chair.public', 'chair public', 'seating', 1, 1)` (l.106) identical to the seed row;
  rename guard via `device_type_key(m.name) = device_type_key(v.name)` → `' (built-in)'`; `on conflict (org_id, builtin_key)
  do nothing` (l.108). Pinned by `sql-sync.test.ts` "the GAME-026 backfill row equals the chair.public LIBRARY_ITEMS row"
  and `map-items.db.test.ts` "GAME-026 backfill adds chair.public once ...; a second run adds none; a name clash gets
  (built-in)" (passes).
- Previous image: it lists only rows whose `builtin_key` is in its library (existing `map-items.db.test.ts` "a row with a
  builtin_key not in the library is not listed", unchanged and passing); the new seed body only adds a row the old image ignores.

### Acceptance criteria
- [x] A new org and every existing org have a `chair.public` catalog row after migrate; previous image keeps working —
  evidence: `map-items.db.test.ts` "GAME-026: a new org gets chair.public (...)" and the backfill test (pass);
  schema:check "11 GAME-026 chair.public on pre-existing orgs" (pass); migration read as above.
- [x] Editor can place, rotate, remove; saved layout validates; blocks walking except as a sit spot — evidence:
  `place-tool.test.ts` "chair.public is a placeable fixture in all 4 rotations"; `layout.test.ts` "validates as a fixture
  at every rotation and blocks overlap with a blocking fixture"; editor golden adds `chair.public ... ok` place/rotate lines;
  `keys.json:2505-2540` all four dirs `blocks: true`, `tiles [1,1]`; walk blocking comes from `spec.blocks`
  (walk-path.ts:75) and the sit spot only from `sitSpotsOf` (walk-path.ts:76) using `SIT_RULES["chair.public"] = { dir:
  "rotation" }` (sit-spots.ts:16) — no second blocking path; `walk-path.test.ts` "chair.public (GAME-026)" (blocked, not
  free, sit target per rotation, pathTo ends on it and never crosses it); `sit-spots.test.ts` two new cases.
  Fixed size: `library.ts:18,43`, `library.test.ts` chair.public row case, `map-items-edit.db.test.ts` 422 `item_fixed_size` (pass).
  Remove uses the generic fixture path (no key-specific code).
- [x] Never a seat-set chair, never a seat — evidence: `seatSetItemOk` requires library group `chair` (validate/seat-sets.ts:68-72);
  `seat-sets.test.ts` "chair.public is never a seat-set chair" and `seat-sets-state.test.ts` "seatSetOptions(chair)
  excludes chair.public" (pass); seats need `spec.kind` seat/chair (validate/layout.ts:78), `layout.test.ts` "is refused
  as a seat" → `layout_unknown_sprite`; layout golden: every `seat chair.public@...` line is `layout_unknown_sprite`;
  placement golden: every `chair.public` block has `"seats "` empty.
- [x] Map draws it (fallback art) in all 4 rotations — evidence: `art-fallback.ts` applied in `loadAtlas.ts` (the only
  runtime manifest loader, via `useAtlas`); `art-fallback.test.ts` "buildDrawList draws a chair.public fixture at each
  rotation with the chair.office pixels" (no placeholder, `unknown` empty); `loadAtlas.test.ts` new case (pass).
- [x] `pnpm migrate:smoke` and `pnpm schema:check` pass — see Checks.
- Ming verification after merge (not reviewer's): an existing org's Map items page lists "chair public" in group
  "seating"; place one in all 4 rotations and see the office-chair art on /checkin.

### Deviations judged
- Golden snapshots `editor.golden.test.ts.snap` and `placement.golden.test.ts.snap` (plus the planned `layout.golden`):
  `git show 5b528309 -- '*.snap'` has zero removed lines; every added line sits inside a new `chair.public` entry
  (editor: `registry/catalog(LIB) chair.public@...` and rotate-turn lines; placement: `fixture chair.public r<rot> <case>`
  blocks, whose context lines such as `unknown table.meeting` / `prop.mug` are the per-case sprite overrides of the
  existing harness, same as for every other key). Accepted.
- `withArtFallbacks` wrapping in `placement.golden-harness.ts` and `placement.test.ts`: mirrors the runtime manifest
  (loadAtlas); without it chair.public would draw a placeholder in tests only. No other key is affected (function returns
  the input unchanged when no `artOf` key needs filling). Accepted.
- `sprite-manifest.test.ts`: the "optional keys may be absent" case now also covers `artOf` keys, consistent with
  `REQUIRED_FRAME_KEYS` excluding them (registry.ts:13-15). Accepted.
- No `optional: true` on the new keys: correct, `scripts/registry.test.ts` pins optional keys to avatar keys; the new
  test asserts `optional` is undefined for `artOf` keys. Accepted.
- Batch answers 4–6 at defaults are respected: `artOf` alias with `office.png/json` unchanged (not in diff); blocks
  overlap with `cabinet.filing` but not `clock.wall` (layout golden G2 lines); name "chair public", group "seating".

### Scope
All changed code files are in plan.md's list or justified in impl-log "Adaptations"/"Out-of-plan files". The only High
path changed is the planned migration. `public/sprites/office.*` and `assets/art/sprite-map.json` untouched.

### Rules (CLAUDE.md)
No violations found. R1: `art-fallback.ts` (lib) imports only `./registry`, `./types`; `loadAtlas.ts` (ui) imports lib;
check:layers clean. R2: see Migration. R4: in scope. R5: checks green, new logic tested. R6: no query change (backfill
over all orgs by design, as SIM-135). R3/R7: n/a.

### Blockers from review agents
None.

### Nits (do not block)
- `scripts/sprites/pack.mjs:178`: the trailing comment still speaks only of variants; it now also skips `artOf` keys.
- `map-items.db.test.ts` backfill test renames `plant.small` to "Chair Public" to trigger the guard; fine, but a comment
  that this simulates an Admin rename would help readers.

### Follow-ups (out of scope)
- Dedicated `chair.public` art: drop `artOf` and pack real frames (as impl-log notes).
- `chair.public.*` frames become packaged-art choices for other catalog items once `seating` is a known group
  (plan Assumptions); harmless via the fallback, but worth a look when the packaged-art picker is next touched.

## Attempt 2 — 2026-12-07
Verdict: PASS

Reviewed: merge c49bc996 (origin/main incl. SIM-140.3 #334, f9f356cd) and 46cd267e (migration rename). Scope since
attempt 1 (`git diff 5b528309 HEAD -- . ':!work'`): SIM-140.3's own files plus the rename and two path references.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1620 files, no violations"
- `pnpm test` — exit 0, "Test Files 640 passed | 1 skipped (641)", "Tests 6636 passed | 7 skipped (6643)"
- `pnpm build` — exit 0
- Throwaway DB `simap_rev026b` (dropped afterwards): `pnpm migrate` — applied `20261207120000_map_items_custom` then
  `20261207150000_map_items_chair_public`; `pnpm schema:check` — "schema check ok", incl. "pass: 11 orgs seeded before
  SIM-042 get 78 map items", "pass: 11 GAME-026 chair.public on pre-existing orgs (...)", "pass: 29 existing library
  rows: origin library, custom columns null; catalogs custom_seq 0"; `pnpm migrate:smoke` — "migrate smoke ok";
  `pnpm test:db` — exit 0, "Test Files 46 passed (46)", "Tests 708 passed (708)" (matches impl-log attempt 2).

### Verification of the coordinator's points
1. Versions: `ls db/migrations/*.sql` version prefixes have no duplicates (`uniq -d` empty), so `db/migrator.js:47-51`
   ("duplicate migration version") no longer trips. Ours (`20261207150000`) sorts after SIM-140.3's (`20261207120000`)
   and is the newest. `git diff 5b528309:...20261207120000_map_items_chair_public.sql HEAD:...20261207150000_map_items_chair_public.sql`
   is empty: body unchanged (attempt-1 migration review stands). No code reference to the old file name remains
   (only historical mentions in work/ files); `sql-sync.test.ts:24` and `map-items.db.test.ts:194` point at the new name.
2. SIM-140.3 (`20261207120000_map_items_custom.sql`) does not define `map_items_seed` (no `function` in it; `sql-sync`
   "latest map_items_seed" still resolves to ours). Its new columns: `origin text not null default 'library'`, `kind`,
   `blocks`, `directional`, `created_by` nullable. Our 6-column inserts take the defaults: origin 'library', rest null →
   `map_items_origin_check` ok; `map_items_custom_key_check` ok ('chair.public' has no `custom.` prefix, origin library);
   `map_items_custom_cols_check` else-branch (all null) ok; `map_items_custom_floor_check` ok (kind null). Confirmed by
   schema:check check 29 over all seeded library rows and by migrate + test:db passing. Our backfill's rename guard
   (`device_type_key` clash → " (built-in)") also covers Admin-created names, as SIM-140.3's README note asks of future
   library backfills.
3. Auto-merged consistency: `scripts/schema-check.mjs:971-1003` keeps 78/77 counts and the GAME-026 check, plus
   SIM-140.3's section 29 (l.2651+), all passing. `MAP_ITEM_LIMITS.list` = 400 ≥ 78 + `customMax` 200 + 100
   (`library.test.ts` "L2 list limit ..." passes; "L1 no library key starts with custom." passes for chair.public).
   `custom-items.db.test.ts` C11 uses `LIBRARY_ITEMS.length`, no hard-coded 77. `item-spec.test.ts:56-57` and
   `map-items.db.test.ts:286` say 78. Golden snapshots: no change since attempt 1 (`git diff 5b528309 HEAD -- '*.snap'`
   is empty) and all pass. `seating` stays in `FIXTURE_GROUPS` (item-spec.ts:57) after SIM-140.3's item-spec changes.

### Acceptance criteria
Unchanged from attempt 1; re-verified by the green Checks, schema:check, migrate:smoke and test:db above.

### Rules (CLAUDE.md)
No violations found. R2: forward-only; the renamed file was never applied anywhere outside throwaway DBs (not merged).

### Blockers from review agents
None.

### Nits (do not block)
- plan.md and the attempt-1 review still name `20261207120000_map_items_chair_public.sql`; historical, fine.
- Attempt-1 nits still apply (pack.mjs:178 comment; backfill test comment).

### Follow-ups (out of scope)
- As in attempt 1.
