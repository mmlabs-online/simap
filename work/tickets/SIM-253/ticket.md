# SIM-253: Keep SiLoteri ticket digits in the order the member picked

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | db, api, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-18 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/554 |

## Goal
On an `any_order` SiLoteri draw a bought ticket keeps the digits in the order the member picked (581 stays 581 on the
slip, in "My tickets", on the results and everywhere else) instead of being reordered to 158.

## Scope reference
- `docs/spec-v1.md` §4 LotteryTicket, §6 GAM-03 (Buy), GAM-05 (Buy sheet), OQ-303.
- Overrides OQ-303 (accepted 2026-12-17) with its listed alternative: "keep and show the digits as entered, with the
  sorted digit set only for uniqueness" (Ming, 2026-12-18: "không đảo vị trí các số khi user đã chọn mua"). Record as
  D228. D219 (any-order matching, 581 and 158 are the same ticket) is unchanged.

## Scope
- Spec: §4 LotteryTicket, GAM-03, GAM-05 and OQ-303 say the number is stored and shown as entered; the digit set
  (sorted digits) stays the uniqueness and settlement key. Add D228 to `work/decisions.md`.
- Expand migration: replace `lottery_tickets_digit_set_check` so `digit_set` must equal the sorted digits of
  `number` (no longer `digit_set = number`). Rows already stored sorted still pass, and the previous image (which
  writes sorted numbers) keeps working (R2).
- Server buy (`src/server/lottery/buy.ts`): store each number as entered on `any_order` draws, with `digit_set` =
  its sorted digits; the response returns the numbers as entered. Duplicate / held checks stay on the digit set.
- Picker (`src/lib/lottery/picker.ts` `addToSlip`): the slip keeps the entered number; the "same" refusal names the
  matching held or slip ticket as it was entered.

## Out of scope
- Rewriting tickets already stored sorted (they stay as they are).
- Any change to matching, prizes, caps (80 / 500) or `exact` draws.

## Acceptance criteria
- [ ] Buying 581 on an `any_order` draw stores `number = 581`, `digit_set = '158'`, and the buy response, "My
      tickets" and the results show 5 8 1.
- [ ] Holding 581, buying 158 (or listing 581 and 158 in one request) is still 422 `number_taken`; settlement of
      `any_order` draws is unchanged (jackpot / 2-digit counted by digit set).
- [ ] The DB refuses an `any_order` ticket whose `digit_set` is not the sorted digits of its `number` (e.g. number
      581 with digit_set '581' or '159'); existing sorted rows stay valid.
- [ ] On the Buy sheet an added any-order ticket stays in the picked order on the slip; adding 158 when 581 is held or
      on the slip is refused with a message naming 5 8 1.
- [ ] Spec §4, GAM-03, GAM-05 and OQ-303 updated; D228 recorded.

## Technical notes
- Files: `db/migrations/<new>_lottery_ticket_entered_order.sql`, `src/server/lottery/buy.ts`,
  `src/lib/lottery/picker.ts`, `src/lib/lottery/buy-plan.ts` (check), UI copy for the "Same as" refusal, tests
  (`buy.db.test.ts`, `schema.db.test.ts`, picker / BuySheet tests), `docs/spec-v1.md`, `work/decisions.md`.
- The new check cannot use a subquery: sorted digits of `number` via least / middle / greatest of the three digits.
- Risks: anything that assumed `number` of an `any_order` ticket is sorted (e.g. `matchedDigitMask`, display code,
  `lottery_tickets_org_draw_member_number_key` still unique per number, harmless).

## Test plan
- Unit: picker `addToSlip` keeps entered order and names the matching ticket; buy-plan unchanged.
- DB: buy stores entered number + sorted digit set; reordered duplicate refused; new check refuses a wrong digit set;
  migration smoke.
- Manual: dev demo of the Buy sheet with an any-order draw, screenshot of the slip.

## Notes / answers from Ming
- 2026-12-18: "không đảo vị trí các số khi user đã chọn mua"; "Tạo ticket và chạy".
- Plan approved (2026-12-18, Ming: "Duyệt plan SIM-253").

## Handoff

### 2026-12-18 — claude — BLOCKED
- Agent calls: 3, tokens ~167k total (database-optimizer×1 default 36k, api-platform-engineer×1 default 51k, planner×1 default 79k)
- Done: consult (db, api), plan.md READY (new migration replacing lottery_tickets_digit_set_check; buy.ts stores the entered number; addToSlip keeps the picked order; spec + D228; tests).
- In progress / next: Ming approves the plan (M-253), then /run SIM-253 implements.
- Gotchas: session-mandated branch claude/magical-lamport-g8ry4q (not ticket/SIM-253); board row changed on this branch, not on main.

### 2026-12-18 — claude — DONE
- Agent calls: 3 this run, tokens ~181k total (implementer×1 default 69k, reviewer×1 default 70k, security-ai-generated-code-auditor×1 default 43k)
- Done: implemented plan (migration, buy.ts, picker, spec, D228, tests); review PASS attempt 1; security review PASS; PR https://github.com/mmlabs-online/simap/pull/554.
- In progress / next: Ming reviews and merges; release runs the migration before the new image.
- Gotchas: no Docker here; DB checks ran on a throwaway Postgres 16 from system binaries (template1 must be UTF8 for schema:check).
