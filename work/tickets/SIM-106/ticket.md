# SIM-106: Seat sets API for Admins

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | M |
| Areas | api, security |
| Gate | none |
| Depends on | SIM-104 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | claude@2026-12-03T06:25:19Z |
| PR | — |

## Goal
Let an Admin list, create, edit and hide seat sets through the API, with the D107 rules.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Where*, *A set*, *Changing a set*; D107 (1), (2), (6); R6, R7.

## Scope
- `/api/seat-sets` list (any member) and create; `/api/seat-sets/[id]` edit (name, mode, desk, chair, hidden).
- Validators in `src/lib/validate/`; audit every change (SYS-03).

## Out of scope
- Per-set art upload (SIM-111).
- UI (SIM-107).

## Acceptance criteria
- [ ] Any member lists the org's sets; only an Admin (incl. the D86 grant) creates or edits; others get 403 from the auth wrapper.
- [ ] Name unique per org (case- and space-insensitive, ≤ 60 chars); desk must be a group `desk` 2 × 1 item, chair a group `chair` item; missing required item for the mode → 422.
- [ ] Changing mode or desk of a set used by any seat → 409 `item_in_use` with the room count; rename, chair swap, hide/show allowed.
- [ ] Hiding the default set → 422; nothing is ever deleted.
- [ ] Every query is scoped by the token's org; each change writes one audit row.

## Technical notes
- Files: `src/app/api/seat-sets/**`, `src/server/seat-sets/**`, `src/lib/validate/seat-sets.ts`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: validators; DB tests for 409/422 rules and org scoping.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-2). Merge approved (2026-12-03, batch 2026-12-03-2). Answers (defaults): Q3 split the DB hardening migration into follow-up SIM-121 (High); SIM-106 stays API-only. Q4 hidden catalog item allowed as a desk. Q5 unused key left out → null, sent non-null → 422. Q6 cap 200 → 409 seat_set_limit. Q7 changing the default set out of scope.
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
