Status: READY

# Plan — SIM-155: Configurations → Music library page (slice 1 of 2: page, list, used size, upload)

Gate: `none` stays correct. No file in this plan matches a High path in `.claude/loop.config.md` (checked:
`src/server/music/library.ts`, `src/lib/**`, `src/ui/**` and `src/app/(app)/**` are not High; `src/lib/api/fetch.ts`,
`src/ui/auth/**` and `src/server/http/**` are **not** edited). The small `src/server/music/library.ts` change does
trigger the `security-ai-generated-code-auditor` review (changed path `src/server/`).

## Scope summary
`docs/spec-v1.md` PRE-13 *Org music library (Admin)*, lines 1702-1705:
> An Admin (including the D86 super-admin grant) has a **Music** page under Configurations (D147; clean UI kit, D52):
> upload, list (title, artist, duration, size, uploaded by and when), rename, hide and show again tracks, and the
> org's used size against its limit. Hidden tracks are listed only on this page, under a "Hidden" filter. Any member
> reads the library list (the lounge needs it, PRE-15); only an Admin changes it (422 `not_allowed`).

Lines 1706-1724 (the server checks the UI only surfaces): upload is MP3 or MP4 (`.mp4` or `.m4a`), at most 10 MB,
at most 10 minutes; refusals 422 `audio_invalid`, `audio_too_large`, `audio_too_long`; title 1-100 code points after
NFC and trimming, "default: the file name without its extension"; artist optional, at most 100; "without the
confirmation the upload is refused (422 `licence_not_confirmed`)"; "at most 1 GB of audio per org in total, hidden
tracks included ... an upload over it is refused with 409 `library_full`".

Ticket: "Music page in Configurations (Admin and the D86 grant only): track list (title, artist, duration, size,
uploaded by and when), upload form with the licence checkbox, rename, hide, a "Hidden" filter with show. Used size
against 1 GB; server refusals shown as clear messages." UI copy in `src/ui/copy/music.ts` (D36).

**This plan covers slice 1** (see `## Split proposal`): nav entry, page, list with the Shown/Hidden filter, used-size
bar, upload with licence, progress, cancel and refusal messages, and a readable "uploaded by". Rename, hide and show
are slice 2.

## Acceptance criteria → verification
| # | Criterion (slice 1 part) | How the reviewer verifies it |
|---|---|---|
| 1 | Only an Admin sees the Music entry in Configurations; others do not see it. | `src/lib/nav.test.ts › configurationItemsFor` (admin list ends with `music`; manager/user `[]`); `ConfigurationsView.test.tsx › admin sees one card link per sub-page` (href `/configurations/music` last); `MusicView.test.tsx › forbidden shows the no-access card and no upload button`; manual: `pnpm dev` as User/Manager, no Music card or rail entry, `/configurations/music` shows no-access. |
| 2 | Upload accepts .mp3/.mp4/.m4a, requires the licence checkbox, shows progress and the server's refusal messages (too large, too long, invalid, library full). | `music-format.test.ts › contentTypeFor`; `music-state.test.ts › uploadGate` (no file, bad type, too large, empty title, licence unticked, library full, busy → closed with reason; all set → open); `music-api.test.ts › upload` (URL/query/method/content-type/body/signal; 201 → track; 422/409 codes passed through; 413 non-JSON → `audio_too_large`; abort → `cancelled`; `ApiAccessError` → its code); `music-state.test.ts › uploadErrorMessage` (one message per code, no raw code in text); `UploadDialog.test.tsx` (submit disabled with the blocked hint until licence ticked; uploading state renders an indeterminate `role="progressbar"` and "Uploading" status; error renders in `role="alert"`). Manual: upload a real MP3 and an M4A; a >10 MB file and a .wav are refused before sending; a >10 min file shows the "too long" message. |
| 3 | The used-size bar shows MB used of 1 GB and updates after an upload (hide: slice 2). | `music-format.test.ts › formatUsage / usedPercent`; `MusicView.test.tsx › storage bar` (`role="progressbar"`, `aria-valuenow`, `aria-valuemax`, visible "X MB of 1 GB used"; ≥90 % warning text; 100 % "library full" text); `useMusicUpload` reloads the library after a saved upload (reviewer reads code; manual: bar grows after upload). |
| 4 | Hidden tracks appear only under the "Hidden" filter (rename/hide/show: slice 2). | `music-state.test.ts › visibleTracks` and `tabCounts`; `MusicView.test.tsx › Hidden tab lists only hidden tracks with a visible "Hidden" badge; Shown tab lists none of them`. Manual: hide a track with `curl -X PUT .../hidden` (or SQL in the local DB), reload page. |
| 5 | Keyboard-operable, screen-reader labelled, usable at 390 px; copy in `src/ui/copy/music.ts`. | `MusicView.test.tsx` / `UploadDialog.test.tsx` assert labels (`<label>` for file, title, artist, licence; tab bar `role="tablist"`; live region `aria-live="polite"`); `page-container.test.ts` and `screen-tokens.test.ts` include the new files (kit tokens, no low touch targets, no raw `<button>`); `grep` shows no English literals in `src/ui/music/*.tsx` outside `musicCopy`. Manual: tab through the page and dialog; DevTools 390 px width, no horizontal scroll. |
| — | uploaded by shows a name, not an Identity sub | `src/server/music/library.test.ts › listTracks joins members by org_id and sub and maps uploadedByName`; `library.db.test.ts › listTracks › uploadedByName is the member's display name, null when no member row`; `music-state.test.ts › uploaderLabel` (name, null → fallback copy). |

