## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0
- `pnpm check:layers` — exit 0, "check-layers: 2038 files, no violations"
- `pnpm test` — exit 0, "Test Files 795 passed | 1 skipped (796); Tests 8148 passed | 7 skipped (8155)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; the diff touches no server code, `src/server/**` and `src/app/api/**` unchanged)

### Acceptance criteria
- [x] 1a A checked-in member uploads an MP3 and sees it join the queue — evidence: `lounge-api.test.ts › upload POSTs the file as audio/mpeg with the query to the encoded room path`, `› 201 with a valid track and state gives the value; a null state is accepted; a bad body is internal`, `lounge-upload.test.ts › effects: saved reloads the library, refreshes and names the track` (Vietnamese title kept) all green; glue `useLoungePanel.ts:48-58` (reload, refresh, collapse, reset, announce `uploaded(title)`) and heading focus effect `useLoungePanel.ts:101-106`. Manual browser pass not possible here (see Follow-ups).
- [x] 1b Refusal codes show readable messages — evidence: `lounge-upload.test.ts › message: every member-upload code reads as lounge copy, never the raw code` (19 codes incl. an unknown one), `› message: not_allowed, audio_invalid and library_full use the lounge wording`, `› effects: not_checked_in* … queue_full/queue_limit/not_a_lounge refresh the state`, `LoungeUploadForm.test.tsx › an error renders in the form's own role=alert and keeps the fields` — green.
- [x] 2a Licence checkbox must be ticked before upload — evidence: `lounge-upload.test.ts › gate: closed with licence until ticked, open after`, `LoungeUploadForm.test.tsx › submit is aria-disabled and described by the licence hint until ticked`; submit also re-checks the gate in `useLoungeUpload.ts:39` and the form `onSubmit` in `LoungeUploadForm.tsx:47` — green.
- [x] 2b Own quota used is shown — evidence: `lounge-upload.test.ts › quotaText: …`, `› gate: a file that does not fit the member quota is closed with full; a null quota skips the pre-check`, `LoungeUploadForm.test.tsx › shows the quota line when known, none when null` — green; source is `library.memberQuota` (`LoungePanel.tsx:444`, `useLoungePanel.ts:62`), not the org-wide usage.
- [x] 3a Members not checked in here see no upload control — evidence: `LoungePanel.test.tsx › not checked in: no Upload MP3 toggle and no upload form markup`, `› checked in here: Upload MP3 toggle with aria-expanded/aria-controls`; toggle lives only in the `v.canAdd` branch (`LoungePanel.tsx:180-191`) — green.
- [x] 3b Keyboard-operable, labelled, 390 px — evidence: `LoungeUploadForm.test.tsx › every field has a visible label; file input accepts .mp3,audio/mpeg only`, `› uploading: fields disabled, progressbar and status named with the file, Cancel upload present, the close note shown` — green. Static read: single column `flex flex-col gap-3`, file name `break-all`, native controls, `Button` (44 px `min-h-control`), submit stays focusable with `aria-disabled` + `aria-describedby`. The manual 390 px / Tab pass was not run by the implementer or by me (no browser); carried to the PR.
- [x] 3c Only one disclosure open — evidence: `LoungePanel.test.tsx › Upload, Add track and My uploads: only the open one renders its body` green; read `useLoungePanel.ts:108-132`: `toggleAdd`, `toggleMine`, `toggleUpload` each close the other two and are no-ops while uploading.

Ming verification after merge: none in the plan.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: all files in `src/ui/**`, imports `@/lib/**`, `../`, `./` only (check:layers green). R3/R6/R7/R2: not touched. R4: every changed file is in the plan's file list; `music-api.test.ts` unchanged and green (guards the `sendAudio` refactor, `music-api.ts:21-54`). R5: new logic has tests. D36: copy in `src/ui/copy/music.ts`. No High path changed.

### Blockers from review agents
None (no review trigger applied).

### Nits (do not block)
- 💭 Plan step 7 asked for a second `<section>` for the upload disclosure; it is inside the Add track `<section>` (`LoungePanel.tsx:180-191`). Behaviour and a11y tests are the same.
- 💭 Collapsing the Upload disclosure with its toggle does not call `upload.reset()`, so an old error / "cancelled" note and the picked file reappear on reopen (plan step 4 describes `reset()` as the collapse action, step 5 calls it only on saved). Arguably helpful (keeps input), but differs from the plan wording.
- 💭 If the check-in ends while an upload runs, `v.canAdd` turns false and the form is hidden while the request keeps running (the hook lives in `useLoungePanel`); its outcome is then only visible via refresh/announce. Rare; the server stays the authority.
- 💭 While uploading, the three toggles silently do nothing (per plan); they are not `aria-disabled`, so a screen-reader user gets no cue why.

### Follow-ups (out of scope)
- Manual pass from the plan (AC 1a/3b): `pnpm dev`, User checked in to a lounge, upload an MP3 at 390 px width, Tab order toggle → file → title → artist → licence → Upload, long Vietnamese file name/title wrap, no horizontal scroll, focus lands on the Queue heading with the "Uploaded TITLE…" announcement. Put this in the PR test plan.
- Idempotency key for member uploads (a network retry can create a duplicate track; server change).
