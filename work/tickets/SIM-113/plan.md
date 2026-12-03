Status: READY

# Plan — SIM-113: Hide Rooms from the User nav and redirect User room links to check-in

High path: none of the files below match a High path in `.claude/loop.config.md`. Gate none; fast lane, no consult.

## Scope summary
Ticket scope (`work/tickets/SIM-113/ticket.md`):
- "`navItemsFor("user")`: Home, Search, My Portal (no Rooms)."
- "Client-side redirect for a User on `/rooms`, `/rooms/<code>`, `/rooms/<code>/edit`."
- Out of scope: "Check-in view changes (SIM-114, SIM-115)" and "API changes (UX only)."
Spec refs named by the ticket: `docs/spec-v1.md` D108 (SHL-01 nav per tier, ROO "Rooms page and room detail per tier"), D74 (redirect pattern, `RequestsRedirect`), D97 (Dashboard and Members hidden from User nav). Ming accepted the role split 2026-12-03.
Implementer: read spec D108 / SHL-01 / ROO before coding; if it differs from this plan, the spec wins, so flag it in impl-log.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | User nav (rail and bottom bar) shows Home, Search, My Portal, no Rooms; Manager and Admin still see Rooms | `src/lib/nav.test.ts` › user ids exclude `rooms`, manager/admin include it; `src/ui/AppShellView.test.tsx` › user render has no `href="/rooms"`, manager/admin render has it (rail and bottom bar) |
| 2 | User on `/rooms` goes to `/checkin` | `src/lib/rooms-redirect.test.ts` › `/rooms` → `/checkin`; local run as User |
| 3 | User on `/rooms/<code>` or `/rooms/<code>/edit` goes to `/checkin?room=<code>`, keeping `seat=<code>` | `rooms-redirect.test.ts` › code, edit, encoded code (`A 1`), seat kept, repeated/odd seat param, trailing slash |
| 4 | Manager and Admin never redirected; rooms APIs unchanged | `src/ui/rooms/RoomsRedirect.test.tsx` › manager/admin render children and no navigation; `git diff` touches no `src/app/api/**` or `src/server/**` |
| 5 | No in-app link sends a User to `/rooms` | `grep -rn '"/rooms' src/ui` (non-test) shows only Manager/Admin-only surfaces or tier-aware helpers; tests in the table below |

