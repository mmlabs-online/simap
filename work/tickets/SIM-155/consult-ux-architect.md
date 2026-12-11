# Consult — ux-architect — SIM-155

## Findings

Backend (SIM-153/154) is already in place:
- `GET /api/music/tracks` returns `MusicLibraryDto { tracks, usedBytes, limitBytes }`. Admin sees hidden tracks, other tiers do not. Any member can read it.
- `POST /api/music/tracks?title=&artist=&licence=confirmed` takes a **raw audio body in the request body** (not multipart).
- `PATCH /api/music/tracks/[id]` takes `{title?, artist?}`. `PUT /api/music/tracks/[id]/hidden` takes `{hidden: boolean}`. Both are idempotent.
- Non-admins get a 422 `not_allowed`, never a 403 (R7).
- Refusal codes: `audio_invalid`, `audio_too_large` (10 MB), `audio_too_long` (10 min), `licence_not_confirmed`, `invalid_option`, `library_full` (409), `not_allowed`, `unavailable` (503). Limits are in `MUSIC_LIMITS` in `src/lib/music/types.ts`.
- `MusicTrackDto.uploadedBy` is the raw `uploaded_by` column, with no join in `src/server/music/tracks.ts`. It may be a Identity `sub` and not a display name. This is a UX problem for the "uploaded by" column.

Configurations nav:
- Sub-entries live in `CONFIGURATION_CHILDREN` in `src/lib/nav.ts`, typed by `ConfigChildId`.
- `ConfigurationsView.tsx` reads `shellCopy.nav[id]` and `configurationsCopy.descriptions[id]`. The latter is `satisfies Record<ConfigChildId, string>`, so a new id forces a copy entry.
- Existing sub-pages sit at `/device-types`, `/map-items` and `/characters`. Only `theme` is at `/configurations/theme`. The ticket's file path is `src/app/(app)/configurations/music/**`, so use `/configurations/music`, as the theme page does.
- Icons come from a closed list in `src/lib/icons.ts`. It is alphabetical and drives the Google Fonts subset URL. It has no music, audio, visibility or delete icons.

Reusable UI:
- `EntityFormDialog`, `DialogField` and `DialogCheckbox` in `src/ui/EntityFormDialog.tsx`.
- `Card`, `Button`, `FilledInput`, `TabBar` (`variant="pill"`), `ListState` from `ui/groups/ListSection`, and `apiErrorMessage` from `copy/api`.
- The wardrobe `ItemUploadDialog` is the template for the licence flow: file input, status line, `role="alert"` refusal, a licence checkbox with help text, and a submit gate with a "blocked" hint wired through `aria-describedby`.
- `MapItemsView` is the page-header template: eyebrow, `h1` with an accent dot, subtitle, stats card, pill tabs, search.
- Access pattern: a `ConfigurationsPage`-style `useSession()` tier check that renders a `role="alert"` no-access card for non-admins.

Gap: nothing in `src` uses `XMLHttpRequest`, and `fetch` cannot report upload progress.

## Recommendations

1. **Nav (AC1).**
   - Add `"music"` to `NavId` and `ConfigChildId`.
   - Add the entry to `CONFIGURATION_CHILDREN` with href `/configurations/music`, minTier `admin`, placement `rail`. Put it last, after theme.
   - Add `shellCopy.nav.music` ("Music") and `shellCopy.pages.music` if `pages` is keyed per page.
   - Add `configurationsCopy.descriptions.music`, e.g. "Upload and manage the tracks your office can play."
   - Update `nav.test.ts` and `ConfigurationsView.test.tsx`.
   - The page also renders a no-access card for non-admins (as `ConfigurationsPage` does). The API is the real gate (SYS-01).
   - Add icons `library_music` (nav card), `visibility`, `visibility_off`, `audio_file` or `music_note`, keeping the list alphabetical.

