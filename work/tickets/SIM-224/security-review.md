# SIM-224 security review — security-ai-generated-code-auditor

## SIM-224 security review (read-only): PASS. No blockers, no should-fix items.

**I could not write `/home/user/wt-SIM-224/work/tickets/SIM-224/security-review.md`.** This session only had Read, Grep and Glob, with no Write or Bash tool. Please save the report below to that path. For the same reason I could not run `git diff` on e0b06f0f. I reviewed the current contents of the changed files in the worktree instead, and committed nothing.

---

# SIM-224 security review

Scope: commit e0b06f0f, covering `src/server/lottery/kiosk.ts`, `src/server/lottery/near.ts`, `src/server/lottery/state.ts`, `src/server/lottery/buy.ts`, `src/lib/lottery/near.ts`, `src/lib/lottery/types.ts`, `src/ui/gaming/lottery-api.ts` and `db/migrations/20261217100000_lottery_kiosk_wide.sql`.

Verdict: **PASS**. No 🔴 or 🟡 findings.

## Findings

💭 **The join reads only the caller's own org (R6 holds).** `src/server/lottery/kiosk.ts:32-37`
- The query runs through `orgQuery`, so `$1` is always the verified token's org.
- `f.org_id = $1` filters the rows, and both joins match on `org_id`: `r.org_id = f.org_id` (line 35) and `m.org_id = f.org_id and m.builtin_key = f.sprite_key` (line 36). One org cannot reach another org's `map_items` row through `builtin_key`.
- The primary key on `map_items` is `(org_id, builtin_key)` (`20261125200000_map_items.sql:28`), so the join matches at most one row and cannot duplicate rows.
- The foreign key `layout_fixtures_map_item_fkey` (`(org_id, sprite_key)`, `on delete restrict`) means a placed kiosk always has its row. The inner join therefore cannot make an existing kiosk silently disappear (no false `no_kiosk`).
- Nothing to fix.

💭 **A client cannot widen the near-kiosk check (it uses database values only).** `src/server/lottery/near.ts:62`, `src/server/lottery/buy.ts:148,196`
- `checkKioskReach` builds the rectangle from the `Kiosk` object that `findKiosk` read from the database inside the buy transaction.
- `BuyTicketsInput` (`src/lib/lottery/types.ts:86-91`) has no `w` or `h`. `buy.ts` reads only `requestId`, `drawId`, `numbers` and `expectedPrice`.
- The member's tile still comes from the server: the in-memory position checked against the presence record and layout version, or else the seat spot.
- The database limits size to `w between 1 and 4 and h between 1 and 4` (`map_items_size_check`). An org Admin who resized the library row could widen their own org's reach to at most a 4×4 footprint plus 2. That is their own org's setting, not a client bypass.
- `chebyshevToRect` (`src/lib/lottery/near.ts:9-13`) is correct, and a 1×1 kiosk keeps the old behaviour.
- Nothing to fix.

💭 **The new state fields expose nothing sensitive.** `src/server/lottery/state.ts:227-228`
- `w` and `h` are the kiosk footprint, which every member of the org can already see through the layout and catalog.
- They are returned only when the kiosk's room is not disabled, the same condition as the existing `tileX` and `tileY`.
- No secret, number, salt or cross-org data is added. The GAM-07 column list for unsettled draws is unchanged.
- The UI parser (`src/ui/gaming/lottery-api.ts:73-91`) accepts a missing `w`/`h` and defaults it to 1×1. This only affects drawing. The server never trusts it.

💭 **The migration changes only the intended rows, loses no data and has no injection risk.** `db/migrations/20261217100000_lottery_kiosk_wide.sql`
- Step 1 (lines 19-21) changes `w`/`h` on each org's own `kiosk.lottery` row and nothing else. The all-orgs effect is intended.
- Step 2 (lines 23-34) joins fixtures to rooms on `org_id` and `id`. The `rooms` update joins `moved` on both `org_id` and `room_id`, so a move only bumps that room's `layout_version`, never another org's.
- `tile_x >= 1` keeps the result valid under the `tile_xy_check` (`>= 0`). Nothing is deleted. Re-running it does nothing more (idempotent).
- The SQL is static, so injection does not apply. The `map_items_seed` function body changes only the kiosk row's size.
- Two non-security side effects:
  - The one-tile move can create an overlap with a neighbouring item. The migration header says this is accepted and the Admin fixes the layout.
  - A kiosk in a room with `grid_w = 1` stays out of bounds.

💭 **Rotation is assumed to have no effect.** `src/server/lottery/kiosk.ts:36`
- `findKiosk` reads `m.w` and `m.h` without looking at `f.tile_rotation`.
- This is correct because `keys.json` marks `kiosk.lottery` as `"dir": null` (not directional), so the editor should never save it rotated 90 or 270 degrees.
- If the kiosk ever becomes directional, swap `w` and `h` for 90/270 here. Otherwise the reach area would be off by one tile, which is a game-rule problem, not a cross-org one.

## Follow-ups (out of scope)
- If kiosks become rotatable, add a server-side swap of `w`/`h` by `tile_rotation` in `findKiosk`, with a test.

## Checks
- R6: met.
- R7: no auth codes are added. The new code returns domain refusals only (409/422).
- R3: no secrets.
- Not checked: the full commit diff, as noted above.
