## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — green.
- `pnpm typecheck && pnpm check:layers` — green (exit 0 for the whole chain, no leftover `openPopup`/`openFromButton` references in src).
- `pnpm test` — 495 files passed, 1 skipped; 4881 tests passed, 7 skipped. Matches impl-log.
- `pnpm build` — not re-run; impl-log reports exit 0 and the diff is lib/ui only, with typecheck green.

### Acceptance criteria
- [x] `?room=` / `&seat=` open that room and seat — existing code `CheckinPage.tsx:75-104` plus `checkin-room.test.ts › shownRoom` ("a requested code in the room list wins").
- [x] Unknown or disabled code falls back to the first room — `shownRoom` "requested code not in the list falls back to first room"; `roomCodeFromQuery` tests in `room-switcher.test.ts`.
- [x] Switcher lists every open room for every tier — existing `offeredRooms` tests (disabled filtered only); unchanged code.
- [x] Check in only in a seat room; Check out and open tag unchanged — `checkin-popup.ts:138-141` plus `checkin-popup.test.ts › buttonAction` (no seat or null code gives `hidden`, seat room gives `checkin`, active gives `checkout`); `CheckinButton.test.tsx:27-28` (`hidden` renders `""`).
- [x] 390 px and keyboard — no layout change (the button is just absent). Manual run not performed (impl-log says no browser here); nothing in the diff affects layout or focus order.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: edits only in lib and ui. R4: files match the plan. The unused `seatHere` was skipped as plan step 3 allows. R5: checks green, new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `hasSeatInRoom` has no app caller yet (planned, for SIM-115/116/118).
- Removing the `openFromButton` popup event goes slightly beyond the plan wording, but the plan allowed it ("remove if unused") and it is justified in impl-log.

### Follow-ups (out of scope)
- Manual User/Manager/Admin pass at desktop and 390 px still has to be done by a human or in the PR preview.
