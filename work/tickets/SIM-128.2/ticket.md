# SIM-128.2: Devices page: bulk Assign

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | S |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-128.1 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-04 |
| Claimed by | — |
| PR | — |

## Goal
An Admin assigns many selected org-inventory devices to one member in one step from the Devices page.

## Scope reference
- `docs/spec-v1.md` DEV-14 (D130) Assign; DEV-07. Split from SIM-128.1 (Ming 2026-12-04); design in
  `work/tickets/SIM-128.1/plan.md` → `## Split proposal`.

## Scope
- An Assign button in the bulk action bar (SIM-128.1).
- A bulk Assign dialog reusing the single assign dialog's member picker, note and expiry fields and validation
  (`AssignDeviceFields`'s `device` prop becomes optional; it is only read in edit mode).
- `bulkAssign` client call to `POST /api/devices/bulk/assign`; the result panel shows done and skipped devices.
- Copy for the assign headline and assign skip reasons.

## Out of scope
- The API (SIM-128); selection, bar, Take back, Delete, Export and the result panel (SIM-128.1).

## Acceptance criteria
- [ ] Only an Admin sees the Assign button in the bulk action bar.
- [ ] Assign asks for a member, optional note and optional expiry date with the same validation as the single assign
  dialog, and shows the selected count.
- [ ] A refused member (`member_not_assignable`) shows the error in the dialog and reloads the member list.
- [ ] After the assign the page shows how many devices were assigned and each skipped device (name, inventory number,
  reason), reloads the list and clears the selection.
- [ ] The single assign and edit dialogs behave as before.

## Technical notes
- Files: `src/ui/devices/AssignDeviceDialog.tsx`, new `BulkAssignDialog.tsx`, `BulkActionBar.tsx`, `bulk-result.ts`,
  `devices-api.ts`, `useBulkActions`, `src/ui/copy/devices.ts`.
- Risks / open questions: keep `AssignDeviceDialog.test.tsx` green after the prop change.

## Test plan
- Unit: dialog validation reuse, the API method, assign headline and skip reasons.
- Manual: bulk assign a mixed selection as Admin; check Managers see no Assign button.

## Notes / answers from Ming
- 2026-12-04: split from SIM-128.1 approved.

## Handoff
