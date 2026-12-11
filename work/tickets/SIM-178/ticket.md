# SIM-178: Decor items: rug, wall picture, new plants and a coffee machine

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/384 |

## Goal
Give Admins more decoration items to place in a room: a rug, a wall picture, two new plants and a coffee machine
on a small counter, so rooms look less bare.

## Scope reference
- `docs/spec-v1.md` data model *MapItem* and LAY-07 (D64, D66): one catalog row per library item, seeded per org.
  This ticket adds new library keys the same way `jukebox` was added (SIM-153, D173). Requested by Ming in chat
  (2026-12-09); the spec line listing library keys should name the new keys.
- Style guide `docs/art/style-guide.md` §7 (sprite inventory) and §8b (placeholder art drawn in
  `scripts/sprites/placeholders.mjs`).

## Scope
- New registry keys in `src/lib/sprites/keys.json`:
  - rug, 2x1 tiles, non-blocking, drawn under furniture and avatars;
  - wall picture frame, wall-mounted like `clock.wall` (no tile footprint, directions e/n/s/w);
  - cactus and a tall potted plant (group `plant`, 1x1, blocking, shadow);
  - coffee machine on a small kitchen counter (1x1, blocking, shadow).
- Pixel placeholder drawers for each in `scripts/sprites/placeholders.mjs`, in the style guide palette; repacked
  `public/sprites/office.png/json` (only the new frames change).
- Forward-only migration: add the new keys to the map item seed for new orgs and backfill one catalog row per new key
  into every existing org (expand only; previous image keeps working).
- Mechanical updates: library counts, golden snapshots, `schema:check`, DB tests, style guide §7 inventory.

## Out of scope
- Real (pack) art for these items; Admin-created custom items (LAY-07 phase 3).
- Any behaviour for the coffee machine (no interaction, no animation).

## Acceptance criteria
- [ ] The five new keys are in the registry and in `LIBRARY_ITEMS` as fixtures with the footprints, blocking and
      directions above; the layout validator accepts them.
- [ ] `pnpm sprites:pack` produces the atlas with a frame for every new key (and every direction of the wall picture);
      no existing frame changes.
- [ ] After the migration, every existing org and every new org has exactly one catalog row per new key, shown in the
      "Add items" palette; running the migration twice is a no-op.
- [ ] The rug never blocks walking and draws under furniture and avatars on the room map.
- [ ] The wall picture places on a wall like `clock.wall` and draws in all four directions.
- [ ] Style guide §7 lists the new keys; all checks pass (`format`, `typecheck`, `check:layers`, `test`, `build`;
      `test:db` in CI).

## Technical notes
- Files: `src/lib/sprites/keys.json`, `scripts/sprites/placeholders.mjs`, `public/sprites/office.*`,
  `src/lib/sprites/item-spec.ts`, `src/lib/validate/layout.ts` (FIXTURE_GROUPS if new groups), `db/migrations/*`,
  `scripts/schema-check.mjs`, goldens/tests touched by SIM-153's jukebox key.
- Follow SIM-153's jukebox commit (`0f90aa4`) as the template.
- Open: which layer the rug uses (a new group on the `shadow`/floor layer vs `furniture` with a depth rule), and
  whether reachability treats it as walkable — planner decides.
- Pack source sheets are not in the repo, so the art is drawn in code.

## Test plan
- Unit: registry/library tests for the new keys; placeholder drawers render non-empty frames; committed atlas test.
- DB: migration seeds and backfills one row per new key per org; idempotent.
- Manual: place each item in the layout editor and view the room map (`pnpm sprites:contact` sheet attached to the PR).

## Notes / answers from Ming
- 2026-12-09: Ming picked rug, wall picture, new plants, coffee machine + counter; run as a ticket via `/run`.
- Waiting for Ming: plan approval (High tier)
- Plan approved (2026-12-09): Ming "duyệt plan SIM-178, chạy tiếp"; picture.wall keeps 4 directions as planned.

## Handoff

### 2026-12-09 — claude — BLOCKED
- Agent calls: 2, tokens ~247k total (database-optimizer×1 default 39k, planner×1 default 208k)
- Done: consult (database-optimizer), plan.md READY. Keys: rug, picture.wall.{e,n,s,w}, plant.cactus, plant.tall, counter.coffee; new groups rug, picture, counter; migration 20261209140000_map_items_decor.sql.
- In progress / next: wait for Ming's plan approval (M-154), then /run SIM-178 implements.
- Gotchas: High path (migration + migrations README); pre-deploy name-clash query in the README; SIM-145 also edits schema-check.mjs / README (rebase whoever merges second).

### 2026-12-09 — claude — DONE
- Agent calls: 5 total, ~470k tokens: database-optimizer×1 (39k), planner×1 (208k), implementer×1 (108k), reviewer×1 (79k), security-ai-generated-code-auditor×1 (37k); all on their default models.
- Done: implemented and reviewed (PASS, attempt 1); security review clean. Renumbered SIM-167 → SIM-178 (main already used SIM-167, #378) and moved the migration to 20261209140000 (20261209120000 is taken by points_ledger). Merged origin/main; after the merge, format, typecheck, check:layers, test (7658), test:db (883) and migrate + schema:check all pass on a throwaway Postgres 16. Build was green in the review and not re-run after the merge. PR #384.
- In progress / next: Ming reviews and merges #384, and runs the pre-deploy clash query (M-155) before the release.
- Gotchas: keys are permanent once released; the e/w picture views need a visual check (`pnpm sprites:contact`).
