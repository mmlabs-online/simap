# Implementation log — SIM-197

## Attempt 1 — 2026-12-10

SIM-194 assumption check (merged code): columns `music_upload_price`, `music_queue_price`, `music_skip_price` exist with defaults 1/1/2 and the 0-1000 check; the temporary exclusion in `points.db.test.ts` was as described (removed here); `schema-check.mjs` already checks the three defaults, so no change there. No differences found. Q1 default (a): the old 14/16-key PUT still saves (14, 16, 17, 19 key sets accepted).

### Files touched
| File | Required because |
|---|---|
| `src/lib/points/settings.ts` | type, defaults, column map, `MUSIC_PRICE_*` constants |
| `src/lib/points/settings.test.ts` | defaults and bounds |
| `src/lib/points/history.ts` | comment: prices are public |
| `src/lib/points/history.test.ts` | public settings keep prices |
| `src/lib/validate/points.ts` | optional all-or-none price group, 0-1000 range (422) |
| `src/lib/validate/points.test.ts` | key sets and range tests |
| `src/server/points/settings-write.ts` | comment only |
| `src/server/points/settings-write.db.test.ts` | save, audit, no-change, 14-key keep |
| `src/server/points/points.db.test.ts` | removed SIM-194 column-map exclusion |
| `src/app/api/points/points-routes.test.ts` | public GET returns the prices |
| `src/app/api/admin/points/admin-points-routes.test.ts` | PUT price cases (422, 400, optional group) |
| `src/ui/points/points-member-api.ts` | `readSettings` validates the three prices |
| `src/ui/points/points-member-api.test.ts` | rejects missing/fractional/out-of-range price |
| `src/ui/points/points-state.ts` | BOUNDS, `musicPriceIsFree` |
| `src/ui/points/points-state.test.ts` | form tests |
| `src/ui/points/PointsSettingsView.tsx` | Music group with three fields |
| `src/ui/copy/points.ts` | Music copy |

### Tests added / changed
- validate/points.test.ts: music key sets; music price range
- history.test.ts: toPublicSettings keeps prices
- points-member-api.test.ts: settings() rejects bad prices
- points-state.test.ts: music prices, free helper, round trip (19 keys)
- points-routes.test.ts, admin-points-routes.test.ts: public read, PUT 422/400
- settings-write.db.test.ts: saves prices, one audit row, no-change none, 14-key save keeps prices
- points.db.test.ts: column map compares every column again

### Checks (actual output summary)
- format:check: All matched files use the correct format.
- typecheck: exit 0; check:layers: 2086 files, no violations
- test: Tests 8356 passed | 7 skipped
- test:db: 66 files, 1066 tests passed
- build: exit 0 (routes listed)
- Manual UI check (pnpm dev, 390 px): not run; markup reuses `NumberField`/`Group`, grid is `grid-cols-1 sm:grid-cols-3`.

### Out-of-plan files
- `src/ui/points/PointsSettingsView.test.tsx` — control/label count 11 -> 14, fieldsets/legends 5 -> 6.
- `src/ui/points/points-api.test.ts` — key counts now 17 (check-in omitted) and 19; the client always sends the price keys.

### Follow-ups (noticed, not done)
- None.

### Scope self-check
- Could the diff be smaller? No.
