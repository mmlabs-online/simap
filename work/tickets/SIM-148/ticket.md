# SIM-148: Configurations → Points settings page

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-146 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-08 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/383 |

## Goal
Let an Admin turn points on or off and set rule values, the early check-in cutoff, kudos values and Manager limits from one page.

## Scope reference
`docs/spec-v1.md` §6 PTS-02, SHL-05 (fifth sub-entry); D162, D163, D167; OQ-136, OQ-137, OQ-146.

## Scope
- Configurations → Points sub-entry (Admin only).
- Form: master switch, each auto rule on/off and points, cutoff time in 15-minute steps (UTC+7), kudos points, weekly budget and pair limit, Manager per-grant cap and monthly budget, Admin per-grant cap.
- Copy in `src/ui/copy/points.ts`.

## Out of scope
- Kudos and missions behaviour (later phases); fields are stored now.

## Acceptance criteria
- [ ] Only Admins see the Points sub-entry and page; other tiers get the existing not-allowed handling.
- [ ] The page shows current values (defaults when no row) and saves them; out-of-range values show the 422 field error.
- [ ] The cutoff picker offers 15-minute steps and labels the time as UTC+7.
- [ ] Keyboard-operable, screen-reader labelled, works at 390 px.

## Technical notes
- Files: `src/app/(app)/configurations/points/**`, `src/ui/points/*`, `src/ui/copy/points.ts`, Configurations nav.

## Test plan
- Unit: form value mapping.
- Manual: toggle and save at desktop and 390 px.

## Notes / answers from Ming
Points phase P1 (spec §6 PTS), proposed in mmlabs-online/simap#351 (2026-12-08).

- Plan approved (2026-12-09, batch 2026-12-09-1); blocking questions answered with their defaults (Ming: "câu hỏi theo mặc định").
- Merge approved (2026-12-09, batch 2026-12-09-1).

## Handoff

### 2026-12-09 — claude — PLANNING (waiting)
- Plan approved in batch 2026-12-09-1; build waits until SIM-146 is merged (SIM-146 waits for SIM-145, PR #380).
- Next: `/run-batch --resume`.

### 2026-12-09 — claude — DONE
- Agent calls: 5 (planner×1 sonnet 98k, implementer×2 84k+28k, reviewer×2 80k+23k sonnet).
- Done: Configurations → Points page (Admin only): switch, three rules, 15-min UTC+7 cutoff, kudos and Manager/Admin limits; client validation mirrors the server; screenshots desktop + 390 px; REWORK 1 (rule points inputs named for screen readers) then PASS attempt 2.
- Next: merged by the batch if CI is green (Medium, Merge approved). Ming: real Admin token check after merge.
- Gotchas: cross-field error always shows on the Manager cap field; Points sits after Music in Configurations (spec said fifth after Theme, Music already there).
