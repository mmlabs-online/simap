# SIM-121: Seat sets DB hardening: the default set cannot be deleted or un-defaulted, and the seed never re-creates it

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | db, security |
| Gate | plan-approval |
| Depends on | SIM-106 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-08T04:00:00Z |
| PR | — |

## Goal
The database itself keeps every org's default seat set: it cannot be deleted or lose its default flag, and seeding never silently re-creates or skips it.

## Scope reference
`docs/spec-v1.md` LAY-07 (seat sets); D107; `work/tickets/SIM-104/security-review.md` findings 2 and follow-ups; batch 2026-12-03-2 Q3 (Ming: split from SIM-106).

## Scope
- Forward-only migration: refuse delete of an `is_default` seat set and refuse `is_default` true → false.
- Change `seat_sets_seed` so it inserts Standard only when the org has never had a default set, with an explicit conflict target, so a name clash with "Standard" is not hidden.
- `scripts/schema-check.mjs` checks, DB tests, and a migrations README note (with rollback note).

## Out of scope
- Changing which set is the default (no API for it).
- Pinning `search_path` on plpgsql functions (separate hardening).

## Acceptance criteria
- [ ] Deleting the default seat set, or setting its `is_default` to false, is refused by the database.
- [ ] A member insert in an org that already has (or had) a default set does not insert another "Standard".
- [ ] A non-default set named "Standard" does not make the seed skip silently.
- [ ] The previous image keeps working (expand only).

## Technical notes
- Files: `db/migrations/<ts>_seat_sets_harden.sql`, `db/migrations/README.md`, `scripts/schema-check.mjs`, `src/server/seat-sets/*.db.test.ts`.
- High path (migration): plan approval required; never auto-merged.

## Test plan
- DB: refused delete and un-default; seed idempotence and name-clash case; schema-check section.
- Manual: none.

## Notes / answers from Ming
- 2026-12-03 Ming: batch 2026-12-03-2 Q3 default — split from SIM-106 into this High ticket.
- Plan approved (2026-12-08, batch 2026-12-08-1). High tier: Ming merges the PR.
- 2026-12-08: batch questions 17–19 answered at their defaults (see work/batches/2026-12-08-1.md).

## Handoff
