# SIM-111: Per-set art per direction for a seat set's desk and chair (slice 1: storage, image API, DTO)

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P3 |
| Size | M |
| Areas | ui, api, db, security |
| Gate | plan-approval |
| Depends on | SIM-107 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-02 |
| Claimed by | claude@2026-12-03T07:57:16Z |
| PR | — |

## Goal
An Admin can give a seat set its own desk and chair images per direction, so an org can have several seat looks.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Per-set art*; LAY-07 custom image rules; D107 (2); SIM-036.5 image serving.

## Scope
- Store per-set art per direction (expand-only migration), upload/remove API with the LAY-07 image rules, Map items UI, map fallback set art → item art.

## Out of scope
- New item kinds; other desk sizes.

## Acceptance criteria
- [ ] An Admin uploads or removes a PNG per direction for a set's desk and chair; same size, format and 64 KB rules as map item images, checked before any DB or Drive call.
- [ ] Images are stored and served like map item images (org-scoped, bearer, ETag, `private, no-cache`).
- [ ] Maps draw set art first, then the item's art, then the existing fallback.
- [ ] Every change is audited; non-Admins get 403 from the auth wrapper.

## Technical notes
- Files: `db/migrations/**` (High), `src/server/seat-sets/**`, `src/app/api/seat-sets/**`, `src/ui/mapItems/**`, `src/lib/sprites/item-art.ts`.
- Risks / open questions: none open (OQ-79 to OQ-88 answered, D107).

## Test plan
- Unit: validators and fallback; DB tests for storage and scoping.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03 Ming: "duyệt hết; cho merge 110, 112; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-3). No merge approval (High: Ming merges). Answers (defaults): Q5 this ticket = slice 1 (migration + image API + DTO), SIM-111.2 and SIM-111.3 created for the UI and map drawing; Q6 child table seat_set_art; Q7 art kept on mode/desk/chair change; Q8 palette swatch shows set art (SIM-111.3); Q9 hidden sets keep their art; Q10 Standard set may have art; Q11 PUT returns set DTO, DELETE 204; Q12 directions follow artDirAllowed.
- 2026-12-02: Ming accepted every default of OQ-79 to OQ-88 ("đồng ý tất cả"), D107.

## Handoff
