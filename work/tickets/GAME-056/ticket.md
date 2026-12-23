# GAME-056: Seed the Dino, Bell cat, Bear kid, Kung fu kid, Detective kid and Magician pets for every org

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-055 |
| Needs Ming | M-G56R |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/568 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
Every org, existing and new, gets the six D237 pets as bundled `pet` items, so members can buy and equip them.

## Scope reference
Spec VIS-08 *Starter set* and *Buying*; D237, D208; R2, R6. Same pattern as GAME-053 (`20261222100000_wardrobe_pets_girls_suit.sql`).

## Scope
- One forward-only migration that adds the six pets to the bundled pet seed and backfills every existing org once.
- Lib `PET_IDS` and `PET_NAMES` gain the six keys; the script-vs-lib equality test is restored.
- `scripts/schema-check.mjs`, DB tests, `db/migrations/README.md`, spec VIS-08 *Starter set* and OQ-256.

## Out of scope
- The art (GAME-055); pet battles (D236, SIM-260 to SIM-267); changes to other items.

## Acceptance criteria
- [x] Runs only after GAME-055 is merged.
- [x] Every existing and new org has exactly one of each of the six pets, visible, not recolourable, at the agreed price.
- [x] Re-running, or an org that already has a key, adds nothing and changes no Admin edit.
- [x] R6: no other org's rows are visible or editable.
- [x] Forward-only, and the previous image keeps working with the new rows (R2).

## Test plan
- `pnpm test:db`, `pnpm schema:check`, `pnpm migrate:smoke`.

## Notes / answers from Ming
- 2026-12-23: "Viết plan GAME-056".
- 2026-12-23 Ming: "Duyệt plan GAME-056" — approved with the defaults DM-1 to DM-7. Ming merges the PR (High).

## Handoff
### 2026-12-23 — claude — BLOCKED
Waiting for Ming: plan approval (High tier).
- Agent calls: 0. The plan was written by the main session from the GAME-053 plan and code; no database-optimizer consult (repeats a shipped pattern).
- Done: plan READY.
- In progress / next: Ming merges PR #566 and approves the plan, then implement `plan.md`.
- Gotchas: SIM-255 and SIM-260 also add migrations; the later merge re-checks its timestamp and schema-check stage.

### 2026-12-23 — claude — DONE
- Agent calls: 2 (reviewer, security auditor). Review PASS and security review PASS, 0 blockers; label and README wording nits fixed afterwards.
- In progress / next: PR #566 (GAME-055) is merged; Ming merges this PR (High). M-G56R at the release.
- Gotchas: SIM-255 and SIM-260 also add migrations; the later merge re-checks its timestamp and schema-check stage. Board rows for GAME-052 to GAME-056 still have to be added on `main`.
