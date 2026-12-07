# Security review — SIM-140.3

## Attempt 1
Agent: security-ai-generated-code-auditor (read-only, static read; did not run checks).

**Result: no 🔴 blockers, no 🟡 findings.**

### Checked
- **R6:** every new/changed query goes through `orgQuery` (`src/server/http/org-scope.ts:21-24`): catalog read under lock (`save.ts:156-162`), stored-floor read in `refuseNewHidden` (`save.ts:333-338`), layout read (`layout.ts:140-145`), list (`map-items.ts:128-134`), image select (`image.ts:45-52`).
- **Other org's custom key refused:** save builds its lookup only from this org's rows, no fallback (`save.ts:163-166`) → 422 `layout_unknown_sprite` (`save.ts:169`); covered by `custom-items.db.test.ts:241,316`.
- **`defer` cannot let an invalid payload through:** full shape check first (`validate/layout.ts:316-390`); deferral only for floors/fixtures, never seats (`:150,163,184`); rotation set and zone bounds still checked (`:162,190-192`); floor cap unaffected (`:433`); only well-formed `custom.<n>` deferred (`item-spec.ts:162-166`); locked save re-runs `checkLayoutRulesSpec` without `defer` (`save.ts:164`).
- **Never seat/chair, fail closed:** `customItemSpec` returns only `fixture`/`floor` (`item-spec.ts:188`), null on bad key/kind/flags/floor shape (`:180-184`); registry first (`:214-215`); `customOf`/`toDto` drop bad rows (`map-items.ts:51-55,87`); seats accept only the seat-set anchor (`layout.ts:79-80`); seat sets refuse custom keys (`seat-sets.test.ts:156-157`); DB checks agree (`20261207120000_map_items_custom.sql:17-33`).
- **`created_by` stays server-side:** not in `COLS`/`SPEC_COLS` (`map-items.ts:39-42,59`); no `select *` outside tests; audit/logs carry key, dir, version only; DTO asserted without it (`custom-items.db.test.ts:207`).
- **Image GET gated on the org's row:** key format then org-scoped row with a file, else `not_found` (`image.ts:196-198`); other org 404 (`custom-items.db.test.ts:379`); set/remove still library-only (`image.ts:69-70,141-142`; test `:433-435`).
- **R7:** 401/403 only via `withAuth` (`route.ts:28-43`); domain refusals 400/404/409/422 inside the transaction (`save.ts:13-20,39-44`).
- **R2:** migration only adds; nullable/constant-default columns, null-safe checks, `lock_timeout` set.

### Notes (🟢)
1. `image.ts:196-198`: image GET for a custom key checks key format and file only, not `customOf`/`toDto`, so it would serve a hidden or malformed custom row's image (same as hidden library rows today; no cross-org data). If SIM-140.4 adds states that must not be served, select `origin`/`kind` in `selectImage`.
2. `item-spec.ts:173-196`: `customItemSpec` does not check positive integer `w`/`h` for non-floor custom items; relies on DB size checks. Fine for DB rows; matters if SIM-140.4 builds specs from request input.

### Follow-ups
- SIM-140.4 (create API): take `created_by` only from the verified token's subject, never the request body; keep it out of returned rows, audit metadata and logs (use `COLS`).

## Attempt 2
Agent: security-ai-generated-code-auditor (read-only, static read).

**Result: no findings.**
- Rework commit fa8f6948 adds test C7 only (`src/server/layout/custom-items.db.test.ts:235-273`) plus the impl-log; the orchestrator confirmed with `git show --stat fa8f6948` that no product code changed.
- C7 calls only existing product functions (`parseLayoutSave`, `saveRoomLayout`, `getRoomLayout`, `listMapItems`, `initEditor`, `savePayload`); no SQL, DB URL, credentials or logging added.
- R6: every read/write uses `o.scope` from `orgA()` (helpers :123, :157-166; `listMapItems` :246).
- DB safety: pool from `testPool()` guarded by `assertTestDb(pool)` (:170-171). No `DATABASE_URL`, `postgres://`, `password` or `secret` in the file.
