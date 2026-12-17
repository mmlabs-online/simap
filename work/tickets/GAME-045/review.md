## Attempt 1 — 2026-12-17
Verdict: PASS

Reviewed commit 6edd3e97 (HEAD 52883fb9 only flips the ticket state), branch `claude/keen-ride-a9979z`, diff
`origin/main...HEAD`.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format" (2619 files).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "2496 files, no violations".
- `pnpm test` — exit 0, 10387 passed, 7 skipped (matches impl-log).
- `pnpm build` — exit 0.
- `pnpm migrate:smoke` — exit 0, "migrate smoke ok".
- `pnpm schema:check` — exit 0, "schema check ok"; 46 (now 7 pets) and all five 46b checks pass.
- `pnpm test:db` (full) — exit 0, 89 files, 1450 tests passed (matches impl-log).

### Acceptance criteria
- [x] Runs only after GAME-044 is merged — GAME-044 merged (Ming, this session); `scripts/sprites/pets.test.ts:70-71`
  now asserts lib `PET_IDS` equals the script `PET_IDS` (7), and the `PET_KEYS` registry test covers all 7; `pnpm test` green.
- [x] Every existing and new org has exactly one each of Butterfly, Snake, Snowman, 500, visible, not recolourable —
  `schema:check` 46 (`scripts/schema-check.mjs:6814-6863`, `wantPets` 7 entries, `p.length === 7`) and 46b
  (`:6947-6985`); `pets.db.test.ts:86` (new org equals `SEED_PET_ITEMS`), `:97` (previous-image member insert gives 7),
  `:218` (backfill of a marked org: exactly the 3 new rows at sort 4..6, `shape` equals `SEED_PET_ITEMS.slice(4)`, visible).
- [x] Re-running, or an org that already has a key, adds nothing and keeps Admin edits — `pets.db.test.ts:237`
  (migration file run twice, rows deep-equal), `:246` (Admin-edited snake 'Python'/50/sort 9/hidden kept, one snake row,
  butterfly and snowman added), `:218` (renamed hidden shiba and clothing unchanged); schema-check 46b `snakeOrg` /
  `petMoreOrg` snapshots and the no-duplicate `(org_id, builtin_key)` check. The migration has no `update` of
  `wardrobe_items` (`db/migrations/20261217140000_wardrobe_pets_more.sql:28-33` is `insert ... on conflict do nothing`;
  the only `update` is the GAME-037 marker update at :12-13, unchanged).
- [x] Another org's pet rows are never visible or editable (R6) — `pets.db.test.ts:264` (after the backfill B has its own
  7, B's list has none of A's ids, B's PATCH of A's butterfly gives 404 `not_found`, B's reorder with A's ids gives 422
  `invalid_order`, A's edited snake kept) plus the existing R6 test `:289`.
- [x] Forward-only, previous image keeps working (R2) — new file only, the applied `20261216120000_wardrobe_pets.sql`
  is untouched (not in the diff); no DDL, only `create or replace` of `wardrobe_pets_seed` with the same name and
  signature (`:9`) and data inserts. Previous image (main) uses `PET_IDS` only for the seed constants and the dev
  busy-room demo (`git grep` on `origin/main`), never to validate pet rows, so 3 extra `pet` rows list by slot as for
  the starters; a missing frame draws nothing (plan DM-5). `migrate:smoke` and schema-check stage 10 (old-state orgs
  built from files `< 20261217140000`, then the new file applied) pass.

### Focus points
- **Old rows byte for byte**: `diff` of `20261216120000_wardrobe_pets.sql:21-31` against
  `20261217140000_wardrobe_pets_more.sql:10-19,23` differs only in the trailing comma after the corgi row (needed to
  append the 3 rows). Function header, marker update and `on conflict do nothing` are identical.
- **Idempotence**: per-key insert relies on the partial unique index `wardrobe_items_org_builtin_key`
  (`20261204200000_wardrobe_items.sql:40`); the union call re-runs the marker-guarded seed, which is a no-op for marked
  orgs. Proven by `pets.db.test.ts:237` and 46b.
- **Unmarked orgs**: the org union (`:36-46`) is copied exactly from `20261216120000:58-68` and includes
  `character_option_catalogs`, so every org with a null marker gets all 7 via the replaced function (46b `unmarkedOrg`).
- **R6**: every inserted row takes `org_id` from its own `character_option_catalogs` row (`:29-32`) or `p_org`; no
  runtime code path reads across orgs; the cross-org pass is the migrator's one-off backfill, as in GAME-037.
- **Spec**: `docs/spec-v1.md:2643-2644` (VIS-08 Starter set: 7 bundled pets, the last three by D218) and `:4655`
  (OQ-256 adds Butterfly/Snake/Snowman with keys, in order, 500 each, citing D218) match D218 (`work/decisions.md:225`).

### Scope (R4)
All changed files are in the plan's file list except `src/server/wardrobe/wardrobe.db.test.ts:145-166` (11 → 14 items)
and `src/server/character-options/character-options-edit.db.test.ts:301-312` (4 → 7 pets). Both are justified in
impl-log *Out-of-plan files*: test-only hard-coded counts that the new seed necessarily changes. No unplanned High path:
the only High-path files (`db/migrations/20261217140000_wardrobe_pets_more.sql`, `db/migrations/README.md`) are named
in the plan.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: the db test reads the migration with `node:fs` only in `pets.db.test.ts:2,48-51`; lib stays
pure. R2: see AC 5; README entry at `db/migrations/README.md:460-468` with rollback note. R6: see above. R7, R3 not touched.
R5: checks green, new logic covered by db tests and schema-check 46b.

### Blockers from review agents
None.

### Nits (do not block)
- `docs/spec-v1.md:2644` and `:4655` now run past the ~120-column wrap used in the rest of the spec (oxfmt does not
  check the spec). Rewrap when next editing.
- `pets.db.test.ts:264` (R6) checks B's count after the backfill but not that B's rows deep-equal a pre-edit snapshot;
  A only inserts its own snake, so this is not a gap in practice.

### Ming verification after merge
- Before the release: take the pre-release DB backup.
- After the release: Configurations → Characters → Items → Pets shows Butterfly, Snake and Snowman after Corgi at 500
  cookies; the shop shows the same; rename or hide one, then reload.

### Follow-ups (out of scope)
- DM-6: if a later ticket adds more bundled pets, consider a generic `wardrobe_pets_seed_missing` helper instead of
  copying the per-key backfill again.
