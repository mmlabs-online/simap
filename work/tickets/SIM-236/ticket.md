# SIM-236: SiLoteri any-order settlement and 2-digit prize; new draws open as any-order (GAM-02, GAM-06, D219)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | api, architecture, security |
| Gate | none |
| Depends on | SIM-234, SIM-235 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | [#525](https://github.com/mmlabs-online/simap/pull/525) |

## Goal
Settle `any_order` draws by multiset matching: 3 matches share the jackpot, exactly 2 win the fixed 2-digit prize paid by the system, and draws opened from now on use the new rule.

## Scope reference
Spec GAM-02 (*Matching*, *Jackpot*, *2-digit prize*), GAM-06, GAM-07, NTF-01, PTS-14; §4 LotteryDraw, PointsLedger; OQ-297, OQ-298, OQ-300. Decisions D219, D210.

## Scope
- Opening: new draws get match rule `any_order` and copy the 2-digit prize from the settings (like the price).
- Settlement of `any_order` draws: tickets → `won` (3) / `won_2` (exactly 2) / `lost` with digits matched; jackpot split, remainder, carry and seed unchanged and only for 3-match tickets; a 2-digit win never resets the jackpot.
- One `lottery_prize` row per member per draw (ref = draw id): jackpot share + 2-digit prize × their 2-digit tickets; nothing written when 0; prize 0 → 2-match tickets are `lost`.
- `exact` draws settle exactly as today (overlap at deploy: a closing `exact` draw and a selling `any_order` draw).
- State/results DTOs carry the match rule, 2-digit prize, 2-digit count and per-ticket result; the NTF-01 payload amount is the member's row amount with the 2-digit part.

## Out of scope
- Settings API (SIM-237); UI copy and visuals (SIM-238).

## Acceptance criteria
- [ ] Drawn 1 5 8: tickets 581 → jackpot, 501 → 2-digit, 123 → lost; drawn 1 1 5: 155 → 2-digit, 151 → jackpot (DB tests).
- [ ] A member with one jackpot ticket and three 2-digit tickets gets one prize row = share + 3 × prize; re-running settlement writes nothing new.
- [ ] The jackpot, carry and ceiling are unaffected by 2-digit prizes; a draw with only 2-digit winners carries the whole jackpot.
- [ ] An `exact` draw open at deploy settles under the exact rule; the next draw opens `any_order` with the prize copied.
- [ ] A settings change while a draw is open does not change that draw's prize.
- [ ] 2-digit winners are never named in public results (OQ-300).

## Technical notes
- Files: `src/server/lottery/settle.ts`, `state.ts`, `src/lib/lottery/match.ts`, notification payload, tests.
- Risk: once merged, new draws are `any_order` while the UI copy lands in SIM-238; merge SIM-238 soon after (or together).
- Compute prize sums as bigint, then bound to int.

## Test plan
- Unit: matching table incl. repeats; odds sanity (exhaustive 1000×1000 gives 0.514% / 12.447%).
- DB: `settle.db.test.ts` any-order cases above, idempotency, overlap, prize snapshot.

## Notes / answers from Ming
- 2026-12-17 Rule change (D219): "tôi muốn mỗi số là 1 lựa chọn riêng biệt chứ k phải 3 số gọp lại thành xyz", "nếu tôi đúng 2 số ... thì trúng 100 cookie"; follow-ups: prize fixed and Admin-configurable, minted (not from the jackpot); one ticket per digit set; multiset matching; old draws keep the exact rule. OQ-296 to OQ-304 accepted with their defaults ("Duyệt mặc định"), incl. 80 tickets per member on `any_order` draws.

## Handoff

### 2026-12-17 — claude — DONE
- Agent calls: 6 (api-platform-engineer×1 ~63k, software-architect×1 ~72k, planner×1 ~100k, implementer×1 ~105k, reviewer×1 ~69k, security-ai-generated-code-auditor×1 ~69k; default models; subagent token totals as reported).
- Done: any-order settlement with multiset matching, combined prize row, 2-digit count/total, new draws open any_order with validated prize snapshot, additive DTOs and notification payload; review PASS attempt 1, security PASS; PR #525. M-224 added (deploy with SIM-238; no rollback past SIM-236).
- In progress / next: Ming merges #525 (ideally with SIM-238); SIM-237 and SIM-238.
- Gotchas: `toNotificationDto` drops the new payload keys on read (SIM-238). Board rows on `main` not updated from this session.
