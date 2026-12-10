# Consult — api-platform-engineer — SIM-191

## Findings

**Settings API.** It is GET and PUT (not PATCH) on `/api/admin/points/settings`. Both are `withAuth` with `tier: "admin"` (`src/app/api/admin/points/settings/route.ts:12-37`). A second, public GET at `src/app/api/points/settings/route.ts:17` returns `toPublicSettings` (`src/lib/points/history.ts:73`).
- Shape: the `PointsSettings` type, `POINTS_DEFAULTS` and the key-to-column map `POINTS_SETTINGS_COLUMNS` are in `src/lib/points/settings.ts:2-54`. The read is `readPointsSettingsAdmin` and the write is `savePointsSettings` (`src/server/points/settings-write.ts:24-89`). The write does an upsert, then `select ... for update`, a diff, and one audit row. It iterates the column map, so a new key is picked up automatically.
- Validation is `validatePointsSettingsPut` (`src/lib/validate/points.ts:57-87`).
  - It requires the exact key set (`hasExactKeys`, line 59) and rejects anything else with 400.
  - Point values are range-checked 1..1000 (`POINTS_VALUE_KEYS`, lines 44-51). Booleans are listed in `BOOLEAN_FIELDS` (lines 38-43). Out-of-range returns 422 `invalid_points`.
- Client: `src/ui/points/points-api.ts:18-36` (`readSettings`) rejects a GET body that lacks any key in `POINTS_SETTINGS_COLUMNS`. `src/ui/points/points-state.ts:23,48` and `src/ui/points/PointsSettingsView.tsx:151` hold the matching key and range lists.
- DB: `points_settings` is defined in `db/migrations/20261209120000_points_ledger.sql:82-109`. Its points check (lines 101-104) lists the points columns by name, so `checkin_points` needs its own new check constraint.

**Auto rules and the check-in path.**
- `src/lib/points/auto.ts:5-13` holds `AUTO_SOURCES` and `AUTO_RULES`.
- `src/server/points/auto.ts:53-75` is `grantCore`. It reads the settings, requires `enabled`, the rule on, and `when`. It checks the member is active, then calls `insertLedgerRow` with `createdAt: workDateStartIso(ref)` only for `checkin_early` (line 72).
- `grantAuto` (line 78) wraps `grantCore` in the `guarded` savepoint (lines 23-44), which swallows skippable DB errors so the host action still commits.
- Self check-in is `src/server/presence/presence.ts:225-232`. It calls `grantAuto` only when `decision === "insert"`, which excludes reopen and same-day second rows.
- Provider check-in is `presence.ts:316-321`, with `when` requiring `workDateUtc7(at) === today`. It only runs on an insert, so a reopen or a second row never pays.
- There is no `checkin` source yet. `src/lib/points/sources.ts:2-11` must mirror `points_ledger_source_check` (migration lines 30-31).

**Idempotency.** `points_ledger` has `unique (org_id, member_id, source, ref)` (migration line 26, D168). `insertLedgerRow` uses `on conflict do nothing` (`src/server/points/ledger.ts:52`). So `(member, "checkin", workDate)` is idempotent by itself. A race is already covered by the member row lock (`lockOwnMember`, and `for no key update` in the provider path).

**History.**
- `HISTORY_COLUMNS` (`src/server/points/history.ts:28-32`) and `toHistoryItem` (`src/lib/points/history.ts:50-65`) special-case the string `checkin_early`. For that source they return the work date from `ref` and `created_at` null. Other sources return `created_at`, and the date is derived from it.
- `ref` is never selected.
- History is ordered by `created_at desc, id desc` (`history.ts:81`).
- The UI label is `pointsCopy.sources[source]` (`src/ui/points/history-format.ts:33`, `src/ui/copy/points.ts:108`). It is a plain map, so an unknown key gives `undefined`.

## Recommendations

1. **Contract.** Add `checkinOn` and `checkinPoints` to `PointsSettings`, to `POINTS_DEFAULTS` (false, 2) and to `POINTS_SETTINGS_COLUMNS` (`checkin_on`, `checkin_points`). Add them to `BOOLEAN_FIELDS` and `POINTS_VALUE_KEYS` in `src/lib/validate/points.ts`. The GET gains two keys, which is additive. The PUT is the real compatibility risk, because `hasExactKeys` makes a body with the old 14 keys fail with 400. Since the UI ships in SIM-192, an old browser tab during a deploy would break. Make the two new keys optional in the PUT:
   - Accept the old 14 keys or all 16.
   - When the new keys are absent, carry the stored values (for example `checkinOn`/`checkinPoints` from `readPointsSettings` inside `savePointsSettings`, or skip them in the diff). Otherwise an old client would silently reset the rule.
   - Do not accept only one of the two new keys.
   - Keep `readSettings` in the UI tolerant (`points-api.ts:30`). An old client reading the new GET is fine because it ignores extras.
   - Update `src/app/api/admin/points/admin-points-routes.test.ts` and the settings tests for both bodies.
