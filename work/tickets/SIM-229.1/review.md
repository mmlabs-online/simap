## Attempt 1 — 2026-12-17
Verdict: PASS

Scope reviewed: Part A only (plan commits 1-3, Ming approved the split with defaults; Part B is SIM-229.3).
Diff: `git diff origin/main...HEAD` (29 source/test files, plus ticket work files).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (2660 files)
- `pnpm typecheck` — exit 0, no errors
- `pnpm check:layers` — exit 0, "check-layers: 2537 files, no violations"
- `pnpm test` — exit 0, "Test Files 1001 passed | 1 skipped (1002); Tests 10574 passed | 7 skipped (10581)". Matches impl-log.
- `pnpm build` — exit 0 (Next.js build completed; route table printed). Not run by the implementer; run here.
- `pnpm vitest run src/lib/sprites/placement.golden.test.ts` — 6 passed.
- `pnpm test:db` — CI-only (needs Postgres); no server or SQL change in this diff.

### Acceptance criteria
- [x] AC1 Seated rooms render exactly as before — evidence: `git diff --stat origin/main...HEAD -- src/lib/sprites/placement.golden.test.ts src/lib/sprites/__snapshots__` is empty and the golden test passes. I read every existing-test hunk in `move.test.ts`, `remote.test.ts`, `remoteMove.test.ts`, `own-entry.test.ts`, `RoomMap.test.tsx`, `FindColleague.test.tsx`, `WhosHere.test.tsx`: they change map keys (`a` → `ma`, `s` → `m-s`, `"s2"` → `"m2"`) and arguments (`present`/`who` → `roster`, `seatId` → `memberId`, `presence` rows gain `roomId`) only. No expected tile, pose, time, walk id, alpha or path changed. `walk.test.ts` and `ownMove.test.ts` are untouched.
  - The one removed assertion (`remote.test.ts`, old "a seat not present, a missing who, or a changed avatar seed is dropped", the `swapped` block) is justified: it tested that a target keyed by a *seat* whose occupant's seed changed is rebuilt for the new occupant. With targets keyed by member id, a different seed is a different key, so that state cannot be constructed; the new occupant's case is the existing "a new stand target walks from the seat spot" test, and the old occupant's drop is covered by "a member not in the roster is dropped" (`roster: new Map()` case). The remaining two thirds of the old test are kept.
- [x] AC2 Remote motions, server positions, emotes, bubbles and own entry keyed by member id — evidence: `remote.test.ts` › "positionsByMember: keyed by member id; …", "a seatless member is kept", "reconcile: motions keyed by member id; a member whose seat changed keeps the same key and motion", "presenceRemote: a move intent keeps the motion under the member id"; `move.test.ts` › "atSeat sets memberId from who.seed", "splitIntents routes to remote by member id; another member at the same seat id is not routed"; `own-entry.test.ts` › "finds the member by id, whatever their seat (seat changed, seatless)", "ownMemberIdOf: chat identity wins; …"; `emotes.test.ts` › "emoteMembers: …"; `bubbles.test.ts` › "bubbleMembers: …"; `seat-presence.test.ts` › "seatKeyed: …"; `remoteMove.test.ts` › "motions are keyed by member id; a re-read with the same positions keeps them". All pass. Consumers of the remote store read values only (`RoomMap.tsx:286`, `:407`) or `m.seatId` (`remoteHiddenSeats`, `src/lib/sprites/remote.ts:173-174`), so the key change does not leak into the static layer.
- [x] AC3 Online tab lists a seatless member with "Lobby" — evidence: `whos-here.test.ts` › "a seatless member: seatCode null, lobby true, not focusable; Vietnamese name kept"; `WhosHere.test.tsx` › "a lobby row shows Lobby, not a seat code, and its label names the lobby". `CheckinPage.tsx` passes `allMembers` to `whosHereRows` while the map keeps `members = allMembers.filter(isSeated)`. Seated row markup unchanged (existing WhosHere tests pass unmodified apart from the new `lobby: false` field).
- [x] AC4 Find a colleague names the lobby, listed first, checked in, pickable — evidence: `find-colleague.test.ts` › "seatRows lobby (PRE-16)" (4 cases incl. "Sảnh Tầng 2", "Bảo Nguyễn") and "lobby targets" (`focusPlan` / `readyToFocus`); `FindColleague.test.tsx` › "a lobby row names the lobby and is pickable". Pick → `{kind:"lobby", roomCode, name}` (`FindColleague.tsx` `pick`), `focusFound` announces `announceLobby` (`CheckinPage.tsx` `focusFound`), room switch goes through the unchanged `focusPlan` navigate path.
- [x] AC5 R1 holds and no server file changes — evidence: `check:layers` clean; `git diff --stat origin/main...HEAD -- src/server src/app/api` is empty.