## Ming verification after merge
- A 10 MB upload through the production reverse proxy reaches the app (body size limit); if the proxy cuts it, the
  page must show the "too large" message, not crash (the UI side is tested; the proxy side is only checkable on the
  hosted service).
- Upload on a real phone at 390 px over mobile data: the "Uploading…" state, Cancel, and the result.

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/nav.ts` | Add `"music"` to `NavId` (l.4-20) and `ConfigChildId` (l.23); `MUSIC_PATH = "/configurations/music"`; append `{ id: "music", href: MUSIC_PATH, icon: "library_music", minTier: "admin", placement: "rail" }` after theme in `CONFIGURATION_CHILDREN` (l.43-54). | AC1 | No |
| `src/lib/nav.test.ts` | Add `music` to the id lists at l.50, l.52, l.63, the href lists at l.74, l.125 and `configurationItemsFor` (l.140-147); assert `MUSIC_PATH`. | AC1, R5 | No |
| `src/lib/icons.ts` | Add `"library_music"` between `"left_panel_open"` and `"light_mode"` (alphabetical, l.36-37). | Nav icon (closed list drives the font subset) | No |
| `src/ui/copy/shell.ts` | `nav.music: "Music"` (after `theme`, l.70). | `satisfies Record<NavId,string>` | No |
| `src/ui/copy/configurations.ts` | `descriptions.music: "Upload and manage the tracks your office can play."` | `satisfies Record<ConfigChildId,string>` | No |
| `src/ui/configurations/ConfigurationsView.test.tsx` | Add `/configurations/music` to the href list (l.13-18) and `"music"` to the id loop (l.20). | AC1 | No |
| `src/lib/music/types.ts` | Add `MusicLibraryTrackDto = MusicTrackDto & { uploadedByName: string \| null }`; `MusicLibraryDto.tracks: MusicLibraryTrackDto[]`. `MusicTrackDto` (write responses) unchanged. | "uploaded by" readable (spec l.1703) | No |
| `src/server/music/library.ts` | `listTracks` (l.50-67): `left join members m on m.org_id = t.org_id and m.sub = t.uploaded_by`, select `m.display_name as uploaded_by_name`, alias every column with `t.`, keep `where t.org_id = $1 and ($2::boolean or not t.hidden) order by t.uploaded_at desc, t.id`; map `uploadedByName: row.uploaded_by_name ?? null` on top of `toTrackDto(toTrackRecord(row))`. | Same | No (security review trigger) |
| `src/server/music/library.test.ts` | New `describe("listTracks")` with a fake db: SQL contains the join on both `org_id` and `sub`, scoped `t.org_id = $1`; maps name and null. | R5, R6 | No |
| `src/server/music/library.db.test.ts` | Extend `listTracks` (l.150-165): a member row with `sub` = uploader and a Vietnamese name (`Nguyễn Văn Ánh`) → `uploadedByName`; an uploader without a member row → `null`; a same-sub member in another org is not used. | R5, R6, domain focus | No |
| `src/lib/music/format.ts` (new) | Pure helpers: `contentTypeFor(fileName)` (`.mp3`→`audio/mpeg`, `.mp4`/`.m4a`→`audio/mp4`, case-insensitive, else `null`); `titleFromFileName(name)` (strip last extension, NFC, trim, cap 100 code points; `""` if nothing left); `formatDuration(ms)` → `m:ss`; `durationLabel(ms)` → "3 minutes 45 seconds"; `formatTrackSize(bytes)` (reuses `formatBytes` from `@/lib/report/images`); `formatUsage(used, limit)` → `{ usedMb: "312.4", limit: "1 GB" }`; `usedPercent(used, limit)` (0-100, clamped, limit 0 → 100); `formatUploadedAt(iso)` (`en-GB`, `Asia/Ho_Chi_Minh`, D35, e.g. `06 Mar 2026, 00:30`). | Pure logic first (planner rule 6) | No |
| `src/lib/music/format.test.ts` (new) | Unit tests, see `## Tests to write`. | R5 | No |
| `src/ui/copy/music.ts` (new) | `musicCopy`: header (eyebrow, title, subtitle), storage (label fn, near-full, full), tabs (Shown/Hidden + count label), list (empty shown/hidden, hidden badge, uploaded-by fn, unknown uploader, format badge, no artist), upload dialog (title, file label, title/artist labels, licence + help "I confirm I have the right to play this track in our office.", blocked reasons, submit, uploading status, cancel upload, cancelled, uploaded status), `errors` overrides for `licence_not_confirmed`, `library_full` ("The 1 GB library is full. Hidden tracks still count, so hiding does not free space."), `invalid_option`, `not_allowed`, `drive_error` (storage wording, not "image"), `audio_*` built from `MUSIC_LIMITS`; noAccess. | D36, AC5 | No |
| `src/ui/music/music-api.ts` (new) | `createMusicApi(fetcher: ApiFetch)`: `load()` via `apiCall` from `../mapItems/map-items-api` (GET `/api/music/tracks`, shape-checked); `upload({ file, query, contentType }, signal)` with its own small wrapper (see Approach 4). Never throws. | Data layer | No |
| `src/ui/music/music-api.test.ts` (new) | Fake fetcher tests. | R5 | No |
| `src/ui/music/music-state.ts` (new) | Pure: `canManageMusic(tier)`, `type MusicFilter = "shown" \| "hidden"`, `visibleTracks`, `tabCounts`, `uploaderLabel`, `storageLevel(used, limit)` → `"ok" \| "near" \| "full"` (≥90 % / ≥100 %), `UploadForm` type + `emptyUploadForm()`, `pickFile(form, file)` (title default from file name only if the title is untouched), `uploadGate(form, ctx)` → `{ open: true } \| { open: false, reason }`, `uploadQuery(form)` (`URLSearchParams`; artist omitted when empty; `licence=confirmed` only when ticked; double-checked with `validateUploadQuery` from `@/lib/validate/music`), `uploadErrorMessage(code)` (musicCopy override → `apiErrorMessage`), `uploadOutcome(result)` → `saved \| cancelled \| message`. | Pure logic first | No |
| `src/ui/music/music-state.test.ts` (new) | Unit tests. | R5 | No |
| `src/ui/music/useMusicUpload.ts` (new) | Dialog state: open/close, pick, patch, submit with an `AbortController`, `seq` counter for stale results (as `useItemUpload.ts:44-84`), `cancel()` aborts and keeps the dialog open with "Upload cancelled", reload library after `saved`, live status message. | Upload flow | No |
| `src/ui/music/UploadDialog.tsx` (new) | Pure view on `EntityFormDialog` (template `ItemUploadDialog.tsx`): file input `accept=".mp3,.mp4,.m4a,audio/mpeg,audio/mp4"`, title (`maxLength` 100), artist, licence `DialogCheckbox` + help, blocked hint via `submitDescribedBy`, indeterminate progress + status while submitting, `error` slot. | AC2, AC5 | No |
| `src/ui/music/UploadDialog.test.tsx` (new) | `renderToStaticMarkup` state tests. | R5 | No |
| `src/ui/music/TrackCard.tsx` (new) | One track as a kit `Card` `<li>`: title (wraps, `min-w-0 break-words`), artist or "No artist", `m:ss` with `durationLabel` as visually hidden text, size, format badge (MP3/MP4), "Uploaded by X on date", "Hidden" text badge. No actions yet (slice 2 adds them here). | AC4, AC5 | No |
| `src/ui/music/MusicView.tsx` (new) | Pure page view in `page-content`: `PageHeader` (eyebrow Configurations, "Music"), storage card with `role="progressbar"` + visible text, "Upload track" `Button` (disabled with visible reason when full), `TabBar variant="pill"` Shown (n)/Hidden (n) with tab panel `<ul>`, states (forbidden, loading `aria-busy`, error + Retry, empty per tab), `aria-live="polite"` status line. | AC1-5 | No |
| `src/ui/music/MusicView.test.tsx` (new) | State tests. | R5 | No |
| `src/ui/music/MusicPage.tsx` (new) | Container: `useSession` + `canManageMusic` gate (no data hook mounted below Admin, as `ThemeSettingsPage.tsx:24-39`); `useApiFetch`, `createMusicApi`, `useLoaded(api.load)`, filter state, `useMusicUpload`, focus back to the Upload button after the dialog closes (ref). | Wiring | No |
| `src/app/(app)/configurations/music/page.tsx` (new) | 3-line page returning `<MusicPage />` from `@/ui` (as `configurations/theme/page.tsx`). | AC1 route | No |
| `src/ui/index.ts` | `export { MusicPage } from "./music/MusicPage";` (next to l.39). | R1 (pages import `@/ui` only) | No |
| `src/ui/page-container.test.ts` | Add `"ui/music/MusicView.tsx"` to `CONTENT` (l.18-39). | Kit layout guard | No |
| `src/ui/screen-tokens.test.ts` | Add `ui/music/MusicView.tsx`, `ui/music/TrackCard.tsx`, `ui/music/UploadDialog.tsx` to `MIGRATED` (after the theme entries, l.54-55) and the music views to the "kit Button only" list (l.185-205). | Kit token guard, AC5 | No |

