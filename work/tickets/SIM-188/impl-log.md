
# Attempt 1 (SIM-188)

## Files touched
- `db/migrations/20261210150000_mission_claim_notifications.sql` (new): kind check superset (plan, AC 5).
- `db/migrations/README.md`: entry for the migration.
- `scripts/schema-check.mjs`: section 37 (3 checks).
- `src/lib/notifications/types.ts`, `build.ts`: 2 kinds, `mission` payload key, `missionClaimDecided`, DTO whitelist.
- `src/server/points/missions.ts`: `decideClaims` collects one event per really decided claim, one `writeNotifications` after the loop; docblock updated.
- `src/ui/copy/notifications.ts`, `src/ui/notifications/notifications-state.ts`: bell text and link `/portal?tab=points`.
- Tests: `notifications.test.ts` (builder, DTO; kind-list test now reads the latest migration containing each constraint), `notifications-state.test.ts`, `missions-api.db.test.ts` (8 DB tests incl. rollback via a TxPool wrapper that throws on `pg_notify`).

## Checks
- typecheck, check:layers, format:check: exit 0.
- pnpm test: Test Files 773 passed | 1 skipped; Tests 7878 passed | 7 skipped.
- pnpm migrate applied the new migration; pnpm schema:check: "schema check ok" (37 x3 pass).
- pnpm test:db: Test Files 62 passed; Tests 961 passed.

## Out-of-plan files
None.

## Follow-ups
- None new (null `members.sub` claimant gets no row, as for all kinds; noted in plan).

## Scope self-check
Only plan files changed; defaults D-1..D-4 used.
