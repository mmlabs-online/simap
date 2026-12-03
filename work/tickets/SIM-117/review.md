# Review — SIM-117

## Attempt 1 — 2026-12-03
Verdict: REWORK

Reviewed `git diff origin/main...HEAD` on `claude/amazing-faraday-pm9e1x` (implementer commit 07ed9976). `work/` changes for other batch tickets ignored.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1357 files)
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 1301 files, no violations"
- `pnpm test`: exit 0, "Test Files 505 passed | 1 skipped (506)", "Tests 4980 passed | 7 skipped (4987)" (matches impl-log)
- `pnpm build`: exit 0
- `pnpm test:db`: CI only, not run (no DB or server change in this diff)

### Acceptance criteria
- [x] `/rooms/<code>` shows the seat list with no Map tab for every tier; `?seat=<code>` still opens that seat's detail. Evidence: `SeatsView.tsx` has no `TabBar`, no tabpanels and no `map` prop; the seat list is a plain `div` (`SeatsView.tsx:123`). Test `SeatsView.test.tsx` "no tabs and no Map panel; the seat table shows" passes. `SeatsPage.tsx:65,91,202` build URLs with `roomSeatHref`, and the `?seat=` parsing (`parseSeatParam`, `SeatsPage.tsx:47`) is unchanged. A legacy `?tab=map` is no longer read, so it shows the seat list. Users still go through the existing redirect (`rooms-redirect.test.ts:24`). Grep for `room-tabs|RoomTab|parseRoomTab|mapEnabled|ROOM_TABS|seatsCopy.tabs|roomHref(` under `src/`: no product hits (only the unrelated `roomHref` prop in `roomlayout/EditorViews.tsx`).
- [x] Manager sees the room list and detail with assign/remove occupant, tags and "cannot seat", and no room create/edit/disable/delete or Edit layout. Evidence: `editHref` and `onAdd` are passed only when `canManageSeats(tier)` is true (`SeatsPage.tsx:195-196`). `canManageSeats` is admin-only (`seat-actions.ts:193`, test `seat-actions.test.ts:71-77`). Test "Edit layout link only with editHref…" checks that the link is absent without `editHref`. Room list create/edit/disable/delete stay gated by `canManage = atLeastTier(tier,"admin")` (`RoomsPage.tsx:28`, `RoomsView.tsx:48,98`; `RoomsView.test.tsx` green). Manager seat buttons (`seatButtons`, `seat-actions.ts:66-79`) are unchanged. The seat detail page shows no room edit/disable/delete controls.
- [x] Admin keeps every room and seat management action and the layout editor. Evidence: the Edit layout link in the header (`SeatsView.tsx:73-89`) uses `roomEditorHref(roomCode)` and has `min-h-control`. It also shows in an empty room and is absent for a missing room (same test). Add seats and the seat actions are unchanged.
- [ ] No dead code or copy left for the removed tab. FAILED, see Issue 1.

Merged-ticket dependencies (SIM-114/115/116/118): nothing they use was removed. `useRoomLayout`, `useCatalogImages`, `placedArtEntries` and `RoomMapSection` are still used by `CheckinPage.tsx:361`. `TabBar` is still used by `portal/PortalTabs.tsx`. The SIM-115 "Manage seat" link (`checkin-seat-actions.ts:51-54`, `/rooms/<room>?seat=<seat>`) and search links (`search-state.ts:171,174`) build only `?seat=`, which still works. No link anywhere builds `?tab=map`.

Manual browser run (desktop and 390 px) was not done (impl-log says so). The unit tests cover the view per tier, so this is not a blocker on its own. The orchestrator can do it before the PR is opened, or list it in the PR.