2. **Validation.** `checkinPoints` is 1..1000 through the existing `inRange`, and `checkinOn` must be boolean. The rest are unchanged: the manager cap check, the cutoff and the 422 mapping stay as they are. In the migration, add a separate named check `points_settings_checkin_points_check`, and do not alter the existing check (avoid a rewrite). Add both columns `not null default`, which is metadata only on PG 11+. Add `checkin` to the source check by drop and re-add. The old image only writes old sources, and the previous settings upsert (`insert (org_id)`) works with the defaults. Extend `scripts/schema-check.mjs` near line 3693, using a new timestamp after `20261211100000_wardrobe_shop.sql`, which is the latest right now. Re-check after SIM-176/177.
3. **Two rows in one transaction.** In both presence call sites, call `grantAuto` for `checkin` first, then for `checkin_early`. This is two independent `guarded` savepoints, so a failure of one does not drop the other. Add `"checkin"` to `AUTO_SOURCES` and `AUTO_RULES` (`checkinOn`, `checkinPoints`). It needs no `when`, but the provider path should keep the `workDateUtc7(at) === today` guard (no back-fill, OQ-192). Use `ref = today` for both rows. They are distinct keys because the source differs. Change `src/server/points/auto.ts:72` to `createdAt: workDateStartIso(g.ref)` for both `checkin` and `checkin_early`. This is important: if the `checkin` row used `now()`, `created_at` would reveal the check-in time through the history order and the cursor. Both rows then share the same `created_at`, ordered by `id`. Reversal works per row, because the trigger (migration line 60) reverses one whole non-purchase row. `reversal` rows and `earn_month` need no change.
4. **History.** Treat `checkin` like `checkin_early` in `HISTORY_COLUMNS` and `toHistoryItem`. Use a shared helper such as `isWorkDateSource(source)` in `sources.ts`, so SQL and TS use one list. Keep `ref` out of every select. Make sure other history-like reads (member history, granted, ranking, reversals) use the same `HISTORY_COLUMNS` (`readHistoryEntry` already does). Add `"checkin"` to `POINTS_SOURCES` (same order as the check), and to `EARNING_SOURCES` automatically.
5. **Previous image and an unknown `checkin` source.** The old image's `pointsCopy.sources[source]` renders `undefined` and its `toHistoryItem` would set `date` from the `created_at` it receives. With the work-date start stored as `created_at`, the old image's `workDateUtc7(new Date(created_at))` gives the right day. But the old SQL returns `created_at` for unknown sources, which for UTC+7 midnight is the previous day 17:00 UTC (a time-of-day that is not a check-in time). So there is no leak, but the old image shows an undefined label. In the new image, make `sourceLabel` fall back (`?? "Check-in"` or a generic label) so a later contract step is safe. SIM-192 owns the real copy. Keeping the fallback in this ticket is cheap and covers the next rollback. Also note that Ming's R2 expand step lets the old image tolerate a source check that is wider than its list.
6. **R6/R7.** The settings routes already scope everything through `orgQuery`/`ctx.scope`, so the new columns inherit this. The only org source is the token (`ctx.scope`). `grantAuto` runs after the writes in the host transaction and returns no HTTP code, so R7 holds (auth codes only from `withAuth`, before any side effect). Do not add any 401/403 in the new path.
7. **No check-in times out.** The new rule's `ref` (work date) never leaves the server except as `date`. Return `createdAt: null` for `checkin`. Do not add the `checkin` presence time to `grantAuto` results, logs (`points_auto_failed` logs only source, code, constraint, which is fine) or the audit meta. Confirm `src/app/api/points/**` and reports still never select `presence.checked_in_at`.

## Risks
- Strict `hasExactKeys` on the PUT is the one breaking edge. Doing nothing means a 400 for old clients.
- A `checkin` row with `created_at = now()` would leak check-in time through ordering and the cursor (`history.ts:81`).
- `savePointsSettings` writes all keys (`settings-write.ts:73-79`). An old client that omitted new keys must not overwrite them with the defaults.
- The defaults mismatch: the three other rules default on, but `checkin` defaults off. The DB test that compares `POINTS_DEFAULTS` to the column defaults (`settings.ts:20`) must be updated.
- Existing orgs get `checkin_on = false` through the column default, so there is no back-fill and behaviour is unchanged.

## Open questions
- Is the PUT-with-optional-keys approach acceptable, or does Ming prefer a clean 16-key PUT plus the SIM-192 UI shipping in the same release?
- Should the public settings (`toPublicSettings`) expose `checkinOn` and `checkinPoints`? It currently exposes all non-limit keys. This follows the existing pattern and is likely fine.
- Should the old-image label fallback land here or in SIM-192? Recommended here.
