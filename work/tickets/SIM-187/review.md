# Review — SIM-187

## Attempt 1 — 2026-12-10
Verdict: REWORK

Scope reviewed: plan.md slice 1 only. Ming accepted the split (M-189), so AC1, AC2 and the upload part of AC5 belong to SIM-187.1.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2135 files)
- `pnpm typecheck`: exit 0 (route types generated, tsc clean)
- `pnpm check:layers`: exit 0, "check-layers: 2029 files, no violations"
- `pnpm test`: exit 0, Test Files 792 passed | 1 skipped; Tests 8102 passed | 7 skipped
- `pnpm build`: exit 0, route table printed
- `pnpm test:db`: run on a throwaway Postgres 16 (initdb C.UTF-8, port 55487, stopped and deleted afterwards). Exit 0, Test Files 65 passed; Tests 1028 passed

These match impl-log.md.

### Acceptance criteria
- [x] 3a Queue items and now playing show who added them, plus the uploader and upload time. A deactivated uploader is named and marked; an unknown uploader is shown as "a former member". Evidence: `lounge.unit.test.ts › queue items carry the uploader name, deactivated mark and upload time`, `› an uploader with no member row reads name null` and `› the appended upload item carries the member as uploader and the track's uploadedAt`. Also `LoungePanel.test.tsx › now playing and every queue item show Added by and Uploaded by NAME on DATE` and `› shows the deactivated mark and the former member text`, and `lounge-upload.db.test.ts` (queued item `uploadedBy`/`uploadedAt`, CI run green). All pass.
- [x] 3b Add-track library rows show the uploader and upload date. Evidence: `TrackPicker.test.tsx › meta renders a caption line and describes the button` and `LoungePanel.test.tsx › Add track rows show the uploader and upload date`. Both pass.
- [x] 4a A member deletes their own upload after confirming. Evidence: `lounge-actions.test.ts › deleteOwn: success announces, reloads the library and refreshes the state` and `› deleteOwn while busy does nothing`. `LoungePanel.test.tsx` checks the confirm markup. The `onDelete` → `actions.deleteOwn` wiring is at `src/ui/music/LoungePanel.tsx:403-412`. The plan's manual `pnpm dev` check was not run (no Identity here). See Issue 2 on the test name.
- [x] 4b No delete on others' tracks. Evidence: `LoungePanel.test.tsx › My uploads lists only mine; no Delete markup for others' tracks`, `lounge-view.test.ts › ownTracks keeps only mine === true`, `library.test.ts › listTracks sets mine from t.uploaded_by = $3 with the caller's sub`, and `library.db.test.ts › listTracks mine and memberQuota`. The server remains the authority (DELETE route `src/app/api/music/tracks/[id]/route.ts:31-48`, 422 `not_allowed`).
- [x] 4c Refusals read naturally. Evidence: `lounge-actions.test.ts › deleteOwn: not_allowed shows the own-upload copy; not_found reloads and shows the gone copy`.
- [ ] 5 The new controls are keyboard-operable, labelled and work at 390 px. Partial. The toggle `aria-expanded`/`aria-controls` and the labelled confirm group have evidence. Escape-cancels-with-preventDefault has none, and Keep-returns-focus has none. FAILED, see Issue 1.
- [x] Q `memberQuota` is the caller's own live lounge bytes. Evidence: `library.test.ts › listTracks returns memberQuota from memberBytesUsed with the caller's sub`, `library.db.test.ts › listTracks mine and memberQuota` (hidden counted; deleted, Admin-route, other member and other org excluded) and `music-routes.test.ts › GET list passes {includeHidden, sub}`. All pass.

Scope: every changed file is in the plan's file list. `work/ming-todo.md` (M-189) and the ticket notes are workflow files. No High path was touched, and there are no out-of-plan files.

### Issues
#### Issue 1: 🔴 blocker, tests (R5, AC5)
- **Where**: `src/ui/music/LoungePanel.tsx:310-318` (inline `onKeyDown` Escape handler of the confirm group) and `src/ui/music/LoungePanel.test.tsx:264-269`.
- **Expected**: The plan's AC5 row cites `LoungePanel.test.tsx › confirm is a labelled group, Keep returns focus to the row's Delete button, Escape cancels with preventDefault` as evidence. The Escape handler is new logic and the main risk both consults raised: a missed `preventDefault` closes the whole modal panel `<dialog>`. R5 requires a test for it.
- **Actual**: The test asserts only that the group's `aria-labelledby` resolves and that `data-own-keep` is present. Nothing checks that Escape calls `preventDefault`, `stopPropagation` and cancel, and a regression in the handler would pass. The repo already tests key handling without a DOM through a pure helper (`src/ui/checkin/ActionMenu.test.tsx:31`, `keyAction`).
- **Fix instruction**:
  1. Extract the handler into a small exported pure function, e.g. `cancelOnEscape(e: { key: string; preventDefault(): void; stopPropagation(): void }, onCancel: () => void)`, in `LoungePanel.tsx` or a sibling `src/ui/music/*.ts`, and use it in the group's `onKeyDown`.
  2. Unit-test it with a fake event. Escape must call `preventDefault`, `stopPropagation` and `onCancel` once. Any other key (e.g. `Enter`, `Tab`) must call none of them.
  3. Rename the markup test to what it asserts, e.g. `confirm is a labelled group with a Keep button`.
  4. In impl-log, record that "Keep returns focus to the row's Delete button" (the `useEffect` in `OwnRow`) is covered only by the manual `pnpm dev` check. No DOM environment exists, and adding one is out of scope.