## Data model / migration
None. (The `members` join reads existing columns `members.org_id`, `members.sub`, `members.display_name`, as
`src/server/audit/audit.ts:76-78` does.)

## API contract
| Method | Path | Request | Response | Codes | Permission |
|---|---|---|---|---|---|
| GET | `/api/music/tracks` | — | `MusicLibraryDto` with each track gaining `uploadedByName: string \| null` (additive; existing fields unchanged) | 200, 503 `unavailable` | any member (unchanged) |

POST/PATCH/PUT are used as built by SIM-154 and are unchanged. No route handler file changes, so no new route tests;
the refusal codes this UI shows are already covered in `src/app/api/music/music-routes.test.ts` (SIM-154).

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/lib/music/format.test.ts › contentTypeFor: .mp3/.MP3 → audio/mpeg, .mp4/.m4a → audio/mp4, .wav/no ext/"mp3" → null` | AC2 |
| `format.test.ts › titleFromFileName: strips the last extension, NFC (decomposed "Ánh" → composed), trims, caps at 100 code points (emoji counted once), ".mp3" → ""` | AC2, domain focus (diacritics) |
| `format.test.ts › formatDuration: 0 → 0:00, 59_999 → 0:59, 225_000 → 3:45, 600_000 → 10:00`; `durationLabel` singular/plural | AC5 |
| `format.test.ts › formatUsage/usedPercent: 0, 327_155_712 → "312.0" MB, exactly 1 GiB → 100, over → clamped 100, limit 0 → 100` | AC3 |
| `format.test.ts › formatUploadedAt: 2026-03-05T17:30:00Z → "06 Mar 2026, 00:30" (UTC+7 day roll-over)` | domain focus (UTC vs UTC+7) |
| `src/ui/music/music-state.test.ts › canManageMusic: admin true; manager, user, null false` | AC1 |
| `music-state.test.ts › visibleTracks/tabCounts: shown tab has no hidden track, hidden tab only hidden; empty list` | AC4 |
| `music-state.test.ts › storageLevel: 89.9 % ok, 90 % near, 100 % full` | AC3 |
| `music-state.test.ts › pickFile: default title from file name; a typed title is kept on re-pick; refused type/size recorded` | AC2 |
| `music-state.test.ts › uploadGate: each closed reason (noFile, badType, tooLarge, title, licence, full, busy) and open` | AC2 |
| `music-state.test.ts › uploadQuery: title encoded (Vietnamese, spaces, &), artist omitted when blank, licence=confirmed; passes validateUploadQuery` | AC2 |
| `music-state.test.ts › uploadErrorMessage: audio_too_large/too_long/invalid, library_full, licence_not_confirmed, invalid_option, not_allowed, drive_error, unavailable, unauthenticated, unknown → fallback; never contains the raw code` | AC2 |
| `music-state.test.ts › uploadOutcome: ok → saved; cancelled → cancelled; codes → message` | AC2 |
| `music-state.test.ts › uploaderLabel: name; null → unknown-uploader copy` | uploaded by |
| `src/ui/music/music-api.test.ts › load: GET /api/music/tracks; bad shape → internal; ApiAccessError(signed_out) → unauthenticated; throw → unavailable` | data |
| `music-api.test.ts › upload: POST /api/music/tracks?<query>, content-type, body is the File, signal passed; 201 → track` | AC2 |
| `music-api.test.ts › upload: 422 {error:{code:"audio_too_long"}} → audio_too_long; 409 library_full; 413 text/html → audio_too_large; 500 non-JSON → internal` | AC2 |
| `music-api.test.ts › upload: aborted signal (fetch rejects AbortError) → cancelled; ApiAccessError(forbidden) → forbidden` | cancel, R7 |
| `src/ui/music/UploadDialog.test.tsx › closed renders nothing; submit disabled + blocked hint (aria-describedby) until licence ticked; file input accept list; labels for file/title/artist/licence` | AC2, AC5 |
| `UploadDialog.test.tsx › submitting: indeterminate role="progressbar" without aria-valuenow, "Uploading <name>" status, Cancel upload enabled, fields disabled` | AC2 progress, cancel |
| `UploadDialog.test.tsx › error shown in role="alert"; form values kept` | AC2 |
| `src/ui/music/MusicView.test.tsx › forbidden: no-access card, no Upload button, no list` | AC1 |
| `MusicView.test.tsx › loading aria-busy; error + Retry; empty Shown / empty Hidden copy` | AC5 |
| `MusicView.test.tsx › storage bar: role=progressbar, aria-valuenow/max, visible "X MB of 1 GB used"; near-full warning; full → Upload disabled with reason` | AC3 |
| `MusicView.test.tsx › list: title, artist, m:ss, size, format badge, "Uploaded by Nguyễn Văn Ánh on …"; Hidden tab shows only hidden with "Hidden" badge` | AC4, AC5 |
| `src/server/music/library.test.ts › listTracks: SQL joins members on org_id and sub, filters t.org_id = $1; maps uploadedByName and null` | uploaded by, R6 |
| `src/server/music/library.db.test.ts › listTracks: uploadedByName from the same org's member; null without a member; another org's member with the same sub is ignored` | R6 |
| `src/lib/nav.test.ts`, `ConfigurationsView.test.tsx` updates (above) | AC1 |

## Approach
1. **Nav (AC1).** `nav.ts`, `icons.ts`, `shell.ts`, `configurations.ts`, tests. `minTier: "admin"` gives the
   Admin-only entry; the D86 grant arrives as tier `admin` in the session. Hiding is UX only; the API enforces
   (SYS-01).
2. **Server name join.** `listTracks` left joins `members` on `org_id` and `sub` (R6: both keys, query via `orgQuery`
   with `t.org_id = $1`). `members.tier` is not read (D127). No migration (R2 n/a).
3. **Pure modules first.** `src/lib/music/format.ts` and `src/ui/music/music-state.ts` with their tests. Client
   pre-checks (extension, `MUSIC_LIMITS.fileBytes`, title via `validateUploadQuery`, licence, remaining space) are a
   convenience; the server stays the authority (duration is server-only).
4. **API wrapper.** `load` reuses `apiCall`. `upload` calls `fetcher(path, { method: "POST", headers: { "content-type":
   contentTypeFor(name) }, body: file, signal })` in its own try/catch: `signal.aborted` → `{ ok:false, code:"cancelled" }`;
   `ApiAccessError` → its code (`signed_out` → `unauthenticated`); other throws → `unavailable`. Non-OK: read
   `{error:{code}}`; unreadable body with status 413 → `audio_too_large`, else `internal`. Never throws.
5. **Progress: indeterminate, through `apiFetch` (assumption A1).** While the request runs the dialog shows an
   indeterminate `role="progressbar"` (no `aria-valuenow`) and the live text "Uploading <file name>…". No XHR, no
   second bearer path, no edit to `src/lib/api/fetch.ts` or `src/ui/auth/**`.
6. **Cancel (A4).** During upload the dialog stays `dismissible`; its Cancel reads "Cancel upload" and calls
   `cancel()`, which aborts the `AbortController` and keeps the dialog open with "Upload cancelled" and the form
   intact; a second Cancel closes. After a cancel the library is reloaded once (the server may have finished just
   before the abort, so a track can still appear; the reload shows the truth).
7. **After upload.** `saved` → close the dialog, `reload()` the library (bar and counts update, AC3), announce
   "Track uploaded" in the page live region, focus returns to the Upload button. Refusals keep the form and file and
   show the mapped message in the dialog `error` slot (`role="alert"`); `library_full` also reloads so the bar is
   current. One upload at a time (submit gate `busy`).
8. **View.** `MusicView` + `TrackCard` + `UploadDialog` with kit components (`PageHeader`, `Card`, `Button`, `TabBar`
   pill, `EntityFormDialog`, `DialogField`, `DialogCheckbox`), `page-content` container, stacked cards at 390 px,
   44 px targets, no colour-only signals (D98), no play button (SIM-159).
9. **Rules.** R1: `src/ui/music/**` imports only `@/lib/**` and ui; the page imports `@/ui`; `pnpm check:layers`.
   R3: no new env, no token in URL or logs. R5: tests above, all checks green. R7: no route changes; client treats
   401/403 only through `ApiAccessError`. D36: all copy in `src/ui/copy/music.ts`.
10. Checks: `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`; CI runs
    `pnpm test:db` for the `library.db.test.ts` addition.

## Specialist input used
- frontend-developer 1 (structure: page/container/hook/api/state/view, `@/ui` export): adopted.
- frontend-developer 2 (reload after every mutation; client-side Hidden filter from one GET): adopted.
- frontend-developer 3 (XHR for a real percentage): rejected for this ticket. It needs the bearer outside `apiFetch`
  (a second token path, D7 "the one bearer path", skipping `onAuthLost`). It would not touch a High path
  (`src/ui/auth/**` and `src/lib/api/fetch.ts` are not High), but it is a design decision for Ming. The indeterminate
  state is adopted instead, see A1. Their analysis that the `apiFetch` re-send is safe was adopted (A2).
- frontend-developer 4 (map codes to copy, reuse `apiCopy`, auth codes to the generic messages): adopted, with
  music-specific overrides where `apiCopy` wording is wrong for an Admin (`library_full`, `licence_not_confirmed`,
  `drive_error`).
- frontend-developer 5, 6 (a11y, 390 px, `renderToStaticMarkup` tests, injectable fetcher): adopted.
- frontend-developer risk "non-JSON 413 from a proxy": adopted (413 → `audio_too_large`).
- ux-architect 1 (nav, copy, icon `library_music`): adopted; `visibility`/`visibility_off` icons deferred to slice 2.
- ux-architect 2, 6, 7, 8 (layout, storage card, ≥90 % warning, full disables Upload, Shown/Hidden pill tabs, cards,
  states, live regions, 390 px): adopted.
- ux-architect 3 (upload dialog on `EntityFormDialog`, prefilled title, licence wording, blocked hint): adopted.
  Its claim that an auto re-send "would duplicate the track" is rejected: R7 makes 401/403 come only from the auth
  wrapper before any side effect, so a re-sent upload never follows a write (A2).
- ux-architect 4, 5 (rename dialog, hide/show without confirm, focus after a row leaves the tab): moved to slice 2.
- ux-architect 9 (pure format helpers in `src/lib/music/format.ts`; register in `screen-tokens`/`page-container`
  tests): adopted.
- ux-architect risk "uploaded by may be a raw sub": confirmed (`src/server/music/tracks.ts:28`, `uploaded_by` is the
  Identity `sub`; `MemberDto` has no `sub`, so the UI cannot resolve it); fixed with the server join (A3).

## Assumptions
- **A1 Progress (for Ming).** "Shows progress" is met by an indeterminate progress bar plus "Uploading <file>…" text
  and a Cancel. `fetch` cannot report upload progress; a real percentage needs `XMLHttpRequest` with the bearer taken
  outside `apiFetch`. That is possible without a High path (via `getAuthRuntime().store.getToken` in `src/ui/auth`),
  but it adds a second bearer path, so it is left as a follow-up for Ming to decide. Default if Ming does not answer:
  indeterminate.
- **A2 Re-send on 401/403 (for Ming).** The upload goes through `apiFetch` with a `File` body, so on a 401/403 it
  re-mints the token and sends the file once more (`src/lib/api/fetch.ts:64-69`; only `ReadableStream` bodies skip the
  re-send). This is safe: `withAuth` refuses before the handler reads the body, and R7 forbids a 401/403 after a side
  effect, so a re-send can never create a second track. Cost: at most one extra upload of up to 10 MB, only when the
  token was rejected (rare, the token is minted just before the call).
- **A3 "Uploaded by" (for Ming).** `uploadedBy` is the Identity `sub`. The plan adds `uploadedByName` to the library
  list only (a `members` left join in `listTracks`, as the audit log does), shown as "Uploaded by <name> on <date>",
  with "a former member" when no member row exists. This is a small server change beyond the ticket's Files note but
  inside its scope ("uploaded by"); no migration. The name is visible to any member who reads the list (display names
  are already shown to every member on the map and in chat). Fallback if Ming rejects the server change: show only
  "Uploaded on <date>".
- **A4 Cancel during upload (for Ming).** Offered. It aborts the browser request; the server may still have finished,
  so the page reloads after a cancel and the track may appear. Scrim click or Escape during upload also cancels (it
  never closes the dialog while uploading), so an accidental click does not lose the form.
- **A5 No confirm before Hide** (slice 2, for Ming). Hide is reversible; slice 2 shows the caption "Hidden tracks
  leave playlists and queues and do not return to them" near the Hidden tab instead of a confirm dialog (spec
  l.1725-1728). If Ming wants a confirm, slice 2 adds it.
- **A6 Nav files.** AC1 requires editing `src/lib/nav.ts`, `src/lib/icons.ts`, `src/ui/copy/shell.ts`,
  `src/ui/copy/configurations.ts` and their tests, outside the ticket's Files note; typecheck forces the copy entries.
- **A7 Route** is `/configurations/music` (ticket Files note), like Theme.
- **A8 One file per upload**; no multi-file.
- **A9** Client checks of extension and size are a convenience; duration is checked only by the server.
- **A10 Durations and sizes** use binary MB (`formatBytes`, 1 MB = 1024²), matching `MUSIC_LIMITS` (10 × 1024² and
  1024³), so "1 GB" is exact.
- **Hotspots.** `src/lib/nav.ts`, `src/lib/icons.ts`, `src/ui/copy/shell.ts`, `src/ui/copy/configurations.ts`,
  `src/ui/index.ts`, `src/ui/screen-tokens.test.ts`, `src/ui/page-container.test.ts` are shared files; SIM-150 and
  SIM-152 (DONE, not merged at the time of planning) may touch some of them, so expect a small rebase.
  `src/server/music/library.ts` will also be extended by SIM-157 (BACKLOG).

## Blocking questions
None.

## Split proposal
The full ticket is about 900 lines of product code plus about 700 lines of tests, well over one implement/review
cycle (~400 changed lines). Proposed split:

- **Slice 1 — this plan (SIM-155):** nav entry, page, list with the Shown/Hidden filter, used-size bar, upload with
  licence, indeterminate progress, cancel and refusal messages, "uploaded by" name. Covers AC1, AC2, AC5, AC3 for
  upload, AC4 for "hidden tracks only under the Hidden filter".
- **Slice 2 — new ticket "SIM-155b: Music library rename, hide and show"** (Depends on SIM-155): row actions in
  `TrackCard.tsx` (Rename; Hide on the Shown tab, Show on the Hidden tab; `aria-label` with the title; per-row
  pending lock), `RenameDialog.tsx` (title + artist, Enter saves, Esc cancels, focus back to the row's Rename button),
  `music-api.ts` `rename` (PATCH `/api/music/tracks/[id]`) and `setHidden` (PUT `.../hidden`), reload after each,
  focus to the next row or the list heading when a row leaves the tab, the "leave playlists" caption (A5), icons
  `visibility`/`visibility_off`, `not_found` → reload message. Covers AC3 for hide and the rest of AC4.

If Ming prefers one PR, slice 2 can be appended to this plan as-is; it touches only `src/ui/music/**`,
`src/ui/copy/music.ts` and `src/lib/icons.ts`.
