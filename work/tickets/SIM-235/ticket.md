# SIM-235: SiLoteri buy rules for digit sets: one ticket per set, 80 per member (GAM-03, D219)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | S |
| Areas | api, db, security |
| Gate | none |
| Depends on | SIM-234 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | [#522](https://github.com/mmlabs-online/simap/pull/522) |

## Goal
On an `any_order` draw a member buys each digit set once (581 and 158 are the same ticket) and at most 80 tickets, so nobody can buy every set and take the jackpot for sure.

## Scope reference
Spec GAM-03 (D219), §4 LotteryTicket; OQ-301, OQ-302, OQ-303; OQ-257 (500 kept on `exact` draws). Decision D219.

## Scope
- Pure lib `src/lib/lottery/match.ts` (shared with SIM-236): canonical digit set, multiset match count.
- Buy on an `any_order` draw stores the ticket sorted with its digit set; a set already held, or two orderings of one set in the same request, is refused 422 `number_taken` (spec GAM-03; the ticket first said 409) (no ledger row written).
- Per-member limit by the draw's match rule: 80 on `any_order`, 500 on `exact`; the remaining count in the state read follows it.

## Out of scope
- Settlement and opening draws as `any_order` (SIM-236); Buy sheet UI (SIM-238).

## Acceptance criteria
- [ ] Buying 158 after 581 in the same `any_order` draw → 422 `number_taken` (spec GAM-03; the ticket first said 409), balance unchanged; one request with 581 and 815 → refused as a whole.
- [ ] `exact` draws behave exactly as today (500 limit, number uniqueness).
- [ ] The 81st ticket of a member on an `any_order` draw is refused with the existing limit code; the state read reports the right remaining count.
- [ ] Unit tests for the canonical set and match count with repeats (115 vs 155 = 2, 111 vs 112 = 2, 158 vs 581 = 3).
- [ ] A concurrent double buy of two orderings of one set writes one ticket (DB test).

## Technical notes
- Files: `src/lib/lottery/match.ts`, `src/server/lottery/buy.ts`, `state.ts`, tests.
- The request validator stays mode-agnostic; the engine knows the draw's rule.

## Test plan
- Unit: match lib, planPurchase limits per rule.
- DB: `buy.db.test.ts` any-order duplicates, limit, concurrency.

## Notes / answers from Ming
- 2026-12-17 Rule change (D219): "tôi muốn mỗi số là 1 lựa chọn riêng biệt chứ k phải 3 số gọp lại thành xyz", "nếu tôi đúng 2 số ... thì trúng 100 cookie"; follow-ups: prize fixed and Admin-configurable, minted (not from the jackpot); one ticket per digit set; multiset matching; old draws keep the exact rule. OQ-296 to OQ-304 accepted with their defaults ("Duyệt mặc định"), incl. 80 tickets per member on `any_order` draws.

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 4 (planner×1 sonnet ~43k, implementer×1 default ~65k, reviewer×1 default ~45k, security-ai-generated-code-auditor×1 default ~49k; subagent token totals as reported). Fast lane: no consult.
- Done: match lib, per-rule cap (80/500), sorted storage + digit_set, both 23505 keys → `number_taken` (422 per spec), state `myRemaining` per rule; review PASS attempt 1, security PASS; PR #522.
- In progress / next: Ming merges #522; then SIM-236 (settlement, opens any_order draws).
- Gotchas: ticket text said 409, corrected to 422 (spec). `src/test/db/lottery.ts` gained optional matchRule/digitSet. Board rows on `main` not updated from this session.
