# Review — SIM-250

## Attempt 1 — 2026-12-17
Verdict: REWORK

Reviewed commit 65cd0c2e on `claude/practical-archimedes-h49oet` (session-mandated branch). The solo art
(`scripts/sprites/xmas.mjs`, `xmas.test.ts`, `work/solo-screenshots/2026-12-17-xmas/`) and the board/ticket
bookkeeping commits on this branch are the given input and are not judged here.

### Checks (run by reviewer)
- `pnpm format:check`: All matched files use the correct format (2695 files).
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 2567 files, no violations".
- `pnpm test`: Test Files 1012 passed | 1 skipped; Tests 10834 passed | 7 skipped. Matches impl-log.
- `pnpm build`: exit 0.
- `pnpm test:db` / `pnpm schema:check`: not re-run. There is no running Postgres here (the local 16 cluster is down
  and no `DATABASE_URL` is set up for the reviewer). I rely on impl-log (95 files / 1598 tests passed; schema check
  703 pass, 0 FAIL) and on CI. Issue 1 changes the migration file name, so CI must be green on the rebased branch
  before PASS.
- Merge check against the latest `origin/main` (d4c26c8e), using `git merge-tree`: **conflicts** in
  `db/migrations/README.md`, `public/sprites/office.json` and `public/sprites/office.png`. The migration version also
  clashes with a migration on main (Issue 1).

### Acceptance criteria
- [x] Atlas holds the four keys with the committed art; tree 64 × 128 on 2 × 2, figures 32 × 48 on 1 × 1; existing frames
  unchanged. Evidence: `committed-atlas.test.ts` › "every pre-SIM-250 frame is unchanged" and › "the four decor.xmas
  frames are export frames …", which compares pixels with `XMAS_KEYS[key]()`. Both are green. This holds only against
  the pre-BUG-043 atlas; after the rebase the fixture must be regenerated (Issue 2).
- [ ] Every org has the four rows; new orgs get them; forward-only, expand-only. The SQL is correct. The seed body
  equals the SIM-224 body plus exactly four rows (checked by diffing it with `20261217100000_lottery_kiosk_wide.sql`).
  The backfill is scoped by `c.org_id`, has no DDL and uses the `-- 2.` marker. Tests exist: `sql-sync.test.ts` and
  `map-items.db.test.ts` (new org, backfill once, (built-in) clash). FAILED because of the version clash, see Issue 1.
- [x] Palette lists the four items; Admin can place and save them; the tree anchors on its footprint bottom. Evidence:
  `palette.test.ts` › "SIM-250 xmas decor in the palette"; `layout.test.ts` › "SIM-250 xmas decor" (rotation 0, bounds);
  `layout.db.test.ts` › "SIM-250: a figure on a tree tile is refused …; … saves and reads back"; `placement.test.ts`
  › "SIM-250 xmas decor drawing" (y = 4*32-64, 64x128, occluder baseY 6*32, shadow 6*32-1). Goldens: additions only
  (140/184/144 added lines, 0 removed). Screenshot `screenshots/room-xmas-decor.png` shows the set placed.
- [x] Items block walking on their footprint tiles. Evidence: `layout.test.ts` › "a blocking item on any of the tree's 4
  tiles or on a figure gives layout_overlap"; `keys.json` `blocks: true`; the existing manifest-blocks test.
- [x] Catalog reads and changes stay org-scoped (R6) and are audited. Evidence: `map-items-edit.db.test.ts` › "SIM-250:
  renaming and hiding decor.xmas.snowman in org A …; resizing decor.xmas.tree is refused" (422 `item_fixed_size`, no
  audit). This is a DB test, so the evidence is impl-log plus CI.
- [x] Spec and style guide amended. `docs/spec-v1.md`: the LAY-07 *Christmas decor* bullet is added, and the SHL-04,
  SHL-06 and §10 lines now point to it while Santa hats, banners and seasonal tiles stay out of scope.
  `docs/art/style-guide.md`: §7 row and §8 headroom sentence.

Ming verification after merge (for the PR body): run the name-clash pre-check query from the migration header on
production before deploy; look at the four items in a real org room (the tree in front of a wall, the figures beside
desks).

