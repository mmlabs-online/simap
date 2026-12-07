# Consult — database-optimizer — GAME-026 (2026-12-07)

Read-only. Read: the ticket, spec PRE-09 / LAY-07 *Sittable items* / LAY-01 / LAY-03, OQ-123..125, and the template migration `db/migrations/20261206120000_map_items_more_floors.sql`. Not opened: `library.ts`, the registry, the golden snapshot. D152 in `work/decisions.md` could not be read (grep showed an omitted long line at 159).

## Findings
1. Ticket matches the spec (LAY-07 *Sittable items*, spec lines 723-732; OQ-124, line 2241): key `chair.public`, group "seating", 1x1, directional, fixed size, in every org's palette; art falls back to `chair.office`; never a seat and never a seat-set chair (LAY-07 phase 2 lists only group `chair`). LAY-03 (line 649): existing orgs get the row from an expand-only seed migration (R2).
2. The latest `map_items_seed(p_org)` body is in `20261206120000_map_items_more_floors.sql` (77 rows, LIBRARY_ITEMS order). The new migration replaces the whole body: all 77 rows plus `chair.public` in its LIBRARY_ITEMS position. The members insert trigger and layout save call the function by name, so they pick up the new body.
3. The backfill insert (template lines 98-125) is reusable: `on conflict (org_id, builtin_key) do nothing` (re-runs add nothing); the `device_type_key(name)` clash check appends " (built-in)"; a second clash raises 23505 and aborts, by design. Default name 'chair public'; keep the guard.
4. `map_items.group_name` only has non-blank / max-40 checks (`20261125200000_map_items.sql:32`); the new group "seating" needs no schema change.
5. Expand-only holds; caveat: confirm the old image's palette, validator and catalog listing skip unknown keys rather than throw (the template migration relied on this — precedent).
6. A sit spot on the chair's own tile conflicts with "sittable items block walking" (spec line 633). GAME-025 must expose sit spots as destinations on blocked tiles; GAME-026 must not add a second blocking path.

## Recommendations
- Migration `<ts>_map_items_chair_public.sql` (after 20261206120000), copied from the template: (1) `create or replace function map_items_seed` with 78 rows (`chair.public`, 'chair public', 'seating', 1, 1); (2) backfill for `map_item_catalogs` orgs with the rename guard and `on conflict … do nothing`; header: inserts only, key permanent, previous image ignores the row. Never edit applied migrations (R2).
- Tests: `pnpm test:db` — fresh org has the row; existing org gets the backfill; second run adds none; rename clash gives "chair public (built-in)". Update hard-coded 77 counts (`layout.db.test.ts`, `map-items-edit.db.test.ts`, others). `migrate:smoke` / `schema:check` if they list keys.
- `library.ts`: keep `chair.public` out of seat-set chair choices (filter by group `chair`, `shape.ts`, seat-sets code); unit test: group "seating", seat-set validation rejects it as a chair, never a seat.
- Sprites: `chair.office` fallback via a resolver entry for all 4 directions; add to `keys.json` and the registry; `pnpm sprites:pack` only if art changes.
- Golden snapshot `src/lib/validate/__snapshots__/layout.golden.test.ts.snap`: confirm the new key does not change it.
- Sofa sit spots follow GAME-025's metadata shape (OQ-123: one spot per seating-row tile, facing the sofa; resized sofas one per tile of width; back-row tiles block).

## Risks
- Key permanent once released (`layout_fixtures.sprite_key`, floor zones reference it `on delete restrict`); name and group effectively fixed.
- High path (migration): plan needs Ming's approval.
- Seed function vs backfill drift → new vs existing orgs differ; test both against one expectation.
- Seed row order vs LIBRARY_ITEMS may break a schema-check / golden comparison.
- Missing 4-direction fallback → blank tile in the editor (AC4).
- GAME-025 metadata shape changes → rework; plan against GAME-025's approved plan.

## Open questions
- What does D152 add beyond OQ-118..125?
- Is sit-spot metadata (tile and facing per rotation) defined in GAME-025's plan?
- Is "seating" only the default Admin-visible group name (editable per org; backfill must not overwrite)?
- Should export or member-facing code listing catalog keys change? No sign in the spec.
