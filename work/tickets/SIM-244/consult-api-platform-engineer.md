# Consult: api-platform-engineer (SIM-244)

**SIM-244 consult (api / architecture / security), read-only. Nothing was edited or run.**

## Findings

**What is already in place**
- SIM-243's migration `/home/user/simap/db/migrations/20261217170000_lottery_interval_minutes.sql` is there. It adds nullable `draw_interval_minutes` (check 1–1440) and `schedule_anchor_at`, and backfills minutes = hours × 60.
- Hours and the old check are kept. Existing rows have a NULL anchor, and the migration says "how a NULL anchor is treated is SIM-244".

**What is still on the old rules**
- `src/lib/lottery/schedule.ts`: `nextDrawAt(now, intervalHours, after)` aligns to 00:00 UTC+7 and uses the fixed 60 s `LOTTERY_SALES_CLOSE_MS` (`src/lib/lottery/types.ts:6`). `salesCloseAt(drawAt)` has no window parameter. `isAlignedSlot` is defined but nothing outside tests uses it.
- `src/server/lottery/settle.ts`:
  - `SettingsRow` and the settings select (lines 47–103) read only `draw_interval_hours`.
  - The open step (lines 284–334) calls `nextDrawAt(t, hours, facts.after)` and `salesCloseAt(drawAt)`.
  - Each draw's `sales_close_at` is stored when the draw opens, so the "window fixed per draw" rule comes free.
- `src/server/lottery/buy.ts:170` and `:187` compare the stored `sales_close_at > clock_timestamp()`. `settleDue` (`settle.ts:347`) works the same way. None of these need a change for the 10 s window.
- `src/server/lottery/admin-settings.ts`:
  - `saveLotterySettings` upserts `draw_interval_hours` only.
  - Change detection is `old[k] !== put[k]` over the six keys, and the audit meta uses those keys.
  - The `LotterySettings` type, `LOTTERY_SETTINGS_COLUMNS`, `isLotteryInterval` and the validator `src/lib/validate/lottery-settings.ts` are hours-only. That is SIM-245's area.
- `src/server/lottery/state.ts:52` and `:256` publish `intervalHours`. SIM-245 owns the public `intervalMinutes`.
- The settings save never touches anchors.
- Points settings do not touch `lottery_settings`. "Points coming back on" therefore cannot be handled in the save path. It is only seen in `settleLocked`, through `pointsOn`.

## Recommendations

**1. Pure lib (`src/lib/lottery/schedule.ts`), with unit tests per the ticket's test plan**
- `salesCloseWindowMs(intervalMinutes)`: 10 000 ms under 10 minutes, else 60 000 ms. At 9 minutes it is 10 s. At 10 minutes it is 60 s.
- `salesCloseAt(drawAt, windowMs)`.
- `ceilToMinute(date)`: an exact minute stays as it is. 09:17:40 becomes 09:18:00.
- `nextDrawAt({ now, anchor, intervalMinutes, after })`:
  - `base = max(now + window, after)`. Return the first anchor + k × I that is strictly greater than `base`, with k ≥ 1: `k = max(1, floor((base − anchor) / I) + 1)`.
  - The `after` guard (latest draw time) and the idle-gap landing both come from this one formula. No catch-up draws, and the result is always on a slot.
  - The window is derived from the interval inside the function, and the caller stores both the time and the close.
- Constant `LEGACY_ANCHOR = 1969-12-31T17:00:00Z` (00:00 UTC+7 on the epoch day). For hour-multiple intervals, a NULL anchor then gives exactly the old alignment.
  - With a NULL anchor, use `LEGACY_ANCHOR` in memory and do not write it.
  - Old rows keep their draw times with no jump.
  - Any enable or interval change through the new image then sets a real anchor.