2. **Layout.** One `page-content` column:
   - Header, same style as Map items: eyebrow "Configurations", `h1` "Music", subtitle.
   - Storage card: "X MB of 1 GB used". Use a `<div role="progressbar" aria-valuenow aria-valuemin=0 aria-valuemax=limitBytes aria-valuetext="312 MB of 1 GB used">` with a visible text label. Never rely on colour alone (D98).
   - Warn with text at 90% or more. At 100% show "Library full" and disable Upload with a reason.
   - Action row: "Upload track" button (opens the dialog) and a filter tab pair, "Shown (n)" and "Hidden (n)". Reuse `TabBar`, default Shown, with the tab panel as the list. Use tabs, not a toggle, so counts and the panel association are accessible.
   - Track list as `<ul>` of Cards. Do not use a wide table, because of 390 px.
   - Format title and artist ("Untitled artist" fallback or omit), `m:ss`, KB/MB size, "Uploaded by X on date", and a format badge (MP3, MP4).
   - Row actions: Rename, Hide (or Show on the Hidden tab). Each has an accessible name that includes the title, e.g. `aria-label="Hide Track name"`.
   - Do not show a play button (SIM-159).

3. **Upload dialog.** Use `EntityFormDialog`:
   - File input with `accept=".mp3,.mp4,.m4a,audio/mpeg,audio/mp4"`.
   - Client pre-check, from `MUSIC_LIMITS`, for extension and size over 10 MB. This is only a convenience, because the server remains the authority (duration is server-only).
   - Title field prefilled from the file name without its extension (NFC, trimmed, 100 code points; show the counter or `maxLength`).
   - Optional artist field.
   - Licence `DialogCheckbox` plus help text, as in the wardrobe dialog. Suggested wording: "I confirm I have the right to play this track in our office." The submit button stays disabled until the box is ticked and a file and title are present. Show the blocked reason through `aria-describedby`, as the wardrobe dialog does.
   - Progress: `fetch` has no upload progress, so either use `XMLHttpRequest` through a small `music-api.ts` that takes the bearer from the same token source as `apiFetch`, or show an indeterminate "Uploading…" state. If you use XHR, put the upload code in one module with tests. The re-send-once-on-401/403 behaviour of `apiFetch` does not apply. Because POST is not idempotent, a repeated upload would duplicate the track (R7 comment in CLAUDE.md), so do not auto-retry it.
   - Progress UI: a `role="progressbar"` with a percentage and `aria-live="polite"` status text. Disable the form and block closing while submitting (`dismissible={!submitting}`, as the wardrobe dialog does).
   - Error: map each code to a message and show it in the dialog's `error` slot with `role="alert"`, keeping the form and file. Success closes the dialog, re-reads the list and usage, and announces "Track uploaded" in a live region. Focus returns to the Upload button.

4. **Rename.** Use a small dialog, or inline edit if that is simpler, with title and artist fields and Save and Cancel. On success, update the row from the response. Do not rely on a double click. Escape cancels. Return focus to the row's Rename button.

5. **Hide and Show.**
   - Hide is reversible, so no confirm dialog. But hiding removes the track from jukebox playlists and lounge queues, and showing does not restore it (PRE-13), so a one-line note near the Hidden tab or an inline "Hidden tracks leave playlists and queues" caption is warranted. A confirm dialog before Hide is optional. I lean towards a confirm only if the plan later wants it; ask Ming.
   - After either action, re-read the library (usage and counts update; hidden still counts toward the used size, so the bar does not drop on hide). Note for AC3: "updates after an upload or hide" is satisfied by the re-read even though used size will not change on hide; do not add a subtraction.
   - Announce "Track hidden" or "Track shown" in an `aria-live` region and move focus to the next row or the list heading, since the row leaves the current tab. Do not leave focus on a removed element.
   - One write at a time: disable that row's controls while pending.

6. **States.**
   - Loading: `aria-busy` skeleton or text (follow `ListState`).
   - Empty on Shown: "No tracks yet. Upload your first track." with the Upload button.
   - Empty on Hidden: "No hidden tracks."
   - Load error: message plus Retry, as Map items does.
   - Non-admin: the no-access card.
   - Refusals (copy lives in `src/ui/copy/music.ts`, D36): too large ("max 10 MB"), too long ("max 10 minutes"), invalid ("not a valid MP3 or MP4/M4A file"), library full ("The 1 GB library is full. Hide does not free space."), licence not confirmed, `not_allowed`, `unavailable` (503), and a network failure. Do not expose raw codes.

