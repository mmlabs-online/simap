# Consult: software-architect (SIM-244)

## Consult (software architect): SIM-244, SiLoteri schedule counted from enabling, 10 s sales close (D222)

### Findings
1. **No new column is needed for the sales close.** `lottery_draws.sales_close_at timestamptz not null` already exists (`db/migrations/20261216110000_lottery_schema.sql:57`, with check `opened_at <= sales_close_at <= draw_at` at :75). `settleLocked` writes it when a draw opens (`src/server/lottery/settle.ts:315-323`, via `salesCloseAt(drawAt)`). Everything downstream reads the stored column: buy (`buy.ts:170,187`), state (`state.ts:107,123`), `settleDue` open_due (`settle.ts:356`), and the UI DTO, panel and sync (`panel.ts:32`, `lottery-sync.ts:68`). So "fixed per draw when it opens" is already true. The only change is to compute the window from the interval when the draw opens. GAM-07 (spec :3680) agrees: settings changes never touch an open draw's time or sales close.
2. **The schedule math today is all in one place.** `src/lib/lottery/schedule.ts` has `nextDrawAt(now, intervalHours, after)`, which aligns to 00:00 UTC+7, and `salesCloseAt` uses the constant `LOTTERY_SALES_CLOSE_MS = 60_000` (`types.ts:6`). `isAlignedSlot` is used only in tests (`schedule.test.ts`, `settle.db.test.ts:128,371`). The one caller of `nextDrawAt` is `settle.ts:302`. It passes `after = max(draw_at)` over all draws, which also protects the unique `(org_id, draw_at)`.
3. **No app code reads the new columns yet.** SIM-243 only shipped the migration. `settle.ts:49,92`, `state.ts:44,52,256`, `admin-settings.ts:99-110` and `lib/lottery/settings.ts:17` all read or write `draw_interval_hours` only.
4. **The public API still carries `intervalHours` only.** Validator: `lib/validate/lottery-settings.ts:41`, with `LOTTERY_INTERVALS`. SIM-245 adds minutes input and `intervalMinutes`. So in SIM-244 the only source of minutes is hours × 60, except for rollout drift.
5. **Turning points back on does not reach lottery code.** `savePointsSettings` (`src/server/points/settings-write.ts:52-92`) never touches `lottery_settings` and does not settle. The spec rule "points coming back on with SiLoteri on sets the anchor" (GAM-02 :3487) therefore needs a new write from the points save.
6. **`saveLotterySettings` already takes `lockLottery("wait")` and locks the settings row.** The route settles after commit. Change detection (`admin-settings.ts:94`) compares the API fields, which for the interval means the hours column.
7. **Buy after the close returns 409 `draw_closed` with `next`.** It does not move the purchase into the next draw (`buy.ts:176-199`). The ticket's DB test "a buy after the 10 s close goes to the next draw" should assert that 409 + `next` shape.

### Recommendations
**R-a. Pure lib (AC1, AC2, AC4; ticket scope bullet 1).** Replace `nextDrawAt` with minute-based, anchor-based functions in `src/lib/lottery/schedule.ts`:
- `salesCloseMs(intervalMinutes) = intervalMinutes < 10 ? 10_000 : 60_000`. Use the constants `LOTTERY_SALES_CLOSE_SHORT_MS` and `LOTTERY_SALES_CLOSE_MS`, and a named `SHORT_INTERVAL_MINUTES = 10` that SIM-245 and SIM-246 can reuse.
- `roundUpToMinute(t)`: a ceiling, so a time already on the whole minute stays as it is.
- `nextSlot({ now, anchor, intervalMinutes, after })`: `base = max(now + salesCloseMs(I), after ?? -inf)`, `k = max(1, floor((base - anchor) / I) + 1)`, result `anchor + k × I`. The slot is strictly greater than `base`, so a slot exactly at the window edge is skipped.
  - Closed form, no loop, so a long idle gap at 1 minute is O(1) (AC4).
  - `k ≥ 1` keeps the first draw at least one interval after the anchor.
  - Keep the `after` guard. It covers a closing pre-switch-off draw and the unique `draw_at`.
