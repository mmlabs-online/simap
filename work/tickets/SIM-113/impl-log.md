## Attempt 1 — 2026-12-03

### Files touched
| File | Required because |
|---|---|
| src/lib/nav.ts | Rooms `minTier: "manager"` (AC1) |
| src/lib/rooms-redirect.ts (+ .test.ts) | pure redirect target (AC2, AC3) |
| src/ui/rooms/RoomsRedirect.tsx (+ .test.tsx) | client wrapper, User only redirected, null until tier known (AC2-4) |
| src/ui/index.ts, src/app/(app)/rooms/page.tsx, [roomCode]/page.tsx, [roomCode]/edit/page.tsx | export + wrap pages |
| src/ui/search/search-state.ts (+ test), SearchView.tsx, portal/SeatCard.tsx | tier-aware `seatResultHref(hit, tier?)`; User → `/checkin?room=&seat=` (AC5) |
| src/ui/checkin/CheckinView.tsx (+ test) | noSeat link `/search` for a User (AC5); copy unchanged |
| src/ui/checkin/CheckinPage.tsx | `detailHref` null for a User, hides "open in room" link (AC5) |
| src/ui/portal/MySeatView.tsx (+ test) | empty-state link `/search` for a User via `useSession` (AC5) |
| src/lib/nav.test.ts, src/ui/AppShellView.test.tsx | per-tier nav expectations (AC1) |

### Tests added / changed
- rooms-redirect.test.ts › rooms index, detail and edit, encoding, seat kept, non-rooms paths
- nav.test.ts › user nav (no rooms; manager/admin keep it); AppShellView.test.tsx › rooms link per tier
- RoomsRedirect.test.tsx › user/manager/admin/no session (useEffect mocked to run inline; no testing-library)
- search-state.test.ts › seatResultHref tier cases; MySeatView.test.tsx and CheckinView.test.tsx › User gets no `/rooms` link
- MySeatTab.test.tsx:45 needed no change (no session = existing behavior).

### Checks (actual output summary)
- typecheck: `pnpm typecheck && pnpm check:layers` exit 0; "check-layers: 1273 files, no violations"
- format:check: exit 0, "All matched files use the correct format."
- test: 495 files passed | 1 skipped; 4877 passed | 7 skipped
- build: exit 0

### Out-of-plan files
None. Spec D108 not re-read separately; no conflict noticed with the plan.

### Follow-ups (noticed, not done)
- Remaining non-test `"/rooms"` refs (EditorViews, LayoutEditor*, SeatsView BackLink) are Manager/Admin-only surfaces; verified by grep.
- Empty-state copy "Browse rooms" now points a User to Search; copy not changed (SIM-114/115 own check-in).
- User with no session tier (null) keeps the old links; only reachable outside AuthGate.

### Scope self-check
- Could the diff be smaller? No.
- Diff size: ~+96 / -16 tracked, plus 4 new files.

## Attempt 2 — 2026-12-03 (REWORK: review Attempt 1 issues 1 and 2)

### Files touched
| File | Required because |
|---|---|
| src/ui/devices/device-labels.tsx | Issue 1: `PlacementLabel` links a User to `seatResultHref(...)` (`/checkin?room=&seat=`); Manager/Admin keep `roomDetailHref` |
| src/ui/dashboard/DashboardView.tsx | Issue 2: seat-holder seat links use `seatResultHref` for a User |
| src/ui/rooms/RoomCard.tsx | Same AC5 gap found while testing Dashboard: room-card code linked a User to `/rooms/<code>`; User now gets `/checkin?room=<code>` |
| src/ui/portal/MyDevicesTable.test.tsx | placement link test: user has no `href="/rooms`, gets check-in href; manager keeps `/rooms/R1` |
| src/ui/dashboard/DashboardView.test.tsx | User session: no `href="/rooms`, check-in hrefs for seat and room card |

### Checks
- format:check, typecheck, check:layers ("1273 files, no violations"): exit 0
- test: 495 files passed | 1 skipped; 4879 passed | 7 skipped

### Out-of-plan files
- device-labels.tsx, DashboardView.tsx, RoomCard.tsx (+ the two tests): all were in the plan's "Not changed" list as assumed Manager/Admin-only; they render for Users (My Portal, Dashboard, per D97), so AC5 requires the change. RoomCard was not named in the review but has the same defect on the Dashboard.

### Follow-ups
- `DeviceNameLink` -> `/devices/<id>`: check whether open to Users (from review).

### Scope self-check
- Smallest diff: yes; no other files touched.
