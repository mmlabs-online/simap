# SIM-278: An Admin leaves a member out of Top Hoa Hậu

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | M |
| Areas | db, api, ui, security |
| Gate | plan-approval |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-28 |
| Claimed by | claude@2026-12-28 |
| PR | https://github.com/mmlabs-online/simap/pull/600 |

## Goal
After cheating is found, an Admin can keep a member off the Top Hoa Hậu boards. Nothing else about the member changes.

## Scope reference
Ming, 2026-12-28: two accounts were found cheating and must be ignored on Top Hoa Hậu. Their emails are personal data and
are not written in this repository. Amends PTS-08 and PTS-05; needs a decision row (next free D number) once approved.

## Scope
- A per-member, per-org mark that only an Admin sets or clears, in the member's cookies dialog; audited.
- Marked members are not listed on the weekly and the event Top Hoa Hậu; the members below them move up.

## Out of scope
- Top đại gia, Kẻ hủy diệt cookie, balances, history, sending or receiving cookies.
- Finding cheating automatically; changing the limits on Thanks or gifts.

## Acceptance criteria
- [ ] A marked member is on neither Top Hoa Hậu board; others are ranked without a gap. Clearing the mark brings them back.
- [ ] The marked member sees "Not ranked yet" there. Nothing tells them or other members about the mark.
- [ ] The other boards and every balance are unchanged.
- [ ] Only an Admin can read or change the mark; Managers and Users get 403 from the auth wrapper.
- [ ] R6: the mark holds in one org; an Admin of another org gets 404.
- [ ] Each change writes one audit row; setting the same value writes none.

## Handoff
### 2026-12-28 — claude — PLAN
- `plan.md` written; approved by Ming on 2026-12-28 ("Duyệt plan SIM-278").
