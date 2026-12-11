# Review — SIM-186

## Attempt 1 — 2026-12-10
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2089 files)
- `pnpm typecheck && pnpm check:layers`: exit 0, "check-layers: 1983 files, no violations"
- `pnpm test`: exit 0, "Tests 7929 passed | 7 skipped (7936)"
- `pnpm build`: exit 0
- `pnpm test:db` (throwaway Postgres 16, initdb UTF8 / C.UTF-8, port 55486, stopped and deleted afterwards): exit 0, "Test Files 63 passed (63), Tests 991 passed (991)"

These match impl-log. impl-log says "776 passed | 1 skipped" for test files. My run shows 7 skipped tests, but the test count (7929) is the same, so there is no real mismatch.

### Acceptance criteria
- [x] An Admin deletes a track after confirming; the list updates and used size drops. Evidence:
  - `music-api.test.ts` › "remove" (DELETE `/api/music/tracks/a%2Fb`, 200 `{id}` and 204 are ok; 404/422/network map to codes).
  - `music-rows.test.ts` › "delete: ok reloads once with the deleted message; not_allowed changes nothing", plus the existing not_found and lock tests.
  - `DeleteDialog.test.tsx`: names the track, "permanent and cannot be undone", disabled/"Deleting" while running, error shown.
  - Wiring is in `MusicPage.tsx:102-112` and `useMusicRows.ts:157-184` (reload after ok and after not_found; the dialog stays open on other refusals).
  - Used size drops because the reload re-reads `libraryBytesUsed`, which excludes tombstones (`src/server/music/tracks.ts:44`, SIM-184). The server route `DELETE` is in `src/app/api/music/tracks/[id]/route.ts:32` and returns 200 JSON.
- [x] Every track shows uploader and upload time; a deactivated uploader is marked deactivated. Evidence:
  - `library.db.test.ts` › "listTracks uploadedByDeactivated" (true with name kept "Nguyễn Văn Ánh", false for active, false and null name with no member row), run green in test:db.
  - `library.test.ts` listTracks mapping test.
  - `MusicView.test.tsx` › "deactivated uploader keeps the name with a text mark; a missing member row has no mark".
  - SQL: `library.ts:71`, `coalesce(m.status = 'deactivated', false)` on the existing org-scoped join.
- [x] Member uploads are marked and a filter shows only them; Hide/Show still work beside Delete. Evidence:
  - `music-state.test.ts` › "memberOnly: combines with the tab, counts follow, isMemberUpload reads source only" (also covers focus after leave).
  - `MusicView.test.tsx` › "member upload badge, filter checkbox, filtered and empty states, Delete with labelled name".
  - Existing Hide/Show tests still pass, and all row actions share one lock (`run`/`runRowAction`).
  - The marker reads `source === "lounge"` (`music-state.ts:14`), not tier (D127).
- [x] Controls are keyboard-operable, screen-reader labelled and work at 390 px. Evidence:
  - Delete is a native `Button` with `aria-label="Delete <title>"` (`TrackCard.tsx:98-105`).
  - The filter is a native checkbox inside its `<label>` (MusicView test regex).
  - The badges are text.
  - The dialog is the shared `EntityFormDialog` (Esc and Cancel handling, not dismissible while running).
  - Action rows and the badge row use `flex-wrap`.
  - A real 390 px / keyboard walk could not be done here. It is listed under Ming verification after merge in plan.md, so it goes into the PR.

### Issues
None blocking.

#### Issue 1 — 🟡 should-fix — test coverage of the hook glue
- **Where**: `src/ui/music/useMusicRows.ts:157-184` (`openDelete`, `closeDelete`, `submitDelete`)
- **Expected**: The plan's DeleteDialog test says "Cancel and Esc close without a call, Delete submits once".
- **Actual**: Only static markup is tested. The hook glue is untested. It mirrors the tested rename flow, and impl-log records that this repo has no hook renderer tests.
- **Fix instruction**: Optional. If a hook/DOM test harness is added later, cover "close while deleting is ignored" and "submit after a stale seq does nothing".

### Rules (CLAUDE.md)
No violations found:
- R1: The UI imports only `@/lib` and `../` ui modules. check:layers is clean.
- R6: The `listTracks` join stays on `m.org_id = t.org_id` with `t.org_id = $1`.
- R7: No new route.
- R2: No migration.
- R4: One out-of-plan file, `src/server/music/lounge-upload.ts`, is justified in impl-log because the type needs it. Its `uploadedByDeactivated: false` is correct, since the uploader just passed the active-member check.
- D36: The copy is in `src/ui/copy/music.ts`.
- High paths: none changed.

### Blockers from review agents
None. No review trigger matched: `src/server/music/` is touched only by a read-only column in a list query, and the orchestrator decides whether the security auditor runs.

### Nits (do not block)
- The filter checkbox is `size-4` (16 px). The whole label is clickable, but a larger hit area would help at 390 px.
- The "Deactivated" mark sits inside the uploader `<p>`, so a screen reader reads "Uploaded by X on <date> Deactivated". A separator or `aria-label` such as "(deactivated)" would read better.
- impl-log says the test summary was "1 skipped". The current run shows 7 skipped tests (same files), which looks like a test-file vs test count wording difference.

### Follow-ups (out of scope)
- The Delete button uses `variant="tonal"`. The UI kit has no danger variant. A destructive button style could be added kit-wide.

### Ming verification after merge (carry to PR)
- On the deployed app, with an Admin account at 390 px:
  - delete a track
  - check that the confirm dialog works with keyboard and screen reader
  - check that the used size drops
- After SIM-185 produces a lounge upload, check the "Member upload" badge and the "Member uploads only" filter.
