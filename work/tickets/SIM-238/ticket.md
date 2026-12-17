# SIM-238: SiLoteri UI for any-order matching and the 2-digit prize (GAM-04, GAM-05, GAM-06, D219)

| Field | Value |
|---|---|
| State | DONE |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-236, SIM-237 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-17 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/538 |

## Goal
Players understand the new rule at a glance: any order wins, two digits win a small prize, and their tickets and results show which they won.

## Scope reference
Spec GAM-04, GAM-05, GAM-06 (D219), NTF-01, PTS-05, PTS-13, PTS-14; OQ-298, OQ-300, OQ-301, OQ-303, OQ-304. Decision D219.

## Scope
- Buy sheet: rows labelled 1st / 2nd / 3rd digit; adding a reordered set shows "Same as 1 5 8" and is not added; Random picks a set the member does not hold (OQ-301); odds line (OQ-304); limit text by the draw's rule (80 / 500).
- Kiosk panel: rule line ("Any order wins · 2 digits = N cookies"), "This draw: exact order" for an `exact` draw; results with the 2-digit count; my tickets sorted with jackpot / 2-digit badges.
- Kiosk on the map: digits stop x, then y, then z; result bubble adds the 2-digit count; 2-digit winners get no map effect and are never named (OQ-300).
- My Portal SiLoteri card, notification text, cookie history labels, Cookie rules (PTS-13) and celebration (PTS-14) lines show both prize parts.
- All copy in `src/ui/copy/lottery.ts` / `gaming.ts` (D36).

## Out of scope
- Server rules (SIM-235, SIM-236); new art or sounds.

## Acceptance criteria
- [ ] Adding 581 when 158 is on the slip or already held shows "Same as 1 5 8" and does not add it.
- [ ] Panel and My Portal show the rule line for `any_order` draws and "exact order" for `exact` ones; results show the 2-digit count.
- [ ] A ticket with 2 matches shows the 2-digit badge; the notification and history line read as in NTF-01 / PTS-05.
- [ ] No 2-digit winner name or effect on the map.
- [ ] Reduced motion keeps the static result.

## Test plan
- Unit: picker canonical duplicate and Random; format helpers for notification, history and bubble.
- Manual (Ming): buy reordered sets, watch a draw with a 2-digit win.

## Notes / answers from Ming
- 2026-12-17 Rule change (D219): "tôi muốn mỗi số là 1 lựa chọn riêng biệt chứ k phải 3 số gọp lại thành xyz", "nếu tôi đúng 2 số ... thì trúng 100 cookie"; follow-ups: prize fixed and Admin-configurable, minted (not from the jackpot); one ticket per digit set; multiset matching; old draws keep the exact rule. OQ-296 to OQ-304 accepted with their defaults ("Duyệt mặc định"), incl. 80 tickets per member on `any_order` draws.

- 2026-12-17 Split declined (Ming: "Làm gộp một PR"): one ticket and one PR, including the cookie history label and PTS-14 celebration (with the per-row server field).

## Handoff

### 2026-12-17 — claude — BLOCKED
- Agent calls: 3 (frontend-developer×1 opus 103k; ux-architect×1 opus 38k; planner×1 opus 144k)
- Done: consults, plan.md READY for SIM-238.1 (UI + read-side lib); split proposal for SIM-238.2 (cookie history label + PTS-14 celebration, needs a per-row server field).
- In progress / next: Ming approves the split; then create SIM-238.2 and implement this plan.
- Gotchas: M-244 — SIM-236 ships with this UI; deploy main only after SIM-238 (238.1) merges.

### 2026-12-17 — claude — DONE
- Agent calls: 9 (frontend-developer×1 opus 103k; ux-architect×1 opus 38k; planner×2 opus 144k+83k; implementer×2 opus 206k+61k; reviewer×2 opus 118k+64k; security-ai-generated-code-auditor×2 opus 61k+39k)
- Done: whole ticket in one PR (Ming declined the split): Buy sheet, panel, card, results, badges, kiosk bubble, notification DTO + text, own-history prize parts (server), celebration, Cookie rules, dev pages and 13 screenshots. Attempt 1 REWORK (conflict with solo #537), attempt 2 PASS after merging main and consolidating duplicates. Security: no blockers. PR https://github.com/mmlabs-online/simap/pull/538.
- In progress / next: Ming merges #538, then deploys (M-244: SIM-236 ships with this UI).
- Gotchas: GitHub returned 500 on PR creation several times; it succeeded after a minute.
