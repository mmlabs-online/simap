# Consult — frontend-developer — SIM-155

## Findings

**Existing patterns (read)**
- Configurations children are defined in `src/lib/nav.ts` (`ConfigChildId`, `CONFIGURATION_CHILDREN`, all `minTier: "admin"`). Adding an entry also touches `src/ui/copy/shell.ts` (nav label), `src/ui/copy/configurations.ts` (`descriptions satisfies Record<ConfigChildId,string>`, so it fails to compile if missed), `src/lib/nav.test.ts`, and probably the `IconName` list in `src/lib/icons`. `ConfigurationsView` renders cards from the nav items, so the Admin-only visibility (AC1) comes from the nav `minTier` and no extra work is needed there.
- The Theme page is the closest template for a page. `src/app/(app)/configurations/theme/page.tsx` is a 3-line server page returning `<ThemeSettingsPage/>` (exported via `@/ui`). `ThemeSettingsPage` checks `canManageTheme(session?.tier)` and shows a `forbidden` view without mounting any data hook. Otherwise it uses `useApiFetch()`, `createThemeApi(apiFetch)` and `useLoaded(api.get)` from `src/ui/characters/useLoaded`. State logic is in a pure `theme-state.ts`. There is a pure `*View` plus `*.test.tsx` and `*-api.test.ts`.
- API wrapper pattern: `src/ui/portal/photo-api.ts` and `src/ui/characters/wardrobe-api.ts` (`createXApi(fetcher)`). Methods never throw. They return `{ok:true,value}` or `{ok:false,code}`. `ApiAccessError` maps to its code (`signed_out` becomes `unauthenticated`), other throws become `unavailable`, and the error code is read from `{error:{code}}`. The wardrobe API sends a raw body with the query string, e.g. `/api/wardrobe-items?slot=top&name=x&licence=confirmed`. It is tested with a fake fetcher (`wardrobe-api.test.ts`).
- Upload flow pattern: `useItemUpload` plus a pure `wardrobe-upload.ts` (form state, gate, `uploadOutcome(result)` maps to saved / gone / reload / message). A page-level write lock (`holdLock`, `busy`) stops double submits. The list reloads after a mutation.
- `apiFetch` (`src/lib/api/fetch.ts`): the re-send on 401/403 is skipped when `init.body` is a `ReadableStream`. With a `File`/`Blob` body it does re-send, which means the file is read again and uploaded a second time. `org_required` never re-sends. 5xx and network errors are returned or thrown untouched.
- `apiFetch` uses `fetch`, which exposes no upload progress. Streaming a body for progress would need HTTP/2 and `duplex:"half"`. It also gets no re-send, because the stream guard throws instead.
- `formatBytes` already exists in `src/lib/report/images.ts:35`. I found no duration formatter, so check once more before adding one.

## Recommendations

