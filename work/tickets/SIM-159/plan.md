Status: READY

# Plan — SIM-159: Music panel: now playing, Admin controls and playlist editor

## Scope summary
`docs/spec-v1.md` PRE-14 (lines 1776-1787):
> **Controls: Admin only** (including the D86 super-admin grant). An Admin plays, pauses, skips to the next entry,
> picks an entry to play now, and adds (from the library), removes and reorders entries. A Manager or User is refused
> with 422 `not_allowed`; a room with no placed jukebox 409 `no_jukebox`; play with an empty playlist 409
> `playlist_empty` [...]
> **Idempotent** [...] skip and pick name the track the Admin saw as current and are a 200 no-op when it no longer is.
> **Where.** Clicking or keyboard-activating the jukebox on the check-in map opens a music panel for every member:
> now playing and the playlist in order. An Admin also gets the controls and playlist editing there.

PRE-14 *Playlist* (line 1772): "an ordered list of library tracks, at most 100 entries, a track at most once."
PRE-13 (line 1727): a hidden track "cannot be added to a playlist or queue (422 `track_hidden`)".
PRE-13 *Listening* (lines 1760-1765): now playing shows "title, artist, playing or paused), screen-reader labelled and
never by colour alone (D98)"; "Every control is keyboard-operable and screen-reader labelled, and works at 390 px."
PRE-15 (line 1803): "in a lounge the room's jukebox, if placed, is silent and its controls are hidden" (lounge branch is SIM-161's).
D36: UI copy in `src/ui/copy/<feature>.ts`. D173: music room scope.

Server side is complete (SIM-157, SIM-164 MERGED). This ticket is UI only plus pure helpers in `src/lib/music/`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Any member opening the jukebox sees now playing (title, artist, playing or paused) and the playlist. | `MusicPanel.test.tsx` › "shows title, artist and a text status for playing / paused / stopped", "lists the playlist in order with aria-current on the current entry", "loading and empty-playlist states"; `CheckinPage.tsx` diff: `openMusicPanel` sets state and `<MusicPanel>` mounts with `music.snapshot?.state`. Manual: `pnpm dev` as a User, click / Enter on the jukebox. |
| 2 | An Admin sees and uses play, pause, skip, pick, add, remove and reorder; Managers and Users see no controls. | `MusicPanel.test.tsx` › "User and Manager markup has no control buttons and no picker", "Admin markup has play/pause toggle, skip, per-row play now / remove / move up / move down, add"; `jukebox-api.test.ts` (path, method, body of every call); `music-panel-actions.test.ts` (each action calls the api with ids from the snapshot at click time, then refreshes). Manual: Admin walk-through in `pnpm dev`. |
| 3 | Server refusals (`playlist_empty`, limit of 100, duplicate, hidden track) show as clear messages. | `music-panel-actions.test.ts` › "maps playlist_empty / playlist_full / track_hidden / playlist_changed / not_allowed / no_jukebox / unknown to panel copy", "duplicate add is caught before sending and shows the already-in-playlist note", "track_hidden reloads the library"; `MusicPanel.test.tsx` › "error renders in role=alert", "100 entries: Add is aria-disabled with the full note". Route-level refusal codes are already covered by `src/app/api/rooms/[id]/music/music-routes.test.ts:124-126` and `.../playlist/playlist-routes.test.ts:89-131` (not duplicated). |
| 4 | The panel updates after a `music` signal without a page reload. | Code review: the panel has no own copy of the state; `CheckinPage` passes `music.snapshot?.state` (already refreshed by the `music` signal at `CheckinPage.tsx:239`). `MusicPanel.test.tsx` › "re-rendering with a new state shows the new track and order". Manual: two browsers (Admin + User), Admin skips, User's open panel changes. |
| 5 | Keyboard-operable (reorder too), screen-reader labelled, usable at 390 px. | `panel.test.ts` › `moveEntry` cases; `MusicPanel.test.tsx` › "move up/down buttons carry aria-labels naming track and position; edge buttons are aria-disabled", "dialog has aria-labelledby; live region present"; `TrackPicker.test.tsx` › "search input is labelled". Manual: keyboard-only walk (Tab, Enter/Space, Esc closes and focus returns to the jukebox) and a 390 px viewport in `pnpm dev`. |

## Ming verification after merge
None (everything is checkable in `pnpm dev`; optional: a real phone at 390 px).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/panel.ts` (new) | Pure helpers: `moveEntry(ids, from, to)`, `focusAfterRemove(ids, removedId)`, `panelControls(state)` (toggle `play`/`pause`, `canSkip`, `full`, `currentId`) | Pure logic first (rule 6); reorder and control gating | No |
| `src/lib/music/panel.test.ts` (new) | Unit tests | R5 | No |
| `src/lib/music/track-search.ts` (new) | Shared pure `searchTracks(tracks, query, excludeIds)`: drops `hidden`, drops excluded ids, folds case and diacritics with `foldText` (`src/lib/search/fold.ts:5`) on title and artist, keeps input order | Add-from-library picker; **SIM-161 imports it** | No |
| `src/lib/music/track-search.test.ts` (new) | Unit tests incl. Vietnamese NFC/NFD | R5, Domain focus | No |
| `src/ui/music/room-music-api.ts` | Export `validState` (line 18) so the new client reuses it; no behaviour change | Parse the returned `MusicStateDto` | No |
| `src/ui/music/jukebox-api.ts` (new) | `createJukeboxApi(fetcher)`: `play`, `pause`, `skip(trackId)`, `pick(currentTrackId, trackId)`, `add(trackId)`, `remove(trackId)`, `reorder(trackIds)`, all via `apiCall` from `../mapItems/map-items-api`, resolving `RoomMusicResult<MusicStateDto>`, never throwing | No client for the control and playlist routes exists | No |
| `src/ui/music/jukebox-api.test.ts` (new) | Tests in the style of `room-music-api.test.ts` | R5 | No |
| `src/ui/music/music-panel-actions.ts` (new) | Non-React controller `createMusicPanelActions({api, refresh, reloadLibrary, set})`: one call at a time (busy), reads ids from the current state passed at call time, maps error codes to copy, refreshes after every call, duplicate pre-check, live announcement text | Testable without a DOM (no jsdom/testing-library in the repo) | No |
| `src/ui/music/music-panel-actions.test.ts` (new) | Tests with a fake api | R5 | No |
| `src/ui/music/useTrackLibrary.ts` (new) | Shared lazy hook over `createMusicApi(fetcher).load()` (`music-api.ts:50`): `{status, tracks, load, reload}`; loads only when `load()` is first called | Admin picker loads on demand; **SIM-161 reuses it** | No |
| `src/ui/music/TrackPicker.tsx` (new) | Shared, neutral picker: labelled `type="search"` input + result list of buttons; props `{tracks, excludeIds, query, onQuery, onPick, busy, disabledNote?, actionLabel(title), emptyText?}`; uses `searchTracks` | Add from library; **SIM-161 imports it for the lounge queue** | No |
| `src/ui/music/TrackPicker.test.tsx` (new) | Static-markup tests | R5 | No |
| `src/ui/music/useMusicPanel.ts` (new) | React glue: `useState` for `{busy, error, notice, announce}`, builds the controller, library hook, focus target after remove | Keeps `MusicPanel` a pure view | No |
| `src/ui/music/MusicPanel.tsx` (new) | Native `<dialog>` view: now playing, ordered playlist, `MusicAdminControls` sub-component rendered only for Admin, `TrackPicker` section, `role="alert"` error, `aria-live="polite"` announcer | Ticket files | No |
| `src/ui/music/MusicPanel.test.tsx` (new) | Static-markup tests (`renderToStaticMarkup`, like `RenameDialog.test.tsx`) | R5 | No |
| `src/ui/copy/music.ts` | Add `musicCopy.panel` (headings, status words, buttons, aria labels, empty/loading, notices, `moved(title, pos, total)`, `errors` overrides) and `musicCopy.picker` (search label, placeholder, no results, empty library) | D36 | No |
| `src/ui/checkin/CheckinPage.tsx` | Replace stub at line 421 with `const [musicOpen, setMusicOpen] = useState(false)`; close on `roomId` change; mount `<MusicPanel>` as a sibling of `<CheckinView>` in the returned fragment (line ~660), not inside the map; remove the "SIM-159 fills the open hook" comment (line 440) | Open hook from SIM-156 | No |

No High-path file. `src/ui/copy/api.ts`, `NowPlaying.tsx`, `useMusicListening.ts`, `JukeboxOverlay.tsx`, the server and routes are not touched.

## Data model / migration
None.

## API contract
No endpoint change. The client consumes existing routes (all Admin only, return `MusicStateDto`, `Cache-Control: no-store`):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/:id/music/play` | none | `MusicStateDto` | 409 `no_jukebox`, `playlist_empty`; 422 `room_disabled`, `not_allowed`; 404; 503 | Admin |
| POST | `/api/rooms/:id/music/pause` | none | same | 409 `no_jukebox`; 422; 404; 503 | Admin |
| POST | `/api/rooms/:id/music/skip` | `{trackId}` (current) | same (200 no-op if stale) | as pause | Admin |
| POST | `/api/rooms/:id/music/pick` | `{currentTrackId: uuid\|null, trackId}` | same (200 no-op if stale) | as pause | Admin |
| POST | `/api/rooms/:id/music/playlist` | `{trackId}` | same (duplicate: 200 no-op) | 409 `playlist_full`, `no_jukebox`; 422 `track_hidden`, `not_allowed`; 404 | Admin |
| DELETE | `/api/rooms/:id/music/playlist/:trackId` | none | same (absent: 200) | 409 `no_jukebox`; 422; 404 | Admin |
| PUT | `/api/rooms/:id/music/playlist/order` | `{trackIds}` exactly the current entries | same | 409 `playlist_changed`, `no_jukebox`; 422; 404 | Admin |
| GET | `/api/music/tracks` | none | `MusicLibraryDto` (hidden included for Admin) | 503 | any member |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/panel.test.ts` › moveEntry: up, down, to first / last, out-of-range and same index return an unchanged copy, input not mutated | AC5 reorder |
| `panel.test.ts` › focusAfterRemove: next neighbour, else previous, else null (last entry removed), unknown id → null | AC5 focus |
| `panel.test.ts` › panelControls: playing → toggle `pause`; paused / stopped → `play`; `canSkip` only with a track; `full` at exactly 100 (`MUSIC_LIMITS.playlistMax`) and not at 99; `currentId` null when stopped | AC2, AC3 |
| `src/lib/music/track-search.test.ts` › empty / whitespace query returns all shown tracks in input order; hidden dropped; excluded ids dropped | picker |
| `track-search.test.ts` › matches title or artist, case-insensitive; "nguyen" finds "Nguyễn" in NFC and NFD; null artist never matches artist-only text | Domain focus (diacritics, nulls) |
| `src/ui/music/jukebox-api.test.ts` › each method hits the right path (room id URL-encoded, track id encoded on DELETE), method and JSON body; 200 valid state → `{ok:true,value}`; bad body → `internal`; error body code passed through (409 `playlist_full`); `ApiAccessError` keeps its code | AC2, AC3 |
| `src/ui/music/music-panel-actions.test.ts` › skip / pick send `state.track.id` of the state given at call time; pick on a stopped state sends `currentTrackId: null` | AC2, stale safety |
| `music-panel-actions.test.ts` › a second action while busy is ignored (no api call); busy clears after success and after failure | double-send |
| `music-panel-actions.test.ts` › refresh is called after every call, success or failure | AC4, stale views |
| `music-panel-actions.test.ts` › error codes map to `musicCopy.panel.errors`, unknown codes fall back to `apiErrorMessage` (`src/ui/copy/api.ts:144`) | AC3 |
| `music-panel-actions.test.ts` › add of a track already in `state.playlist` makes no api call and sets the `alreadyInPlaylist` notice | AC3 "duplicate" |
| `music-panel-actions.test.ts` › `track_hidden` calls `reloadLibrary`; reorder sends `moveEntry` of the current playlist ids and sets the `moved(...)` announcement on success | AC3, AC5 |
| `src/ui/music/TrackPicker.test.tsx` › labelled search input; one button per result with `actionLabel(title)`; excluded and hidden tracks absent; no-results text; `disabledNote` makes buttons aria-disabled and renders the note | picker, AC3 full |
| `src/ui/music/MusicPanel.test.tsx` › closed renders nothing; dialog has `aria-labelledby` | AC5 |
| `MusicPanel.test.tsx` › title, artist (`noArtist` fallback) and the words Playing / Paused / Stopped as text | AC1 |
| `MusicPanel.test.tsx` › playlist is an `<ol>` in state order, current row has `aria-current="true"`; empty playlist and loading (state null) texts | AC1 |
| `MusicPanel.test.tsx` › User and Manager (isAdmin false): no play/pause/skip/move/remove/add markup | AC2 |
| `MusicPanel.test.tsx` › Admin: toggle reads Pause while playing and Play otherwise; per-row Play now (absent on the current row), Remove, Move up / Move down with aria-labels naming track and position; first row's Move up and last row's Move down are `aria-disabled` | AC2, AC5 |
| `MusicPanel.test.tsx` › error prop renders inside `role="alert"`; announce prop renders in the `aria-live="polite"` region; 100 entries → Add aria-disabled with the full note | AC3, AC5 |
| `MusicPanel.test.tsx` › re-rendering with a different state shows the new track and order | AC4 |
| `MusicPanel.test.tsx` › source `lounge` or `hasJukebox: false`: notice text, no controls | PRE-15 one-source rule |

## Approach
1. **Pure helpers** (`src/lib/music/panel.ts`, `track-search.ts`) with tests. `searchTracks<T extends {id; title; artist: string | null; hidden?: boolean}>(tracks: T[], query: string, excludeIds: ReadonlySet<string> | string[] = []): T[]`, folding via `foldText`. Neutral names so SIM-161 can import without depending on jukebox code.
2. **Client** `jukebox-api.ts`: export `validState` from `room-music-api.ts`; each method `apiCall<MusicStateDto>(fetcher, path, init, async (res) => validState(body) ? {ok:true,value:body} : fail("internal"))`, JSON bodies with `content-type: application/json` as in `music-api.ts:32-38`. Base `/api/rooms/${encodeURIComponent(roomId)}/music`.
3. **Controller** `music-panel-actions.ts`: `createMusicPanelActions({api, roomId, refresh, reloadLibrary, set})` returning `toggle(state)`, `skip(state)`, `pick(state, trackId)`, `add(state, trackId)`, `remove(state, trackId)`, `move(state, index, delta)`. Each takes the state at click time (from props, i.e. `music.snapshot.state`) so skip/pick send the track the Admin saw (PRE-14 *Idempotent*). Module-level `busy` guard (one call in flight; ignored otherwise), then `set({busy:false, error|notice|announce})` and always `refresh()` (= `music.refresh`). Error text: `musicCopy.panel.errors[code] ?? apiErrorMessage(code)`. The returned `MusicStateDto` is not pushed into `useRoomMusic` (it has no setter and needs perf anchors); the follow-up `refresh()` re-reads, so the Admin sees the real result even after a stale-skip no-op.
4. **Shared library hook** `useTrackLibrary(api: MusicApi)`: idle until `load()`; `reload()` after `track_hidden`. Admin only in this ticket (loaded when the Admin opens "Add track").
5. **TrackPicker** (shared): controlled `query`; renders `<label>` + `<input type="search">`, a result `<ul>` of `Button`s labelled `actionLabel(title)`, artist as secondary text with `CLIP` truncation, 44 px rows. Buttons use `aria-disabled` (not `disabled`) while busy or with `disabledNote`, so focus is not lost. Strings from `musicCopy.picker`; the action label is a prop so SIM-161 can say "Queue …".
6. **MusicPanel**: own native `<dialog>` modelled on `EntityFormDialog.tsx:66-99` (`showModal()` in an effect, `onCancel` → `onClose`, scrim click closes, previous `document.activeElement` refocused on close; fall back to `document.querySelector("[data-map-jukebox]")` if that node is gone). Layout: header (title "Jukebox" + close `Button`), now-playing block (title, artist or `noArtist`, status word as text, D98), Admin toolbar (`MusicAdminControls`: Play/Pause toggle with `aria-pressed`-free text label, Skip), `<ol>` playlist with count "n of 100" for Admin, rows keyed by track id (so focus stays on a moved row's button), per-row Admin actions, then an "Add track" disclosure that calls `library.load()` and shows `TrackPicker` with `excludeIds = state.playlist ids`. At 390 px: `w-[calc(100%-2*var(--space-5))] max-w-md`, `max-h-[calc(100dvh-…)]`, the list scrolls, rows wrap, 44 px targets. Edge Move buttons and busy buttons use `aria-disabled` + a click guard. Error in `role="alert"`, announcements in a visually hidden `aria-live="polite"` region. After a remove, `useMusicPanel` keeps `focusAfterRemove` and, when the new state no longer has the removed id, focuses that neighbour's Remove button (by `data-track-id`) or the playlist heading (`tabIndex={-1}`). When `state` is null: loading text. When `state.source !== "jukebox"` or `!state.hasJukebox`: a short notice (`panel.noJukebox` / `panel.lounge`) and no controls; SIM-161 owns the lounge content.
7. **CheckinPage**: `const [musicOpen, setMusicOpen] = useState(false)`; `openMusicPanel = () => setMusicOpen(true)`; `useEffect(() => setMusicOpen(false), [roomId])`; `isAdmin = tier !== null && atLeast(tier, "admin")` (`@/lib/auth/tier`, lib → allowed from ui); `jukeboxApi = useMemo(() => createJukeboxApi(apiFetch), [apiFetch])`, `musicApi = useMemo(() => createMusicApi(apiFetch), [apiFetch])`; render `<MusicPanel open={musicOpen && roomId !== null} state={music.snapshot?.state ?? null} isAdmin … onClose={() => setMusicOpen(false)} refresh={music.refresh} />` in the top-level fragment, outside the map frame, so the map's key steering (`useKeySteer.ts:54`, listens on the frame) never sees keys pressed in the panel.
8. Copy in `src/ui/copy/music.ts` only (D36). Run `pnpm format`, then Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (ui imports only `@/lib/**` and `src/ui/**`; `check:layers`), R3 (no config), R4 (no lounge, no falloff, no mute changes), R5 (tests above), R7 untouched (no route change; every used route is idempotent, so `apiFetch`'s one re-send is harmless). No R2/R6 impact.

## Specialist input used
- frontend-developer: adopted — reuse `music.snapshot` as the single source (AC4), Admin-only rendering (not disabled) of controls, `<dialog>` with focus return to the jukebox, Move up/down buttons + live region, pure reorder helper, client methods via `apiCall` + `validState`, lazy Admin library load, refresh after `playlist_changed`/`not_found`/`no_jukebox`, route refusal tests already exist. Adjusted — refresh after *every* call (simpler, covers stale skip/pick); `apiErrorMessage` + a new `musicCopy.panel.errors` map rather than `musicCopy.errors` (that map is library-page wording, e.g. `not_found` "This track no longer exists. The list was refreshed."). Adjusted — client in a new `jukebox-api.ts`, not inside `createRoomMusicApi`, to reduce merge conflicts with SIM-161.
- ux-architect: adopted — `MusicAdminControls` sub-component, `isAdmin` prop via `atLeast`, Stopped status word, null-state loading, polite announcement "Moved X to position n of m", no drag and drop, no virtualisation (≤100 rows), busy serialisation, key-steering isolation (solved by mounting outside the map frame). Answered open question 1: routes return `MusicStateDto` (`control.ts:30-32`, `edit.ts:35-37`, `playback.ts:135`); we refresh instead of applying it. Question 2: library GET is readable by any member (`spec` line 1704), hidden only to Admins.
- Rejected: disabling Play on an empty playlist (would make the `playlist_empty` message unreachable, AC3) — Play stays enabled and shows the message. Rejected: "Move to top" (not in scope).

## Assumptions
- [confirm] **Duplicate (AC3).** The server never refuses a duplicate add (200 no-op, `src/lib/music/playlist.ts:22`). The picker excludes tracks already in the playlist, and the controller refuses a stale duplicate locally with the note "This track is already in the playlist." No server code is added.
- [confirm] **No jukebox / lounge.** If the jukebox is removed or the room becomes a lounge while the panel is open, the panel stays open with a notice and no controls (no auto-close, no focus jump). SIM-161 replaces the lounge branch of `MusicPanel`.
- [confirm] **No remove confirmation** (spec and ticket name none; re-adding is cheap).
- [confirm] **Play enabled on an empty playlist**; the server's `playlist_empty` message is shown.
- [confirm] **Size.** Estimated ~650 production lines + ~550 test lines, above the ~400-line guide mostly because of tests and the shared picker; kept as one ticket because SIM-161 in this batch needs `TrackPicker`/`searchTracks`/`useTrackLibrary`. Fallback split under *Split proposal*.
- Manager/User never load the library in this ticket (picker is Admin only). The control is a display gate; the server enforces Admin (422 `not_allowed`).
- Esc in the dialog also triggers `useWalks`' window Esc skip (`useWalks.ts:110`); harmless (walk animations jump to their end).
- **Hotspots:** `src/ui/checkin/CheckinPage.tsx` and `src/ui/copy/music.ts` are also edited by SIM-161 (PLANNING, same batch, planned after this). SIM-161 will import `src/ui/music/TrackPicker.tsx`, `src/ui/music/useTrackLibrary.ts` and `src/lib/music/track-search.ts` from this ticket and may edit `src/ui/music/MusicPanel.tsx` (lounge branch); expect a rebase. SIM-165 (BACKLOG, falloff) touches the listening client, not these files. SIM-166 (room edit dialog) does not overlap.

## Blocking questions
None.

## Split proposal
None planned (see the Size assumption). If the orchestrator or Ming wants it split: slice A = panel view for everyone + Admin play/pause/skip/pick + `jukebox-api` play/pause/skip/pick (AC1, AC4, AC5, part of AC2/AC3); slice B = playlist editing (add with `TrackPicker`/`searchTracks`/`useTrackLibrary`, remove, reorder) — SIM-161 would then depend on slice B.
