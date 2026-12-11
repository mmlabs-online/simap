# SIM-150: Seat sets seed: concurrent first members of a new org must not fail

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | SIM-121 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-08 |
| Claimed by |  |
| PR | https://github.com/mmlabs-online/simap/pull/359 |

## Goal
Adding the first members of a brand-new org at the same moment must never fail. Each org must end with exactly one default seat set.

## Scope reference
- `docs/spec-v1.md` LAY-07 phase 2, seat sets (D107: "Standard" is seeded per org and is the default).
- SIM-121 security review, attempt 1, 🟡 finding (`work/tickets/SIM-121/security-review.md`). Ming asked for this follow-up on 2026-12-08.

## Scope
- A new forward-only migration that replaces `seat_sets_seed(org)` with the same signature. Before its insert, the function takes a per-org transaction advisory lock, `pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text))`. Its next statement then sees a default committed by a concurrent seed.
- Everything else in the SIM-121 seed stays: the explicit conflict target on the partial default index, and the error on a clash with a non-default "Standard" (batch 2026-12-08-1 Q18).
- Correct the SIM-121 bullet in `db/migrations/README.md`, which today says concurrent first members are safe, by adding a new bullet (never edit history).
- A DB test that runs two `addMember` calls for a new org in parallel, on separate clients.

## Out of scope
- The other SIM-121 follow-ups: a truncate guard, an org-purge migration, and a `search_path` hardening pass.

## Acceptance criteria
- [ ] Two concurrent first-member inserts for a new org both succeed, and the org ends with exactly one default seat set. Proved by a DB test using separate clients and `Promise.all`.
- [ ] The seed still never re-creates a default when one exists, and a clash with a non-default "Standard" still fails loudly (the SIM-121 tests stay green).
- [ ] The migration is expand-only (R2): `create or replace` of `seat_sets_seed` with the same signature and no table changes, so the previous image keeps working.
- [ ] The `db/migrations/README.md` note on concurrent first members matches the real behaviour.
- [ ] `pnpm schema:check` covers the new seed (lock present, single default after a parallel seed, or the closest scripted check).

## Technical notes
- Files: a new `db/migrations/<timestamp>_seat_sets_seed_lock.sql` with a timestamp after `20261208130000`; `db/migrations/README.md`; `scripts/schema-check.mjs`; `src/server/seat-sets/seat-sets.db.test.ts`.
- Root cause, from the security review: the old seed used `on conflict do nothing` with no target, so the name index `seat_sets_org_name_key` also absorbed conflicts. The SIM-121 seed names only the partial default index. Two concurrent seeds both pass `where not exists`, and the second gets 23505 on the name index.
- High path (`db/migrations/**`, `**/*.sql`): plan approval, and Ming merges.
- Risks: the advisory lock key must be org-specific so seeds of different orgs never wait on each other. The lock is transaction-scoped, so nothing is left held.
- A throwaway local Postgres 16 works in the sandbox (`/usr/lib/postgresql/16`), so `test:db` can run before CI.

## Test plan
- Unit: none (SQL only).
- DB (`pnpm test:db`): a parallel first-member test; the existing SIM-121 hardening tests.
- Scripted: `pnpm migrate`, `pnpm schema:check`, `pnpm migrate:smoke` on a throwaway DB.
- Manual: none.

## Notes / answers from Ming
- 2026-12-08 Ming: "tạo ticket follow-up cho lỗi 🟡" (SIM-121 security review).
- 2026-12-08 Plan approved — Ming: "duyệt plan SIM-150, chạy tiếp".

## Handoff
- 2026-12-08 — claude — BACKLOG; created from the SIM-121 security review 🟡.

### 2026-12-08 — claude — BLOCKED
- Agent calls: 2, tokens ~93k (database-optimizer×1 opus 34k, planner×1 opus 59k)
- Done: consult (database-optimizer) and plan.md (Status: READY). Plan: 5 DB tests run first against the current `seat_sets_seed` (results under `## Pre-lock run` in impl-log), then migration `<ts>_seat_sets_seed_lock.sql` (default ts 20261208140000) with `pg_advisory_xact_lock(hashtext('seat_sets_seed'), hashtext(p_org::text))` as the first statement, schema-check block 31, new README bullet worded "fix" or "hardening" by the test result.
- In progress / next: Ming approves the plan (High tier: migration + `db/migrations/README.md`), then `/run SIM-150`.
- Gotchas: the race likely does not reproduce for a brand-new org — `members_seed_map_items_trg` runs first and its `on conflict` already serializes first members; the stress case most likely to fail pre-lock is an org with a catalog but no default set (23505 on `seat_sets_org_name_key`).

### 2026-12-08 — claude — IMPLEMENTED (attempt 1)
- Done: tests, migration `20261208140000_seat_sets_seed_lock.sql`, schema-check block 31, README bullet. Pre-lock: race reproduced for catalog-but-no-default org (23505 4/4); first-member path already safe. All checks green (see impl-log.md).

### 2026-12-08 — claude — DONE
- Agent calls: 7, tokens ~278k (database-optimizer×1 opus 34k, planner×1 opus 59k, implementer×2 opus 44k+20k, reviewer×2 opus 52k+23k, security-ai-generated-code-auditor×1 opus 47k)
- Done: migration 20261208140000_seat_sets_seed_lock.sql (per-org advisory lock), 5 DB concurrency tests, schema-check block 31, README bullet ("fix": catalog-but-no-default race reproduced pre-lock, 45/100 in the reviewer's run). Review PASS on attempt 2 (attempt 1 REWORK: impl-log check summary only). PR #359.
- In progress / next: Ming reviews and merges #359; decide security 🟡 1 (lock order vs `map_items_seed`).
- Gotchas: stress tests must commit each client right after its own statement, or the winner waits on the loser and the test hangs until timeout.
