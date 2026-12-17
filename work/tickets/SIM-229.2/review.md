## Attempt 1 — 2026-12-17
Verdict: PASS

Diff: `git diff origin/main...HEAD` (53 source/test files, 13 screenshots, ticket work files). Plan approved with
defaults Q1 (no secondary button), Q2 (lobbies stay in the rooms count, "Lobby" card, no ring), Q3 (a seatless member
checked in today skips the request card).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2677 files)
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2554 files, no violations"
- `pnpm test` — exit 0, "Test Files 1007 passed | 1 skipped (1008); Tests 10689 passed | 7 skipped (10696)". Matches impl-log.
- `pnpm build` — exit 0, "Compiled successfully"
- `pnpm test:db src/server/dashboard/dashboard.db.test.ts` (local Postgres 16, temporary superuser role, dropped and
  cluster stopped afterwards) — exit 0, 12/12 passed (DB1-DB3 included).
- Full `pnpm test:db` on this branch — exit 0, "Test Files 95 passed; Tests 1565 passed (1565)".
- Full `pnpm test:db` on a temporary worktree of `origin/main` (removed afterwards) — exit 0, "Tests 1562 passed".
  The branch adds exactly the 3 new DB tests.
- Chat retention tests (`src/server/chat/chat-images.db.test.ts`, `src/server/chat/chat.db.test.ts`) run alone: 65/65
  pass on both the branch and `origin/main`. The 2 failures in impl-log ("org sweep, 20 expired image messages" at
  chat-images.db.test.ts:352 and "at most 500 expired rows" at chat.db.test.ts:270) did not reproduce in the reviewer's
  full run on the branch or on main. They are in files this ticket does not touch, so they look flaky
  (timing- or load-dependent) and are not blockers here. Listed under Follow-ups.

### Acceptance criteria
- [x] AC1 A member with no seat sees "Check in to lobby" and lands in the default lobby — evidence:
  `request-card.test.ts` "RC1-RC3" (`?room=` > default lobby > first room), RC4-RC6; `checkin-room.test.ts` CR1-CR3;
  `shown-room.test.ts` SR1; `visibility.test.ts` DL1-DL2; `RequestSeatCard.test.tsx` RS1-RS4. Wiring:
  `useCheckinFlow.ts` `lobbyCheckIn.onCheckIn` runs the shared `checkIn()` then `navigate(code)` on ok;
  `CheckinPage.tsx` closes the card on `checkedInToday`. Screenshot `request-card-lobby-390.png` shows
  "Sảnh chính (Lobby)" selected and "Check in to lobby".
- [x] AC2 A seated member picks a lobby on the welcome card and checks in — evidence: `checkin-popup.test.ts` WR1-WR3;
  `CheckinWelcome.test.tsx` CW1-CW3 (option "<name> (Lobby)", lobby line, lobby `roomId` sent).
- [x] AC3 "Move here" in a seat room while checked in to a lobby, and it moves — evidence: `checkin-popup.test.ts`
  BA1-BA10, MO1-MO4; `presence-api.test.ts` PA1 (`PUT /api/me/presence/room`); `CheckinButton.test.tsx` CB1-CB2;
  `useCheckinFlow.ts` move branch applies `r.value` on ok. Seat room → seat room stays Check out (BA10, PRE-03).
  Screenshot `buttons-desktop.png`.
- [x] AC4 Admin toggles Lobby; a Manager does not see it — evidence: `room-form.test.ts` RF1-RF3;
  `RoomFormDialog.test.tsx` RD1-RD3; `RoomsView.test.tsx` RV1; `RoomsPage.tsx:126` `canMarkLobby={canManage}` where
  `canManage = atLeastTier(session.tier, "admin")` (l.43). Server still refuses a Manager (SIM-228). Screenshot
  `room-edit-lobby-390.png` shows the switch, hint and the `room_has_seats` message.
- [x] AC5 Dashboard capacity excludes lobbies and shows "In lobbies now" — evidence: DB1-DB3 pass (run above);
  `DashboardView.test.tsx` DV1-DV2; RV2 (lobby card: pill, no ring). No change under `src/server/export/**`,
  `src/lib/export/**` or `ExportCard.tsx` (`git diff --stat` empty), so not in CSV. Screenshot `dashboard-390.png`.
- [x] AC6 Keyboard, screen-reader names, lobby label as text, 390 px — evidence: only native `<select>`, `<button>`,
  checkbox; "(Lobby)" is option/input text (SW1-SW2, CW1, RS1); `aria-label="Move here: <name>"` starts with the
  visible text (CB2); request-card error `role="alert"` (RS4); editor warning in the existing `role="status"` box
  (EW1). The 390 px screenshots (request card, dashboard, room edit, switcher) show no clipping or horizontal scroll.
- [x] AC7 (plan) Editor hides seat sets for a lobby; non-blocking no-door warning — evidence: `palette.test.ts`
  PG1-PG2; `reachability.test.ts` LN1-LN4; `EditorWarnings.test.tsx` EW1-EW2; `draftWarnings` unchanged so the
  golden snapshot is untouched. Screenshot `editor-lobby-no-door-desktop.png`.
- [x] AC8 Checks green — see above.

Ming verification after merge (not reviewer's; carried to the PR):
- On a deployed org with a lobby and a seatless member: the request card defaults to the lobby, "Check in to lobby"
  opens the lobby with the walk-in, and a seated member sees "Move here" in their seat room while in the lobby.
- The Dashboard "In lobbies now" number matches the Online tab counts of the open lobbies.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: new logic in `src/lib/**`; the server change stays in `src/server/dashboard/dashboard.ts` (server → server
  `@/server/presence/sql`, lib `@/lib/presence/work-date`); dev page imports ui/lib only; `check:layers` clean.
- R6: `in_lobbies` goes through `orgQuery` (`org_id = $1`); `PRESENCE_FROM` joins rooms/seats on `org_id`; the
  members join repeats `m.org_id = p.org_id`. Uses the single `activeWhere("$2")` rule from
  `src/server/presence/sql.ts:16-18` plus `p.seat_id is null and r.lobby`, `COUNTED_ROOM_SQL("r")` (disabled
  lobbies out, ROO-03) and `m.status = 'active'`. `members.tier` not read. DB2 proves cross-org isolation.
- R7: no route or status change; `moveRoom` is the existing idempotent PUT.
- R2: no schema change. R3: no config. D36: all product copy in `src/ui/copy/*`.
- R4: every changed file is in the plan's file list; no out-of-plan files.
- R5: checks green, new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- 💭 Screenshots include the Next dev indicator ("N" bubble); in `dashboard-390.png` it overlaps the A1 card's seat
  line. Hide it (`devIndicators: false` or crop) next time.
- 💭 `switcher-lobby-*.png` shows only the open list, not the input's "(Lobby)" value (covered by SW2);
  `editor-lobby-no-door-desktop.png` shows the warning box only, not the palette without seat sets (covered by PG1).

### Follow-ups (out of scope)
- Chat retention DB tests (`chat-images.db.test.ts:352`, `chat.db.test.ts:270`) failed once in the implementer's full
  run but pass in isolation and in full runs on both the branch and `origin/main`: likely flaky; worth a look if CI
  shows them again.
- From the plan (R4): "Moved to <room>" live region; a "lobby" keyword in the switcher filter.
