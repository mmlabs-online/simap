# GAME-053: Seed the Chibi girl, Dress girl and Suit boy pets for every org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-052, GAME-054 |
| Needs Ming | M-G53 |
| Attempts | 0 |
| Created | 2026-12-22 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/565 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Every org, existing and new, gets the Chibi girl, the Dress girl and the Suit boy as bundled `pet` items, so members can buy and equip them.

## Scope reference
Spec VIS-08 *Starter set* and *Buying*; D234, D235; PTS-09; R2, R6. Same pattern as GAME-051 (`20261218120000_wardrobe_pets_snake_white.sql`).

## Scope
- One forward-only migration that adds the three pets to the bundled pet seed and backfills every existing org once. Defaults to confirm at plan approval: names "Chibi girl" (`chibi_girl`), "Dress girl" (`dress_girl`), "Suit boy" (`suit_boy`) in that order, visible, 500 cookies, `recolourable = false`, after the White snake.
- Lib `PET_IDS` and `PET_NAMES` (`src/lib/sprites/wardrobe.ts`) gain the three keys; the script-vs-lib equality test is restored.
- Seed parity (`src/lib/wardrobe/seed.ts`), `scripts/schema-check.mjs`, `db/migrations/README.md`, spec VIS-08 *Starter set*.
- Idempotent per org: never a second copy; Admin renames, hides and prices are never overwritten.

## Out of scope
- The art (GAME-052, GAME-054); new behaviour; changes to other items.

## Acceptance criteria
- [x] Runs only after GAME-052 and GAME-054 are merged.
- [x] Every existing and new org has exactly one of each of the three pets, visible, not recolourable, at the agreed price (schema:check + db test).
- [x] Re-running the seed, or an org that already has a key, adds nothing and changes no Admin edits (db test).
- [x] R6: no other org's rows are visible or editable (db test).
- [x] The migration is forward-only, and the previous image keeps working with the new row (R2).

## Technical notes
- The 10-pet counts in `pets.db.test.ts`, `wardrobe.db.test.ts` and `character-options-edit.db.test.ts` become 13.
- High path (`db/migrations`): plan approval, and Ming merges (D19).

## Test plan
- `pnpm test:db`, `pnpm schema:check`, `pnpm migrate:smoke`.

## Notes / answers from Ming
- 2026-12-22 Ming: "Duyệt plan GAME-053" — Plan approved with the defaults DM-1 to DM-7 (500 cookies each, visible, not recolourable, order Chibi girl, Dress girl, Suit boy after White snake). Ming merges the PR (High).

## Handoff
### 2026-12-22 — claude — BLOCKED
Waiting for Ming: plan approval (High tier).
- Agent calls: 1 (planner; default model). No database-optimizer consult, as in GAME-051: the migration repeats a shipped pattern.
- Done: plan READY, defaults DM-1 to DM-7. GAME-052 and GAME-054 are merged (PRs #563, #564).
- DM-5: tag `v0.6.5` (134a0a3) already holds the 48 frames of the three pets. If it is live before this migration is released, the previous image can draw them and the missing-picture case cannot happen. Production was not checked.
- In progress / next: on approval, implement `plan.md`. The release item the plan calls M-G53 is added then as M-G53R; M-G53 is the plan approval.
- Gotchas: board rows for GAME-052, GAME-053 and GAME-054 still have to be added on `main`.
### 2026-12-22 — claude — DONE
- Agent calls: 4 (planner 192k, implementer 76k, reviewer, security auditor 80k tokens; default models).
- Done: review PASS and security review PASS (0 blockers); all checks green, including `schema:check`, `migrate:smoke` and `test:db`.
- In progress / next: Ming merges the PR (High), then M-G53R at the release.
- Gotchas: board rows for GAME-052, GAME-053 and GAME-054 still have to be added on `main`.