### Issues
#### Issue 1 — 🔴 blocker — dead code left for the removed tab (AC4)
- **Where**: `src/ui/roomlayout/RoomMapSection.tsx:23` (prop `editHref?: string`), `:55` (destructure), `:126` (`(!bare || editHref)`), `:136-143` (the `editHref && !view?.truncated` Link). Also `src/ui/roomlayout/RoomMapSection.test.tsx:100-116` (test "Edit layout link only with editHref, also on an empty map, hidden when truncated").
- **Expected**: AC4 says "No dead code or copy left for the removed tab". The `editHref` prop of `RoomMapSection` existed only to give the Map tab its Edit layout link (plan Finding 1). Its only caller was the removed `map=` slot in `SeatsPage.tsx`.
- **Actual**: No caller passes `editHref` anymore (grep: `CheckinPage.tsx:361` does not pass it). The prop, its render branch and its test remain.
- **On R4**: R4 does not make this acceptable. The removal is required by the ticket's own AC4, not a scope expansion. The plan's Assumptions already say: "Reviewer may ask to remove it; if so, add `RoomMapSection.tsx` and its test to the list." It is about 15 lines and has a single caller.
- **Fix instruction**: In `RoomMapSection.tsx`, delete the `editHref` prop (type and destructure) and the `{editHref && !view?.truncated && (<Link …>)}` block. Change the header guard `(!bare || editHref)` to `!bare`. Remove `import Link from "next/link"` if it has no other use (today line 4 is used only there). Then simplify the header: if `!bare` leaves just the heading block, the `justify-between` wrapper may stay, but do not change the visible output for the check-in map. In `RoomMapSection.test.tsx`, delete the "Edit layout link only with editHref…" case (L100-116). Check that `roomlayoutCopy.editLayout` is still used (it is, `SeatsView.tsx:80`). Record both files under "Out-of-plan files" in impl-log, justified by AC4 and this review. Re-run format:check, typecheck, check:layers, test and build.

#### Issue 2 — 🟡 should-fix — new helper duplicates an existing one
- **Where**: `src/ui/seats/room-href.ts:2-4` (`roomSeatHref`) and `src/ui/seats/room-href.test.ts`.
- **Expected**: One helper for the `?seat=` URL. `src/ui/seats/seat-view.ts:19-22` already exports `seatHref(pathname, seatCode)` with the same body (`seatCode === null ? pathname : \`${pathname}?seat=${encodeURIComponent(seatCode)}\``). It is tested at `seat-view.test.ts:81-86` and used by `search-state.ts:174`.
- **Actual**: `roomSeatHref` is a byte-for-byte duplicate in a new file.
- **Fix instruction**: In `SeatsPage.tsx`, import `seatHref` from `./seat-view` (the file already imports `panelView, parseSeatParam, retryTarget` from it, line 29) and use it at L65, L91 and L202. Delete `src/ui/seats/room-href.ts` and `room-href.test.ts`. If you want the encoding cases (`&`, `#`, diacritics) and "never produces `tab=`" kept, add them to the existing `seatHref` describe block in `seat-view.test.ts`. Note the deviation from the plan's file list in impl-log.

### Rules (CLAUDE.md)
No violations found. R1: ui-only changes, and `check:layers` is clean. D36: the label reuses `roomlayoutCopy.editLayout`. R4: every changed `src/` file is in the plan's list. R5: checks are green and the new view logic is tested.

### Blockers from review agents
None.

### Nits (do not block)
- The Edit layout Link's class string is now copied in `SeatsView.tsx:78` and `RoomMapSection.tsx:139`. Issue 1 removes the second copy, so no shared constant is needed.

### Follow-ups (out of scope)
- DSH-02 PNG layout export is still unbuilt (SIM-116b, as the plan notes). This ticket removed no export code.
- Ming may want the old "hide Edit layout when the layout is truncated" rule back. The plan's Assumptions note that the editor has its own gate.

## Attempt 2 — 2026-12-03
Verdict: PASS

