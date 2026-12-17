Status: READY

# Plan — SIM-244: SiLoteri schedule counted from enabling; 10-second sales close under 10 minutes (GAM-02, D222)

## Scope summary
Spec `docs/spec-v1.md` GAM-02 *Schedule* (lines 3484–3495):
> "Draw times are the **schedule anchor** + a whole number (1 or more) of draw intervals. The anchor is set to the save
> moment, rounded up to the next whole minute (OQ-321), when the Admin turns SiLoteri on (also a re-enable, or points
> coming back on with SiLoteri on); on an interval change it is set to the open draw's time (or the save moment, rounded
> up to the minute, when no draw is selling), so the open draw keeps its time (GAM-07). [...] enabled at 09:17:40 with
> 1 h 30 min → anchor 09:18, draws 10:48, 12:18, 13:48, …; with 1 minute → 09:19, 09:20, …). A new draw takes the first
> anchor slot more than the sales-close window away. A gap with no request opens no draws in between [...], but the next
> draw still lands on an anchor slot. **Sales close** (D222) **10 seconds** before the draw time when the draw's
> interval is under 10 minutes, else **1 minute** before (OQ-261); the window is fixed per draw when it opens. At the
> close the next draw opens for sales, so a purchase after the close goes to the next draw."

GAM-02 *Off* (3542–3545): "re-enabling sets a new schedule anchor and opens a draw one interval later [...] If a draw
from before the switch-off is still before its sales close at re-enable, it sells again and the anchor is its draw time
instead (OQ-321)."

