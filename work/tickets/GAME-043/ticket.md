# GAME-043: Admin-uploaded pets

| Field | Value |
|---|---|
| State | PLANNING |
| Priority | P3 |
| Size | M |
| Areas | api, ui, ux, security |
| Gate | none |
| Depends on | GAME-038, GAME-039 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-16 |
| Claimed by | claude@2026-12-16T17:27:36Z |
| PR | — |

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
- 2026-12-16 Ming: "tạo tất cả ticket ngay bây giờ" (pets, D208).

## Handoff
- 2026-12-16 — claude — BACKLOG; created from /idea VIS-08 pets (D208).
