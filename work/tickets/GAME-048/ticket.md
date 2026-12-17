# GAME-048: Seed the Chibi boy and Coat boy pets for every org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-047, GAME-049 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/535 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Every org, existing and new, gets the Chibi boy and the Coat boy as bundled `pet` items at 500 cookies each, so members can buy and equip it like the other pets.

## Scope reference
Spec VIS-08 *Starter set* and *Buying*; D223 and D224 (Ming: built-in for every org, 500 cookies); PTS-09; R2, R6. Same pattern as GAME-045 (migration `20261217140000_wardrobe_pets_more.sql`).

## Scope
- One forward-only migration that adds both pets to the bundled pet seed and backfills every existing org once: "Chibi boy" (`chibi_boy`) then "Coat boy" (`coat_boy`), visible, price 500, `recolourable = false`, ordered after the D218 pets.
- Lib `PET_IDS` (`src/lib/sprites/wardrobe.ts`) and `PET_NAMES` gain both ids; the script-vs-lib `PET_IDS` equality test in `scripts/sprites/pets.test.ts` is restored (GAME-047/049 left it a prefix test).
- New orgs get all 9 pets through the existing seed path.
- Idempotent per org: an org that already has one of the keys is never given a second copy; Admin renames, hides or prices are never overwritten.
- App-side bundled list and seed parity (`BUNDLED_ITEMS`, `src/lib/wardrobe/seed.ts`, `seedIfMissing`), `scripts/schema-check.mjs`, `db/migrations/README.md`.
- Spec VIS-08 *Starter set* and OQ-256 name the Chibi boy and the Coat boy (D223, D224).

## Out of scope
- The art (GAME-047); new pet behaviour; any change to the Unlock flow or prices of existing items.

## Acceptance criteria
- [ ] Runs only after GAME-047 and GAME-049 are merged (the keys exist in the atlas).
- [ ] Every existing org and every new org has exactly one Chibi boy and one Coat boy, each priced 500, visible, non-recolourable (schema:check + db test).
- [ ] Re-running the seed, or an org that already has the key, adds nothing and changes no Admin edits (db test).
- [ ] Another org's pet rows are never visible or editable (R6 db test).
- [ ] The migration is forward-only and the previous image keeps working with the new row (R2).

## Technical notes
- High path (`db/migrations`): plan approval, and Ming merges (D19). Take the pre-release DB backup first.
- Files: `db/migrations/<next>.sql`, `src/lib/wardrobe/seed.ts` (+ parity test), the server seed code, `scripts/schema-check.mjs`, `db/migrations/README.md`, `docs/spec-v1.md`.
- Reuse GAME-045's per-key insert that skips existing keys (orgs already carry `pets_seeded_at`).

## Test plan
- DB: backfill, new-org trigger, idempotence, Admin edits kept, R6; `pnpm schema:check`; `pnpm migrate:smoke`; `pnpm test:db`.
- Manual (Ming): the Characters page and the shop show the Chibi boy and the Coat boy at 500 cookies.

## Notes / answers from Ming
- 2026-12-17 Ming: "Có sẵn, 500 cookie"; name "Chibi boy" (D223).
- 2026-12-17 Ming: Coat boy "Giống Chibi boy" (D224): seeded in this same migration (scope widened from the Chibi boy only).

Waiting for Ming: plan approval (High tier) — approved 2026-12-17
- 2026-12-17 Ming: "Duyệt plan GAME-048" — Plan approved (DM-1..DM-6 defaults).

## Handoff
### 2026-12-17 — claude — DONE
- Agent calls: 3 this run (implementer×1 69k, reviewer×1 61k, security-ai-generated-code-auditor×1 46k); total 5 with consult and plan.
- Done: migration 20261217180000_wardrobe_pets_boys.sql plus lib, tests, schema-check and docs; review PASS on attempt 1; security PASS; PR #535.
- In progress / next: Ming merges; pre-release DB backup; manual shop check.
- Gotchas: two out-of-plan DB tests had pet counts moved from 7 to 9; schema-check stage 13 also applies the lottery_interval migration.
### 2026-12-17 — claude — BLOCKED
- Agent calls: 2 (database-optimizer×1 35k, planner×1 94k)
- Done: consult saved; plan.md READY (migration 20261217180000_wardrobe_pets_boys.sql, per-key backfill, 9-pet seed function, schema-check stage 13, db tests re-run both pet migrations in order).
- In progress / next: Ming approves the plan (DM-1..DM-6 defaults), then implement → review + security audit → PR.
- Gotchas: re-check main for a newer migration timestamp before committing; previous image already lists and draws unknown pet keys (no release-order constraint).
- 2026-12-17 — claude — scope widened to also seed the Coat boy (D224); depends on GAME-049.
- 2026-12-17 — claude — BACKLOG; created from Ming's request (D223).
