# Security review — GAME-048

## Attempt 1

**Verdict: PASS. No 🔴 blockers and no 🟡 should-fix findings.** Three 🟢 notes, none of which blocks merge.

I could only read and search files in this run, so I did not run any check commands. The `pnpm test:db`, `pnpm schema:check` and `pnpm migrate:smoke` results must come from the implementer's or orchestrator's run.

### Findings

#### R6 org scoping of the backfill — OK
- **Seed function** (`db/migrations/20261217180000_wardrobe_pets_boys.sql:10-29`): every inserted row uses `p_org`, and the marker update is filtered by `org_id = p_org`. It is a plain `plpgsql` function, not `security definer`, so no privileges are raised.
- **Backfill** (`:31-36`): each row takes `org_id` from its own `character_option_catalogs` row (`k.org_id`). The cross join is only with a 2-row constant list, so no row can be given another org's id. Running over all orgs as the migrator matches GAME-037 and GAME-045, and no runtime query reads across orgs.
- **Union for unmarked orgs** (`:39-49`): it calls the org-scoped `wardrobe_items_seed(o.org_id)` once per org and is identical to `20261217140000:36-46`.
- **Tests**: `src/server/wardrobe/pets.db.test.ts:350-373` covers it. A's edited `coat_boy` survives, B gets its own rows, B gets 404 when it PATCHes A's `chibi_boy`, and B's reorder with A's ids gives 422.

#### Idempotence and Admin edits — OK
- `on conflict do nothing` against the partial unique index `wardrobe_items_org_builtin_key (org_id, builtin_key) where builtin_key is not null` (`db/migrations/20261204200000_wardrobe_items.sql:40-41`) never updates an existing row. Admin renames, hides, price changes and reorders therefore stay.
- The function body matches the GAME-045 body exactly, plus the two new rows (compared line by line with `20261217140000_wardrobe_pets_more.sql:9-26`).
- **Tests**: re-running the migrations leaves pet rows deep-equal (`pets.db.test.ts:312-319`). An Admin-edited `coat_boy` with name, price, sort and hidden changed keeps every edit and stays a single row (`:321-336`). The pre-GAME-048 org keeps its renamed, hidden shiba (`:291-310`). Schema-check stage 13 repeats this against the real migration chain (`scripts/schema-check.mjs:583-615`).

#### Forward-only migration safety — OK
- The file is new and sorts last: no migration at or after `2026121718*` or in `202612172*` exists. The applied GAME-045 file is untouched.
- No DDL beyond a `create or replace` with the same name and signature, so the previous image keeps working.
- `set local lock_timeout = '5s'` is present, as in GAME-045, which relies on the migrator running each file in one transaction.
- The README entry (`db/migrations/README.md:469-478`) records the previous-image reasoning and the rollback path ("hide, never delete").

#### Secrets (R3) — none
- The changed lines contain only pet keys and display names, the `pet-boys@simap.example` fixture address in schema-check (a reserved example domain) and random UUIDs.
- There are no env names, keys or tokens, and nothing goes into client bundles beyond the public pet names in `src/lib/wardrobe/seed.ts` and `src/lib/sprites/wardrobe.ts`.

### 🟢 Notes (no action needed)
1. 🟢 `20261217180000_wardrobe_pets_boys.sql:26,36`: `on conflict do nothing` has no conflict target, so it would also silently skip a conflict on any other unique constraint (pkey, `(org_id, id)`). With generated ids this cannot happen in practice, and it matches GAME-037 and GAME-045. Naming the target as `on conflict (org_id, builtin_key) where builtin_key is not null do nothing` would make the intent explicit. Leave it for a later pet ticket or the DM-6 helper rather than diverging from the pattern now.
2. 🟢 `pets.db.test.ts:360`: the R6 test checks B's pet count (`N`) but not that B's boy rows carry the seed defaults. A one-line `shape` check on B's boys would show A's "Trench" edit cannot leak into B. This is low value, because the unique index plus the `org_id` source already rule it out.
3. 🟢 Operational: a pet row deleted out-of-band (by a DBA, since there is no delete path in the app, DM-4) is re-created by this backfill and any later one. This is accepted by VIS-08 ("hidden, never deleted"). The release still needs the pre-release DB backup step in `work/ming-todo.md`.

### Follow-ups (out of scope)
- If a third pet ticket comes, generalise the per-key backfill into a helper with an explicit conflict target (DM-6 plus note 1).

### Files reviewed
- db/migrations/20261217180000_wardrobe_pets_boys.sql
- db/migrations/20261217140000_wardrobe_pets_more.sql (for comparison)
- db/migrations/20261204200000_wardrobe_items.sql (unique index)
- db/migrations/README.md:469-478
- src/server/wardrobe/pets.db.test.ts:40-70, 285-395
- src/server/character-options/character-options-edit.db.test.ts:301-312
- scripts/schema-check.mjs:583-624
- work/tickets/GAME-048/plan.md
