# GAME-058: Seed the áo dài outfits and Tết headpieces for every org

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | GAME-057 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-28 |
| Claimed by | claude@2026-12-28 |
| PR | https://github.com/mmlabs-online/simap/pull/597 |

Track: GAME (VIS), branches from and PRs into `main` (D144). Target: on `main` by about 2027-01-22, like the Tết season (OQ-340).

## Goal
Every org, existing and new, gets the five D251 items, so members can unlock and wear them for Tết.

## Scope reference
Spec VIS-06 *Tết clothing*, PTS-09; D251, D160; R2, R6. Same pattern as GAME-056.

## Scope
- One forward-only migration that extends `wardrobe_items_seed` and backfills every existing org once.
- `BUNDLED_ITEMS` and `SEED_WARDROBE_ITEMS` gain the five items and a seed price.
- `scripts/schema-check.mjs`, DB tests, `db/migrations/README.md`.

## Out of scope
- The art (GAME-057); prices of other items; showing or hiding items with the season switch.

## Acceptance criteria
- [x] Runs only after GAME-057 is merged.
- [x] Every existing and new org has exactly one of each item, visible, at 200 cookies, with the slot, hair mode and recolour flag of the plan.
- [x] Re-running, or an org that already has a key, adds nothing and changes no Admin edit.
- [x] The 7 earlier clothing items stay free, and pets are unchanged.
- [x] R6: no other org's rows are visible or editable.
- [x] Forward-only, and the previous image keeps working with the new rows (R2).

## Test plan
- `pnpm test`, `pnpm test:db`, `pnpm schema:check`, `pnpm migrate:smoke`.

## Notes / answers from Ming
- 2026-12-28: built in for every org; all four designs; 200 cookies.
- 2026-12-28 Ming: "Duyệt plan GAME-058" — plan approved (2026-12-28) with the defaults DM-1 to DM-6.

## Handoff
### 2026-12-28 — claude — BACKLOG
Plan approved by Ming (2026-12-28); waits for GAME-057 to be merged.
- Done: plan READY, SQL tried on a scratch Postgres 16. Next: GAME-057, then implement `plan.md`.
- Gotchas: the board row still has to be added on `main`.

### 2026-12-28 — claude — IMPLEMENT
- GAME-057 merged (https://github.com/mmlabs-online/simap/pull/596). Implemented as planned; the migration SQL equals the plan.
- Next: reviewer and security auditor, then the PR; Ming merges (High).

### 2026-12-28 — claude — REVIEW
- Agent calls: 2 (reviewer, security auditor). Both PASS, no blockers. GAME-057 is set to MERGED in the same branch.
- Next: open the PR when Ming says so; Ming merges (High).
