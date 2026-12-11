## Attempt 1 — 2026-12-08
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1889 files)
- `pnpm typecheck` — exit 0 (route types generated, tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 1785 files, no violations"
- `pnpm test` — exit 0, "Test Files 706 passed | 1 skipped (707); Tests 7277 passed | 7 skipped (7284)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no SQL or server change in this diff)

### Acceptance criteria
- [x] Rename, hide and show work from the list; hidden tracks appear only under "Hidden" — evidence:
  `music-api.test.ts › rename / setHidden` (PATCH `/api/music/tracks/a%2Fb`, JSON content-type, body only given
  fields; PUT `.../hidden` `{"hidden":true|false}`); `MusicView.test.tsx › Shown row has Rename + Hide, Hidden row has
  Rename + Show`; `RenameDialog.test.tsx`; tab filtering is the existing `visibleTracks` (SIM-155). Wiring read in
  `src/ui/music/MusicPage.tsx` (`useMusicRows` → `MusicView` / `RenameDialog`).
- [x] Used-size bar re-reads after a hide — evidence: `runRowAction` awaits `reload()` after `ok` and `not_found`
  (`src/ui/music/useMusicRows.ts` runRowAction body); `music-rows.test.ts › ok: reloads once…`, `› not_found: reloads…`;
  no optimistic update, so the bar comes from the reloaded library.
- [x] Accessible names include the title; focus never stays on a removed row — evidence: `MusicView.test.tsx`
  (`aria-label="Rename Visible"`, `"Hide Visible"`, `"Show Secret"`); `music-state.test.ts › focusTargetAfterLeave`
  (next, else previous, else list; unknown id → list); `music-rows.test.ts` returns the focus target; MusicPage
  `useEffect` on `focusRequest` focuses `[data-track-action=<id>]` (CSS.escape) or `[data-music-list]` (tabpanel,
  `tabIndex={-1}`, tested). Runs after the awaited reload, so the target is in the rendered list.
- [x] Refusals show as clear messages; nothing lost on a failed rename — evidence: `music-state.test.ts ›
  rowErrorMessage` (not_found wording, never the raw code, unknown → internal fallback); `RenameDialog.test.tsx › an
  error is shown in role=alert and the typed values are kept`; `submitRename` keeps `renaming` (form) on `error` and
  closes only on `ok` / `not_found`; `closeRename` is blocked while that rename is saving.
- [x] Keyboard-operable, labelled, 390 px, copy in `src/ui/copy/music.ts` — evidence: `RenameDialog` on
  `EntityFormDialog` (native `<dialog>`: Esc, focus trap, focus return; form `onSubmit` so Enter saves); labelled
  fields test; submit disabled with `aria-describedby` hint test; `screen-tokens.test.ts` extended with
  `RenameDialog.tsx` (no raw `<button>`); row actions in `flex flex-wrap gap-2` with kit `Button`; all new strings come
  from `musicCopy`.

Manual `pnpm dev` checks in the plan (browser focus landing, 390 px no horizontal scroll) were not run by the
implementer or the reviewer (no browser session). The code paths are covered by pure tests plus code reading; the PR
should carry "manual: rename/hide/show as Admin in `pnpm dev`, keyboard focus after hide, 390 px" as a check for Ming.

### Deviations in impl-log (judged)
- `renameGate` gains an `artist` reason and `rename.artistTooLong` hint (plan listed only `unchanged` / `title`).
  Accepted: it is inside the planned files, mirrors the server's artist limit (`validateTrackPatch`), and keeps the
  submit gate honest for a prefilled artist that `maxLength` (UTF-16 units) does not cut. No scope growth.
- A whitespace-only artist is trimmed to `""` (clear) before sending. Accepted: the server's `text()` rejects a
  whitespace-only artist with `invalid_option`, while `""` / null clears it (`src/lib/validate/music.ts`
  validateTrackPatch). Clearing is what a user blanking the field means; the plan already said "artist `""` clears".
  Covered by `music-state.test.ts › renamePatch … artist cleared to empty`.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: only `src/ui/**` and `src/lib/icons.ts` change; `check:layers` clean. R3: no env or secrets.
R4: all files in the plan's list; no High path touched. R5: new logic has tests. R7: client only; 401/403 reach the UI
as `ApiAccessError` and map to codes (tested). D36: copy in `src/ui/copy/music.ts`.

### Blockers from review agents
None.

### Nits (do not block)
- `errors.not_found` / `errors.invalid_request` live in the shared `musicCopy.errors` map, so `uploadErrorMessage`
  now also uses them; the not_found wording ("The list was refreshed.") would read oddly if an upload ever returned
  it. Harmless today (upload does not return `not_found`).
- On a non-not_found Hide/Show failure focus goes to the row's Rename button, not the Hide/Show button that was
  pressed (`runRowAction` `here` target). Acceptable (the pressed button was disabled while pending), but focusing the
  same button would be slightly better.
- The `title` / `artist` hints say "1 to 100 characters"; a title rejected for a control/format character gets the
  same hint. Edge case only.
- `maxLength={100}` counts UTF-16 units, so a title of astral characters (emoji) is cut below the 100 code points the
  server allows. Same as `UploadDialog`; not new.

### Follow-ups (out of scope)
- Browser pass of the music row actions (focus, 390 px) once a dev session is available.
