# SIM-276: Event Top đại gia ranks by the current balance

| Field | Value |
|---|---|
| State | DONE |
| Priority | P1 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-268 (merged) |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-28 |
| Claimed by | claude@2026-12-28 |
| PR | https://github.com/mmlabs-online/simap/pull/598 |

## Goal
While the event ranking is on, Top đại gia shows how many cookies each member has now, not what they earned since the
start of the event.

## Scope reference
D252 (amends D241 Q1), spec PTS-08 *Event boards*.

## Scope
- `eventRichest` uses the same query as `richest`; its copy and the Admin switch's hint say what it shows.

## Out of scope
- The event Top Hoa Hậu, the event start, the Admin switch, the three normal boards.

## Acceptance criteria
- [x] The event Top đại gia equals the member's own balance and the normal Top đại gia, spends included.
- [x] Members with a balance of 0 or less are not listed; Admins stay unlisted; other orgs' rows never count (R6).
- [x] The event Top Hoa Hậu and the normal boards are unchanged.
- [x] The board subtitle and the settings hint describe the new rule.

## Notes / answers from Ming
- 2026-12-28 Ming: "Đổi sang số dư".

## Handoff
### 2026-12-28 — claude — IMPLEMENT
- Implemented without a separate plan (no High path, no schema change). See `impl-log.md`.

### 2026-12-28 — claude — REVIEW
- Agent calls: 2 (reviewer, security auditor). Both PASS; the reviewer's test gap is fixed.
- Follow-ups: PTS-01 in the spec says luck "never moves the ranking", which is not true for Top đại gia (balance);
  `contact-sheet.test.ts` "CLI renders the committed atlas" takes about 15 s of its 30 s limit.
- Next: open the PR when Ming says so.
