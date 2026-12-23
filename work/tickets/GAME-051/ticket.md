# GAME-051: Seed the White snake pet for every org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-050 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | claude@2026-12-18T04:18Z |
| PR | https://github.com/mmlabs-online/simap/pull/557 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Every org, existing and new, gets the White snake as a bundled `pet` item, so members can buy and equip it like the Snake.

## Scope reference
Spec VIS-08 *Starter set* and *Buying*; PTS-09; R2, R6. Same pattern as GAME-045 / GAME-048 (`20261217180000_wardrobe_pets_boys.sql`).

## Scope
- One forward-only migration that adds the pet to the bundled pet seed and backfills every existing org once. The defaults, to be confirmed at plan approval:
  - name "White snake", key `snake_white`
  - visible
  - price 500, the same as the Snake
  - `recolourable = false`
  - ordered after the Coat boy
- Lib `PET_IDS` and `PET_NAMES` (`src/lib/sprites/wardrobe.ts`) gain `snake_white`, and the script-vs-lib equality test is restored.
- App-side bundled list and seed parity (`src/lib/wardrobe/seed.ts`, `seedIfMissing`), `scripts/schema-check.mjs`, `db/migrations/README.md`, spec VIS-08 *Starter set*.
- Idempotent per org: never a second copy, and Admin renames, hides or prices are never overwritten.

## Out of scope
- The art (GAME-050); new behaviour; changes to other items.

## Acceptance criteria
- [ ] This ticket runs only after GAME-050 is merged.
- [ ] Every existing org and every new org has exactly one White snake, visible, non-recolourable, at the agreed price (schema:check + db test).
- [ ] Re-running the seed, or an org that already has the key, adds nothing and changes no Admin edits (db test).
- [ ] R6: no other org's rows are visible or editable (db test).
- [ ] The migration is forward-only, and the previous image keeps working with the new row (R2).

## Technical notes
- High path (`db/migrations`): plan approval, and Ming merges (D19). Take the pre-release DB backup first.

## Test plan
- DB: backfill, new-org seed, idempotence, Admin edits kept, R6; `pnpm schema:check`; `pnpm migrate:smoke`; `pnpm test:db`.
- Manual (Ming): the shop shows the White snake.

## Notes / answers from Ming
- 2026-12-18: "vẽ thêm con bạch xà, y như con rắn hiện tại đang có nhưng màu trắng".

- 2026-12-18 Ming: "Merged 555 approve plan" — plan approved (DM-1..DM-8 defaults: White snake, `snake_white`, visible, 500, not recolourable, after the Coat boy). Ming merges the PR (High).

## Handoff
