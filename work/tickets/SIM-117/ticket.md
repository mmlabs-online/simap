# SIM-117: Remove the Map tab from the room detail; Manager room pages hide Admin controls

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | SIM-115, SIM-116 |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | |
| PR | https://github.com/mmlabs-online/simap/pull/237 |

## Goal
The room detail becomes a management page (seat list) with no duplicate map.

## Scope reference
`docs/spec-v1.md` D108 sections: ROO "Rooms page and room detail per tier", LAY "Room view (all roles)"; D108 (2)–(4).

## Scope
- Drop the Seats | Map tabs on `/rooms/<code>`; the seat list is the page.
- Check Manager sees no create/edit/disable/delete room and no layout editor entry.

## Out of scope
- Layout editor changes.

## Acceptance criteria
- [ ] `/rooms/<code>` shows the seat list with no Map tab for every tier; `?seat=<code>` still opens that seat's detail.
- [ ] Manager sees the room list and detail with assign/remove occupant, tags and "cannot seat", and no room create/edit/disable/delete or Edit layout.
- [ ] Admin keeps every room and seat management action and the layout editor.
- [ ] No dead code or copy left for the removed tab.

## Technical notes
- Files: `src/ui/seats/{SeatsPage,SeatsView}.tsx`, `src/ui/rooms/RoomsView.tsx`, `src/ui/copy/`.
- Risks / open questions: none open.

## Test plan
- Unit: view per tier.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.
- 2026-12-03 Ming: "duyệt hết; cho merge cả 5; các câu theo mặc định" — Plan approved (2026-12-03, batch 2026-12-03-1). Merge approved (2026-12-03, batch 2026-12-03-1). Q4: Admin-only "Edit layout" link in the room detail header; legacy `?tab=map` shows the seat list.

## Handoff

### 2026-12-03 — claude — DONE (PR #237)
- Agent calls: 4, tokens ~156k (implementer×2 opus 42k+27k, reviewer×2 opus 51k+37k); consult/plan in the batch PLAN phase.
- Done: Map tab removed, Admin Edit layout link in header, legacy `?tab=map` shows the list; REWORK attempt 1 (dead `editHref` in RoomMapSection, duplicate href helper), PASS attempt 2; PR https://github.com/mmlabs-online/simap/pull/237.
- In progress / next: CI, then batch merge rule (medium, merge approved) → batch DONE.
- Gotchas: the attempt-2 reviewer would not commit review.md (role rule); the orchestrator committed it.
