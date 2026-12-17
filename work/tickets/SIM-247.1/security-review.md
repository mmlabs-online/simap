# SIM-247.1 — security review (attempt 1)

Agent: security-ai-generated-code-auditor. Scope: commit 3124dfeb.

**Verdict: no blocking issues.**

## Checked
- Migration `db/migrations/20261217200000_lottery_interval_contract.sql`: `set local lock_timeout = '5s'` (L12) inside the
  migrator's per-file transaction; backfill, default, not null and both drops (L14-18) are atomic; no transaction-control
  statements.
- `lottery_settings_interval_check` matches `20261216110000_lottery_schema.sql:44`; dropped without IF EXISTS/CASCADE
  (fails loudly). `lottery_settings_interval_minutes_check` untouched. No view/index/trigger/function depends on
  `draw_interval_hours`.
- Only `draw_interval_hours` is lost (intended); forward-only undo documented in the header (L9-11) and
  README (L499-506), plus "never roll back below the SIM-247 image".
- R6: settle.ts:90-95, state.ts:42-57 and admin-settings.ts:34,98 (via `LOTTERY_SETTINGS_SELECT`, constant) all scoped by
  `org_id = $1` through `orgQuery`. No auth/route/import change (R1, R7 unaffected).
- No secrets; default 240 matches the app's no-row defaults and the 1..1440 check.

## Notes (non-blocking)
- L14 backfills 240, not hours × 60: a NULL-minutes row with hours ≠ 4 would lose that trace. The live SIM-247 image
  already shows 240 for it, so no user-visible change. Optional pre-merge check:
  `select count(*) from lottery_settings where draw_interval_minutes is null and draw_interval_hours <> 4;` (expect 0).
- A concurrent settle `for update` can make the migration hit lock_timeout/deadlock; the whole transaction rolls back
  and a re-run of the deploy fixes it.