- `salesCloseAt(drawAt, intervalMinutes)`.
- `anchorOnSave(...)`: a pure decision used by both save paths. Inputs: old and new enabled, old and new effective minutes, save time `t`, the selling draw's `draw_at` or null. Rules:
  - Enable, re-enable or points coming back on: the selling draw's time if there is one, else `roundUpToMinute(t)`.
  - Interval change while enabled: the selling draw's time if there is one, else `roundUpToMinute(t)`.
  - Otherwise: unchanged.
  - When enable and an interval change come together, the enable rule applies (the outcome is the same).
- Drop `isAlignedSlot` and the UTC+7 constant once tests stop using them.
- Unit tests:
  - 09:17:40 with 90 min gives 10:48, 12:18, 13:48; with 1 min gives 09:19, 09:20.
  - 9, 10 and 24 h intervals.
  - Saving exactly on a minute (ceiling).
  - Close boundaries at 9 and 10 min (`now + window == slot` is skipped).
  - An idle gap of days at 1 min.
  - An interval change from 240 to 1 keeps the open draw and the next draw is open + 1 min.
  - 23:59 UTC+7 with 90 min crosses midnight to 01:29 with no realignment.
  - `after` past the next slot.

**R-b. Effective interval and anchor in the server (scope bullet 2, AC5).**
- Every read uses `coalesce(draw_interval_minutes, draw_interval_hours * 60)`. Settle and state also select `schedule_anchor_at`.
- In `settleLocked`, effective anchor = `coalesce(schedule_anchor_at, max(draw_at), roundUpToMinute(t))`.
  - For existing enabled orgs (anchor NULL), the last draw is on the old aligned grid. With the backfilled minutes this reproduces exactly the old slots, so nothing jumps at deploy. It also matches the D222 rule that "the open draw's time becomes the anchor".
  - Do not backfill and do not persist the derived anchor from settle. Derivation is stable, and once any new-image save sets an anchor it is never NULL again.
- `sales_close_at = salesCloseAt(slot, effectiveMinutes)` when the draw opens. Keep the existing `opened_at <= sales_close_at` check (it holds because slot > t + window).

**R-c. Settings save (scope bullets 2 and 3, AC3, AC5).** Inside the existing lock and transaction in `saveLotterySettings`:
- Read `t` from `clock_timestamp()`, the same clock settle uses. Do not use JS `Date.now()` or `now()`.
- Read the selling draw: `status='open' and sales_close_at > t order by draw_no limit 1`.
- Compute `anchorOnSave` and write `draw_interval_minutes` on every row write.
- Write `draw_interval_hours` only when minutes / 60 is in `LOTTERY_INTERVALS`; otherwise keep the stored value. Use a pure helper `legacyHoursFor(minutes): number | null` so SIM-245 only has to wire the input.
- Compare the old and new **effective minutes** to detect an interval change, not the hours column. Otherwise a drifted row (old image set hours 6, minutes still 240) that an Admin re-saves as 6 counts as "unchanged" and minutes stays stale for good.
- Leave the anchor out of the audit `changed` map. It is engine state, like `carried_jackpot`.
- Keep the API contract as hours in SIM-244 (SIM-245 owns the contract).

**R-d. Points coming back on (scope bullet 2).**
- Add a small lottery server function, e.g. `reanchorOnPointsOn(c, scope)` in `src/server/lottery/`. Call it from `savePointsSettings` in the same transaction when `enabled` goes false → true.
- It does `update lottery_settings set schedule_anchor_at = $anchor where org_id = $1 and enabled`, with the same selling-draw rule. No insert.
- Server → server imports are allowed by R1. Name the coupling in the plan.
- Lock check: no lottery path locks `points_settings` rows (settle and buy read them without a lock). So taking the `points_settings` row lock and then the `lottery_settings` row lock cannot deadlock. For uniformity, the function may take `lockLottery(c, scope, "wait")` first.
- Do not trigger a settle. The next request opens the draw lazily on an anchor slot.

