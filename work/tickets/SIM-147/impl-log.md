
# Implementation log - SIM-147 attempt 1

Plan approved 2026-12-09 (batch 2026-12-09-1), Blocking Q1 and Q2 at their defaults. Not committed (per orchestrator).

## Files touched
- `src/lib/points/auto.ts`, `auto.test.ts` (new): pure predicates, `AUTO_RULES`, `isSkippableDbError` - AC1-AC4.
- `src/server/points/auto.ts`, `auto.test.ts`, `auto.db.test.ts` (new): `grantAuto`, `grantProfileCompleteIfMet`, `checkOwnProfileComplete`, savepoint guard.
- `src/server/points/ledger.ts`: `insertLedgerRow` gains optional `createdAt` (`coalesce($9::timestamptz, now())`) - AC1 (ledger stores only the work date). `ledger.db.test.ts`: one case.
- `src/server/presence/presence.ts`: hooks in `checkIn` (insert branch only) and `applyProviderCheckIn`, after `notifyRoom`.
- `src/server/devices/handoffs.ts`: `confirmReturnOnce` holder `for key share` first, locked select returns `created_at`, hook after `writeNotifications`.
- `src/server/members/members.ts` (both name paths), `look.ts` (`saveOwnLook`), `photo.ts` (`setOwnPhoto` in tx): profile hooks. `photo.db.test.ts`: `points profile complete (db)`.
- `src/app/api/points/profile-check/route.ts`, `route.test.ts` (new): POST, tier user, always 204.

## Deviations from the plan / merged-code differences
- Merged SIM-146 `insertLedgerRow` had no `createdAt` and its doc comment said `created_at` is never a parameter. Added the optional `createdAt` exactly as the plan asks and updated that doc comment. Only the early check-in rule passes it. The existing test "never takes created_at from the caller" still passes (default is `now()`).
- Merged names matched the plan otherwise (`readPointsSettings`, `insertLedgerRow` result shape, `POINTS_DEFAULTS`).
- DB test fixtures: wardrobe/shirt/pants refs come from `character_colours` (not `wardrobe_items`); the photo check needs `^[A-Za-z0-9_-]{10,200}$` ids; a super-admin test token needs `orgRoles: []`. Test-only.
- The profile "last part" order test does the photo part by raw column update, so the check is triggered by a following own name/look save (photo's own hook is covered in `photo.db.test.ts`).
- The deadlock regression test waits 300 ms after starting `deactivateMember` instead of polling for a second lock waiter.

## Tests added
`src/lib/points/auto.test.ts`, `src/server/points/auto.test.ts`, `src/server/points/auto.db.test.ts` (early self/provider, on-time return incl. extension, Manager-started, take-back/transfer, deadlock regression, profile complete, common off-cases, audit/notification identity, org scope, responses unchanged, savepoint), `ledger.db.test.ts` (createdAt), `photo.db.test.ts`, `profile-check/route.test.ts`.

## Check results (DATABASE_URL=postgres://simap:simap@127.0.0.1:5432/simap)
- `pnpm format` then `pnpm format:check`: "All matched files use the correct format."
- `pnpm typecheck`: ok. `pnpm check:layers`: "1883 files, no violations".
- `pnpm test`: exit 0. `pnpm build`: exit 0. `pnpm schema:check`: exit 0.
- `pnpm test:db`: exit 0 (earlier full run before the two extra test files: 59 files, 878 tests passed; final run exit 0).
- Manual `seed:dev` check not run; DB tests cover it.

## Out-of-plan files
None.

## Follow-ups
- SIM-149 adds the My Portal caller of `POST /api/points/profile-check`.

## Scope self-check
Only plan files changed; no migration; no audit, notification or `notifyRoom` from the helper.
