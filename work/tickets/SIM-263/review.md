Verdict: PASS

## Attempt 1 — 2026-12-23

### Checks (run by reviewer)
- `pnpm format:check`: exit 0. `pnpm typecheck`: exit 0. `pnpm check:layers`: exit 0.
- `pnpm test`: exit 0, 1037 files passed, 1 skipped; 11219 tests passed, 7 skipped.
- `pnpm build`: exit 0.
- `pnpm test:db`: **first run failed**, 1 of 1687: `chat-images.db.test.ts` › org sweep › "deletes exactly 20 expired
  image messages" (expected 11, got 1). That file alone then passed 5 of 5, and a second full run passed 98 files, 1687
  tests. The first run shared the machine with the build and unit tests. Neither the test nor its code
  (`src/server/chat/images.ts:186`) is touched by this ticket, so it is a follow-up, not an issue here.

### Browser (reviewer, Playwright)
- `/dev/gaming` (on, points off, no arena, closed, cap below stake, both fields invalid) and `/dev/arena-limit` at 1280
  and 390 px: `scrollWidth` equals the viewport, no console errors. All 12 committed screenshots looked at and correct.
- Keyboard: Tab goes link (when shown), switch, Highest stake, Daily stake cap; each has a visible 2 px outline. Space
  toggles the switch and enables Save. Labels, error text and the points-off hint are exposed to assistive technology.
- The dev page's Save does nothing, so the real `PetBattleSettings` was also run in a scratch page with a fake API:
  Enter saves, a double Enter sends one PUT, an invalid Enter sends none, and 409, 422 and 503 keep the draft and show a
  message.
- Not done: the signed-in run with a real layout editor (no sign-in here).

### Decisions asked for
1. **A no-change save writes no audit row: accepted.** SYS-03 says "every change writes an audit row"; a save with nothing
   changed has no old and new values to record. The plan states this reading under Assumptions and Ming approved the plan.
   The points and SiLoteri settings saves do the same. The UI does not offer Save on an unchanged form. Each changing save
   writes exactly one row (DB test).
2. **The section is absent from the production build: confirmed.** In my build, `.next/static` has no "Turn pet battles
   on", "Highest stake", "Daily stake cap" or `pet-battles` string, while the control "Turn SiLoteri on" is there; the
   server output has none of the section copy either. On the built server `/dev/gaming` and `/dev/arena-limit` answer 404.
   The API itself is live in production, as the plan says, which is why Issue 1 matters now.

### Acceptance criteria
- [x] Switch, ranges, 422 with the field: `pet-battle-settings.test.ts`, `route.test.ts`, browser run
- [ ] Admin changes, any member reads, audit: writes and audit are met (`route.test.ts`, `settings.db.test.ts`); the
  member read exposes disabled rooms, see Issue 1
- [x] Points off: `PetBattleSection.test.tsx`, `/dev/gaming?points=off`
- [x] Lists rooms with an arena, or says none: `PetBattleSection.test.tsx`, `settings.db.test.ts`, browser run
- [x] `arena_limit`; one per room elsewhere; generator never places one: `layout.db.test.ts`, `layout.test.ts`, layout
  `route.test.ts`, `place-tool.test.ts`, `compile.test.ts`
- [x] Keyboard, labels, 390 px: browser run
- [x] Hidden in production (plan row 7): `GamingSettingsPage.test.tsx`, bundle search

### Issues
#### Issue 1 — 🔴 blocker — access rule (ROO-03, D96)
- **Where**: `src/server/pet-battle/settings.ts` `listArenas` and `readPetBattleView`;
  `src/app/api/pet-battles/settings/route.ts` GET (`tier: "user"`)
- **Expected**: a User never sees a disabled room (spec ROO-03 *While disabled*); `visibleRoomSql` in
  `src/server/rooms/visibility.ts` is "the one read rule for disabled rooms".
- **Actual**: the query has no visibility filter, so any User gets the code and name of every disabled room with an arena.
  The plan's assumption that members can already see room codes does not hold for disabled rooms.
- **Fix instruction**: add a `tier: Tier` parameter to `listArenas` and `readPetBattleView`; add
  `and ${visibleRoomSql("r", tier)}` to the `where` clause of `listArenas`; pass `ctx.tier` from both GET and PUT. Manager
  and Admin keep the flagged disabled rooms, so the section does not change. Tests: in `settings.db.test.ts` › arenas, a
  User gets only C401 while Manager and Admin get both; in `route.test.ts`, the tier is passed on.

### Rules (CLAUDE.md)
No violations found. Every changed file is in the plan's list; `closed-*.png` are two extra screenshots. No High path.

### Blockers from review agents
- `security-review.md` finding 1 is Issue 1 above; I checked it against the spec and the code and agree.

### Nits (do not block)
- After a save with Enter, keyboard focus drops to the page body because the fields are disabled while saving. The
  SiLoteri form disables its fields the same way.
- "Pet battles" appears as both the card title and the switch group title, as in the SiLoteri card.

### Ming verification after merge
- Place an arena in two rooms; a second one in the same room is refused with "A room can have only one pet arena."

### Follow-ups (out of scope)
- Chat image sweep (`src/server/chat/images.ts:186`, `chat.ts:125`): `delete … where id in (select … limit … for update
  skip locked)` deleted 30 rows instead of 20 once. A likely cause, not proven, is Postgres running the subquery more than
  once under some query plans; a materialized CTE would rule that out. Until then `pnpm test:db` can fail at random.
- SIM-267's ticket already includes removing the development-only condition; it needs no further change.
- SIM-264: if it reuses `listArenas`, pass the tier, and check that the room is not disabled.

## Attempt 2 — 2026-12-23
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`, `pnpm typecheck`, `pnpm check:layers`, `pnpm build`: exit 0; layers `2629 files, no violations`.
- `pnpm test`: exit 0, 1037 files passed, 1 skipped; 11219 tests passed, 7 skipped.
- `pnpm test:db`: exit 0, 98 files, 1687 tests passed. The chat sweep failure of attempt 1 did not recur.

### Issue 1 (attempt 1): fixed
- `listArenas` applies `visibleRoomSql("r", tier)`; GET and PUT pass `ctx.tier`, the tier from the verified token.
- The tests catch a regression. In a scratch copy with the filter and the tier arguments removed, `settings.db.test.ts`
  › arenas failed (a User got C210) and two `route.test.ts` cases failed (tier missing).
- Manager and Admin still get the disabled room, flagged, so the section's "Closed, room disabled" state is unchanged.

### Scope
The rework commit changes only `settings.ts`, `route.ts`, their two test files, `impl-log.md` and the ticket state. All
are in the plan's list. No UI file changed, so the browser run and screenshots of attempt 1 still apply; they were not
repeated.

### Acceptance criteria
- [x] Admin changes, any member reads, one audit row per changing save: `route.test.ts`, `settings.db.test.ts`
- [x] All other criteria: evidence as in attempt 1; their tests passed again
- [x] Hidden in production: the new build's client bundle has no section copy and no `pet-battles` path

### Issues
None.

### Rules (CLAUDE.md)
No violations found.

### Blockers from review agents
The security review's attempt 1 blocker is Issue 1, fixed. Its attempt 2 is written in parallel; the orchestrator merges it.

### Nits, Ming verification after merge, follow-ups
As in attempt 1.
