# GAME-048: Seed the Chibi boy pet for every org

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-047 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | — |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Every org, existing and new, gets the Chibi boy as a bundled `pet` item at 500 cookies, so members can buy and equip it like the other pets.

## Scope reference
Spec VIS-08 *Starter set* and *Buying*; D222 (Ming: built-in for every org, 500 cookies); PTS-09; R2, R6. Same pattern as GAME-045 (migration `20261217140000_wardrobe_pets_more.sql`).

## Scope
- A forward-only migration that adds the Chibi boy to the bundled pet seed and backfills every existing org once: name "Chibi boy", built-in key `chibi_boy`, visible, price 500, `recolourable = false`, ordered after the D218 pets.
- New orgs get all 8 pets through the existing seed path.
- Idempotent per org: an org that already has the key is never given a second copy; Admin renames, hides or prices are never overwritten.
- App-side bundled list and seed parity (`BUNDLED_ITEMS`, `src/lib/wardrobe/seed.ts`, `seedIfMissing`), `scripts/schema-check.mjs`, `db/migrations/README.md`.
- Spec VIS-08 *Starter set* and OQ-256 name the Chibi boy (D222).

## Out of scope
- The art (GAME-047); new pet behaviour; any change to the Unlock flow or prices of existing items.

## Acceptance criteria
- [ ] Runs only after GAME-047 is merged (the key exists in the atlas).
- [ ] Every existing org and every new org has exactly one Chibi boy, priced 500, visible, non-recolourable (schema:check + db test).
- [ ] Re-running the seed, or an org that already has the key, adds nothing and changes no Admin edits (db test).
- [ ] Another org's pet rows are never visible or editable (R6 db test).
- [ ] The migration is forward-only and the previous image keeps working with the new row (R2).

## Technical notes
- High path (`db/migrations`): plan approval, and Ming merges (D19). Take the pre-release DB backup first.
- Files: `db/migrations/<next>.sql`, `src/lib/wardrobe/seed.ts` (+ parity test), the server seed code, `scripts/schema-check.mjs`, `db/migrations/README.md`, `docs/spec-v1.md`.
- Reuse GAME-045's per-key insert that skips existing keys (orgs already carry `pets_seeded_at`).

## Test plan
- DB: backfill, new-org trigger, idempotence, Admin edits kept, R6; `pnpm schema:check`; `pnpm migrate:smoke`; `pnpm test:db`.
- Manual (Ming): the Characters page and the shop show the Chibi boy at 500 cookies.

## Notes / answers from Ming
- 2026-12-17 Ming: "Có sẵn, 500 cookie"; name "Chibi boy" (D222).

## Handoff
- 2026-12-17 — claude — BACKLOG; created from Ming's request (D222).
