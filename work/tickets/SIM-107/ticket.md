# SIM-107: Seat sets section on the Map items page

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | M |
| Areas | ui, ux |
| Gate | none |
| Depends on | SIM-106 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-02 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/243 |

## Goal
Give Admins a place on the Map items page to name a seat set, pick its mode, desk and chair, and hide or show it.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Where*, *A set*, *Changing a set*; D107; D52 (clean UI kit), D36 (copy).

## Scope
- "Seat sets" section on `/map-items`: list, create, edit form (name, mode, desk select, chair select), hide/show, Standard marked default.
- Copy in `src/ui/copy/`.

## Out of scope
- Per-set art (SIM-111).
- Editor palette (SIM-108).

## Acceptance criteria
- [ ] Admins see every set with its mode, desk and chair; non-Admins see the section read-only or not at all as for other Map items controls.
- [ ] The desk and chair selects offer only eligible items; the field not used by the mode is hidden.
- [ ] 409 `item_in_use` and 422 errors are shown inline with the server message.
- [ ] The default set cannot be hidden (control disabled with a reason).
- [ ] Works with keyboard and screen reader labels; clean UI kit styling.

## Technical notes
- Files: `src/ui/mapItems/**`, `src/app/(app)/map-items/page.tsx`, `src/ui/copy/map-items.ts`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: component tests for the form states and errors.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-2). Merge approved (2026-12-03, batch 2026-12-03-2). Answers (defaults): Q8 section under the page header; Q9 dialog (EntityFormDialog); Q10 hidden catalog items offered, labelled "(hidden)"; Q11 Hide/Show button per row; Q12 copy in src/ui/copy/mapItems.ts.
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
### 2026-12-03 — claude — DONE
- Agent calls: 2 in build (implementer×1 ~85k, reviewer×1 ~64k) + consult/plan in the batch plan phase
- Done: Seat Sets section, dialog, client and state helpers, copy, tests. Review PASS attempt 1. PR #243.
- In progress / next: SIM-108 (editor places seats by set).
- Gotchas: no split needed (107a/107b fallback unused); manual check not run (no DB in review).
