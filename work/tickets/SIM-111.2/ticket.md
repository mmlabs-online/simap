# SIM-111.2: Seat set Art dialog on the Map items page

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui |
| Gate | none |
| Depends on | SIM-111 |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/349 |

## Goal
An Admin uploads, previews and removes a seat set's desk and chair images per direction from the Seat Sets section.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Per-set art*; D107 (2); split from SIM-111 (Ming 2026-12-03, batch 2026-12-03-3, Q5); `work/tickets/SIM-111/plan.md` "Split proposal".

## Scope
- Art button per set row; dialog with Desk/Chair sections for the roles the mode uses, per-direction choose/remove/preview, size hint.
- API client methods (get/put/delete image) and a shared image cache with a `set:` id family.

## Out of scope
- Storage and the image API (SIM-111 slice 1).

## Acceptance criteria
- [ ] An Admin can upload or remove a PNG per role and direction; client checks size, format and 64 KB before sending.
- [ ] Previews show the stored image and refresh after a change (version bump).
- [ ] Errors use the existing art error copy; non-Admins never see the control.

## Technical notes
- Files: `src/ui/mapItems/**`, `src/lib/sprites/item-art.ts` (id helpers), `src/ui/copy/mapItems.ts`.
- Answers already given for SIM-111 apply (Q7–Q12 in `work/tickets/SIM-111/ticket.md`).

## Test plan
- Unit tests per the SIM-111 plan's split section.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03: created from SIM-111's split (Ming accepted the default of Q5).
- Plan approved (2026-12-08, batch 2026-12-08-1).
- Merge approved (2026-12-08, batch 2026-12-08-1).
- 2026-12-08: batch questions 10–14 answered at their defaults (see work/batches/2026-12-08-1.md).

## Handoff

### 2026-12-08 — claude — DONE
- Agent calls: 4, ~295k tokens in+out (frontend-developer×1 opus 48k, planner×1 opus 102k, implementer×1 opus 91k, reviewer×1 opus 53k).
- Done: Art dialog, API client, set image ids, client checks; review PASS attempt 1; PR #349.
- In progress / next: auto-merge after green CI (Medium, merge approved); SIM-111.3 reuses `setImageId` / `getArtImage`.
- Gotchas: no click-through in `pnpm dev`; Drive check is Ming's after merge.

