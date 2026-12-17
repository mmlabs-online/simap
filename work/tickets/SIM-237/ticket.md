# SIM-237: Gaming settings: SiLoteri 2-digit prize with payout hint (GAM-01, D219)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | S |
| Areas | api, ui |
| Gate | none |
| Depends on | SIM-234 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T11:28:52Z |
| PR | https://github.com/mmlabs-online/simap/pull/527 |

## Goal
The Admin sets the 2-digit prize in Configurations → Gaming and sees roughly how many cookies the game pays back per ticket.

## Scope reference
Spec GAM-01 (D219); OQ-296, OQ-299; R6. Decision D219.

## Scope
- Admin settings read/write: 2-digit prize field, whole number 0–10,000, else 422 `invalid_settings` with the field; audited like the other fields; no change = no audit row.
- Gaming page field with copy in `src/ui/copy/gaming.ts`; hint under it: "On average about N cookies per ticket" (N = 0.12447 × prize, one decimal) plus "The jackpot is extra" (OQ-299); 0 = no 2-digit prize.
- Public lottery settings include the 2-digit prize (for the panel and rules page).

## Out of scope
- Using the prize in settlement (SIM-236); player UI (SIM-238).

## Acceptance criteria
- [ ] Admin saves 0, 100 and 10,000; 10,001, -1 and 1.5 → 422 `invalid_settings` naming the field.
- [ ] The change is audited with old and new values and applies from the next draw (the open draw keeps its snapshot).
- [ ] The hint shows 12.4 for 100 and updates as the value changes.
- [ ] Org-scoped (R6); non-Admin gets 403 from the auth wrapper.

## Test plan
- Unit: validator ranges; hint formatting.
- DB: `admin-settings.db.test.ts` save and audit.
- Manual: Gaming page.

## Notes / answers from Ming
- 2026-12-17 Rule change (D219): "tôi muốn mỗi số là 1 lựa chọn riêng biệt chứ k phải 3 số gọp lại thành xyz", "nếu tôi đúng 2 số ... thì trúng 100 cookie"; follow-ups: prize fixed and Admin-configurable, minted (not from the jackpot); one ticket per digit set; multiset matching; old draws keep the exact rule. OQ-296 to OQ-304 accepted with their defaults ("Duyệt mặc định"), incl. 80 tickets per member on `any_order` draws.

## Handoff
- 2026-12-17 claude: /run SIM-237. Fast lane (S, Gate none). Attempt 1 REWORK (hint missing "(price P)", GAM-01/OQ-299); attempt 2 PASS. Checks green: format, typecheck, layers, test (10568), build, test:db lottery (169). Security: no blockers. State DONE; PR next.
- 2026-12-17 claude: PR opened: https://github.com/mmlabs-online/simap/pull/527. Waiting for Ming to merge.