- Remove `isAlignedSlot`, or rewrite it for anchors if tests need it. Keep `LOTTERY_SALES_CLOSE_MS` only as the long window. The test helper `src/test/db/lottery.ts:61` defaults to it, so check that helper.
- Add `effectiveIntervalMinutes(minutes | null, hours)` = `minutes ?? hours × 60`.
- Add `legacyHoursFor(minutes)`: returns the hours value when minutes is 60 × one of `LOTTERY_INTERVALS` (1, 2, 3, 4, 6, 8, 12, 24), else `null`.

**2. Engine (`settle.ts`)**
- Select `coalesce(draw_interval_minutes, draw_interval_hours * 60) as interval_minutes` and `schedule_anchor_at`.
- Open step:
  - Use `nextDrawAt` with the anchor (or `LEGACY_ANCHOR` when NULL).
  - Store `salesCloseAt(drawAt, window(interval))`.
- Fresh-start detection, so that points coming back on (not a save) gets a new anchor, as the Schedule spec requires:
  - If the pass has no `due` rows, no open draw, and the anchor is null or not strictly after the latest `draw_at`, then set `schedule_anchor_at = ceilToMinute(t)` in this same locked transaction. Then open with it.
  - Why this works: while the engine runs normally there is always an open draw, because settling opens the next one in the same pass. "Nothing open and nothing due" therefore means SiLoteri or points were off.
  - Why the "not strictly after the latest draw" guard: the settings save sets anchor = ceil(now), which is after every prior draw. The settle that runs straight after the commit must not push it later by up to a minute.
  - The alternative is a hook in the points-settings writer. It is more invasive: another writer, it must take the lottery lock, and it is a bigger blast radius. I prefer the lazy rule.
- The null-anchor branch sits under the existing `for update` on the settings row, so there is no race. The existing per-org lock already covers it.

**3. Save path: minimal change that does not collide with SIM-245**
- Change the `saveLotterySettings` signature to take the intervals explicitly: `put: LotterySettings, intervalMinutes: number`.
  - For now the route (`src/app/api/lottery/settings/route.ts`) passes `put.intervalHours * 60`.
  - The API body, the validator and the `LotterySettings` type stay hours-based until SIM-245.
  - SIM-245 then only swaps the route and validator input to minutes. Server and DB tests do not change.
- In the transaction, read the old effective minutes (`coalesce(...)`) and compare them to the new minutes. Use this instead of `old.intervalHours !== put.intervalHours`, so the "no change = no write, no audit row" rule still holds.
- Audit (open question 2 below):
  - Keep `intervalHours` in `changed` while the API is hours-based.
  - Add `intervalMinutes` as a changed key only when it differs.
- Anchor, set in the same transaction when `put.enabled` and (enable transition OR minutes changed):
  - Look up a selling draw: `status='open' and sales_close_at > clock_timestamp()` (take the earliest).
  - If one exists, anchor = its `draw_at`. This covers an interval change and a re-enable with a pre-switch-off draw still selling.
  - Otherwise anchor = `ceilToMinute(clock_timestamp())`.
  - If SiLoteri is disabled and only the interval changes, do not touch the anchor. The next enable sets it.
  - Use DB `clock_timestamp()` as the engine does, not `Date.now()`.
- Write both `draw_interval_minutes` and (when `legacyHoursFor(minutes) != null`) `draw_interval_hours`, in one upsert:
  - `on conflict ... set draw_interval_hours = coalesce($h, lottery_settings.draw_interval_hours)`.
  - The insert branch needs a non-null hours (not-null column and old check): `coalesce($h, 4)`. This only matters for a first insert with a non-legacy value.
- The previous image can still read and write: it only uses hours, and new columns are unnamed in its SQL.
- `readLotteryAdmin` still returns hours. Until SIM-245 there is no path that creates non-hour minutes, so this is not visible.

**4. Test plan**
- Unit tests:
  - Anchor slots at 1 minute, 9 minutes, 10 minutes, 90 minutes and 24 h.
  - `ceilToMinute`.
  - An idle gap, and an interval change keeping the open draw's time (the next draw is that time + the new interval).
  - A cross-UTC+7-midnight slot sequence.
  - The window boundary at 9 and 10 minutes.
  - A NULL anchor equals the old 00:00 UTC+7 alignment (regression).
