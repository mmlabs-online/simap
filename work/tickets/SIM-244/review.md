# Review — SIM-244

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 2545 files, no violations"
- `pnpm test` — exit 0, Test Files 1004 passed | 1 skipped; Tests 10604 passed | 7 skipped
- `pnpm build` — exit 0
- `pnpm test:db src/server/lottery src/app/api/lottery src/server/points` (local Postgres) — exit 0, Test Files 18 passed, Tests 406 passed (matches impl-log)

### Acceptance criteria
- [x] Enabled at 09:17:40 with 90 min → 10:48, 12:18, 13:48; with 1 min → 09:19, 09:20 — evidence: `schedule.test.ts › nextDrawAt › spec example 90 min` / `spec example 1 min` (exact ISO); `admin-settings.db.test.ts › schedule anchor (db) › enable sets anchor = a whole minute at or after the save, and the first draw = anchor + 90 min`, `› 1-minute enable ...`; all green.
- [x] Under 10 min closes 10 s before, 10 min or more 1 min before — evidence: `schedule.ts` `salesCloseMs` (`< SHORT_INTERVAL_MINUTES`); `schedule.test.ts › salesCloseMs / salesCloseAt › boundary` (1, 9 → 10 s; 10, 90, 1440 → 60 s) and `window edge`; `settle.ts` stores `salesCloseAt(drawAt, settings.interval_minutes)` per draw; `settle.db.test.ts › 1-minute interval stores sales_close_at = draw_at - 10 s`; `buy.db.test.ts › 10 s close: a buy 5 s before a 1-minute draw gets 409 draw_closed with next ...`.
- [x] Interval change keeps the open draw's time; next = that time + new interval — evidence: `schedule.test.ts › interval change 240 -> 1 keeps the open draw`; `admin-settings.db.test.ts › interval change: a selling draw anchors it; without one ceil(t); while disabled the anchor is untouched`; `settle.db.test.ts › 4 h -> 1 h on a legacy row: ... next one opens exactly 1 h after it`.
- [x] After an idle gap the next draw lands on an anchor slot, no empty draws — evidence: `schedule.test.ts › idle gap of 3 days at 1 min`; `settle.db.test.ts › idle gap: anchor 3 h ago, 1 min, old draw settled -> exactly one new draw on anchor + k x 1 min`.
- [x] Hours-only row keeps working; previous image can still read/write — evidence: `settle.db.test.ts › legacy row (minutes and anchor NULL) with an open draw: next draw = last draw_at + hours x 60`, `› legacy row, no draws`; `admin-settings.db.test.ts › the previous image's upsert still works on a row written by the new image`; `› writes hours only for legacy values: 90 keeps hours, 360 writes 6`. No migration; old columns untouched in shape.

Ming verification after merge (carry into the PR body):
- On the deployed image, an org enabled before the deploy keeps its draw times (no jump). Turning SiLoteri off and on gives a first draw one full interval after the save, on a whole minute.

### Issues
None.

### Scope
Every changed source file is in the plan's file list (`types.ts`, `schedule.ts`/test, `settings.ts`/test, `settle.ts`, new `anchor.ts`, `admin-settings.ts`, route + route test, `settings-write.ts`, the four DB tests, `src/test/db/lottery.ts`). `ticket.md` and work files are loop bookkeeping. No High path touched (no migration, no `auth*`, no `src/server/http/**`, no config/deploy files).

### Rules (CLAUDE.md)
No violations found.
- R1: lib files stay pure; `anchor.ts` starts with `import "server-only"`; points → lottery is server → server (allowed), documented in the `reanchorOnPointsOn` doc comment.
- R2: no schema change.
- R6: every new query goes through `orgQuery` with `org_id = $1` (`anchor.ts` `dbNow`, `sellingDrawAt`, update; `admin-settings.ts` minutes select).
- R7: no new 401/403; the `points_off` 409 still precedes any write.
- Lock order checked: the points save holds the `points_settings` row lock then waits for the lottery advisory lock; lottery paths read `points_settings` with plain selects only and no table has an FK to `points_settings`, so no deadlock cycle.

### Blockers from review agents
None.

### Nits (do not block)
- `admin-settings.ts` reads the effective minutes with a second `select` on `lottery_settings`; it could be folded into the existing settings read.
- `reanchorOnPointsOn` (`anchor.ts`) repeats `sellingDrawAt ?? ceilToMinute(t)` instead of calling `anchorOnSave({ enabling: true, ... })`; one source of the rule would be clearer.
- `dbNow` returns a JS Date truncated to milliseconds, so a save at hh:mm:00.0004 anchors at hh:mm (plan assumption 6; harmless).

### Follow-ups (out of scope)
- Rollout drift (OQ-322): during rollout the previous image aligns to 00:00 UTC+7 and ignores minutes/anchor; also a previous-image hours change on a row the new image wrote leaves `draw_interval_minutes` as is, so the new image keeps the minutes value. State both in the PR body.
