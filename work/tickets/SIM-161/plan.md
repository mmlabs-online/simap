Status: READY

# Plan — SIM-161: Lounge queue panel and check-in-only listening

## Scope summary
`docs/spec-v1.md` PRE-15 (lines 1803-1804, 1816-1821):
> **One source per room** (OQ-162): in a lounge the room's jukebox, if placed, is silent and its controls are
> hidden (its playlist is kept); the lounge plays room-wide at one volume for every listener, with no distance falloff.

> **Queue panel.** On a lounge's check-in view every member sees now playing (title, artist, added by) and the
> queue in order with who added each item. A member checked in there gets "Add track" (the library list without
> hidden tracks, searchable by title and artist); an Admin gets remove on every item.

> **Who hears** (OQ-165, Ming): only members with an active check-in in the lounge room and listening on, synced
> as PRE-13. Other viewers (not checked in, checked in elsewhere, browse mode, the D86 super-admin) see now playing and
> the queue but hear nothing; checking in starts the audio, checking out or moving to another room stops it.

PRE-15 *Add* (lines 1805-1810): refusals `not_checked_in` (409), `not_checked_in_here` (422), `not_allowed` (422, D86
super-admin), `not_a_lounge` (409), `queue_limit` (409, 10 per member), `queue_full` (409, 50), `already_queued` (409).
PRE-15 *Remove* (lines 1813-1815): only an Admin (incl. D86), any item including the playing one; already gone → 200.
PRE-15 *Day end* (line 1826): "the queue empties at the UTC+7 day end (a queue of an earlier work date counts as empty
when read, no job)"; SIM-160 plan Assumption 4 (`work/tickets/SIM-160/plan.md:225-226`): "SIM-161 should re-read at
`min(track end, next UTC+7 midnight)`".
PRE-13 (line 1765): "Every control is keyboard-operable and screen-reader labelled, and works at 390 px."
D174: "a lounge is heard only by members checked in to it (OQ-165)". D36: UI copy in `src/ui/copy/<feature>.ts`.
Out of scope (ticket, spec §10): voting, reordering, member skip. Server side is complete (SIM-160); this ticket is UI
plus pure helpers in `src/lib/music/`.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | Every viewer of a lounge sees now playing and the queue; only members checked in there see "Add track". | `LoungePanel.test.tsx` › "now playing shows title, artist and added by", "queue is an `<ol>` in state order with adder names", "not checked in: no Add track, shows the check-in note", "checked in here: Add track present"; `lounge-view.test.ts` › `canAdd` cases; `LoungeQueueButton` test "renders only for source lounge"; `CheckinPage.tsx` diff passes `checkedInHere={steer}`. Manual: `pnpm dev`, User not checked in sees the queue without Add; after check-in sees Add. |
| 2 | Adding from the searchable library updates the queue after the `music` signal; refusal codes show as clear messages (limit of 10, duplicate, full). | `lounge-actions.test.ts` › "add calls api with roomId/trackId, then refresh", "maps every refusal code to copy (one case per code)", "track_hidden / not_found reload the library", "not_checked_in(_here) refresh my presence", "busy ignores a second call"; `lounge-api.test.ts` (path, method, body, codes); `LoungePanel.test.tsx` › "queue of 50: Add is aria-disabled with the full note", "tracks already in the queue are excluded from the picker"; error rendered in `role="alert"`. Code review: no local state copy, panel reads `music.snapshot.state` (refreshed by the `music` signal at `CheckinPage.tsx:239`). Manual: two browsers, member A adds, member B's open panel updates. |
| 3 | An Admin removes any item; others see no remove control. | `LoungePanel.test.tsx` › "Admin: a Remove button per item incl. the playing one, accessible name with title and adder", "User/Manager: no Remove markup"; `lounge-actions.test.ts` › "remove calls api with item id, then refresh; focus target = next, else previous, else heading". Manual: Admin removes the playing item → next starts. |
| 4 | A viewer not checked in to the lounge hears nothing; checking in starts the audio, checking out or moving to another room stops it. | `sync.test.ts` › playbackPlan table: lounge + not checked in → silent; lounge + checked in + playing → playing with head; lounge stopped → silent; jukebox unchanged whatever the flag; unknown source → silent. `player.test.ts` › "a silent plan after playing releases audio at once" (check-out) and "same track re-queued with a new anchor seeks and plays". Code review: `useMusicListening` re-applies the plan when `hearLounge` changes (effect deps), `CheckinPage` passes `steer` (`canSteer`, updated at once by `myPresence.apply` on check-in/out, `useCheckinFlow.ts:81,104`). Manual: check in → audio; check out → stops; check in to another room while viewing the lounge → stops. |
| 5 | Keyboard-operable, screen-reader labelled, usable at 390 px. | `LoungePanel.test.tsx` › "queue heading has an id and tabIndex -1", "buttons carry aria-labels", "own action result in aria-live=polite region", "error in role=alert"; `LoungeQueueButton` has an accessible name with the count and `aria-haspopup="dialog"`; `TrackPicker` (SIM-159) has a labelled search input. Manual: keyboard-only walk (Tab to the Queue button, Enter, search, add, Esc closes, focus returns) and a 390 px viewport in `pnpm dev`. |
| — | (SIM-160 Assumption 4) Client re-reads a lounge at min(track end, next UTC+7 midnight). | `sync.test.ts` › `dayEndDelayMs` at 23:59:59.000 UTC+7 = 1 000 + margin, at 00:00:00.000 = a full day + margin; `room-music-sync.test.ts` › "a lounge answer at 23:59:00 UTC+7 with a 5-min track re-reads at the midnight, a jukebox answer at the track end". |

