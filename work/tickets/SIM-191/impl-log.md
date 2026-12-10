## Attempt 1 — 2026-12-10

Migration timestamp check: newest existing migration was `20261211100000_wardrobe_shop.sql`; none sorts after `20261211110000`, so no rename.

### Files touched
All paths under /home/user/simap.
| File | Required because |
|---|---|
| db/migrations/20261211110000_points_checkin_rule.sql | New: widen source check (+checkin), `checkin_on`, `checkin_points`, range check (R2) |
| db/migrations/README.md | Migration log bullet |
| scripts/schema-check.mjs | Section 33: new constraint, defaults, range refusals, checkin insert/pair/duplicate/reversal |
| src/lib/points/sources.ts, sources.test.ts | `checkin` source, `WORK_DATE_SOURCES`, `isWorkDateSource`; mirror test reads the new migration |
| src/lib/points/settings.ts, settings.test.ts | `checkinOn`/`checkinPoints`, defaults, columns, `CHECKIN_RULE_KEYS` |
| src/lib/points/auto.ts, auto.test.ts | `checkin` auto rule |
| src/lib/points/history.ts, history.test.ts | Date-only history for `checkin` |
| src/lib/validate/points.ts, points.test.ts | PUT accepts 14 legacy or 16 keys; `PointsSettingsPut` |
| src/server/points/auto.ts, auto.test.ts | work-date `created_at` for both check-in sources; gate unit test |
| src/server/points/ledger.ts | Doc comments |
| src/server/points/history.ts | `HISTORY_COLUMNS` from `WORK_DATE_SOURCES` |
| src/server/points/settings-write.ts | Merge absent keys with stored values under the row lock |
| src/server/presence/presence.ts | Self and provider paths call `grantAuto` for `checkin` first |
| src/server/points/auto.db.test.ts, history.db.test.ts, settings-write.db.test.ts, points.db.test.ts | DB tests |
| src/app/api/admin/points/admin-points-routes.test.ts | PUT 14/16/15 keys, 422 |
| src/ui/points/points-state.ts, points-state.test.ts, points-api.ts | Type completeness, GET body boolean key |
| src/ui/copy/points.ts, history-format.ts, history-format.test.ts | `checkin` label, "Other" fallback |

### Tests added / changed
- auto.db.test.ts › first check-in rule (a)-(i); history.db.test.ts › checkin row date only; settings-write.db.test.ts › check-in rule keys
- server auto.test.ts › checkin rule off; lib auto/settings/history/sources tests; validate/points.test.ts (14 keys, one-of-two, ranges); admin-points-routes.test.ts; history-format.test.ts (Other)
- schema-check.mjs: 3 new checkin checks plus defaults and 2 range refusals

### Checks (actual output summary)
Throwaway Postgres 16 (initdb, own data dir, port 55491), migrated with `pnpm migrate`; stopped and deleted afterwards.
- format:check: All matched files use the correct format.
- typecheck: exit 0
- check:layers: 2079 files, no violations
- test: Test Files 813 passed | 1 skipped; Tests 8299 passed | 7 skipped
- test:db: Test Files 66 passed; Tests 1058 passed
- schema:check: schema check ok
- migrate:smoke: migrate smoke ok
- build: exit 0

### Out-of-plan files
- src/app/api/points/points-routes.test.ts — the public-settings mock object needs the two new `PointsSettings` keys, else typecheck fails.

### Follow-ups (noticed, not done)
- SIM-192: toggle UI and final copy for the rule (hidden values are round-tripped by the current page's 16-key PUT).

### Scope self-check
- Could the diff be smaller? No.
- Diff size: about +392 / -24 lines (30 files modified plus the new migration), including tests.