#### Issue 2: 🟡 should-fix, tests (misleading evidence)
- **Where**: `src/ui/music/LoungePanel.test.tsx:257-263`, `› Delete my upload opens an inline confirm; Delete calls onDeleteOwn with the track id`.
- **Expected**: The test name matches what it verifies.
- **Actual**: It checks only the confirm markup (body text, queue note, Keep button, no `data-own-track-id`). Nothing checks that Delete calls the handler with the track id.
- **Fix instruction**: Rename it to `Delete my upload opens an inline confirm in place of the row's Delete button`. Alternatively, add a real check of the wiring if one is possible without a DOM. Do not add a DOM test environment in this ticket.

### Rules (CLAUDE.md)
No violations found.
- R1: the UI imports only `@/lib/**` and siblings, and check:layers is clean.
- R6: `listTracks` keeps `t.org_id = $1` via `orgQuery`. `mine` and `memberQuota` use `ctx.sub` from the verified token. The `factsOf` and `addToLounge` joins use `m.org_id = t.org_id`.
- R7: there are no auth changes, and DELETE refusals stay 422/404.
- R2: no schema change.
- R3: no config.

### Blockers from review agents
To be filled by the orchestrator. `src/server/**` changed, so the `security-ai-generated-code-auditor` trigger applies.

### Nits (do not block)
- `useLoungePanel.ts:68-76`: if the library reload after a successful own delete fails, the removed id stays in `library.tracks`, so `ownFocus` is never cleared and focus is not moved. This is harmless but leaves state behind. Clearing `ownFocus` when `library.status === "error"` would fix it.
- Confirming Delete runs `setConfirmId(null)`, which first focuses the row's (busy) Delete button. The reload then swaps the list for "Loading the library", so focus briefly drops to `<body>` until `ownFocus` restores it. Acceptable, but worth a look in the manual check.

### Follow-ups (out of scope)
- A member's own hidden track cannot be deleted from the panel because it is not in a non-Admin's list, but it still counts in `memberQuota`. This was already recorded as a plan assumption; it needs Ming's decision.
- A DOM test environment (e.g. happy-dom) would allow real interaction tests for focus and keyboard behaviour across the UI.

## Attempt 2 — 2026-12-10
Verdict: PASS

Scope reviewed: plan.md slice 1 only (split accepted by Ming, M-189). AC1, AC2 and the upload part of AC5 belong to SIM-187.1. Rework commit `6a82302d` changes only `src/ui/music/LoungePanel.tsx`, `src/ui/music/LoungePanel.test.tsx` and `impl-log.md`.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format." (2135 files)
- `pnpm typecheck`: exit 0 (route types generated, tsc clean)
- `pnpm check:layers`: exit 0, "check-layers: 2029 files, no violations"
- `pnpm test`: exit 0, Test Files 792 passed | 1 skipped; Tests 8105 passed | 7 skipped (attempt 1 had 8102; the +3 are the new `cancelOnEscape` tests)
- `pnpm build`: exit 0, route table printed. The rework implementer did not run this; the reviewer did.
- `pnpm test:db`: not re-run. The rework touched no server, SQL or DB test file; attempt 1 ran it green (65 files, 1028 tests) on the same server code.