- DB tests (`pnpm test:db`):
  - Enable sets the anchor, and draws land at 10:48, 12:18, 13:48 for 09:17:40 with 90 minutes.
  - A 1-minute interval gives 09:19, 09:20 and so on.
  - Re-enable with a selling draw keeps its time and becomes the anchor.
  - An interval change keeps the open draw's time.
  - A points-off then points-on cycle gets a new anchor.
  - A buy after the 10 s close goes to the next draw.
  - A row with only hours (NULL anchor, NULL minutes) still opens aligned draws and survives a save.
  - The save writes hours only for legacy values.
  - A no-op save writes no audit row.
- Existing tests that assert 60 s windows or `intervalHours`: `settle.db.test.ts`, `admin-settings.db.test.ts`, `buy.db.test.ts`, `state.db.test.ts`.

## Risks
- **Rollout drift (accepted by OQ-322):** the old image writes hours and does not clear stale minutes. The new image reads minutes first, so an Admin change made by the old image is ignored until the next new-image save. The same applies to a stale anchor after an old-image enable. Document this in the PR. Do not add a trigger.
- **Stale hours:** if a non-hour value ever gets into minutes (SIM-245 not yet live), `GET` shows the stale hours. A PUT of "unchanged" hours would then overwrite minutes. Land SIM-245 right after, or do not expose non-hour values before it. Today it is unreachable.
- **Anchor reset race:** a fresh-start reset must not run after the save already set the anchor (see the guard in Recommendation 2). Without it, the first draw after enabling can slip by a minute.
- **Interval cut from long to short:**
  - The open draw (T) keeps its time and its stored 60 s close. The next draw opens at that close, so up to a minute of dead time before the first short draw. This is by spec.
  - The window used is the one for the interval at the moment the draw opens.
- **Load at 1-minute draws:** each browser calls settle at the countdown end. The existing try-lock makes losers return `settling: true`. No change is needed in this ticket, but the kiosk (SIM-246) must not poll harder.
- **High-path:** schema is unchanged (R2 fine), and R6 stays satisfied because every query is org-scoped. The anchor and settings writes go under the lottery lock. R7: the points-off refusal happens before any write, as today.

## Open questions
1. The audit `changed` key: keep `intervalHours` while the API is hours-based and add `intervalMinutes` only when the effective minutes differ, or switch to `intervalMinutes` now? Existing audit tests may assert `intervalHours`. My lean: keep both for now, and let SIM-245 move to minutes.
2. NULL-anchor legacy rows: the in-memory `LEGACY_ANCHOR` alignment (my recommendation), or persist the anchor from the latest draw's time on first engine pass? The in-memory option is simpler and writes nothing. It changes behaviour only if someone sets non-hour minutes without an anchor, which the save path prevents.
3. If the save finds a closed-but-unsettled pre-switch-off draw (not selling) at re-enable, anchor = save moment rounded up (per spec). The `after` guard keeps the new draw after that draw. Should the PR note this explicitly? Not blocking.
4. An exact whole-minute save moment (09:18:00.000): should the anchor stay put or move up a minute? The spec says "rounded up to the next whole minute", which I read as `ceil` (stays). Confirm.

Key files:
- `/home/user/simap/src/lib/lottery/schedule.ts`
- `/home/user/simap/src/lib/lottery/types.ts`
- `/home/user/simap/src/lib/lottery/settings.ts`
- `/home/user/simap/src/server/lottery/settle.ts`
- `/home/user/simap/src/server/lottery/admin-settings.ts`
- `/home/user/simap/src/app/api/lottery/settings/route.ts`
- `/home/user/simap/src/test/db/lottery.ts`
- `/home/user/simap/db/migrations/20261217170000_lottery_interval_minutes.sql`
