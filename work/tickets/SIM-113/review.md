## Attempt 1 — 2026-12-03
Verdict: REWORK

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1273 files, no violations"
- `pnpm test`: exit 0, "Tests 4877 passed | 7 skipped (4884)" (matches impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: CI-only, not run (no DB change in this diff)

### Acceptance criteria
- [x] User nav (rail and bottom bar) shows Home, Search, My Portal, no Rooms; Manager/Admin keep Rooms. Evidence: `src/lib/nav.ts:36` (`minTier: "manager"`); `src/lib/nav.test.ts` › "user sees check in, search, portal…"; `src/ui/AppShellView.test.tsx` › "rooms link: absent for a user (rail and bottom bar), present for manager and admin". All pass.
- [x] User on `/rooms` → `/checkin`. Evidence: `src/lib/rooms-redirect.test.ts` › "rooms index"; `src/ui/rooms/RoomsRedirect.test.tsx` › "user on /rooms goes to /checkin".
- [x] User on `/rooms/<code>[/edit]` → `/checkin?room=<code>`, `seat` kept. Evidence: `rooms-redirect.test.ts` › "room detail and edit", "encoding", "seat kept"; `RoomsRedirect.test.tsx` › "user: no children, replaced with the check-in target". Room codes are `[A-Z0-9._-]` (`src/lib/validate/room.ts:13`), so passing the pathname segment through unencoded is safe.
- [x] Manager/Admin never redirected; rooms APIs unchanged. Evidence: `RoomsRedirect.test.tsx` › "manager and admin: children rendered, no navigation"; `git diff origin/main...HEAD --stat` touches nothing under `src/app/api/**` or `src/server/**`. Session is always set below `AuthGate` (`src/ui/auth/AuthGate.tsx:611`), so the `tier === undefined → null` branch does not blank Manager/Admin pages.
- [ ] No in-app link sends a User to `/rooms`. FAILED, see Issues 1 and 2.

### Issues
#### Issue 1 — 🔴 blocker — AC5 / correctness
- **Where**: `src/ui/devices/device-labels.tsx:26` (`PlacementLabel`), used by `src/ui/portal/MyDevicesTable.tsx:165` (My Portal → My devices, every tier).
- **Expected**: a User sees no link to `/rooms/...` (AC5; spec SHL-01 "No in-app link sends a User to `/rooms`"). The plan listed `device-labels` as a Manager/Admin-only surface, but `PlacementLabel` is rendered in My Portal, which is in every tier's nav.
- **Actual**: a User with a device placed at a seat sees the placement as a link to `roomDetailHref(p.roomCode)` = `/rooms/<code>`.
- **Fix instruction**: in `PlacementLabel`, read `useSession()?.tier` and for a User build the link with the existing `seatResultHref({ roomCode: p.roomCode, code: p.seatCode }, tier)` (gives `/checkin?room=<room>&seat=<seat>`); keep `roomDetailHref` for Manager/Admin. Add a test (e.g. in `src/ui/portal/MyDevicesTable.test.tsx` or a device-labels test) that renders under `SessionProvider` tier `user` with a placed device and asserts no `href="/rooms` and the `/checkin?room=…&amp;seat=…` href; keep an assertion that a manager still gets `/rooms/<code>`. Record `device-labels.tsx` in impl-log (it is in the plan's "Not changed" list, so justify it under Out-of-plan files).

#### Issue 2 — 🟡 should-fix — AC5
- **Where**: `src/ui/dashboard/DashboardView.tsx:48`.
- **Expected**: no `/rooms` link for a User. D97 keeps the Dashboard page open to Users (only the nav entry is hidden; spec SHL-01 "the pages and their API stay open to Users"), so it is not a Manager/Admin-only surface as the plan assumed.
- **Actual**: a User opening `/dashboard` sees seat-holder seat codes linking to `/rooms/<code>`.
- **Fix instruction**: same pattern as Issue 1: for tier `user`, link each seat to `seatResultHref({ roomCode: s.roomCode, code: s.code }, tier)`; Manager/Admin unchanged. Add a `DashboardView` test under a User session asserting no `href="/rooms`. Note it in impl-log under Out-of-plan files.

### Rules (CLAUDE.md)
No violations found. R1: `RoomsRedirect` lives in `src/ui`, pages import via `@/ui`, pure logic in `src/lib/rooms-redirect.ts`; `check:layers` green. R4: all changed source files are in the plan's file list. R5: new logic has tests.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- 💭 `src/ui/search/search-state.ts:168`: the User branch skips `roomDetailHref`'s collapse guard, so `..` yields `/checkin?room=..`. Harmless (query string; codes are validated), just inconsistent with the Manager branch.
- 💭 `src/ui/rooms/RoomsRedirect.tsx:22`: `target ?? "/checkin"` is unreachable on the three wrapped routes except odd paths; fine as a fallback.
- 💭 The diff against `origin/main` also carries board/SIM-104 bookkeeping (`work/backlog.md`, `work/tickets/SIM-104/ticket.md`) from the merged session history; orchestrator housekeeping, not part of the ticket's code scope.

### Follow-ups (out of scope)
- Spec POR-02 says "View on map" opens `/checkin?room=&seat=` for every tier and the empty state opens the check-in browse mode (D108); this ticket only changes the User case and uses `/search` as an interim empty-state target. SIM-116 owns the rest.
- `DeviceNameLink` in My devices links to `/devices/<id>`; check whether that page is meant to be open to Users (not a `/rooms` link, so outside this ticket).
