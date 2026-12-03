# SIM-128.1: Devices page: select many devices and run bulk actions

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-128 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/276 |

## Goal
An Admin selects many devices on the Devices page and assigns, takes back, deletes or exports them in one step, then
sees which devices were done and which were skipped and why.

## Scope reference
- `docs/spec-v1.md` DEV-14 (D130); UI copy in `src/ui/copy/` (D36).

## Scope
- Row checkboxes and "select all" of the current filtered list on the Devices page, Admin only.
- A bulk action bar with the selected count and Assign, Take back, Delete, Export selected.
- Assign dialog (member picker, note, expiry), confirm dialogs for Take back and Delete, CSV download for Export.
- Result summary: done count and the skipped devices with their reasons; the list refreshes after the action.

## Out of scope
- The API (SIM-128); My Portal → My devices; Manager or User access.

## Acceptance criteria
- [ ] Only an Admin sees the selection checkboxes and the bulk action bar; Managers and Users see the list unchanged.
- [ ] "Select all" selects every device of the current filter; changing the filter clears the selection; the bar
  shows the selected count and is hidden when nothing is selected.
- [ ] Assign asks for a member, optional note and optional expiry date with the same validation as the single assign
  dialog; Take back and Delete ask for confirmation with the count.
- [ ] After an action the page shows how many devices were done and lists each skipped device (name, inventory number,
  reason), then reloads the list and clears the selection.
- [ ] Export selected downloads the CSV of the selected devices.

## Technical notes
- Files: Devices page under `src/app/**/devices/`, components in `src/ui/devices/`, copy in `src/ui/copy/devices.ts`.
- Risks / open questions: selection across pages if the list paginates; keep the action bar from covering the last rows.

## Test plan
- Unit: selection reducer (select all, filter change clears), skipped-result formatting.
- Manual: each action on a dev org with a mix of valid and invalid devices, as Admin and as Manager.

## Notes / answers from Ming
- 2026-12-03: Admin only; skip invalid devices; P2.

## Handoff

### 2026-12-03 — claude — DONE
- Agent calls: 5 (frontend-developer×1 73k, ux-architect×1 62k, planner×1 85k, implementer×1 82k, reviewer×1; default models; in/out split not reported)
- Done: consult (ui, ux), plan READY (UI only, no High path), attempt 1 implemented, review PASS (no review trigger matched: only src/ui and work/ changed).
- In progress / next: Ming runs the plan's local checks (Manager sees no checkboxes, filter switch clears, Assign validation, mixed Assign skips, export rows, 390 px layout) and merges the PR.
- Gotchas: branch ticket/SIM-128.1 also carries the board sync (SIM-127, SIM-128 → MERGED; SIM-128.1 row).