**R-e. DB tests (test plan).**
- Enable sets the anchor to the rounded-up time and the first draw is anchor + I.
- Re-enable with a still-selling pre-switch-off draw: anchor = that draw's `draw_at`, and no new draw while it sells.
- Re-enable while the old draw is in its close window: next slot > its `draw_at`.
- Interval change with and without a selling draw.
- Points going off → on resets the anchor.
- Legacy row (hours only, minutes NULL, anchor NULL) with an open aligned draw: the next draw = last + hours × 60.
- 1-minute draw: `sales_close_at = draw_at - 10 s`, and a buy after that gets 409 `draw_closed` with `next`.
- Previous-image upsert SQL (copy of `admin-settings.ts:99-107`) still works on a row written by the new image.
- `src/test/db/lottery.ts`: add optional `intervalMinutes` / `anchorAt`. The `-60_000` default (line 83) stays valid for intervals of 10 minutes or more.

### Risks
1. **Rollout drift (accepted by OQ-322).** While both images run, the old image computes aligned slots from hours and ignores the anchor. An old-image enable leaves a stale or NULL anchor, so the new image keeps the previous grid instead of "from enable". Draws stay valid either way:
   - `after` prevents collisions.
   - The old image reads `sales_close_at` from the row, so a 10 s draw written by the new image is handled correctly by the old one.

   The ticket should document this drift.
2. **Points save now writes `lottery_settings`.** This is a new cross-module write, a small coupling. The alternatives are worse: deriving it lazily cannot tell an idle gap from a re-enable, because after a settle pass both look like "no open draw".
3. **Clock precision.** node-pg truncates `timestamptz` microseconds to milliseconds, so a save at xx:yy:00.0004 rounds to xx:yy:00 instead of xx:yy+1. This is harmless (the first slot is still more than the window away) but should be known.
4. **Settle/buy gap at 10 s.** `settleLocked` captures `t` once, while buy re-reads `clock_timestamp()`. If the close passes between the two, a buy can get `draw_closed` with `next: null`. This already exists at 60 s; it is slightly more likely at 10 s with 1-minute draws. Low impact (the client re-reads).
5. **Interval change to a short interval waits.** Going from 24 h to 1 min keeps the open 24 h draw, so the first 1-minute draw can be up to 24 h away. Accepted in OQ-321. The SIM-245 UI should not imply the change is immediate.
6. **Volume and notifications at 1 minute.** Load is bounded by lazy opening (OQ-326, OQ-327). Nothing new in this ticket.

### Open questions
1. **Rounding on an exact minute.** The spec says "rounded up to the next whole minute". The recommended reading is a ceiling (09:18:00.000 stays 09:18), not "always the following minute". The 09:17:40 example does not settle it. The plan should state it.
2. **Points back on while a draw is still selling.** Should the rule "a still-selling pre-switch-off draw becomes the anchor" also apply when points come back on, not only when SiLoteri is re-enabled? Recommended yes, the same `anchorOnSave` path. The spec groups points-on with re-enable.
3. **NULL anchor fallback.** Is `coalesce(anchor, max(draw_at), round-up(now))` acceptable? The alternative is a one-off backfill in a migration (anchor = the current open `draw_at`). That would be a High-path migration and is not needed.

Files: /home/user/simap/src/lib/lottery/schedule.ts, /home/user/simap/src/lib/lottery/types.ts, /home/user/simap/src/lib/lottery/settings.ts, /home/user/simap/src/server/lottery/settle.ts, /home/user/simap/src/server/lottery/admin-settings.ts, /home/user/simap/src/server/lottery/state.ts, /home/user/simap/src/server/lottery/buy.ts, /home/user/simap/src/server/points/settings-write.ts, /home/user/simap/src/test/db/lottery.ts, /home/user/simap/db/migrations/20261217170000_lottery_interval_minutes.sql, /home/user/simap/db/migrations/20261216110000_lottery_schema.sql
