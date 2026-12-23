# SIM-269: Hold every member's cookies for an event and return them after it

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P1 |
| Size | M |
| Areas | db, api, ui, security |
| Gate | plan-approval |
| Depends on | SIM-268 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-23 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/582 |

## Goal
For the holiday event an Admin sets every member's cookie balance to 0 with one action and gives the same amounts back
with a second action after the event, so everyone starts the event with 0 cookies to spend.

## Scope reference
Ming, 2026-12-23: "backup lại số lượng cookie của mỗi người vào 1 bảng tính rồi reset về 0. sau lễ cộng lại trả", then
"vậy làm cả 2 thì sao" (with SIM-268) and "ok đồng ý" to the proposal below and to writing this ticket and plan (not
yet to building it). Not in the spec: the ticket adds spec text (PTS) and a decision row.

## Scope
- Admin action "hold": one negative ledger row per member, equal to the member's balance; the balance becomes 0.
- Admin action "return": one positive row per held member, exactly the held amount; works once per hold.
- The ledger rows are the backup; no spreadsheet or export (PTS-10).

## Out of scope
- Automatic hold or return by date; holding part of a balance; holding a single member.

## Acceptance criteria
- [x] An Admin holds all cookies of the org after a confirmation; every positive balance becomes 0.
- [x] An Admin returns them; each member gets exactly the held amount and keeps what they earned meanwhile.
- [x] A double click, a retry or two Admins at once never hold or return twice.
- [x] Hold and return rows never count as earned, on any weekly board or on the SIM-268 event boards.
- [x] Members see both rows in their own cookie history with a clear label.
- [x] Admin only, org-scoped (R6), audited without per-member balances (PTS-10).

## Technical notes
- Risks / open questions: spends and awards racing the hold; an Admin reversal of an older row during a hold; members who
  leave during it; members with a zero or negative balance; Admins' own cookies; SiLoteri and battles still open; points
  switched off during a hold; whether members are notified.

## Test plan
- Unit: labels, source lists. DB: hold, return, idempotency, concurrency with a spend, other org, boards unchanged.
- Manual: screenshots of the Admin card and the history rows.

## Notes / answers from Ming
Plan approved (2026-12-23), Ming: "Duyệt plan SIM-269". All six decisions = defaults. Build after SIM-268 is merged.

## Handoff

### 2026-12-23 — claude — BLOCKED (plan approval)
- Agent calls: 1 (planner×1). Done: ticket, plan.md (READY). Consult step skipped to save time; the planner read the code.
- Next: Ming approves the plan (six decisions), then implement after SIM-268 is merged.
- Gotchas: SIM-264's battle stakes must lock both members `for no key update` in id order, or they race the hold.

### 2026-12-23 — claude — DONE
- Agent calls: 3 more (implementer×1 159k, reviewer×1 98k, security-ai-generated-code-auditor×1 70k tokens)
- Done: implementation, review PASS on attempt 1, no security blockers, main (with SIM-264) merged in, PR opened.
- Next: Ming merges and deploys. Board rows still to be added on main.
- Gotchas: SIM-264 on main locks both members in id order, so that concern is closed. Never roll back during a hold.