GAM-01 (3464–3466): "A new interval (D222, OQ-321) keeps the open draw's time; the new spacing counts from that draw time
(the next draw is the open draw's time + the new interval), or from the save moment when no draw is selling."

GAM-02 *Migration* (3556–3557): "The new image reads minutes (falling back to hours × 60) and also writes hours when the
new interval is one of the old allowed values, else leaves hours as it was."

GAM-02 *Short intervals* (3550–3553): lazy opening, no catch-up draws, one settle per org under the lock.

OQ-321 (5167–5174, accepted), OQ-322 (5175–5180, accepted: "During the rollout an old image may open a draw on the old
aligned slots; accepted"). D222 (`work/decisions.md:229`): "(2) Sales close 10 seconds before the draw when the interval
is under 10 minutes [...] (3) Draw times are no longer aligned to 00:00 UTC+7: they are counted from the moment the Admin
turns SiLoteri on (or the interval change takes effect)".

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Enabled at 09:17:40 with 90 minutes → draws 10:48, 12:18, 13:48; with 1 minute → 09:19, 09:20, … | `schedule.test.ts › nextDrawAt › spec example 90 min` and `› spec example 1 min` (exact ISO strings); `admin-settings.db.test.ts › anchor › enable sets anchor = ceil(save) and the first draw = anchor + interval` |
| 2 | Interval under 10 min closes sales 10 s before; at 10 min or more, 1 minute before | `schedule.test.ts › salesCloseMs boundary 9/10 min`; `settle.db.test.ts › short interval › 1-minute draw stores sales_close_at = draw_at − 10 s`; `buy.db.test.ts › 10 s close › buy after the close gets 409 draw_closed with next` |
| 3 | Changing the interval keeps the open draw's time; next draw = that time + new interval | `schedule.test.ts › interval change 240 → 1 keeps open draw`; `admin-settings.db.test.ts › anchor › interval change with a selling draw anchors on its draw_at`; `settle.db.test.ts › interval change (db)` (rewritten: next = before + new interval exactly) |
| 4 | After an idle gap the next draw opens on an anchor slot, no empty draws between | `schedule.test.ts › idle gap of 3 days at 1 min lands on a slot`; `settle.db.test.ts › idle gap › one new draw, on anchor + k × I` |
| 5 | Hours-only row (anchor null) keeps working; previous image can still read and write settings | `settle.db.test.ts › legacy row (minutes and anchor NULL) › next draw = last draw_at + hours × 60`; `admin-settings.db.test.ts › previous-image upsert works on a row the new image wrote` (old SQL copied from `admin-settings.ts:99-107`); `pnpm test:db` green |

All Checks green: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`, `pnpm test:db` (CI).

## Ming verification after merge
- On the deployed image: an org that was enabled before the deploy keeps its draw times (no jump at deploy). Turning SiLoteri off and on gives a first draw one full interval after the save, on a whole minute.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/lottery/types.ts` | Add `LOTTERY_SALES_CLOSE_SHORT_MS = 10_000`, `SHORT_INTERVAL_MINUTES = 10`; keep `LOTTERY_SALES_CLOSE_MS = 60_000` (the long window) | Sales-close rule (D222 (2)) | No |
| `src/lib/lottery/schedule.ts` | Rewrite: `salesCloseMs`, `salesCloseAt(drawAt, intervalMinutes)`, `ceilToMinute`, `nextDrawAt({now, anchor, intervalMinutes, after})`, `effectiveAnchor`, `anchorOnSave`; remove `isAlignedSlot` and `UTC7_MS` | Pure schedule logic (CLAUDE rule: pure logic first) | No |
| `src/lib/lottery/schedule.test.ts` | Rewrite for the anchor model | Unit tests per ticket test plan / spec *Tests* (3559–3561) | No |
| `src/lib/lottery/settings.ts` | Add `effectiveIntervalMinutes(minutes, hours)` and `legacyHoursFor(minutes)`; `LOTTERY_SETTINGS_COLUMNS` and `LotterySettings` unchanged (SIM-245) | Read/write rule of *Migration* | No |
| `src/lib/lottery/settings.test.ts` (create if absent, else extend) | Tests for the two helpers | R5 | No |
| `src/server/lottery/settle.ts` | `SettingsRow` + select (lines 47–103): `coalesce(draw_interval_minutes, draw_interval_hours * 60) as interval_minutes, schedule_anchor_at`; open step (284–334): `nextDrawAt` with `effectiveAnchor(anchor, facts.after, t)` and `salesCloseAt(drawAt, intervalMinutes)` | Engine uses anchor + minute interval | No |
| `src/server/lottery/anchor.ts` (new) | `sellingDrawAt(c, scope, t)` (earliest `status='open' and sales_close_at > t`), `dbNow(c, scope)` (`clock_timestamp()`), `reanchorOnPointsOn(c, scope)` | Shared by both save paths; the points-on rule | No |
| `src/server/lottery/admin-settings.ts` | `saveLotterySettings(pool, scope, actorSub, put, intervalMinutes)`: effective-minutes change detection, anchor write, minutes + conditional hours upsert, audit key `intervalMinutes` | Scope bullets 2 and 3 | No |
| `src/app/api/lottery/settings/route.ts` | Line 49: pass `v.value.intervalHours * 60` as `intervalMinutes` | API stays hours-based until SIM-245 | No |
| `src/app/api/lottery/settings/route.test.ts` | Assert the 5th argument (`mock.calls[0]![4]`) = hours × 60 | Covers the route change | No |
| `src/server/points/settings-write.ts` | In `savePointsSettings`, after the update, when `!old.enabled && next.enabled` call `reanchorOnPointsOn(c, scope)` in the same transaction | Spec *Schedule*: "points coming back on with SiLoteri on" | No |
| `src/server/points/settings-write.db.test.ts` | Points off → on re-anchors an enabled SiLoteri; a disabled SiLoteri row is untouched; no lottery row is not created | Covers the hook | No |
| `src/server/lottery/settle.db.test.ts` | Drop `isAlignedSlot` (lines 5, 128, 371); rewrite the first-enable (≈128) and interval-change (355–374) assertions; add short-interval, idle-gap, legacy-row tests | Existing tests use the removed alignment | No |
| `src/server/lottery/admin-settings.db.test.ts` | Update helper at line 49 to pass `intervalMinutes`; add anchor, hours-write, no-op and previous-image tests | Save path | No |
| `src/server/lottery/buy.db.test.ts` | Add the 10 s close test | AC2 | No |
| `src/test/db/lottery.ts` | `LotterySettingsOpts`: optional `intervalMinutes`, `anchorAt` (sent only when set, like `twoDigitPrize`); fix the `insertDraw` doc comment (line 61) | Tests need minute rows and anchors | No |

**High paths:** none. No file matches `db/migrations/**`, `**/*.sql`, `src/server/**/auth*`, `**/config.*`, `src/server/http/**` or the deploy paths in `.claude/loop.config.md`. The ticket area `security` still triggers `security-ai-generated-code-auditor` at review (changes under `src/server/`).

## Data model / migration
None. Uses the SIM-243 columns from `db/migrations/20261217170000_lottery_interval_minutes.sql`: `lottery_settings.draw_interval_minutes integer null check 1–1440` and `schedule_anchor_at timestamptz null`. `lottery_draws.sales_close_at` already exists and is stored per draw (`20261216110000_lottery_schema.sql:57`, check at :75). No backfill of the anchor (see Approach 3).

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PUT | `/api/lottery/settings` | Unchanged (hours) | Unchanged | Unchanged (200, 400, 409 `points_off`, 422 `invalid_settings`) | Admin, unchanged |
| PUT | `/api/admin/points/settings` | Unchanged | Unchanged | Unchanged | Admin, unchanged |

No contract change. Side effects only: the SiLoteri save now writes `draw_interval_minutes` and sometimes `schedule_anchor_at`. The points save, when points go from off to on, sets `schedule_anchor_at` on an enabled SiLoteri row. `intervalMinutes` in the public API is SIM-245.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `schedule.test.ts › ceilToMinute` 09:17:40 → 09:18:00; 09:18:00.000 stays; 09:18:00.001 → 09:19 | Rounding (OQ-321) |
| `schedule.test.ts › nextDrawAt › spec example 90 min` anchor 09:18 (UTC+7) → 10:48, then with `after` → 12:18, 13:48 | AC1 |
| `schedule.test.ts › nextDrawAt › spec example 1 min` → 09:19, 09:20 | AC1 |
| `schedule.test.ts › nextDrawAt › 9 min, 10 min, 24 h` first slot = anchor + I; k ≥ 1 even when now < anchor | Spec *Tests* |
| `schedule.test.ts › salesCloseMs boundary` 1 and 9 min → 10 000; 10, 90, 1440 min → 60 000 | AC2 |
| `schedule.test.ts › window edge` a slot exactly `now + window` away is skipped (at 9 min with 10 s, at 10 min with 60 s) | "more than the sales-close window away" |
| `schedule.test.ts › idle gap` anchor + 3 days later at 1 min → one slot, on the grid, strictly > now + 10 s; O(1) | AC4 |
| `schedule.test.ts › interval change 240 → 1` anchor = open draw T, after = T, now = T − 60 s → T + 1 min | AC3 |
| `schedule.test.ts › across UTC+7 midnight` anchor 23:59 UTC+7, 90 min → 01:29 next day, no realignment | Domain focus UTC vs UTC+7 |
| `schedule.test.ts › after guard` after beyond the next slot → first slot strictly after `after` | Unique (org, draw_at) |
| `schedule.test.ts › effectiveAnchor` anchor wins; NULL anchor → `after`; both NULL → ceil(now) | AC5 |
| `schedule.test.ts › anchorOnSave` enabling → selling draw time or ceil(t); enabled interval change → same; disabled interval change → null; no change → null | Anchor rules |
| `settings.test.ts › effectiveIntervalMinutes / legacyHoursFor` (60→1, 90→null, 360→6, 300→null, 1440→24) | Migration read/write rule |
| `admin-settings.db.test.ts › enable sets anchor = ceil(clock) and first draw = anchor + 90 min` (set interval 90 via `intervalMinutes` argument) | AC1 (DB) |
| `admin-settings.db.test.ts › 1-minute enable → first draw anchor + 1 min, sales_close_at = draw_at − 10 s` | AC1, AC2 |
| `admin-settings.db.test.ts › re-enable with a still-selling pre-switch-off draw: anchor = its draw_at, no new draw while it sells` | *Off*, OQ-321 |
| `admin-settings.db.test.ts › re-enable with a closed-but-unsettled draw: anchor = ceil(t), next draw > that draw` | *Off* |
| `admin-settings.db.test.ts › interval change with a selling draw anchors on it; without one on ceil(t); while disabled the anchor is untouched` | AC3 |
| `admin-settings.db.test.ts › writes hours only for legacy values` (minutes 90 → hours kept; 360 → hours 6) | *Migration* |
| `admin-settings.db.test.ts › drifted row (hours 6, minutes 240) re-saved as 6 h writes minutes 360 and audits intervalMinutes` | Change detection on effective minutes |
| `admin-settings.db.test.ts › no-op save writes no row change and no audit row` (existing test kept green) | SYS-03 |
| `admin-settings.db.test.ts › previous-image upsert works on a row written by the new image` | AC5 |
| `settle.db.test.ts › legacy row (minutes NULL, anchor NULL) with an open aligned draw: next draw = last draw_at + hours × 60` | AC5, no jump at deploy |
| `settle.db.test.ts › legacy row, no draws: first draw = ceil(t) + interval` | AC5 |
| `settle.db.test.ts › idle gap: anchor 3 h ago, 1 min, old draw settled → exactly one new draw on anchor + k × 1 min` | AC4 |
| `settle.db.test.ts › interval change (db)` rewritten: next = before + 1 h exactly | AC3 |
| `buy.db.test.ts › 10 s close › buy 5 s before a 1-minute draw gets 409 draw_closed with next` (`buy.ts:176-199` shape) | AC2 / "goes to the next draw" |
| `settings-write.db.test.ts › points off → on with SiLoteri on sets anchor = ceil(t)`; `› with a selling draw → its draw_at`; `› SiLoteri off → anchor unchanged`; `› no lottery row → none created` | Points-on rule |
| `route.test.ts › PUT passes intervalHours × 60` | Route wiring |

## Approach
1. **Lib (`src/lib/lottery/`).**
   - `salesCloseMs(I) = I < SHORT_INTERVAL_MINUTES ? 10_000 : 60_000`; `salesCloseAt(drawAt, I)`.
   - `ceilToMinute(t)`: ceiling; an exact whole minute stays.
   - `nextDrawAt({ now, anchor, intervalMinutes: I, after })`: `base = max(now + salesCloseMs(I), after ?? −∞)`; `k = max(1, floor((base − anchor) / I) + 1)`; return `anchor + k × I`. Closed form, strictly > base, k ≥ 1. This one formula gives the first-after-enable draw, the idle-gap landing (no catch-up) and the interval-change rule.
   - `effectiveAnchor(anchor, after, now) = anchor ?? after ?? ceilToMinute(now)`.
   - `anchorOnSave({ enabling, intervalChanged, enabledAfter, sellingDrawAt, now })`: if `enabling` or (`enabledAfter` and `intervalChanged`) → `sellingDrawAt ?? ceilToMinute(now)`, else `null` (unchanged).
   - `effectiveIntervalMinutes(m, h) = m ?? h × 60`; `legacyHoursFor(m)` = `m / 60` when it is in `LOTTERY_INTERVALS`, else `null`.
2. **Engine (`settle.ts`).** Select `coalesce(draw_interval_minutes, draw_interval_hours * 60)::int as interval_minutes, schedule_anchor_at` under the existing `for update`. Default row (no settings) uses 240. In the open step, compute `drawAt = nextDrawAt({ now: t, anchor: effectiveAnchor(s.schedule_anchor_at, facts.after, t), intervalMinutes, after: facts.after })` and store `salesCloseAt(drawAt, intervalMinutes)`. The window is fixed per draw because `sales_close_at` is stored when the draw opens. `buy.ts:170,187`, `state.ts` and `settleDue` read the stored column and need no change. The `opened_at ≤ sales_close_at` check holds because the slot is more than `now + window` away. The settle never writes the anchor.
3. **NULL-anchor fallback (consults disagree; chosen: software-architect's `anchor ?? max(draw_at) ?? ceil(now)`, not stored).** Why:
   - The spec says the schedule "replaces the 00:00 UTC+7 alignment of OQ-267" (3484) and D222 (3) says draws are "no longer aligned to 00:00 UTC+7". A `LEGACY_ANCHOR` at epoch midnight UTC+7 would keep that grid as a hidden rule in the code.
   - Using the latest draw's time is the spec's own interval-change rule ("set to the open draw's time", 3487). For every existing row (hours-multiple interval, draws on the old grid) it gives exactly the old slots, so nothing jumps at deploy, the same outcome as the legacy-anchor option.
   - With no draws at all (a row enabled by the previous image during the rollout) it gives "counted from now, rounded up", which is the spec rule, not the old grid.
   - Nothing is written, so no migration (no High path) and no settle-side writes. Every new-image enable or interval change stores a real anchor, so the fallback dies out.
4. **Save path (`admin-settings.ts`)**, inside the existing `lockLottery("wait")` and the row `for update`:
   - Also select `coalesce(draw_interval_minutes, draw_interval_hours * 60) as minutes` and `t = clock_timestamp()` (the DB clock the engine uses, not `Date.now()`).
   - Keep the points-off refusal before any write (R7 unchanged: it is a 409 domain refusal).
   - `changed` = the existing six-key diff, plus `intervalMinutes: { old, new }` when the effective minutes differ. Comparing effective minutes (not hours) fixes a drifted row. Anchor not audited (engine state, like `carried_jackpot`). No change → return, as today.
   - `enabling = put.enabled && !old.enabled`; `intervalChanged = oldMinutes !== intervalMinutes`; when `enabling || (put.enabled && intervalChanged)` read `sellingDrawAt(c, scope, t)` and take `anchorOnSave(...)`.
   - One upsert: write `draw_interval_minutes = $m`; `draw_interval_hours = coalesce($h, lottery_settings.draw_interval_hours)` on conflict and `coalesce($h, 4)` on insert (`$h = legacyHoursFor(m)`); `schedule_anchor_at = coalesce($anchor, lottery_settings.schedule_anchor_at)` on conflict, `$anchor` on insert.
   - The route passes `v.value.intervalHours * 60`. SIM-245 swaps only the route/validator input.
5. **Points coming back on (chosen: software-architect's hook in the points save, not api-platform-engineer's lazy fresh-start detection in settle).** Why:
   - The spec sets the anchor to "the save moment, rounded up [...] when [...] points coming back on with SiLoteri on" (3486–3487). The lazy rule would use the first SiLoteri request after the save, which can be hours later, and the grid would then not count from the save.
   - The lazy rule also depends on an engine invariant ("nothing open and nothing due means it was off") and needs an extra guard against moving an anchor the save just set.
   - The hook is one call in one transaction and easy to test.
   - Implementation: `reanchorOnPointsOn(c, scope)` in `src/server/lottery/anchor.ts`. It takes `lockLottery(c, scope, "wait")`, reads `t = clock_timestamp()` and `sellingDrawAt`, then `update lottery_settings set schedule_anchor_at = $2 where org_id = $1 and enabled` (no insert). It does not settle; the next request opens the draw lazily on the slot.
   - Called from `savePointsSettings` after the update when `!old.enabled && next.enabled`.
   - Lock order: the points save holds the `points_settings` row lock and then waits for the lottery advisory lock. No lottery path locks `points_settings` rows: `settle.ts:109` and `buy.ts:154` use plain selects. So the order cannot deadlock.
   - Server → server import is allowed by R1. Record this new coupling (points → lottery) in a doc comment.
   - A still-selling pre-switch-off draw at points-on also becomes the anchor. The spec groups points-on with re-enable (*Off*, 3538–3545: "Disabling SiLoteri or points ...").
6. **Rules.**
   - R1: lib stays pure, and server files keep `import "server-only"`.
   - R2: no schema change.
   - R6: every new query is `orgQuery`-scoped with `org_id = $1`.
   - R7: no new 401/403, and refusals still happen before writes.
   - R3: nothing new.
   - R4: the API, validator, state DTO and UI stay as they are (SIM-245/246).

## Specialist input used
- api-platform-engineer:
  - Adopted: lib function shapes and the closed-form `k` formula, `legacyHoursFor` / `effectiveIntervalMinutes`, the explicit `intervalMinutes` parameter on `saveLotterySettings` with the route passing hours × 60, the `coalesce($h, …)` upsert, DB-clock use, and the audit `intervalMinutes` key next to `intervalHours` (their Q1).
  - Rejected: the in-memory `LEGACY_ANCHOR` (Approach 3) and the lazy fresh-start re-anchor in settle (Approach 5).
- software-architect:
  - Adopted: the per-draw stored `sales_close_at` finding, `salesCloseMs` / `SHORT_INTERVAL_MINUTES`, `anchorOnSave` as a pure decision, the NULL-anchor fallback `anchor ?? max(draw_at) ?? ceil(now)` with no write, effective-minutes change detection, the anchor left out of the audit, the points-save hook with lock-order reasoning, and the DB test list.
  - Also adopted: finding 7, so the "buy after close goes to next draw" test asserts the existing 409 `draw_closed` + `next` shape.
- Both: no migration. Rollout drift is accepted under OQ-322 and goes in the PR body.

## Assumptions
1. SIM-243 is merged (its migration is in the repo). The board row still says BACKLOG; the orchestrator updates it.
2. "Rounded up to the next whole minute" = ceiling: a save at exactly hh:mm:00.000 keeps hh:mm. The first draw is still a full interval away. Both consults read it this way.
3. An interval change while SiLoteri is off does not touch the anchor; the next enable sets it (same outcome).
4. A first insert with a non-legacy minutes value writes hours = 4 (not-null column). This is unreachable until SIM-245.
5. Audit `changed` keeps `intervalHours` (API-facing) and adds `intervalMinutes` only when the effective minutes differ. SIM-245 can drop `intervalHours` from the diff.
6. node-pg truncates microseconds: a save at hh:mm:00.0004 anchors at hh:mm. This is harmless.
7. Hotspots: SIM-245 (BACKLOG) will edit `admin-settings.ts`, `route.ts`, `src/lib/lottery/settings.ts`. SIM-246 will read `SHORT_INTERVAL_MINUTES`. No open IN_PROGRESS/REVIEW/DONE ticket edits these files today. SIM-229.3 (IN_PROGRESS) does not overlap.
8. Rollout drift (OQ-322): while both images run, the old image aligns to 00:00 UTC+7 and ignores the anchor and minutes. The PR body documents this.

### For Ming to confirm (non-blocking; defaults are used)
1. Points coming back on while SiLoteri is on re-anchors at the points save moment (via the points settings save). Default: yes, as the spec reads.
2. A draw still selling when points come back on becomes the anchor, as on a SiLoteri re-enable. Default: yes.
3. A save at exactly a whole minute keeps that minute as the anchor (ceiling). Default: yes.
4. Orgs enabled before the deploy keep their current draw times (next = last draw + interval) until the next enable or interval change. Default: yes.

## Blocking questions
None.

## Split proposal
None. Estimated ~350 changed lines, about half of them tests. If the implementer goes over ~400, the points-on hook (`anchor.ts` `reanchorOnPointsOn`, the `settings-write.ts` call and its tests) can move to a follow-up ticket.