1. **Structure** (files in the ticket's allowed paths, plus the nav edits above; the nav edits are a small step beyond the "Files" note and should be listed in the plan):
   - `src/app/(app)/configurations/music/page.tsx` renders `<MusicPage/>`.
   - `src/ui/music/MusicPage.tsx` is the container: tier gate as in Theme, then `MusicLoaded`.
   - `src/ui/music/useMusicLibrary.ts` holds the data hook.
   - `src/ui/music/music-api.ts` holds `createMusicApi(apiFetch)`.
   - `src/ui/music/music-state.ts` holds pure logic: filter, used-percent, upload gate, error mapping, default title.
   - `src/ui/music/MusicView.tsx` is the pure view. Optional children: `UploadForm`, `TrackRow`, `StorageBar`.
   - Copy goes in `src/ui/copy/music.ts`. Add one entry in `src/ui/copy/shell.ts`, `nav.ts` and the `ConfigChildId` union.
   - Export from the `@/ui` index like the other pages.
   - Add a `musicCopy` page-level fallback for any code, then reuse `src/ui/copy/api.ts` for the generic ones.
2. **Data and state after mutations.**
   - GET `/api/music/tracks` returns `{tracks, usedBytes, limitBytes}`. The Admin gets shown and hidden tracks together, so the "Hidden" filter is client-side (`tracks.filter(t => t.hidden === showHidden)`). No second request is needed.
   - After upload, hide or show, reload the whole library with GET. This is simplest and keeps the used-size bar correct (AC3), because hidden tracks count toward `usedBytes` and the bar must not drop when a track is hidden.
   - Optionally patch the row locally from the returned DTO for rename, then reload. Rename does not change `usedBytes`.
   - Pending state: disable only the row's controls (or use a page-wide `busy` lock like wardrobe) while a request runs, to avoid double submits. Use `aria-live="polite"` for status ("Track hidden") and `role="alert"` for errors.
   - Stale responses: guard against overlapping reloads with a sequence counter as `useItemUpload` does.
3. **Upload with progress, and the re-send question.**
   - Preferred: use `XMLHttpRequest` for the upload only, for `upload.onprogress`. Do not route it through `apiFetch`, so there is no automatic re-send. A 401/403 would then come back as an error.
   - XHR needs the bearer token. To keep a single token path, add a small injectable "send with progress" function. Either expose `getToken` through the provider (a change under `src/ui/auth/**`, probably a High path, so check `.claude/loop.config.md`), or build the XHR upload inside `createApiFetch`'s file area. Both touch shared auth code.
   - Alternative without touching auth: use plain `apiFetch` with a `Blob` body and no real percentage (indeterminate "Uploading…" bar). It still satisfies "shows progress" only loosely. AC2 says "shows progress", so ask Ming whether a real percentage is needed.
   - On the re-send: is a second 10 MB upload acceptable? The server refuses auth failures before reading the body (the wrapper runs first, R7), so the first attempt on a 401/403 costs only the bytes the browser already sent, and the re-send is safe, because nothing was written. In practice the token is minted fresh before the call (`getToken()`), so a 401 would be rare. The cost is bandwidth and time only, never a duplicate track. So re-send through `apiFetch` is acceptable. The reason to avoid it is only if the progress bar is wanted (XHR).
   - If XHR is used, implement the retry on 401 manually once, or not at all. I recommend not at all: show "Session expired, try again".
   - Client pre-checks (instant feedback, server stays the authority): extension in `.mp3/.mp4/.m4a`, size ≤ 10 MiB (`MUSIC_LIMITS.fileBytes` from `@/lib/music/types`, allowed for ui via lib), licence checkbox. Do not check duration on the client. Content-Type: send `audio/mpeg` for `.mp3`, `audio/mp4` for `.mp4/.m4a`, or `application/octet-stream`. All are in the server allowlist.
   - Query: `title` (default is the file name without its extension; the plan says the UI applies this default, trimmed, NFC), `artist` (omit if empty), `licence=confirmed` only when the checkbox is ticked. Build it with `URLSearchParams`.
   - The submit button must stay disabled until a file is chosen and the licence is checked. Add a cancel for the upload (`xhr.abort()`).
4. **Error copy mapping** in `src/ui/music/music-state.ts`, with strings in `musicCopy`. This maps codes to messages, never the server's text:
   - `audio_too_large` (10 MB), `audio_too_long` (10 minutes), `audio_invalid` (not a valid MP3/MP4 with AAC, or duration unreadable), `licence_not_confirmed`, `library_full` (1 GB), `invalid_option` (title/artist problem), `not_allowed` (Admin only), `not_found` (track gone; reload), `drive_error` (storage problem, try again), `unavailable`, plus a fallback for `internal` and anything else.
   - `invalid_request` should not happen from this UI. Map it to the fallback.
   - Reuse the codes already in `src/ui/copy/api.ts` where the texts match, so the message is not stated twice. Limits in text should be built from `MUSIC_LIMITS` rather than hard-coded.
   - Auth codes from `ApiAccessError` (`unauthenticated`, `forbidden`, `member_deactivated`, `org_required`) go to the generic access message used by other pages. Do not invent new ones.
5. **Accessibility and mobile (AC5).** Use real `<button>`s, a visible label on every input, and a file `<input type="file" accept=".mp3,.mp4,.m4a,audio/mpeg,audio/mp4">`. The storage bar needs `role="progressbar"` with `aria-valuenow/min/max` and a text label ("312 MB of 1 GB used"). The upload progress bar also gets `role="progressbar"`. The Hidden filter is a toggle or segmented control with `aria-pressed` (or a tablist). Rename is inline, with Enter to save and Esc to cancel, and focus returns to the row's rename button. Each row's actions need an `aria-label` that includes the title ("Hide Song A"). At 390 px render rows as stacked cards, not a wide table.
6. **Testability.**
   - Pure functions in `music-state.ts` (filter, percent, upload gate, default title, `uploadOutcome`, error map) get Vitest unit tests.
   - `music-api.test.ts` uses a fake fetcher and checks URL, query, method, headers, body and result mapping, including `ApiAccessError`.
   - `MusicView.test.tsx` uses `renderToStaticMarkup` like the other views: forbidden, loading, error, empty, list, Hidden filter, bar label, and upload error states.
   - For the XHR path, inject an `upload(url, file, onProgress, signal)` function so tests never need a real XHR. Test the XHR wrapper itself once with a minimal fake.
   - `nav.test.ts`: Admin sees the Music entry, Manager and User do not.

## Risks

- XHR bypasses `apiFetch`, so it adds a second token path and could skip the `onAuthLost` handling. That needs care or Ming's decision.
- A 10 MB upload on mobile networks can be slow. No timeout by default on XHR, so add a cancel and clear "uploading" states.
- A production reverse proxy limit (nginx 1 MB default) fails the upload before the app sees it. The plan already lists this under Ming verification. The UI will then get a non-JSON 413. Map a non-JSON or unknown response to the `audio_too_large`-style generic "upload failed" message instead of crashing on `res.json()`.
- Lists are not paginated (SIM-154 assumption 11). Fine for a few hundred rows. A very long list on mobile needs only normal scrolling.
- Race: hiding a track while a playlist/lounge uses it is the server's job (SIM-154). The UI should just show the result after reload.
- Hot files: `src/lib/nav.ts`, `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts` and the `@/ui` index are shared. Expect a small rebase if another ticket adds a Configurations entry.
- R1: `src/ui/music/**` may import only lib (`@/lib/music/types`, `@/lib/api/fetch`), never `@/server/**`. `pnpm check:layers` enforces it.

## Open questions

1. Is a real percentage progress bar required (XHR, new token-path decision), or is an indeterminate "Uploading…" with a cancel enough? The ticket AC says "shows progress".
2. Does the XHR option require changes under a High path (auth files)? Check `.github/risk-tiers.yml`. If yes, the ticket gate is no longer `none`.
3. Is it acceptable to add the Music entry to `nav.ts`, `shell.ts` and `configurations.ts` (not listed in the ticket's Files)? I think it is required by AC1.
4. Which icon for the entry (for example `music_note`)? Check that it exists in the `IconName` set, otherwise it needs adding.
5. Date and duration formats: is there an existing locale/date helper used by the Audit or Members pages to show "uploaded by and when"? Does the DTO carry the uploader's display name or only a sub? Check `MusicTrackDto` in `src/lib/music/types.ts` before the plan. If it has only a sub, the list may need a member lookup or the API must provide the name (a SIM-154 gap).
6. Should rename change the artist too (the API allows both)? The ticket only says "rename". I would offer both title and artist in one inline form.