7. **Keyboard and screen reader.**
   - Everything is native `button`, `input` or `label`.
   - Dialog focus trap comes from the existing dialog component.
   - Visible focus rings follow the kit.
   - The Hidden tabs follow the existing `TabBar` roving-focus behaviour.
   - Format sizes and durations with unit text ("3 minutes 45 seconds" as `aria-label` or visually hidden text, if `m:ss` alone is ambiguous).
   - Hidden tracks get a visible "Hidden" badge, not only a muted style.

8. **390 px.**
   - Stack the header and action row. The Upload button is full width or at least 44 px high.
   - Each row is a Card with the title and artist first (truncate with an accessible full title), then the metadata line wrapped, then the actions as a row of at least 44 px touch targets.
   - No horizontal scroll. The dialog is full width with `scrollable`.
   - Long file names and titles use `min-w-0` and `break-words`.
   - The 100-code-point limit can be long, so allow wrapping.

9. **Structure and tests.**
   - `src/app/(app)/configurations/music/page.tsx` stays thin: `import { MusicPage } from "@/ui"`, exported through `src/ui/index.ts` (pages import ui only, R1).
   - `src/ui/music/` holds `MusicPage` (state), `MusicView` (pure), `UploadDialog`, `RenameDialog`, `TrackRow`, `music-api.ts`, and `music-state.ts` (pure helpers).
   - Pure formatting helpers (bytes, duration, percent, filename to title) go in `src/lib/music/format.ts` with unit tests.
   - Tests for each state and each refusal-to-message mapping.
   - Check `src/ui/screen-tokens.test.ts` and `page-container.test.ts`, which scan UI files and may need the new page registered.

## Risks

- Progress needs XHR. `apiFetch` might not support it, and the bearer token flow must be reused rather than reimplemented. Any new XHR path must also keep the token out of the URL and logs (R3).
- "Uploaded by" may show a raw Identity subject. If so it is unreadable. Either resolve it to a display name in the list (a server change, so it may fall out of ticket scope under R4) or show only the date and a neutral "by an admin".
- Used-size accuracy: the list is read after a write, so two admins uploading at once can show stale numbers. A re-read after every write, and `library_full` from the server, cover it.
- A race on rename or hide with another admin changes nothing harmful (idempotent), but the list must re-read.
- A 10 MB upload on a slow link can take a long time. Allow cancel (XHR `abort`) only if the dialog keeps `dismissible={false}` otherwise. Decide whether Cancel during upload is offered.
- The icon list drives a remote font subset URL, so a missing icon renders as plain text. Add icons before use.
- The `ConfigChildId` change touches nav tests, the Configurations card view and the shell copy. Missing any of them breaks typecheck (`satisfies Record<ConfigChildId, string>`).

## Open questions

1. What is `uploadedBy` as stored (sub or display name), and can the list read a display name without a server change?
2. Is a confirm step wanted before Hide, given a hidden track leaves playlists and queues and does not return?
3. Should an upload in progress be cancellable?
4. Is the route `/configurations/music` accepted over a top-level `/music`? (The ticket's file path implies yes.)
5. Is one file per upload enough, or is multi-file wanted? The API and the ticket imply one.
6. Does the Music card need a "used size" hint on the Configurations card page? I assume not, since the page reads no data.

Files consulted: `work/tickets/SIM-155/ticket.md`, `docs/spec-v1.md` (PRE-13, lines 1692-1765), `src/lib/nav.ts`, `src/lib/icons.ts`, `src/ui/configurations/ConfigurationsView.tsx`, `src/ui/configurations/ConfigurationsPage.tsx`, `src/ui/copy/configurations.ts`, `src/ui/characters/ItemUploadDialog.tsx`, `src/ui/mapItems/MapItemsView.tsx`, `src/app/api/music/tracks/route.ts`, `src/app/api/music/tracks/[id]/hidden/route.ts`, `src/lib/validate/music.ts`, `src/lib/music/types.ts`. Not opened: `work/decisions.md` (D173/D174 searched by grep in the spec only) or the `apiFetch` implementation, so the XHR and bearer details need checking in the plan.
