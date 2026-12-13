# SIM-193: Unlock expected-price guard (409 price_changed)

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | S |
| Areas | api, ui, security |
| Gate | none |
| Depends on | SIM-176, SIM-177 |
| Needs Ming | — |
| Attempts | 2 |
| Created | 2026-12-10 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/466 |

## Goal
A member is never charged more than the price they saw: if an Admin changes an item's price between the picker
loading and the member confirming Unlock, the unlock is refused before any points are spent.

## Scope reference
- `docs/spec-v1.md` PTS-09 Wardrobe shop (lines 2312–2323): "Unlocking writes a `purchase` ledger row … in one
  transaction … Purchases are final."
- SIM-176 security review (`work/tickets/SIM-176/security-review.md`, 🟡 "The unlock request carries no expected
  price"); Ming asked for this ticket (2026-12-10).
- D160 (wardrobe shop), D168 (request id as purchase ref).

## Scope
- `POST /api/wardrobe-items/[id]/unlock` accepts an optional `expectedPrice` (whole number 1–10,000) next to
  `requestId`. When present and different from the item's price read under the item lock, answer
  409 `price_changed` before any write. Absent = today's behaviour.
- Add the `price_changed` error code with generic copy.
- The picker (SIM-177) sends the price it displayed. On `price_changed` it reloads the item list and balance, closes
  or refreshes the confirm dialog, and tells the member the price changed (picker copy).
- A replay of the same `requestId` that already succeeded still answers 200 with the first result, even if the
  price has changed since.

## Out of scope
- Making `expectedPrice` required (older clients keep working).
- Other SIM-176 follow-ups (points-settings lock, same-id parallel re-send test).
- Spec text changes beyond adding `409 price_changed` to the PTS-09 error list (Ming to confirm in the plan round).

## Acceptance criteria
- [ ] Unlock with `expectedPrice` equal to the current price succeeds exactly as before (201, one purchase row, one
      unlock row).
- [ ] Unlock with `expectedPrice` different from the current price answers 409 `price_changed` and writes nothing
      (no ledger row, no unlock row).
- [ ] An Admin price change racing an unlock that carries the old `expectedPrice` either debits the old price
      (unlock committed first) or answers `price_changed` (price change committed first); never the new price
      without consent.
- [ ] A bad `expectedPrice` (not a whole number in 1–10,000, wrong type) answers 400 `invalid_request`; omitting
      it keeps the current behaviour.
- [ ] The picker sends the displayed price; on `price_changed` it reloads the lists and balance and shows a clear
      message; the request id is reset (a definite answer).

## Technical notes
- Files: `src/lib/validate/points.ts` (`validateUnlockBody`), `src/server/points/unlock.ts` (compare after the item
  `for share` lock, before the balance check and any insert), `src/lib/api/error.ts`, `src/ui/copy/api.ts`,
  `src/ui/points/points-member-api.ts`, `src/ui/portal/wardrobe-shop-state.ts`, `src/ui/portal/usePixelLook.ts`,
  `src/ui/copy/portal.ts`, tests next to each.
- Order of checks: decide where `price_changed` sits relative to replay (replay first, so a successful re-send stays
  200), `already_unlocked`, and `not_allowed` (item hidden or made free → `not_allowed` or `price_changed`?). Settle
  at PLAN.
- R7: 409 is a domain refusal; no 401/403 from the handler.
- Risks / open questions: whether an item made free (price null) with an `expectedPrice` answers `price_changed`
  or `not_allowed`.

## Test plan
- Unit: `validateUnlockBody` with and without `expectedPrice`; shop-state mapping of `price_changed`; route test for
  the 409 mapping.
- DB (`pnpm test:db`): matching price succeeds; mismatching price writes nothing; race with an Admin price change;
  replay after a price change still 200.
- Manual: as Admin change a price while a member has the Unlock dialog open, then confirm; the member sees the
  price-changed message and the new price, and no points are spent.

## Notes / answers from Ming
- Plan approved (2026-12-12, batch 2026-12-12-4); all batch questions by default.

## Handoff

### 2026-12-12 — claude — BLOCKED (waiting for batch approval)
- Agent calls: 1, tokens ~49k (planner×1 sonnet 49k; fast lane, no consult)
- Done: plan.md READY (batch 2026-12-12-4 plan round); defaults listed in the batch file.
- In progress / next: Ming approves in the batch round, then `/run-batch --resume`.
- Gotchas: Prepare (`pnpm install`) not run in the plan round.

### 2026-12-13 — claude — DONE
- Agent calls: 5, tokens ~0.21M (implementer×2 49k+34k, reviewer×2 47k+33k, security auditor×1 44k; plan round planner×1 sonnet 49k earlier).
- Done: optional `expectedPrice` on unlock (bounds from WARDROBE_LIMITS), 409 `price_changed` after `not_allowed` and before `not_enough_points`, under the item lock and before any write; replay stays first; picker sends the displayed price and reloads on `price_changed`. 1 rework (missing unlock-first race test). Review PASS (attempt 2), security no 🔴/🟡.
- In progress / next: PR for Ming (batch 2026-12-12-4, no --auto-merge). After merge Ming: manual price-race check; confirm the PTS-09 spec line `409 price_changed`.
- Gotchas: the race test's inline `waiting()` helper duplicates the `waitForLockWait` fixture (nit).
- 2026-12-13 — claude — DONE → MERGED. PR #466 squash-merged by agent on Ming's explicit request ("merge tất cả cho tôi", 2026-12-13); CI green, mergeable, tier medium.