impl-log attempt 2 says the full suite and build were not re-run. That matches; it is not a claim mismatch. The reviewer runs above cover it.

### Attempt-1 issues
- Issue 1 (🔴, AC5 Escape): fixed. `cancelOnEscape(e, onCancel)` is exported at `src/ui/music/LoungePanel.tsx:277-286` and used by the confirm group's `onKeyDown` at `:323`. `LoungePanel.test.tsx › cancelOnEscape › Escape prevents default, stops propagation and cancels once` and `› Enter does nothing` / `› Tab does nothing` pass. The markup test is renamed to `confirm is a labelled group with a Keep button`. impl-log records that Keep-returns-focus (`OwnRow` `useEffect`, `LoungePanel.tsx:300-307`) is covered only by the manual `pnpm dev` check.
- Issue 2 (🟡, test name): fixed. Renamed to `Delete my upload opens an inline confirm in place of the row's Delete button`.

### Acceptance criteria
- [x] 3a Queue items and now playing show adder, uploader and upload time, with the deactivated and former-member cases. Evidence unchanged from attempt 1; all pass in this run.
- [x] 3b Add-track library rows show uploader and upload date. Evidence unchanged from attempt 1; pass.
- [x] 4a A member deletes their own upload after confirming. Evidence: `lounge-actions.test.ts › deleteOwn: success …` and `› deleteOwn while busy does nothing`; wiring at `LoungePanel.tsx` `OwnRow` `onDelete`. Pass.
- [x] 4b No delete on others' tracks. Evidence unchanged from attempt 1 (`LoungePanel.test.tsx`, `lounge-view.test.ts`, `library.test.ts`, `library.db.test.ts`); server DELETE route stays the authority. Pass.
- [x] 4c Refusals read naturally. Evidence: `lounge-actions.test.ts › deleteOwn: not_allowed … not_found …`. Pass.
- [x] 5 (slice 1 controls) Keyboard-operable, labelled, 390 px. Evidence: toggle `aria-expanded`/`aria-controls` and labelled confirm group tests, plus the new `cancelOnEscape` tests. Keep-returns-focus is manual-only (recorded in impl-log). Pass.
- [x] Q `memberQuota` is the caller's own live lounge bytes. Evidence unchanged from attempt 1 (`library.test.ts`, `library.db.test.ts`, `music-routes.test.ts`). Pass.

Ming verification after merge (not verified here, carry into the PR):
- Manual `pnpm dev` check of the delete flow: confirm opens with focus on Keep, Escape cancels without closing the lounge dialog, Keep returns focus to the row's Delete button, Delete removes the track and focus moves sensibly; check at 390 px.

Scope: every changed file is in the plan's file list; the rework added no new files. No High path touched. No out-of-plan files.

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1: `cancelOnEscape` is in `src/ui/**` and imports nothing new; check:layers clean. R5: the new helper has tests. R2/R3/R6/R7: unchanged since attempt 1 (no server change in the rework).

### Blockers from review agents
None. security-review.md: attempt 1 had no blockers; attempt 2 not re-run because the rework touched no trigger path.

### Nits (do not block)
- Carried from attempt 1: `useLoungePanel.ts:68-76` leaves `ownFocus` set if the library reload after a delete fails; clearing it on `library.status === "error"` would tidy this.
- Carried from attempt 1: after confirming Delete, focus can drop to `<body>` while the list shows "Loading the library", until `ownFocus` restores it. Worth watching in the manual check.

### Follow-ups (out of scope)
- A member's own hidden track cannot be deleted from the panel but still counts in `memberQuota` (plan assumption; needs Ming's decision).
- A DOM test environment (e.g. happy-dom) would allow real focus and keyboard interaction tests across the UI.
- From security review: consider removing the raw `uploadedBy` sub from `MusicLibraryTrackDto` for non-Admin callers.
