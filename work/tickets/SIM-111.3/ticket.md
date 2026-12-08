# SIM-111.3: Maps draw a seat set's own art before the item's art

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P3 |
| Size | M |
| Areas | ui, api |
| Gate | none |
| Depends on | SIM-111, SIM-110 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/350 |

## Goal
The map, check-in view and editor draw a set's desk and chair art first, then the item's art, then the existing fallback.

## Scope reference
`docs/spec-v1.md` LAY-07 phase 2 *Per-set art*; D107 (2); split from SIM-111 (Ming 2026-12-03, batch 2026-12-03-3, Q5); `work/tickets/SIM-111/plan.md` "Split proposal".

## Scope
- Set art flags reach the layout read and the map view; `resolveItemArt` tries set art first (with `imageFits` as guard); `placedArtEntries` preloads set art; the editor palette swatch shows set art.

## Out of scope
- Storage and the image API (SIM-111 slice 1).

## Acceptance criteria
- [ ] Maps draw set art first, then the item's art, then the existing fallback.
- [ ] A wrong-size or missing set image falls through to the item's art.
- [ ] A Standard room with no set art draws exactly as before.

## Technical notes
- Files: `src/lib/sprites/{item-art,placement}.ts`, `src/server/layout/layout.ts`, `src/lib/sprites/map-view.ts`, `src/ui/roomlayout/**`, `src/lib/layout-editor/palette.ts`.
- Answers already given for SIM-111 apply (Q7–Q12 in `work/tickets/SIM-111/ticket.md`).

## Test plan
- Unit tests per the SIM-111 plan's split section.
- Manual: check a Standard room is unchanged.

## Notes / answers from Ming
- 2026-12-03: created from SIM-111's split (Ming accepted the default of Q5).
- Plan approved (2026-12-08, batch 2026-12-08-1).
- Merge approved (2026-12-08, batch 2026-12-08-1).
- 2026-12-08: batch questions 15–16 answered at their defaults (see work/batches/2026-12-08-1.md).

## Handoff
### 2026-12-08 — claude — DONE (attempt 2)
- Agent calls: 3, about 57k tokens in total: implementer×1 (default model) 22k, reviewer×1 (sonnet) 18k, security-ai-generated-code-auditor×1 (sonnet) 17k.
- Done: CI on #350 failed in test:db because the `seatSetArt` fixture's `drive_file_id 'file-1'` broke `seat_set_art_image_check`. The fixture was fixed in attempt 2: review PASS, security no findings.
- In progress / next: Ming merged #350 at 02:55, right after its red CI run and before this fix. main CI (04c14511) is red in test:db. The fix goes to main through a follow-up PR from the session branch.
### 2026-12-08 — claude — DONE
- Agent calls: 3, about 207k tokens in total: implementer×1 (default model) 101k, reviewer×1 (default model) 75k, security-ai-generated-code-auditor×1 31k. Consult and plan were done earlier in the batch by the stopped session.
- Done: implemented on the approved plan, attempt 1 review PASS, security PASS; PR #350 (Medium, merge approved in batch 2026-12-08-1).
- In progress / next: wait for CI, then merge under the merge rule. Ming does the manual check after merge.
- Gotchas: no Postgres in the sandbox, so the new layout DB test runs in CI only.
