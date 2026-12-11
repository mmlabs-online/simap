Status: READY

# Plan — SIM-163: Music library page: rename, hide and show tracks (SIM-155 slice 2)

Gate `none` stays correct. No file here matches a High path (all under `src/ui/**` and `src/lib/icons.ts`; no server,
auth or route file is touched). No security-review trigger (no `src/server/**` change).

## Scope summary
`docs/spec-v1.md` PRE-13 *Org music library (Admin)* (quoted in the SIM-155 plan): "upload, list ..., rename, hide and
show again tracks ... Hidden tracks are listed only on this page, under a "Hidden" filter ... only an Admin changes it
(422 `not_allowed`)". Title 1-100 code points after NFC and trimming, artist optional at most 100 (spec l.1706-1724);
hidden tracks leave playlists and queues (spec l.1725-1728); "hidden tracks still count" toward the 1 GB.
SIM-155 plan `## Split proposal` slice 2 and A5 (no confirm before Hide, caption instead). D173, D174, D36.

Ticket scope (quoted): "Row actions in `TrackCard.tsx`: Rename; Hide on the Shown tab, Show on the Hidden tab;
`aria-label` with the title; per-row pending lock", "`RenameDialog.tsx` (title and artist; Enter saves, Esc cancels;
focus back to the row's Rename button)", "`music-api.ts` `rename` (PATCH `/api/music/tracks/[id]`) and `setHidden`
(PUT `.../hidden`); reload the library after each", "Focus moves to the next row or the list heading when a row
leaves its tab; a caption ...; icons `visibility` / `visibility_off`; `not_found` → reload message."
Out of scope: server changes.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Rename, hide and show work from the list; hidden tracks appear only under "Hidden". | `music-api.test.ts › rename / setHidden` (URL, method, JSON body, 200 → track); `MusicView.test.tsx › Shown row has Rename + Hide, Hidden row has Rename + Show`; `RenameDialog.test.tsx`; manual in `pnpm dev` as Admin: rename, hide (row leaves Shown, appears under Hidden with badge), show. |
| 2 | Used-size bar re-reads after a hide (hidden still count, so it does not drop). | `useMusicRows` calls `reload` after every successful rename/hide/show (reviewer reads code); `music-rows.test.ts › runRowAction reloads after ok and after not_found` (fake api + reload spy); manual: bar value unchanged after hide. |
| 3 | Each action's accessible name includes the track title; focus never stays on a removed row. | `MusicView.test.tsx › aria-label "Rename <title>", "Hide <title>", "Show <title>"`; `music-state.test.ts › focusTargetAfterLeave` (next row, else previous, else list); `music-rows.test.ts` focus request set after hide/show; manual: keyboard hide the middle row, focus lands on the next row's Rename button; hide the last row, focus lands on the previous row, or on the list panel when empty. |
| 4 | Refusals (`invalid_option`, `not_found`, `unavailable`) show as clear messages; nothing lost on a failed rename. | `music-state.test.ts › rowErrorMessage` (one message per code, `not_found` → "This track no longer exists. The list was refreshed.", no raw code); `RenameDialog.test.tsx › error in role="alert", typed values kept`; `music-rows.test.ts › failed rename keeps the dialog and values; not_found closes the dialog and reloads`. |
| 5 | Keyboard-operable, labelled, usable at 390 px; copy in `src/ui/copy/music.ts`. | `RenameDialog.test.tsx` (labels for title/artist, submit disabled with hint when unchanged or title empty); `screen-tokens.test.ts` (new file in `MIGRATED` and kit-Button list: no raw `<button>`, no low touch targets); grep: no English literals in `src/ui/music/*.tsx` outside `musicCopy`; manual: Tab through row actions, Enter saves, Esc cancels, DevTools 390 px no horizontal scroll (actions wrap under the text). |

## Ming verification after merge
None (everything is checkable locally; the API exists from SIM-154).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/icons.ts` | Add `"visibility"` and `"visibility_off"` in alphabetical place (`"edit"` is already at l.22). | AC1 icons (closed list drives the font subset) | No |
| `src/ui/copy/music.ts` | Add `rows` (`rename: "Rename"`, `hide: "Hide"`, `show: "Show"`, `renameLabel/hideLabel/showLabel: (title) => ...`, `pending`, `renamed: "Track renamed."`, `hidden: "Track hidden."`, `shown: "Track shown."`, `hiddenCaption: "Hidden tracks leave playlists and queues and do not return to them. They still count toward the library size."`), `rename` dialog (`title`, `titleLabel`, `artistLabel`, `submit`, `submitting`, `unchanged` and `emptyTitle` hints), and `errors.not_found`, `errors.invalid_request` (generic). | D36, AC4 | No |
| `src/ui/music/music-api.ts` | Add `rename(id, patch: { title?: string; artist?: string })` → PATCH `/api/music/tracks/${encodeURIComponent(id)}` with `content-type: application/json`; `setHidden(id, hidden: boolean)` → PUT `.../hidden` body `{ hidden }`. Both go through `apiCall` with a track shape check (`id`, `title`, `hidden`), never throw. | AC1 | No |
| `src/ui/music/music-api.test.ts` | Tests for both (see below). | R5 | No |
| `src/ui/music/music-state.ts` | Add `renameGate(track, form)` → open/closed with reason `unchanged` / `title`; `renamePatch(track, form)` (only changed fields; artist `""` clears); `rowErrorMessage(code)`; `focusTargetAfterLeave(tracks, filter, id)` → `{ kind: "row", id } \| { kind: "list" }`; `type RenameForm`. Title check reuses `validateTrackPatch` from `@/lib/validate/music` (as `uploadGate` uses `validateUploadQuery`). | Pure logic first | No |
| `src/ui/music/music-state.test.ts` | Tests for the above. | R5 | No |
| `src/ui/music/useMusicRows.ts` (new) | Hook: `pendingId` (one row lock at a time: all row actions disabled while one runs), rename dialog state (`renaming: { track, form } \| null`, `error`), `rename()`, `toggleHidden(track)`, `focusRequest`, status messages via `setStatus`; always `reload()` after ok or `not_found`; `seq` guard for stale results (as `useMusicUpload.ts`). The action runner is an exported pure async function `runRowAction` so it is testable without React. | AC1-4 | No |
| `src/ui/music/music-rows.test.ts` (new) | Tests of `runRowAction` (fake api, reload spy). | R5 | No |
| `src/ui/music/RenameDialog.tsx` (new) | Pure view on `EntityFormDialog` (as `UploadDialog.tsx`): `DialogField` title (`maxLength` 100) and artist (`maxLength` 100), submit gate with `submitDescribedBy` hint, `error` slot, form `onSubmit` so Enter saves, Esc/scrim cancel via `onClose`. | AC1, AC4, AC5 | No |
| `src/ui/music/RenameDialog.test.tsx` (new) | `renderToStaticMarkup` state tests. | R5 | No |
| `src/ui/music/TrackCard.tsx` | Add action row: Rename (`icon="edit"`, variant tonal) and Hide (`visibility_off`) / Show (`visibility`), kit `Button`, `aria-label` = label fn with title, `disabled` while any row is pending, `data-track-action={id}` on the Rename button (focus target). Props: `track`, `pending`, `onRename`, `onToggleHidden`. Remove the "row actions come with SIM-163" comment. | AC1, AC3, AC5 | No |
| `src/ui/music/MusicView.tsx` | Pass row props down; hiddenCaption `<p>` under the tabs (visible on both tabs); tab panel gets `tabIndex={-1}` and a `ref`/`data-music-list` so focus can fall back to the list; empty-list state keeps the panel focusable. Add props `pendingId`, `onRename`, `onToggleHidden`. | AC3 | No |
| `src/ui/music/MusicView.test.tsx` | Row action, label and caption tests. | R5 | No |
| `src/ui/music/MusicPage.tsx` | Mount `useMusicRows` in `MusicLoaded`, render `RenameDialog`, pass props, run the focus effect (`useEffect` on `focusRequest`: `document.querySelector('[data-track-action="<id>"]')` or the list panel `.focus()`; also after the rename dialog closes, focus that row's Rename button). Also pass the new props (no-ops) in the forbidden branch. | Wiring | No |
| `src/ui/screen-tokens.test.ts` | Add `ui/music/RenameDialog.tsx` to `MIGRATED` (l.56-58) and the kit-Button list (l.208-210). | Kit guard | No |

## Data model / migration
None.

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| PATCH | `/api/music/tracks/[id]` | `{ title?, artist? }` (artist `""`/null clears) | `MusicTrackDto` | 200, 400 `invalid_request`, 404 `not_found`, 422 `invalid_option` / `not_allowed`, 503 `unavailable` | Admin (unchanged, SIM-154) |
| PUT | `/api/music/tracks/[id]/hidden` | `{ hidden: boolean }` | `MusicTrackDto` | 200, 400, 404 `not_found`, 422 `not_allowed`, 503 | Admin (unchanged) |

No route changes; no new route tests.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `music-api.test.ts › rename: PATCH /api/music/tracks/<id>, JSON content-type, body only the given fields; 200 → track` | AC1 |
| `music-api.test.ts › setHidden: PUT .../hidden, body {"hidden":true}; false` | AC1 |
| `music-api.test.ts › rename/setHidden: 404 not_found, 422 invalid_option, 503 unavailable pass through; ApiAccessError(forbidden) → forbidden, signed_out → unauthenticated; throw → unavailable; bad shape → internal` | AC4, R7 |
| `music-state.test.ts › renameGate: unchanged → closed("unchanged"); empty/blank title → closed("title"); 101 code points → closed("title"); decomposed "Ánh" counts as NFC; changed → open` | AC1, domain focus (diacritics) |
| `music-state.test.ts › renamePatch: only changed fields; artist cleared → ""; title trimmed` | AC1 |
| `music-state.test.ts › focusTargetAfterLeave: middle → next row; last → previous row; only row → list; id not found → list` | AC3 |
| `music-state.test.ts › rowErrorMessage: not_found, invalid_option, unavailable, not_allowed, unauthenticated, unknown → fallback; never the raw code` | AC4 |
| `music-rows.test.ts › runRowAction: ok → reload called once, status set, focus request for hide/show; not_found → reload, message, no throw; other error → message, no reload; second action while pending is ignored` | AC2, AC3, AC4 |
| `RenameDialog.test.tsx › closed renders nothing; labelled title/artist fields prefilled; submit disabled + hint (aria-describedby) when unchanged; error in role="alert"; values kept` | AC4, AC5 |
| `MusicView.test.tsx › Shown tab: each row has "Rename <title>" and "Hide <title>" buttons; Hidden tab: "Show <title>"; all row buttons disabled when pendingId set; caption present; tabpanel has tabIndex -1` | AC1, AC3, AC5 |
| `screen-tokens.test.ts` (existing guard, extended) | AC5 |

## Approach
1. Icons and copy first (`icons.ts`, `music.ts`); typecheck keeps the closed icon list honest.
2. Pure logic and tests: `music-state.ts` additions. `rowErrorMessage` = musicCopy override (`not_found`, `invalid_option`, `not_allowed`) then `apiErrorMessage`.
3. API: `rename` and `setHidden` in `music-api.ts` using `apiCall`; the JSON body is serialized in the wrapper. Track IDs are server UUIDs, still `encodeURIComponent`ed.
4. `runRowAction({ run, reload, ... })` in `useMusicRows.ts`: sets pending, awaits the api, reloads on `ok` or `not_found`, returns an outcome (`{ message, focus }`). The hook applies it. A per-row lock is a single `pendingId`; all row buttons disable while it is set (simple, prevents double submit and reorder races). The reload keeps the library list as the single source of truth (no optimistic update), so "nothing is lost" on failure and the used-size bar is re-read (AC2).
5. Rename dialog: opens with the track's current title and artist; Enter submits the form; Esc and scrim call `onClose`; on error the dialog stays open with values and the `error` message; on `ok` it closes, announces "Track renamed." in the page live region, and focus returns to that row's Rename button (looked up by `data-track-action` after the reload re-renders; if the row left the tab, fall back to the list panel). `not_found` closes the dialog, reloads and shows the "no longer exists" message in the live region.
6. Hide/Show: no confirm (A5 of SIM-155, restated as A1 below); caption under the tabs. Before the call, compute `focusTargetAfterLeave` from the current visible list; after the reload focus that row's Rename button or the list panel (`tabIndex={-1}`, programmatic only). Announce "Track hidden." / "Track shown." via the existing `role="status"` line.
7. View: `TrackCard` actions in a `flex flex-wrap gap-2` row below the metadata, kit `Button` (44 px targets, no raw `<button>`), no colour-only signal (text labels plus icon).
8. Rules: R1 (`src/ui/music/**` imports only `@/lib/**`, ui; `pnpm check:layers`); R3 no env; R5 tests above; R7 client side only, 401/403 reach the UI only as `ApiAccessError`; D36 copy in `src/ui/copy/music.ts`. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Size estimate: about 350 lines of product code plus tests; within one cycle.

## Specialist input used
None for this ticket (fast lane). Adopted from the SIM-155 consults as recorded in that plan: ux-architect 4 and 5 (rename dialog, hide/show without confirm, focus after a row leaves the tab) and frontend-developer 2 (reload after every mutation).

## Assumptions
- **A1 No confirm before Hide** (SIM-155 A5, default kept). Hide is reversible; the caption states the effect. Ming can ask for a confirm later.
- **A2 One action at a time.** A single `pendingId` disables all row actions while one request runs, rather than locking only that row. Stricter than "per-row lock" but still satisfies it and avoids focus/reorder races; default accepted.
- **A3 No optimistic update.** The list is reloaded from the server after each action (ticket: "reload the library after each"), so a short delay before the row moves is expected.
- **A4 Rename sends only changed fields**; an unchanged form cannot be submitted (hint shown).
- **A5 Focus target** on a removed row is the next row's Rename button, else the previous row's, else the list panel (the ticket's "list heading" is implemented as the focusable tab panel, which is the labelled list region; the page `h1` is far above the list and would lose context).
- **A6 `not_found`** message: "This track no longer exists. The list was refreshed."; it closes the rename dialog.
- **A7 Hotspots.** `src/lib/icons.ts`, `src/ui/copy/music.ts`, `src/ui/screen-tokens.test.ts` and `src/ui/music/**` are shared with SIM-157 and later music tickets (BACKLOG) if they touch the same files; expect a small rebase. SIM-155 is merged, so no conflict there.
- **A8** Server and `docs/spec-v1.md` are unchanged; no spec conflict found.

## Blocking questions
None.

## Split proposal
None. Single slice, under about 400 changed lines of product code.
