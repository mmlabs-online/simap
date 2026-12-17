# SIM-233: Members page selection and bulk grant dialog (PTS-15)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-232 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-17 |
| Claimed by | claude@2026-12-17T06:52:45Z |
| PR | — |

## Goal
On the Members page an Admin ticks members or uses Select all, enters one amount and one reason, confirms, and sees
who was granted and who was skipped.

## Scope reference
- `docs/spec-v1.md` PTS-15 (Who, Selecting, One amount one reason, Skip invalid members, UI and copy), MEM-01
  (selection note), PTS-11 (cookie wording).
- `work/decisions.md` D217, D52 (clean UI kit), D36 (copy in `src/ui/copy/points.ts`).

## Scope
- Row checkboxes on active members (not on pending invitations or deactivated members) and a selection bar
  "Give cookies (N)"; a "Give cookies to all active members (N)" action.
- Dialog: whole positive amount, required reason (1–200), confirm line "Give 5 cookies to 42 members, 210 cookies in
  total"; one request id per dialog submit.
- Result: granted count and the skipped members with readable reasons.

## Out of scope
- The API (SIM-232); Manager or User bulk UI; selection by group or room; per-member amounts.

## Acceptance criteria
- [ ] Only an Admin with points on sees checkboxes, the selection bar and Select all; Managers and Users see none.
- [ ] Pending invitations and deactivated members have no checkbox; the granting Admin's own row can't be ticked.
- [ ] The dialog validates amount and reason, shows recipient count and total before confirming, and a double click
      sends one request id.
- [ ] After submit the dialog shows the granted count and each skipped member with a readable reason; a 422
      `grant_limit` shows the cap error and grants nothing.
- [ ] Keyboard-operable, screen-reader labelled, targets ≥ 44 px, works at 390 px; copy in `src/ui/copy/points.ts`.

## Technical notes
- Files: the Members page under `src/app/…/members`, `src/ui/members/…`, a new bulk grant dialog in `src/ui/points/`,
  `src/ui/copy/points.ts`. Reuse the existing single grant dialog fields where possible.
- Risks: the members list is not paginated, so Select all is the server's "all", not the visible filter.

## Test plan
- Unit: selection state (filter, disabled rows, select all), dialog validation and totals, result rendering of skips.
- Manual: Admin, Manager and User views; 390 px; keyboard only.

## Notes / answers from Ming
- 2026-12-17: "Chọn nhiều + cả org", Admin only (D217).

## Handoff
