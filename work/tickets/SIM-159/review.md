# Review — SIM-159

## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck && pnpm check:layers` — exit 0, "check-layers: 1825 files, no violations".
- `pnpm test` — Test Files 1 failed | 723 passed | 1 skipped; Tests 1 failed | 7416 passed | 12 skipped. The one failure is the known flake `src/server/realtime/stream.test.ts > openRoomStream > closes at 60 min when exp is later or missing` ("Test timed out in 5000ms"); the branch touches no `src/server` file, and re-running that file alone gives 19/19 passed. Matches impl-log.
- `pnpm build` — exit 0.

### Acceptance criteria
- [x] Any member sees now playing (title, artist, playing or paused) and the playlist — evidence: `MusicPanel.test.tsx` "shows title, artist and a text status", "lists the playlist in order with aria-current on the current entry", "shows the loading and empty-playlist states"; `MusicPanel.tsx:121-224` renders for every member; `CheckinPage.tsx:425-429,775-786` opens it from the SIM-156 `onOpen` hook (`CheckinPage.tsx:452`).
- [x] Admin sees and uses play, pause, skip, pick, add, remove and reorder; Managers and Users see no controls — evidence: `MusicPanel.test.tsx` "User and Manager markup has no control buttons and no picker", "Admin markup has the toggle, skip and per-row actions"; `jukebox-api.test.ts` "each method hits the right path, method and body"; `music-panel-actions.test.ts` "skip and pick send the track of the state given at call time", "toggle pauses while playing and plays otherwise"; `isAdmin` = `atLeast(tier, "admin")` from the session (`CheckinPage.tsx:780`). Display gate only; server enforces Admin.
- [x] Server refusals show as clear messages — evidence: `music-panel-actions.test.ts` "maps codes to panel copy and falls back to apiErrorMessage" (playlist_empty, playlist_full, track_hidden, playlist_changed, not_allowed, no_jukebox, unknown), "a duplicate add makes no call and sets the notice" (server treats duplicates as 200 no-op; [confirm] default), "track_hidden reloads the library"; `MusicPanel.test.tsx` "renders the error in role=alert…", "with 100 entries Add is blocked with the full note". Route refusal tests pre-exist (not duplicated, per plan).
- [x] The panel updates after a `music` signal without reload — evidence: panel holds no copy of the state; `CheckinPage.tsx:779` passes `music.snapshot?.state`; every action calls `refresh()` (`music-panel-actions.ts:44`, test "refreshes after every call, success or failure"); `MusicPanel.test.tsx` "re-rendering with a new state shows the new track and order".
- [x] Keyboard-operable (reorder too), screen-reader labelled, usable at 390 px — evidence: `panel.test.ts` moveEntry / focusAfterRemove; Move up/down buttons with position aria-labels and aria-disabled edges ("edge Move buttons are aria-disabled, inner ones are not"); native `<dialog>` with `aria-labelledby`, Esc via `onCancel`, focus return to the opener or `[data-map-jukebox]` (`MusicPanel.tsx:62-75`); polite live region for moves; `TrackPicker.test.tsx` "has a labelled search input"; 390 px layout via `w-[calc(100%_-_2*var(--space-5))] max-w-md`, scrolling body, wrapping rows (`MusicPanel.tsx:102,171`). Manual `pnpm dev` walk-through not run by implementer or reviewer (see Follow-ups).

Ming verification after merge: none (plan). Optional: real phone at 390 px.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: ui imports only `@/lib/**` and `src/ui/**` (`check:layers` green). R2/R6/R7: no server, route or schema change. R3: no config. R4: all 17 source files are in the plan's file list; `removeText` copy key is an in-plan addition. R5: checks green, new logic tested. D36: copy in `src/ui/copy/music.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/copy/music.ts`: `panel.full` and `panel.errors.playlist_full` are the same string written twice; could reference one.
- `src/ui/music/MusicPanel.tsx:228-236`: the "Add track" disclosure stays active when the playlist is full; the picker's note explains it, so this is fine, but the note is only seen after opening.
- `useTrackLibrary`: a failed `reload()` after `track_hidden` switches the picker to the error/Retry state, hiding the list until Retry; acceptable.

### Follow-ups (out of scope)
- Manual walk-through in `pnpm dev` (Admin + User, two browsers for the `music` signal, keyboard-only incl. Esc focus return, 390 px) before or with the PR.
- Current-row tint uses `bg-workspace-hover` (no surface-tint token); designer may pick another token (impl-log).