Reviewed `git diff origin/main...HEAD` on `claude/amazing-faraday-pm9e1x` at 44fd7414 (rework commit 1e6a5ea6). `work/` changes for other batch tickets ignored.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (1355 files)
- `pnpm typecheck`: exit 0
- `pnpm check:layers`: exit 0, "check-layers: 1299 files, no violations"
- `pnpm test`: exit 0, "Test Files 504 passed | 1 skipped (505)", "Tests 4976 passed | 7 skipped (4983)" (matches impl-log Attempt 2; -4 tests vs Attempt 1 = the 1 removed `RoomMapSection` case + the 3 deleted `room-href.test.ts` cases)
- `pnpm build`: exit 0
- `pnpm test:db`: CI only, not run (no DB or server change)

### Attempt 1 issues
- Issue 1 (dead `editHref`): fixed. `RoomMapSection.tsx` has no `editHref` prop, no Link block and no `next/link` import; the header guard is `{!bare && (...)}` (`RoomMapSection.tsx:122`). The test case "Edit layout link only with editHref…" is removed. Grep `editHref` under `src/`: only `SeatsView.tsx` and `SeatsPage.tsx:194` (the new Admin header link). `roomlayoutCopy.editLayout` is still used by `SeatsView.tsx`.
- Issue 2 (duplicate helper): fixed. `room-href.ts` and its test are deleted; `SeatsPage.tsx:29` imports `seatHref` from `./seat-view` and uses it at L64, L90, L201. Grep `roomSeatHref|room-href` under `src/`: no hits.

### seatHref test coverage after deleting room-href.test.ts
`seat-view.test.ts:81-86` ("encodes the code and keeps the path") covers the bare path (`null`), a plain code and percent-encoding (`"A B"` gives `?seat=A%20B`), so the `encodeURIComponent` call is pinned. The deleted `&`/`#`/diacritic and "no `tab=`" cases were not moved (see Nits). `seatHref` cannot produce `tab=` by construction (it takes no tab argument). Coverage is sufficient for R5.

### CheckinPage (SIM-114/115/116/118)
`CheckinPage.tsx:361-377` passes `state`, `onRetry`, `onSelect`, `catalogImages`, `presenceView`, `fill`, `fitKey`, `CHECKIN_MAP` and `notice`; it never passed `editHref`. Before the change, with no `editHref`, the header rendered only when `!bare`, containing just the heading block; after the change it renders exactly that, so the check-in map output is unchanged. All `RoomMapSection` and `CheckinPage` tests pass. `useRoomLayout`, `useCatalogImages`, `placedArtEntries` remain used by CheckinPage.

### Acceptance criteria
- [x] AC1: as in Attempt 1; `?seat=` URLs now built by `seatHref` (tested). No `room-tabs|RoomTab|parseRoomTab|mapEnabled|ROOM_TABS|seatsCopy.tabs` hits under `src/`.
- [x] AC2: unchanged from Attempt 1 (`editHref`/`onAdd` gated by `canManageSeats(tier)`, `SeatsPage.tsx:194-195`).
- [x] AC3: unchanged from Attempt 1 (Edit layout link in `SeatsView` header, tested).
- [x] AC4: now met (Issue 1 fixed; no unused imports left in `SeatsPage.tsx`, typecheck green).

### Scope
`RoomMapSection.tsx` and its test are out of the plan's list but justified in impl-log "Out-of-plan files" (AC4, review Issue 1; the plan's Assumptions anticipated this). `room-href.ts` and its test are gone. No High path touched.

### Rules (CLAUDE.md)
No violations. R1 clean (`check:layers`); R4 justified as above; R5 green and tested; D36 copy reused.

### Blockers from review agents
None.

### Nits (do not block)
- `seat-view.test.ts` `seatHref` case could add `&`, `#` and a diacritic (e.g. `"A B&#ệ"`) to keep the cases from the deleted `room-href.test.ts`; Attempt 1 marked this optional.

### Ming verification / PR notes
- Manual browser run (Manager and Admin, desktop and 390 px; `?seat=` deep link; legacy `?tab=map`) was not done by the implementer; list it in the PR.

### Follow-ups (out of scope)
- DSH-02 PNG layout export still unbuilt (SIM-116b).
- Ming may want the old "hide Edit layout when the layout is truncated" rule back.
