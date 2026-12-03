# SIM-113: Hide Rooms from the User nav and redirect User room links to check-in

| Field | Value |
|---|---|
| State | MERGED |
| Priority | P2 |
| Size | S |
| Areas | ui |
| Gate | none |
| Depends on | — |
| Needs Ming | — |
| Attempts | 1 |
| Created | 2026-12-03 |
| Claimed by | — |
| PR | https://github.com/mmlabs-online/simap/pull/230 |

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

### 2026-12-03 — claude — DONE
- Agent calls: 5, ~212k tokens (planner×1 sonnet 34k, implementer×2 default 50k+33k, reviewer×2 default 58k+38k)
- Done: fast lane (no consult). Rooms is hidden from the User nav; `/rooms*` redirects a User to check-in; in-app links are tier-aware. REWORK after attempt 1 (My Portal device placement link and Dashboard links), PASS on attempt 2. PR https://github.com/mmlabs-online/simap/pull/230.
- In progress / next: Ming merges, then checks as User, Manager and Admin. Decide whether `/devices/<id>` should be open to Users.
- Gotchas: `main` (#228, docs only) was merged into the branch instead of rebased, because the session cannot force-push. SIM-114/115 touch `CheckinView.tsx` and `CheckinPage.tsx` as well.
