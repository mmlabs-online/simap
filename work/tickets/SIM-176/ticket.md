# SIM-176: Wardrobe unlock API and priced-item enforcement on looks

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-175, SIM-146 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-09 |
| Claimed by | claude@2026-12-10T08:26:21Z |
| PR | — |

## Goal
Members spend points to unlock priced items, and the server refuses looks that wear locked items.

## Scope reference
`docs/spec-v1.md` PTS-09 bullets 2–4; OQ-143; VIS-06 hidden-item rule.

## Scope
- `POST` unlock: one `purchase` ledger row (−price, ref = item id) and one WardrobeUnlock in one transaction; 422 `not_enough_points`; 409 `already_unlocked`; idempotent; final.
- Look save refuses a priced item the member has not unlocked (422 `item_locked`), except an item already worn before it was priced (kept until changed); while points are off every visible item is free.
- Own unlocked items listed for the picker ("Owned"), kept even if hidden or repriced.

## Out of scope
- UI (SIM-177).

## Acceptance criteria
- [ ] Unlock writes exactly one purchase row and one unlock row, refuses without enough balance, and a re-send is harmless.
- [ ] Parallel unlocks cannot overspend the balance.
- [ ] Look save enforces `item_locked` with the worn-before-pricing and points-off exceptions, unit-tested.
- [ ] Another org's item answers 404; 401/403 only from the auth wrapper (R7).

## Technical notes
- Files: `src/app/api/wardrobe/**/unlock`, `src/server/points/unlock.ts`, the look save path, `src/lib/points/shop.ts` (+ tests).
- Risks / open questions: Balance lock strategy shared with other spend paths.

## Test plan
- Unit: Pure lock rules; route tests; `test:db` for concurrency and idempotence.
- Manual: —

## Notes / answers from Ming
- Plan approved (2026-12-10, batch 2026-12-10-4); questions 1–8 answered with the plan defaults (purchase ref = request id; owned items stay wearable when hidden; no split).
- Merge approved (2026-12-10, batch 2026-12-10-4)
Created from spec PTS-06 to PTS-09 at Ming's request (2026-12-09: "tạo ticket cho PTS-06 đến PTS-09").

## Handoff
