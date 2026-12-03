# SIM-113: Hide Rooms from the User nav and redirect User room links to check-in

| Field | Value |
|---|---|
| State | IN_PROGRESS |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 0 |
| Created | 2026-12-03 |
| Claimed by | claude@2026-12-03T02:54:21Z |
| PR | — |

## Goal
Users stop landing on Rooms pages: the nav has no Rooms entry for them and old room links open the check-in view.

## Scope reference
`docs/spec-v1.md` D108 sections: SHL-01 (nav per tier), ROO "Rooms page and room detail per tier"; D108 (1), D74 (redirect pattern), D97.

## Scope
- `navItemsFor("user")`: Home, Search, My Portal (no Rooms).
- Client-side redirect for a User on `/rooms`, `/rooms/<code>`, `/rooms/<code>/edit`.

## Out of scope
- Check-in view changes (SIM-114, SIM-115).
- API changes (UX only).

## Acceptance criteria
- [ ] A User's nav (rail and bottom bar) shows Home, Search, My Portal and no Rooms; Manager and Admin still see Rooms.
- [ ] A User opening `/rooms` is redirected to `/checkin`.
- [ ] A User opening `/rooms/<code>` or `/rooms/<code>/edit` is redirected to `/checkin?room=<code>`, keeping `seat=<code>` when present.
- [ ] Manager and Admin are never redirected; the rooms APIs are unchanged.
- [ ] No in-app link sends a User to `/rooms` (grep the UI).

## Technical notes
- Files: `src/lib/nav.ts`, `src/app/(app)/rooms/**`, a redirect component like `RequestsRedirect`.
- Risks / open questions: none open.

## Test plan
- Unit: nav per tier; redirect target per path.
- Manual: check User, Manager and Admin at desktop and 390 px.

## Notes / answers from Ming
- 2026-12-03: Ming accepted the role split ("đồng ý tất cả"), D108.

## Handoff
