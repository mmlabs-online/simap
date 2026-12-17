# GAME-043: Admin-uploaded pets

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | api, ui, ux, security |
| Gate | none |
| Depends on | GAME-038, GAME-039 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-16 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/501 |

Track: GAME (VIS), branches from and PRs into `main` (D144).

## Goal
An Admin uploads their own pet sheet from a template, like VIS-07 wardrobe uploads (VIS-08 phase 2).

## Scope reference
Spec VIS-08 phase 2; VIS-07; D208.

## Scope
- Pet template per the GAME-038 frame set; VIS-07 checks (PNG, size, transparency, required cells, 64 KB, licence confirmation), refusing index colours for pets.
- Widen `UploadSlot` to pets; preview before save; replace sheet; Drive storage as other wardrobe sheets.

## Out of scope
- Member-uploaded pets.

## Acceptance criteria
- [ ] An Admin can download the pet template, upload a valid sheet and see it previewed and then drawn on maps.
- [ ] Invalid sheets are refused with the VIS-07 422 codes; uploads are org-scoped (R6) and audited.
- [ ] Uploaded pets are priced and hidden like other pets.

## Technical notes
- Security review applies (upload).

## Test plan
- Unit: validator for pet sheets.
- DB/API: upload and replace.
- Manual: upload a sheet.

## Notes / answers from Ming
- Plan approved (2026-12-17, batch 2026-12-16-7). Ming: "duyệt hết, theo mặc định"; Decisions D1–D6 take their defaults.
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
- 2026-12-16 — claude — PLANNING; consult (api-platform-engineer, frontend-developer) and plan READY (predicted tier medium).
- 2026-12-17 — claude — IN_PROGRESS; plan approved in batch round. Branch rebased on GAME-040 (PR #500, not merged yet); this PR will contain GAME-040's commits until #500 merges.
- 2026-12-17 — claude — REVIEW attempt 1: REWORK (🔴 pet template labels overflow the 32 px pitch and are clipped in the last column; test does not check label bounds). Checks green incl. test:db; security audit clean (no 🔴/🟡). Rework 1 dispatched.
- 2026-12-17 — claude — REVIEW attempt 2: PASS (label fix verified; checks green). DONE; PR opened. Tier medium. Agent calls: consult 2, planner 1, implementer 2, reviewer 2, security auditor 1. Follow-ups: pet walk frames not drawn on maps until GAME-041; template labels touch (1 px gap, same as glyph gap); worn-sheet ref dedupe key could include the slot; index colours checked only at alpha 255 (as planned).
- 2026-12-17 — claude — MERGED (Ming merged #501).