## Ming verification after merge
None (everything is checkable in `pnpm dev`; optional: a real phone at 390 px). Note for the manual walk: until
SIM-166 merges there is no UI to mark a lounge; use `update rooms set music_lounge = true where code = '…'` on the
local dev DB only (SIM-160 plan).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/music/sync.ts` (lines 20-29, end of file) | `playbackPlan(dto, hearLounge = false)`: lounge → silent unless `hearLounge`, then the same stopped/paused/playing logic as the jukebox; any other source stays silent. Add `dayEndDelayMs(serverTimeMs)` = `msUntilNextWorkDate(new Date(serverTimeMs)) + TRACK_END_MARGIN_MS` (import from `@/lib/presence/work-date`, no duplicated offset) | AC4 gate is in `playbackPlan` (consult); midnight re-read | No |
| `src/lib/music/sync.test.ts` | Replace the lounge case at line 26; add the table and `dayEndDelayMs` tests | R5 | No |
| `src/lib/music/lounge-view.ts` (new) | Pure `loungeView(state, {checkedInHere, isAdmin})` → `{ playing: LoungeItemDto \| null, items: LoungeItemDto[], canAdd, canRemove, full, queuedTrackIds: string[] }` (`full` = `queue.length >= MUSIC_LIMITS.loungeQueueMax`; `playing` = `queue[0]` only when `status === "playing"`) | Pure logic first (rule 6) | No |
| `src/lib/music/lounge-view.test.ts` (new) | Unit tests | R5 | No |
| `src/ui/music/lounge-api.ts` (new) | `createLoungeApi(fetcher)`: `add(roomId, trackId)` POST `/api/rooms/:id/music/queue` `{trackId}`; `remove(roomId, itemId)` DELETE `/api/rooms/:id/music/queue/:itemId`; both via `apiCall` (`../mapItems/map-items-api`) + `validState` (exported from `room-music-api.ts` by SIM-159), resolve `RoomMusicResult<MusicStateDto>`, never throw | No client for the queue routes exists; separate file to avoid conflicts with `jukebox-api.ts` | No |
| `src/ui/music/lounge-api.test.ts` (new) | Tests in the style of `room-music-api.test.ts` | R5 | No |
| `src/ui/music/room-music-api.ts` (`validState`, line 18) | Add `(s.source !== "lounge" \|\| Array.isArray(s.queue))` so the panel never reads a missing queue | Defensive parse of the lounge read | No |
| `src/ui/music/room-music-api.test.ts` | One case: lounge body without `queue` → `internal`; jukebox body without `queue` still ok | R5 | No |
| `src/ui/music/lounge-actions.ts` (new) | Non-React controller `createLoungeActions({api, refresh, reloadLibrary, refreshPresence, set})`: `add(roomId, track)`, `remove(roomId, state, itemId)`; one call in flight; refresh after every call; error text `musicCopy.lounge.errors[code] ?? apiErrorMessage(code)` (add and remove have their own `not_allowed`); `track_hidden`/`not_found` → `reloadLibrary`; `not_checked_in`/`not_checked_in_here` → `refreshPresence`; success → announcement; remove computes the focus target with `focusAfterRemove` (SIM-159 `src/lib/music/panel.ts`) over item ids | Testable without a DOM (no jsdom in the repo, SIM-159 plan) | No |
| `src/ui/music/lounge-actions.test.ts` (new) | Tests with a fake api | R5 | No |
| `src/ui/music/useLoungePanel.ts` (new) | React glue: `{busy, error, announce, focusId}` state, builds the controller, `useTrackLibrary` (SIM-159) loaded only when "Add track" opens, picker query state, focuses the neighbour's Remove button (`data-item-id`) or the queue heading after a remove once the new state lacks the item | Keeps `LoungePanel` a pure view | No |
| `src/ui/music/LoungePanel.tsx` (new) | Body view (no dialog of its own): now playing block (title, artist or `noArtist`, "Added by <name>"), `<ol>` queue (head marked "Now playing" as text, D98; position, title, artist, adder, duration via existing format helper), Admin Remove per item, check-in note when `!checkedInHere`, "Add track" disclosure with `TrackPicker` (SIM-159) `excludeIds = queuedTrackIds`, `disabledNote` when full, `actionLabel = lounge.addLabel`; `role="alert"` error; `aria-live="polite"` announcer. Also exports `LoungeQueueButton` (topRight trigger: "Queue (n)", `aria-haspopup="dialog"`, `min-h-11`, renders only for `source === "lounge"`) | Ticket files; AC1-3, AC5 | No |
| `src/ui/music/LoungePanel.test.tsx` (new) | Static-markup tests (`renderToStaticMarkup`, like `RenameDialog.test.tsx`) | R5 | No |
| `src/ui/music/MusicPanel.tsx` (SIM-159) | Add optional `lounge?: ReactNode` prop; when `state.source === "lounge"` the dialog title is `musicCopy.lounge.title` and the body is the `lounge` slot instead of SIM-159's lounge notice (fallback to the notice when the slot is absent) | One dialog shell for both sources (consults); SIM-159 left the lounge branch to SIM-161 | No |
| `src/ui/music/MusicPanel.test.tsx` (SIM-159) | Case: lounge state with a slot renders the slot and the lounge title, no jukebox controls | R5 | No |
| `src/ui/music/useMusicListening.ts` (lines 82-126) | New 5th param `hearLounge: boolean`; `playbackPlan(music.state, hearLounge)`; add `hearLounge` to the `setState` effect deps (line 126). The global `simap.music-listening` key is never written by it | AC4 | No |
| `src/ui/music/useRoomMusic.ts` (`schedule`, lines 51-61) | Non-stale branch: for `state.source === "lounge"`, `delay = Math.min(trackEndDelayMs(...), dayEndDelayMs(state.serverTimeMs))` | SIM-160 Assumption 4 | No |
| `src/ui/music/room-music-sync.test.ts` | Midnight case (fake timers) | R5 | No |
| `src/ui/music/player.test.ts` | Two cases (see Tests); `player.ts` itself is not changed | AC4 regression cover | No |
| `src/ui/copy/music.ts` | Add `musicCopy.lounge`: `title` "Music lounge", `open(n)`/`openLabel(n)`, `nowPlaying`, `addedBy(name)`, `queueHeading`, `queueEmpty`, `nowPlayingBadge`, `position(n, total)`, `remove`, `removeLabel(title, name)`, `removePlayingLabel(title, name)` ("Remove … (now playing, skips to the next)"), `addOpen` "Add track", `addLabel(title)` "Add <title> to the queue", `added(title)`, `removed(title)`, `full`, `checkInToListen` "Check in to this room to listen and add tracks.", `errors` (`not_checked_in`, `not_checked_in_here` "Check in to this room to add tracks.", `addNotAllowed`, `removeNotAllowed` "Only an Admin can remove tracks from the queue.", `track_hidden` / `not_found` "… The list was refreshed.") | D36; `musicCopy.errors.not_allowed` and `apiErrorMessage("not_checked_in_here")` ("…to post a message") are wrong for the lounge (consult) | No |
| `src/ui/checkin/CheckinPage.tsx` (lines 343, 635-644, SIM-159's `<MusicPanel>` mount) | Pass `steer` as `hearLounge` to `useMusicListening`; `loungeApi = useMemo(() => createLoungeApi(apiFetch), [apiFetch])`; add `<LoungeQueueButton state=… onOpen={openMusicPanel} />` in `topRight` after `NowPlaying`; pass `lounge={<LoungePanel … checkedInHere={steer} isAdmin={isAdmin} refreshPresence={myPresence.refresh} />}` to SIM-159's `<MusicPanel>` | Wiring only (keep the diff small) | No |

No High-path file. Not touched: `src/server/**`, routes, `src/ui/music/player.ts` (source-agnostic; the gate belongs in
`playbackPlan`, consult), `NowPlaying.tsx` (pill stays title/artist/status; "added by" lives in the panel),
`src/ui/copy/api.ts` (its `not_a_lounge` / `queue_limit` / `queue_full` / `already_queued` texts are clear and are
reached through the `apiErrorMessage` fallback), `useChatPanel.ts`.

## Data model / migration
None.

## API contract
No endpoint change. The client consumes the SIM-160 routes (both return `MusicStateDto`, `Cache-Control: no-store`):

| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| POST | `/api/rooms/:id/music/queue` | `{trackId}` | `MusicStateDto` | 409 `not_a_lounge`, `not_checked_in`, `already_queued`, `queue_limit`, `queue_full`; 422 `not_allowed`, `not_checked_in_here`, `track_hidden`; 404 `not_found` | member with an active check-in in the room |
| DELETE | `/api/rooms/:id/music/queue/:itemId` | none | `MusicStateDto` (already gone: 200) | 422 `not_allowed`; 404 | Admin (incl. D86) |
| GET | `/api/rooms/:id/music` | none | `MusicStateDto` with `queue` | (existing) | any member |
| GET | `/api/music/tracks` | none | `MusicLibraryDto` (hidden included for Admin, filtered by `searchTracks`) | 503 | any member |

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/sync.test.ts` › playbackPlan: lounge + `hearLounge` false → silent (playing state); lounge + true + playing → `{kind:"playing", track: queue head}`; lounge + true + stopped / null track → silent; jukebox playing/paused identical with flag true or false; unknown source string → silent | AC4 |
| `sync.test.ts` › dayEndDelayMs: 23:59:59.000 UTC+7 (16:59:59Z) → 1000 + `TRACK_END_MARGIN_MS`; 00:00:00.000 UTC+7 → 86 400 000 + margin; 23:59 UTC vs UTC+7 day differs (06:59:59Z → 1 000 + margin) | Domain focus UTC vs UTC+7 |
| `src/lib/music/lounge-view.test.ts` › canAdd only when checkedInHere; canRemove only when isAdmin; `full` at exactly 50 not at 49; `playing` null when stopped / empty queue; `items` keeps server order; `queuedTrackIds` includes the head | AC1-3 |
| `src/ui/music/lounge-api.test.ts` › add: POST path with encoded room id, JSON body `{trackId}`, content-type; remove: DELETE path with encoded room and item ids; 200 valid state → ok; invalid body → `internal`; 409 `queue_full` body code passed through; `ApiAccessError` keeps its code | AC2, AC3 |
| `src/ui/music/room-music-api.test.ts` › lounge body without `queue` → `internal`; jukebox body without `queue` → ok | parse |
| `src/ui/music/lounge-actions.test.ts` › add success: api called once, refresh called, announcement `added(title)`, no error | AC2 |
| `lounge-actions.test.ts` › one case per code: `queue_limit`, `already_queued`, `queue_full`, `not_a_lounge` → `apiErrorMessage` text; `not_checked_in`, `not_checked_in_here`, `track_hidden`, `not_found`, `not_allowed` (add) → `musicCopy.lounge.errors` text; unknown code → `apiErrorMessage` generic; refresh called after each failure | AC2 "clear messages" |
| `lounge-actions.test.ts` › `track_hidden` and `not_found` call `reloadLibrary`; `not_checked_in(_here)` call `refreshPresence` | AC2 stale views |
| `lounge-actions.test.ts` › a second add/remove while busy makes no api call; busy clears after success and failure | double send |
| `lounge-actions.test.ts` › remove: api called with item id; `not_allowed` → `removeNotAllowed`; focus target next item, else previous, else null (heading) | AC3, AC5 |
| `src/ui/music/LoungePanel.test.tsx` › now playing: title, artist (`noArtist` fallback with null artist), "Added by Nguyễn Văn A" (diacritics kept) | AC1, Domain focus |
| `LoungePanel.test.tsx` › queue is an `<ol>` in state order, head marked "Now playing" as text, adder per item; empty queue text | AC1 |
| `LoungePanel.test.tsx` › not checked in: no "Add track", check-in note shown; checked in: "Add track" present | AC1 |
| `LoungePanel.test.tsx` › isAdmin: one Remove per item with `aria-label` naming title and adder (head uses the now-playing label); not Admin: no Remove markup | AC3, AC5 |
| `LoungePanel.test.tsx` › 50 items + checked in: Add aria-disabled with the full note; picker open: queued track ids absent from results | AC2 |
| `LoungePanel.test.tsx` › error prop in `role="alert"`; announce prop in `aria-live="polite"`; queue heading has `id` and `tabIndex="-1"` | AC5 |
| `LoungePanel.test.tsx` › `LoungeQueueButton`: null for a jukebox state / null state; for a lounge renders count, accessible name, `aria-haspopup="dialog"` | AC1, AC5 |
| `src/ui/music/MusicPanel.test.tsx` › lounge state with a `lounge` slot: lounge title, slot rendered, no jukebox controls even for Admin | PRE-15 one source |
| `src/ui/music/player.test.ts` › playing → `setState({kind:"silent"})` clears the audio and revokes the URL at once, status idle | AC4 check-out |
| `player.test.ts` › same track id, new anchor (re-queued after it ended): seeks to the new offset and plays without a new fetch | lounge chaining edge |
| `src/ui/music/room-music-sync.test.ts` › lounge answer at 23:59:00 UTC+7 with a 5-min track: one re-read at ~60 s + margin, not at 5 min; same for a jukebox: re-read at the track end | SIM-160 Assumption 4 |

## Approach
1. **Rebase first**: SIM-159 must be merged; rebase `ticket/SIM-161` on `origin/main` and confirm `TrackPicker.tsx`,
   `useTrackLibrary.ts`, `track-search.ts`, `panel.ts` (`focusAfterRemove`), exported `validState`, `musicCopy.picker`,
   `MusicPanel.tsx` and the `musicOpen`/`openMusicPanel`/`isAdmin`/`musicApi` wiring in `CheckinPage.tsx` exist. If a
   name differs from the SIM-159 plan, use the merged name and note it in impl-log.
2. **Pure** (`sync.ts`, `lounge-view.ts`) with tests. `playbackPlan`:
   ```ts
   if (dto.source === "lounge" ? !hearLounge : (dto.source as string) !== "jukebox") return silent;
   // then the existing stopped / paused / playing branches
   ```
3. **Listening gate**: `useMusicListening(api, roomId, music, refresh, hearLounge)`; the effect at line 121 becomes
   `[player, music, hearLounge]`. A change only re-applies the held snapshot and anchor (no new read): check-out → silent →
   `release()` at once; check-in → playing at the anchored offset. Listening on/off and its storage key stay untouched.
   The existing `waiting` / `needs-gesture` flow covers an autoplay block after a check-in from another device.
4. **Midnight re-read** in `createRoomMusicSync.schedule` (lounge only, non-stale branch). Stopped lounges keep no timer
   (the queue-add `music` signal or the 30 s poll covers them).
5. **Client + controller** (`lounge-api.ts`, `lounge-actions.ts`), modelled on SIM-159's `jukebox-api.ts` and
   `music-panel-actions.ts`. The returned `MusicStateDto` is not pushed into `useRoomMusic` (no setter, needs perf
   anchors); `refresh()` after every call re-reads, and the `music` signal refreshes other viewers.
6. **View**: `LoungePanel` (body) + `LoungeQueueButton`; `useLoungePanel` glue. The picker stays open after an add
   with the polite "Added …" status (multiple adds). Rows `min-w-0`, `truncate`/`line-clamp-2`, 44 px targets, no
   horizontal scroll at 390 px (the SIM-159 dialog is already `max-w-md` and full-width on phones). Status changes from
   others are not announced (no live region on the list).
7. **MusicPanel slot + CheckinPage wiring** (few lines). The jukebox fixture click in a lounge opens the same dialog with
   the lounge body (jukebox controls hidden, PRE-15).
8. Copy only in `src/ui/copy/music.ts` (D36). Run `pnpm format`, then Checks: `pnpm format:check`,
   `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`.

Rules: R1 (new ui files import only `@/lib/**` and `src/ui/**`; `lib/music/sync.ts` → `lib/presence/work-date` is
lib → lib; `check:layers`), R3 (no config), R4 (no voting/reorder/skip, no falloff, no server change, no room toggle),
R5 (tests above), R6/R7 untouched (no route change; POST is idempotent via `already_queued`, DELETE is 200 when gone, so
`apiFetch`'s one re-send is harmless; a re-sent add shows `already_queued` only if the first succeeded, and the busy
lock plus the refresh make that rare). No R2 impact.

## Specialist input used
- frontend-developer: adopted — gate in `playbackPlan` + a `useMusicListening` flag, not in `player.ts`; check-in truth
  from `canSteer` (`steer`); D86 super-admin hears nothing (no presence) but sees Remove (`tier` is `admin`,
  `src/lib/auth/tier.ts:53`); new lounge error map instead of `musicCopy.errors`; queued tracks excluded from the
  picker and Add pre-disabled at 50; lazy library load; picker stays open after an add; polite live region only for
  own actions; midnight re-read now (small, pure, reuses `msUntilNextWorkDate`); route refusal tests already in SIM-160
  (`queue-routes.test.ts`), so the ticket's stale "route handler tests" line is replaced by the code→message tests.
  Same-track chaining: accepted, covered by a player test instead of re-keying `loaded` (the drift seek re-syncs).
- ux-architect: adopted — panel driven by `state.source === "lounge"` (no `RoomDto` flag); separate client file and a
  `musicCopy.lounge` key to limit conflicts; refresh after every call instead of merging the response; stale codes
  reload the library; check-in note for non-listeners; SQL workaround for manual testing.
- Rejected: own member id for a "You" marker and a client-side 10-per-member pre-check (not in the spec; needs a new
  `/api/me` read or a `useChatPanel` change; the server's `queue_limit` message covers it). Rejected: a permanent card
  on the map (crowds the map at 390 px); the button + shared dialog is used instead (Assumption 2). Rejected: splitting
  the audio gate into its own ticket (estimated ~380 production + ~420 test lines; one cycle).

## Assumptions
1. **Builds on SIM-159.** This plan builds on the SIM-159 plan of batch 2026-12-08-4, which merges before SIM-161 is
   implemented. The implementer rebases on `main` after SIM-159 merges and imports, never re-creates,
   `src/lib/music/track-search.ts` (`searchTracks`), `src/lib/music/panel.ts` (`focusAfterRemove`),
   `src/ui/music/TrackPicker.tsx`, `src/ui/music/useTrackLibrary.ts`, `validState` from `room-music-api.ts` and
   `musicCopy.picker`. SIM-161 replaces SIM-159's lounge notice in `MusicPanel.tsx` with the slot.
2. [confirm] **Placement.** "Sees the queue" is met by the always-visible `NowPlaying` pill plus a "Queue (n)" button
   in the map's top-right corner (beside the mute button, D174) that opens the shared music dialog with the lounge body;
   the jukebox click in a lounge opens the same dialog. Default chosen over a permanent card to keep the map usable at
   390 px.
3. [confirm] **Picker stays open** after a successful add, with an "Added …" status; Esc or Close returns focus to the
   trigger.
4. [confirm] **No remove confirmation**; removing the playing item is labelled as skipping to the next.
5. [confirm] **Midnight re-read implemented here** (SIM-160 Assumption 4) as `min(track end, next UTC+7 midnight)`,
   computed from the answer's `serverTimeMs` (an overshoot of rtt/2 + 250 ms is accepted).
6. **Who hears is client-side** (OQ-165 is UX, not security): `/api/music/tracks/:id/audio` is not room-gated and stays
   so (R4).
7. **Presence lag**: a check-in or check-out from this tab updates `steer` at once (`myPresence.apply`); one made on
   another device reaches this tab with the next presence poll/signal, so audio starts/stops then.
8. **Falloff / volume**: SIM-165 (BACKLOG) owns the jukebox distance falloff and 30% rule; a lounge plays at the one
   fixed volume. SIM-165 must keep `source === "lounge"` at full volume (no falloff) when it adds a volume port.
9. **SIM-166** owns the Admin lounge toggle; no overlap with these files.
10. **Hotspots**: `src/ui/checkin/CheckinPage.tsx`, `src/ui/copy/music.ts`, `src/ui/music/MusicPanel.tsx`,
    `src/ui/music/MusicPanel.test.tsx` and `src/ui/music/room-music-api.ts` are created or edited by SIM-159 (same
    batch, merges first): expect a rebase. `src/ui/music/useMusicListening.ts` and `src/lib/music/sync.ts` are likely
    touched by SIM-165 later.
11. Size M: estimated ~380 production + ~420 test lines, about one cycle.

## Blocking questions
None (batch mode: open points resolved as Assumptions 2-5, marked [confirm]).

## Split proposal
None. Fallback if the orchestrator wants it: slice A = listening gate + midnight re-read (`sync.ts`,
`useMusicListening.ts`, `useRoomMusic.ts`, AC4); slice B = panel, add, remove (AC1-3, AC5).
