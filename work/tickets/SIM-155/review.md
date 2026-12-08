## Attempt 1 — 2026-12-08
Verdict: PASS

Scope: slice 1 only (row rename/hide/show moved to SIM-163, see ticket.md note and plan.md `## Split proposal`).
Diff reviewed: `git diff 0d13bbb..HEAD -- . ':!work'` (30 files, +1484/-11).

### Checks (run by reviewer)
- `pnpm format:check` — exit 0 ("All matched files use the correct format", 1860 files).
- `pnpm typecheck && pnpm check:layers` — exit 0 / exit 0, "check-layers: 1756 files, no violations".
- `pnpm test` (full run) — exit 0, "Test Files 698 passed | 1 skipped (699); Tests 7143 passed | 7 skipped (7150)". Matches impl-log (the skipped file predates this ticket).
- `pnpm build` — exit 0, route `ƒ /configurations/music` listed.
- `pnpm test:db` (local Postgres 16, `simap` role) — exit 0, "Test Files 49 passed (49); Tests 766 passed (766)", includes `library.db.test.ts › listTracks uploadedByName`.

### Acceptance criteria
- [x] AC1 Only an Admin sees the Music entry — evidence: `src/lib/nav.ts` `music` child with `minTier: "admin"`; `nav.test.ts` (admin list ends with music, manager/user none), `ConfigurationsView.test.tsx`, `AppShellView.test.tsx`, `NavGroup.test.tsx`; `MusicPage.tsx` gates on `canManageMusic` before mounting any data hook; `MusicView.test.tsx › forbidden: no-access card, no Upload button, no list`; `music-state.test.ts › canManageMusic`. Server still enforces (unchanged SIM-154 routes).
- [x] AC2 Upload accepts .mp3/.mp4/.m4a, requires licence, shows progress and refusal messages — evidence: `format.test.ts › contentTypeFor`; `music-state.test.ts › pickFile`, `uploadGate: each closed reason and open`, `uploadQuery` (round-trips through `validateUploadQuery`), `uploadErrorMessage` (every listed code, no raw code, unknown/`constructor` → fallback), `uploadOutcome`; `music-api.test.ts` (POST URL/query/content-type/body/signal, 201; 422 `audio_too_long`, 409 `library_full`, 413 HTML → `audio_too_large`, 500 non-JSON → `internal`, abort → `cancelled`, `ApiAccessError` code kept); `UploadDialog.test.tsx` (submit disabled + aria-describedby hint until licence ticked, indeterminate `role="progressbar"`, status, Cancel upload, error in `role="alert"`, cancelled note). Progress is indeterminate per plan A1 (for Ming).
- [x] AC3 Used-size bar shows MB of 1 GB and updates after upload (hide: SIM-163) — evidence: `format.test.ts › formatUsage / usedPercent`; `MusicView.test.tsx › storage bar` (aria values, visible text, near-full, full disables Upload); `useMusicUpload.ts` `submit` reloads the library after `saved`, `cancelled` and `library_full`.
- [x] AC4 (slice-1 part) Hidden tracks appear only under the Hidden filter — evidence: `music-state.test.ts › visibleTracks and tabCounts`; `MusicView.test.tsx › Hidden tab lists only hidden tracks with a Hidden badge; Shown tab none of them`. Rename/hide/show: SIM-163.
- [x] AC5 Keyboard, SR labels, 390 px, copy in `src/ui/copy/music.ts` — evidence: `UploadDialog.test.tsx › file input accepts the audio types; fields have labels`; `MusicView.test.tsx › tab bar and live region`; `TrackCard.tsx` sr-only duration/size labels, text "Hidden" badge (not colour only); new views registered in `page-container.test.ts` and `screen-tokens.test.ts` (kit tokens, kit Button only), both green; grep finds no English literals in `src/ui/music/*.tsx` outside `musicCopy`. Manual 390 px / keyboard walk-through not done by reviewer (see Ming verification).
- [x] Uploaded by shows a name — evidence: `library.test.ts › listTracks` (join on `org_id` and `sub`, `t.org_id = $1`, name and null mapped, no `driveFileId`/`etag` in output); `library.db.test.ts › listTracks uploadedByName` (same-org name with Vietnamese diacritics; track in org B uploaded by the same sub gets null, so org A's member row is not used); `music-state.test.ts › uploaderLabel`.

Ming verification after merge (carry into the PR):
- A 10 MB upload through the production reverse proxy reaches the app; if the proxy cuts it, the page shows the "too large" message.
- Upload on a real phone at 390 px over mobile data: "Uploading…" state, Cancel upload, and the result.
- Plan assumptions to confirm: A1 (indeterminate progress, no XHR), A2 (one possible re-send on 401/403), A3 (`uploadedByName` added to the list response, visible to any member who reads the list), A4 (cancel during upload).

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: `src/ui/music/**` imports `@/lib/**` and ui only; page imports `@/ui`; `check:layers` clean.
- R2: no schema change, no migration.
- R6: the `members` join keys on both `org_id` and `sub`, query via `orgQuery` with `t.org_id = $1`; `members.tier` not read (D127). Proven by the DB test.
- R7: no route handler changes; the client treats 401/403 only via `ApiAccessError`.
- R3: no new env, no tokens in URLs or logs.
- R4: out-of-plan files (`AppShellView.test.tsx`, `NavGroup.test.tsx`, one href line each) are justified in impl-log; the deviation "no focus ref" is justified (`EntityFormDialog` restores focus on close).
- R5: checks green; new logic has tests.

### Blockers from review agents
None.

### Nits (do not block)
- `UploadDialog.tsx` title/artist `maxLength` counts UTF-16 units while the server counts code points: a default title of 100 code points with astral characters (e.g. emoji, from `titleFromFileName`) exceeds `maxLength` and the user cannot type in it until shortened. Rare; server stays the authority.
- `uploadGate` reports reason `title` when `validateUploadQuery` fails on the artist (unreachable today because of `maxLength`).
- `music-api.ts` `load` shape check does not look inside `tracks[]` (e.g. `uploadedByName`); fine while server and client ship together.
- Copy placement differs slightly from the plan: the licence sentence is the checkbox label and `licenceHelp` holds the size/length limits. Reads well; no action needed.

### Follow-ups (out of scope)
- Real upload percentage via XHR with the bearer outside `apiFetch` (A1, Ming decides).
- Rename, hide, show and the "leave playlists" caption: SIM-163.