Ming verification after merge (not verified here, carry into the PR):
- On dev or staging, check in to a lobby with a seatless test member: the Online tab shows the member with "Lobby"; find a colleague shows "<lobby> (Lobby) · Checked in today", and picking it switches to the lobby. A seat room looks and animates as before (check-in walk, free walk, check-out, emotes, bubbles).

### Specific points checked
- **Find a colleague lobby reads** (`src/ui/checkin/useFindColleague.ts:50-53`): one `presenceApi.room` read per open lobby per (debounced) search, deduplicated with seat rooms through the `Set`, in parallel via `Promise.all`, as the plan's assumption states. Reads use the existing org-scoped room presence route (R6, D78: same data PRE-06 shows). Any failed read gives status `"error"`, never a throw, consistent with the existing seat-room reads. The effect is keyed by `lobbyKey` (value), so re-renders with the same lobbies do not search again. See nits for two small refinements.
- **Screenshots**: no dev page renders `WhosHere` or `FindColleague`, and the check-in page needs sign-in and a database; impl-log records why. The CLAUDE.md rule allows "the PR says why", so the PR body must carry that reason. Not a blocker.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: all new logic in `src/lib/**`, UI imports lib through `@/`; `check:layers` clean.
- R3: no config or secrets touched.
- R4: every changed file is in the plan's file list; no Part B code (no spawn tile, no walk-in/out, map still draws seated only).
- R5: checks green; new logic has tests (A2-A16).
- R6/R7: no server change; no new cross-org read.
- D36: copy only in `src/ui/copy/presence.ts` and `src/ui/copy/find-colleague.ts`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- 💭 `src/ui/checkin/useFindColleague.ts:50`: when no member matches the name (`members.length === 0`), the lobby presences are still read; an early `done("ready", seatRows(...))` before the room reads would save N requests on a miss.
- 💭 `src/ui/checkin/useFindColleague.ts:52`: a failed *lobby* read (e.g. a lobby disabled between the rooms list and the search, 404) now turns the whole search into "error", hiding seat rows that were found. Acceptable and consistent with the current all-or-nothing handling; consider tolerating lobby-read failures when Part B touches this.
- 💭 `src/lib/sprites/remote.ts:62-66`: `reconcile` reuses `prev.get(memberId)` even when the roster's `seatId` differs from `base.seatId`, so the motion's `seatId` (used by `remoteHiddenSeats`) stays stale until the presence `move` intent reaches `presenceRemote`. In practice the move intent updates it (`presenceRemote` test asserts `seatId` "b"); Part B, which widens `seatId`, could refresh `seatId`/`who` from the roster here.
- 💭 `src/ui/checkin/FindColleague.test.tsx:81`: the test name says "pick sends a lobby target", but it renders static markup and does not exercise `pick`; rename or add an interaction test later.
- 💭 `src/lib/sprites/remote.ts:113` and `useWalks.ts:84`: doc/comment lines exceed the usual wrap width (oxfmt does not wrap comments).

### Follow-ups (out of scope)
- A dev demo page rendering the Online tab and find a colleague (with a lobby row) so UI PRs can carry screenshots (impl-log follow-up).
