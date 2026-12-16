# SIM-094.2: Import rooms page: template download, upload, preview with row errors, confirm

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-094 |
| Needs Ming | M-113 (done) |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-16T00:56Z |
| PR | — |

## Goal
An Admin imports rooms from a CSV through a page that shows a preview with errors before confirming.

## Scope reference
- `docs/spec-v1.md` ROO-04 (D119); §9 Non-goals (amended).
- ROO-01/ROO-02 (room create, seat codes), D30 (seat counter), R6, R7.

## Scope
- "Import rooms" entry on the Rooms page (Admin only), clean UI kit (D52).
- Download template; choose file; preview table from the dry run with per-row errors; Confirm (disabled while any
  row has an error); result summary. Copy in `src/ui/copy/import.ts`.

## Out of scope
- Editing rows in the browser.

## Acceptance criteria
- [ ] Only Admins see the entry and page.
- [ ] Uploading shows the dry-run preview with every row error; Confirm is disabled while errors remain.
- [ ] Confirm creates the rooms and shows how many rooms and seats were created.

## Test plan
- Unit: preview state helpers.
- Browser: template → upload with one bad row → fix → confirm.

## Notes / answers from Ming
- Plan approved (2026-12-16, batch 2026-12-16-1); all batch questions by default (D205).
- Merge approved (2026-12-16, batch 2026-12-16-1).
- 2026-12-03 Ming: "hạ ưu tiên có thể làm sau" — moved to the end of the board, priority lowered to P3.
- 2026-12-03 Ming (M-113, idea round SIM-093–099): build it, CSV only.

## Handoff
- 2026-12-03 — claude — BACKLOG; M-113 answered, ticket rewritten from the decision; runnable when dependencies are merged.
- 2026-12-02 — claude — BACKLOG; idea recorded, parked until M-113.
