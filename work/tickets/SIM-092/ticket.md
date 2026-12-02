# SIM-092: Seat sets section on the Map items page

| Field | Value |
|---|---|
| State | BACKLOG |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-091 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | — |

## Goal
Give Admins a place on the Map items page to name a seat set, pick its mode, desk and chair, and hide or show it.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Where*, *A set*, *Changing a set*; D103; D52 (clean UI kit), D36 (copy).

## Scope
- "Seat sets" section on `/map-items`: list, create, edit form (name, mode, desk select, chair select), hide/show, Standard marked default.
- Copy in `src/ui/copy/`.

## Out of scope
- Per-set art (SIM-096).
- Editor palette (SIM-093).

## Acceptance criteria
- [ ] Admins see every set with its mode, desk and chair; non-Admins see the section read-only or not at all as for other Map items controls.
- [ ] The desk and chair selects offer only eligible items; the field not used by the mode is hidden.
- [ ] 409 `item_in_use` and 422 errors are shown inline with the server message.
- [ ] The default set cannot be hidden (control disabled with a reason).
- [ ] Works with keyboard and screen reader labels; clean UI kit styling.

## Technical notes
- Files: `src/ui/mapItems/**`, `src/app/(app)/map-items/page.tsx`, `src/ui/copy/map-items.ts`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D103).

## Test plan
- Unit: component tests for the form states and errors.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D103.

## Handoff