### Issues
#### Issue 1 — 🔴 blocker — migration version clashes with main (R2, deploy)
- **Where**: `db/migrations/20261217200000_map_items_xmas.sql`
- **Expected**: a unique 14-digit version, newer than every migration on `origin/main`.
- **Actual**: `origin/main` now has `db/migrations/20261217200000_lottery_interval_contract.sql` (SIM-247.1, #541),
  with the same version. The two file names differ, so git merges them without a conflict. Then `db/migrator.js:48-49`
  throws `duplicate migration version 20261217200000`, and `pnpm migrate`, `test:db`, `schema:check` and the deploy
  all fail.
- **Fix instruction**: rebase on the latest `origin/main`, then rename the file to a free later version, e.g.
  `20261217200100_map_items_xmas.sql`, after checking `git ls-tree --name-only origin/main db/migrations/` for the
  newest version. Change the content only if main redefined `map_items_seed`; it does not today. Update every reference:
  `src/server/map-items/sql-sync.test.ts:37`, `src/server/map-items/map-items.db.test.ts:374`, and the
  `db/migrations/README.md` entry, which must also move after main's SIM-247.1 entry while resolving the conflict.
  Re-run `pnpm test:db`, `pnpm schema:check` and `pnpm migrate:smoke` against a local Postgres, and record the output
  summary in impl-log.

#### Issue 2 — 🔴 blocker — atlas built on a stale base (conflicts with BUG-043 re-pack)
- **Where**: `public/sprites/office.png`, `public/sprites/office.json`,
  `scripts/sprites/fixtures/atlas-before-sim-250.json`, `src/ui/announcements/officeScene.ts:8,27-31`
- **Expected**: the atlas is main's current atlas plus the four `decor.xmas.*` frames, and every frame that is on
  main is unchanged.
- **Actual**: BUG-043 (#542) re-packed the atlas on main. This branch's atlas and the "before" fixture come from the
  older atlas, so they conflict, and a hand merge would drop BUG-043's hair frames or fail the fixture test.
- **Fix instruction**: after the rebase, take `origin/main`'s `office.png/json`. Regenerate
  `atlas-before-sim-250.json` from that atlas with the same one-off `frameDigest` script, and record the frame count
  in impl-log. Update the `568` in `committed-atlas.test.ts` › "every pre-SIM-250 frame is unchanged" if it changed.
  Re-run `pnpm sprites:pack --keep-atlas public/sprites`, then update `OFFICE_ATLAS_VERSION` and the `SCENE_PROPS`
  x/y in `officeScene.ts` from the new `office.json`. Run `pnpm test`; all older "pre-X" atlas tests must stay green.

### Rules (CLAUDE.md)
- R2: the migration itself is forward-only and expand-only (no DDL, no update or delete, rollback documented). The
  version clash is Issue 1.
- R6: the seed uses `p_org`; the backfill reads only `map_item_catalogs c` and checks name clashes with
  `m.org_id = c.org_id`. No violations.
- R1: no layer imports added; `check:layers` clean. R3, R7: not touched.
- R4 (scope): two edits fall outside the plan, and both are justified in impl-log:
  - `src/ui/announcements/officeScene.ts`: values only. These are copies of atlas coordinates that every re-pack must
    update, as GAME-044, GAME-047/049 and BUG-043 did. Accepted.
  - `scripts/schema-check.mjs:6965`: the SIM-224 stage "others unchanged" query now excludes `decor.xmas.%`. That
    stage seeds orgs before the kiosk migration, and the SIM-250 backfill later adds these four rows to them by design.
    The exclusion is narrow and keeps the check's intent. Accepted.
  - The temporary dev-demo edit was reverted. Confirmed: nothing under `src/app/dev/` is in the diff.
- UI PR rule: only one of the four planned screenshots exists (`screenshots/room-xmas-decor.png`, which shows the tree
  and the three figures placed). Screenshots (c) palette and (d) armed placement need sign-in and a database, so they
  are acceptable as missing if the PR body says so. Screenshot (b), the tree on rows 0–1 (top overhang), could have
  been taken the same way as (a). It is a nit, not a blocker. The PR body must link the existing shot with
  `?raw=true` and state why the others are missing.

### Blockers from review agents
<Filled by the orchestrator from security-review.md.>

### Nits (do not block)
- `placement.test.ts`: the plan named a draw-order test ("sorts after a row-5 item and before a row-6 item"); the
  implementation covers depth through occluder `baseY` only. impl-log says so. A direct sort assertion would be nicer.
- Screenshot (b), the tree at y < 2 overhanging above the room, would make the accepted overhang visible to Ming.
- `docs/art/style-guide.md` §8 and `docs/spec-v1.md` SHL-04/SHL-06 have new lines longer than the wrapped width
  around them. This is cosmetic, and `format:check` does not cover Markdown.

### Follow-ups (out of scope)
- `/dev/roommap` throws "useApiFetch needs an ApiFetchProvider" at baseline (impl-log); fix the demo page separately.
- A validator rule, or a decision, for a 2 × 4-tile-tall item placed at y < 2 (it overhangs above the room).

## Attempt 2 — 2026-12-17
Verdict: PASS

Reviewed HEAD 938f9884 on `claude/practical-archimedes-h49oet` (session-mandated branch). It contains merge 8be5677d (the
rework on top of origin/main d4c26c8e: #540, #541, #542) and merge 938f9884 (#543 SIM-248). `origin/main` (38f89aaa)
is an ancestor of HEAD. The SIM-248 merge touches no atlas or migration file.

### Checks (run by reviewer)
- `pnpm format:check`: "All matched files use the correct format" (2698 files), exit 0.
- `pnpm typecheck && pnpm check:layers`: exit 0; "check-layers: 2570 files, no violations".
- `pnpm test`: Test Files 1013 passed | 1 skipped; Tests 10850 passed | 7 skipped. impl-log reports 10843. The 7 extra
  tests come from SIM-248, which was merged after the implementer's run.
- `pnpm build`: exit 0.
- `pnpm test:db` / `pnpm schema:check` / `pnpm migrate:smoke`: not re-run by me. Auto mode blocked my local Postgres
  setup. I rely on impl-log Attempt 2 (local PG 16: migrate applied 20261217200000 then 20261217200100 with no
  duplicate-version error; "schema check ok"; "migrate smoke ok"; test:db 95 files / 1595 tests passed) and on CI.
  **CI test:db must be green on the PR before merge.** The SQL is byte-identical to attempt 1 (`git diff` of
  65cd0c2e:…200000_map_items_xmas.sql against HEAD:…200100_map_items_xmas.sql is empty), so only the version changed.

### Attempt 1 blockers
- Issue 1 (migration version clash): **fixed**. `db/migrations/20261217200100_map_items_xmas.sql` comes after main's
  newest version, `20261217200000_lottery_interval_contract.sql`. No version in `db/migrations` is duplicated (I
  checked with `uniq -d` over the version prefixes). References are updated in `src/server/map-items/sql-sync.test.ts:37`,
  `src/server/map-items/map-items.db.test.ts:374` and `db/migrations/README.md:507`. The README entry follows the
  SIM-247.1 entry. No code still names the old SIM-250 version.
- Issue 2 (stale atlas): **fixed**. I verified this with a one-off script. It loaded `frameDigest` from `pack.mjs` and
  compared it with `scripts/sprites/fixtures/atlas-before-sim-250.json`:
  - origin/main atlas (version 47ac0335c947): 568 frames, fixture 568, 0 missing, 0 mismatched.
  - HEAD atlas (version 65fb9dbca8d7): 572 frames, 0 missing, 0 mismatched; the only extras are the four
    `decor.xmas.*` keys.
  So BUG-043's re-cut hair frames are kept, and every frame on main is pixel-identical. In
  `src/ui/announcements/officeScene.ts`, `OFFICE_ATLAS_VERSION` equals the new `meta.version`, and the `SCENE_PROPS`
  x/y change only with values. `officeScene.test.ts` and all the "pre-X" atlas tests are green in `pnpm test`.

### Acceptance criteria
Unchanged from attempt 1 apart from the migration version. All criteria are met. The DB-level evidence (new org, backfill,
R6 + audit, fixed size, layout save) comes from impl-log + CI as stated above. Ming verification after merge (for the
PR body): run the name-clash pre-check query from the migration header on production before deploy. Then look at the
four items in a real org room.

### Regressions
- None found. The merges brought in main's files unchanged. The ticket diff against origin/main is the attempt 1 file
  set; the only additions are the renamed migration and the regenerated fixture/atlas.

### Rules (CLAUDE.md)
- R2: forward-only, expand-only, unique newer version; the applied-migration rule holds (the file was never on main).
- R6, R1, R3, R7: as in attempt 1, no violations.
- R4: the out-of-plan items are the same as in attempt 1 (`officeScene.ts` values and the `schema-check.mjs` exclusion),
  and both are still justified.
- UI PR rule: the PR body links `screenshots/room-xmas-decor.png` with `?raw=true` and says why screenshots (c) and (d)
  are missing (they need sign-in and a database).

### Blockers from review agents
- security-review.md (attempt 1): no blockers; the SQL is unchanged.

### Nits (do not block)
- Same as attempt 1: there is no direct draw-order sort assertion, screenshot (b) is missing, and some Markdown lines in
  the docs are too long.

### Follow-ups (out of scope)
- Same as attempt 1 (`/dev/roommap` provider crash; a validator rule or decision for tall items at y < 2).
