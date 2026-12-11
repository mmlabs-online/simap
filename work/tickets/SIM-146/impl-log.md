## Attempt 1 — 2026-12-09

Both plan slices (A settings + reads, B grants/reversals/migration/notifications) built in this one branch, single review. Not committed (per orchestrator instruction).

### Files touched
| File | Required because |
|---|---|
| `db/migrations/20261209130000_points_notifications.sql` (new, High path) | widen notification kind/entity checks, budget index (AC6, AC2) |
| `db/migrations/README.md` | R2 house rule bullet |
| `scripts/schema-check.mjs` | section 34 |
| `src/lib/api/error.ts`, `src/ui/copy/api.ts` | 7 new error codes, `grant_limit` extras, copy |
| `src/lib/validate/points.ts` (+ `.test.ts`) | settings PUT, grant, reversal, list query validators |
| `src/lib/points/limits.ts`, `history.ts` (+ tests) | pure limit maths, history/public-settings DTOs |
| `src/server/points/ledger.ts`, `settings-write.ts`, `history.ts`, `grants.ts`, `reversals.ts` | write primitive, settings save, reads, grant, reversal |
| `src/server/points/{ledger,settings-write,history,grants,reversals}.db.test.ts` | DB tests |
| `src/app/api/points/{settings,limits,me,me/history,granted,grants}/route.ts` | routes (tiers user/manager) |
| `src/app/api/admin/points/{settings,members/[id],members/[id]/history,reversals}/route.ts` | routes (tier admin) |
| `src/app/api/points/points-routes.test.ts`, `src/app/api/admin/points/admin-points-routes.test.ts` | route tests |
| `src/lib/notifications/{types,build}.ts`, `notifications.test.ts` | kinds, entity type, builders, `amount` filter, drift test |
| `src/ui/copy/notifications.ts`, `src/ui/notifications/notifications-state.ts` (+ test) | copy and `/portal?tab=points` href |

### Tests added / changed
- `validate/points.test.ts` (settings strict body, ranges, cross-field, reason NFC, grant, reversal, list query)
- `lib/points/limits.test.ts`, `lib/points/history.test.ts`
- `notifications.test.ts` (builders, `amount` filter, migration drift), `notifications-state.test.ts` (href, text)
- DB: `ledger.db.test.ts` (incl. the on-conflict trap), `settings-write.db.test.ts`, `history.db.test.ts`, `grants.db.test.ts` (points off, replay, limits, parallel budget race, self/inactive/scoping), `reversals.db.test.ts` (rules, replay, parallel, scoping)
- Route tests: `points-routes.test.ts`, `admin-points-routes.test.ts`; `routes-guarded.test.ts` unchanged and passing
- schema-check section 34 (4 checks)

### Checks (actual output summary)
- format / format:check: `All matched files use the correct format.`
- typecheck + check:layers: ok; `check-layers: 1876 files, no violations`
- test: `Test Files 739 passed | 1 skipped (740); Tests 7586 passed | 7 skipped`. (An earlier full run had `verify.test.ts` fail on an `exp` off by 1 s, a clock-boundary flake in an unrelated test, green on re-run, and `tier-usage.test.ts` failing on a doc comment in `limits.ts` that named `members.tier`; the comment was reworded.)
- build: exit 0
- migrate: applied `20261209130000_points_notifications`, then `up to date`
- schema:check: `schema check ok` (34 sections pass)
- test:db: `Test Files 58 passed (58); Tests 841 passed (841)`
- `grep apiError(40[13]` in `src/app/api/**/points/**`: no hits (R7).

### Deviations from the plan / notes
- SIM-145 names matched the merged code (`readMemberBalance`, `readPointsSettings`, `POINTS_*`, constraint names); no renames needed.
- `readHistoryEntry`, `HISTORY_COLUMNS`, `POINTS_OFF` and `POINTS_NOT_FOUND` are exported from `src/server/points/history.ts` and reused by grants and reversals (the plan's "one helper shared with history.ts").
- `checkGrantLimit` takes `tier: "manager" | "admin"`; routes map `ctx.tier` (user cannot reach: route tier is manager). Limit `cap` for a `monthly` refusal is the monthly budget (the plan's body `{limit, cap, remaining}` left this open).
- A Manager `usedThisMonth` is not queried for Admin grants (not needed; Admin has no budget).
- Security follow-ups from SIM-145: `insertLedgerRow` has no `created_at` parameter (DB default; trigger sets the month); `member_id` comes from the org-scoped member lookup or the locked ledger row; `actor` is `ctx.sub`.
- Reversal 404 check runs before `points_off` (as planned); the replay lookup precedes `not_reversible`/`already_reversed`.

### Out-of-plan files
None.

### Follow-ups (noticed, not done)
- `src/server/identity/verify.test.ts › no org -> ok with org null` is flaky across a second boundary (`exp` 1 s off); unrelated.
- No UI yet (SIM-149); `notificationHref` points to `/portal?tab=points`, which falls back to My seat until SIM-149 adds the tab.

### Scope self-check
- Could the diff be smaller? No; every file is in the plan list.
- Diff size: about +190 / -1 in modified files, plus new files (product code about 900 lines, tests about 1,300).