## Ming verification after merge
Check as User, Manager and Admin on desktop and at 390 px (nav, old `/rooms*` bookmarks). Needs a real Identity login.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/nav.ts` (rooms entry line 36; `navItemsFor` line 67) | Rooms `minTier: "manager"` (roomEditor stays admin) | AC1. Check `isActive`/`NavItem` users do not break | No |
| `src/lib/rooms-redirect.ts` (new, pure) | `userRoomsRedirectTarget(pathname, search): string \| null`; null when not a `/rooms` path | AC2, AC3; unit-testable | No |
| `src/lib/rooms-redirect.test.ts` (new) | Tests listed below | R5 | No |
| `src/ui/rooms/RoomsRedirect.tsx` (new, `"use client"`) | Wrapper: `useSession()` tier; if User, `router.replace(target)` in `useEffect` and render null; else render children. Model on `src/ui/requests/RequestsRedirect.tsx`; uses `usePathname` / `useSearchParams` | AC2-4 | No |
| `src/ui/rooms/RoomsRedirect.test.tsx` (new) | Wrapper behavior per tier | R5 | No |
| `src/ui/index.ts` (near line 39) | Export `RoomsRedirect` | Pages import from `@/ui` (R1) | No |
| `src/app/(app)/rooms/page.tsx`, `[roomCode]/page.tsx`, `[roomCode]/edit/page.tsx` | Wrap existing page element in `<RoomsRedirect>` | AC2-4 | No |
| `src/ui/search/search-state.ts` (`seatResultHref`, line 160) + `search-state.test.ts` | Tier-aware: User gets `/checkin?room=<code>&seat=<code>`; keep current output for Manager/Admin. Thread tier from `SearchView.tsx:31` and `portal/SeatCard.tsx:21` via `useSession` (or a prop) | AC5; these are User-visible links to `/rooms/<code>?seat=` | No |
| `src/ui/checkin/CheckinView.tsx:75` | `noSeat` link `/rooms` → `/checkin` is circular, so remove the link for a User or point it to Search `/search`. Default: `/search` (copy unchanged; do NOT redesign the view, SIM-114/115 own it). Note in impl-log | AC5 | No |
| `src/ui/checkin/CheckinPage.tsx:256,413-415` | Hide the room-detail link (`detailHref`) for a User | AC5 | No |
| `src/ui/portal/MySeatView.tsx:101` | Empty-state link `/rooms` → `/search` for a User (tier from props or `useSession`; pure view takes a prop). Update `MySeatView.test.tsx:61` and `MySeatTab.test.tsx:45` | AC5 | No |
| `src/ui/AppShellView.test.tsx`, `src/lib/nav.test.ts` | Update/add per-tier expectations | AC1 | No |

Not changed: `SeatsView.tsx` BackLink, `RoomCard`, `LayoutEditor*`, `DashboardView`, `device-labels` (Manager/Admin-only surfaces; a User never sees them after the redirect). Verify with grep and say so in impl-log.

## Data model / migration
None.

## API contract
None (UX only; no change to `src/app/api/**`).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/rooms-redirect.test.ts` › rooms index | `/rooms` and `/rooms/` → `/checkin` |
| › room detail and edit | `/rooms/C302` and `/rooms/C302/edit` → `/checkin?room=C302` |
| › encoding | `/rooms/A%201` → `/checkin?room=A%201`; Vietnamese diacritics in the code round-trip |
| › seat kept | `?seat=C302-01` → `&seat=C302-01`; absent or empty seat dropped; unrelated params (`tab=map`) dropped |
| › non-rooms paths | `/roomsx`, `/checkin`, `/devices` → null |
| `src/lib/nav.test.ts` › user nav | Ids Home/checkin, search, portal; no rooms; manager and admin keep rooms; roomEditor still admin only |
| `src/ui/AppShellView.test.tsx` › user | No `/rooms` link in rail or bottom bar; manager/admin have it |
| `src/ui/rooms/RoomsRedirect.test.tsx` | User: children not rendered, replace called with target; manager/admin: children rendered, no replace |
| `src/ui/search/search-state.test.ts` › seatResultHref | User → checkin URL; manager → existing `/rooms/..?seat=` |
| `MySeatView.test.tsx` / `CheckinView` tests | No `href="/rooms"` for a User |

## Approach
1. Pure logic first: `rooms-redirect.ts` + tests (lib layer, no imports from ui/server).
2. Change nav `minTier`, fix tests.
3. Add `RoomsRedirect` client wrapper (below `AuthGate`, like `RequestsRedirect`); the session tier is the only gate input, UX only (API still enforces). Avoid flashing the rooms page for a User: render null while the session tier is a User, and children only once tier is known and not User (if the tier is not yet available below AuthGate, render null until it is).
4. Wire the three pages (server components stay server components; the client wrapper takes `children`).
5. Fix in-app links per the table; grep `/rooms` in non-test `src/ui` afterwards.
6. Run checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.
Rules: R1 (wrapper in `src/ui`, import via `@/`), R4 (stay in the file list; record any extra file), R5.

## Specialist input used
None (fast lane).

## Assumptions
- `useSession()` (`src/ui/session`) exposes `tier` (used in `ApprovalsPage.tsx:120-122`).
- `/checkin?room=<code>&seat=<code>` is already understood by `CheckinPage.tsx:75-77`; no check-in changes needed.
- Hotspots: `CheckinView.tsx` / `CheckinPage.tsx` are also edited by SIM-114 / SIM-115; expect a small rebase (this ticket touches only the `/rooms` link lines).
- A User's `Home` is `/` (check-in) per `navItemsFor`; unchanged.

## Blocking questions
None.

## Split proposal
None (est. under 250 changed lines).
