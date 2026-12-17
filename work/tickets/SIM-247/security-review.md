# SIM-247 — security review (attempt 1)

Agent: security-ai-generated-code-auditor. Scope: commit 6cddde72 (step 1, app-only).

**Verdict: no blocking issues.**

## Checked
- R6: `orgQuery` (src/server/http/org-scope.ts:21-24) binds the token org as `$1`. The renumbered upsert in
  src/server/lottery/admin-settings.ts:120-144 maps $2..$9 one-to-one to enabled, ticket_price, starting_jackpot,
  show_winner_names, two_digit_prize, updated_by, draw_interval_minutes, schedule_anchor_at; `org_id` only from `$1`.
  Reads in admin-settings.ts:34,98, settle.ts:93-95 and state.ts:52-57 are scoped by `org_id = $1`.
- R7: no auth code changed; the only refusal in the save is the domain code `points_off`, before any write.
- SQL injection: all values bound; `LOTTERY_SETTINGS_SELECT` (src/lib/lottery/settings.ts:29-35) is built from constants only.
- Secrets: none; no env or config change.
- Public state: `LotteryStateDto.settings` (src/lib/lottery/types.ts:109-114) only lost `intervalHours`.

## Notes (non-blocking)
- src/ui/points/points-member-api.ts:187-188 checks only `Number.isInteger(intervalMinutes)`, not 1..1440; display-only, not in plan.
- An org with no settings row has NULL minutes until SIM-247.1; every read path coalesces to 240.

## Follow-up
- SIM-247.1 (contract migration, High): re-run the security review (lock_timeout, constraint name, rollback note).
