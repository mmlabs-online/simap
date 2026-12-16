# Review — SIM-094.2

## Attempt 1 — 2026-12-16
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "Finished in 332ms on 2448 files".
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 2332 files, no violations".
- `pnpm test` — exit 0, "Test Files 917 passed | 1 skipped (918); Tests 9556 passed | 7 skipped (9563)" (matches impl-log).
- `pnpm build` — exit 0.

### Acceptance criteria
- [x] 1. Only Admins see the entry and the dialog (D205: dialog on /rooms) — evidence: `src/ui/rooms/RoomsPage.tsx:72` passes `onImport` only when `session && canImportRooms(session.tier)` (`src/lib/rooms/import.ts:17`: `tier === "admin"`); `src/ui/rooms/RoomsView.tsx:56` renders the button only when `onImport` is set; the dialog opens only from that handler (`RoomsPage.tsx:81`, `open={importing}`). Tests: `RoomsView.test.tsx` › "Import rooms button only when onImport is set"; `room-import-state.test.ts` › "canImportRooms gate › admin only".
- [x] 2. Dry-run preview with every row error, sorted, 200 cap plus Show all; Confirm disabled while errors remain — evidence: `room-import-state.ts:28-29` (`canConfirm`), `:57-61` (`sortIssues` row then template column order, null column first), `ImportRoomsDialog.tsx:24,36,73-77` (`RENDER_CAP = 200`, Show all), `:227` (submit disabled unless `canConfirm`), `:273` (blocked reason via `aria-describedby`). Template download `ImportRoomsDialog.tsx:359-367` with `saveBlob`. Tests: `ImportRoomsDialog.test.tsx` › "every issue row ... submit disabled and described", "clean preview ...", "renders the first 200 issues and Show all reveals the rest"; `room-import-state.test.ts` › canConfirm, sortIssues, dryRunStep; `room-import-api.test.ts` › template cases.
- [x] 3. Confirm creates rooms and shows rooms and seats created; page notice and reload — evidence: `ImportRoomsDialog.tsx:117-131` (done step `dl` with rooms/seats), `:356` (`onDone` on done), `RoomsPage.tsx:85-87` (`setNotice(summaryNotice(report))`, `reload()`), `RoomsView.tsx:70` (`role="status"` notice). Tests: confirmStep success, summaryNotice singular/plural, "done shows rooms and seats created; submit is Close; no Cancel", "notice renders in role=status".
- [x] 4. Confirm sent once, never auto-retried (R7); `import_invalid`/`room_code_taken` re-run the dry run; whole-file refusals go back to pick — evidence: `room-import-state.ts:90-108`; `WHOLE_FILE` at `:38-46` matches `RoomImportRefusalCode` (`src/lib/rooms/import.ts:60-66`) plus `import_too_large`; server codes `import_invalid`/`room_code_taken`/`import_busy` (`src/server/rooms/import.ts:205-208`) are all handled. Tests: confirmStep cases assert `confirm` called once and `dryRun` once / not at all.
- [x] Double-submit and stale-result guards — evidence (code read): `ImportRoomsDialog.tsx:346` (`busy` ref + phase + `canConfirm` guard), `:337,342,348,353` (`runId` checks), `:323-329` (reset on `open`), `:386` (Choose another invalidates in-flight runs); dialog not dismissible and Cancel disabled while checking/importing (`:274`, `EntityFormDialog.tsx:131`). Test: "importing: submit shows Importing and Choose another is disabled".
- [x] 5. Device UI text unchanged; rooms wording for `import_no_rows`/`import_busy` — evidence: `git diff origin/main...HEAD --name-only` has no `src/ui/copy/api.ts`, `src/ui/devices/**`, `src/lib/**`, `src/server/**`, `src/app/**`; override at `room-import-state.ts:70-71` + `copy/import.ts:260-263`. Tests: "roomImportErrorMessage overrides ...", "import_busy shows room wording"; device tests pass unchanged.
- [x] Copy in `src/ui/copy/import.ts` (D36) — all strings in the new UI come from `importCopy`; `satisfies Record<RoomImportColumn|RoomImportErrorCode, string>` (`copy/import.ts:235,242`); `no-literals` test green.
- [x] Accessibility — labelled file input with `aria-describedby` hint (`ImportRoomsDialog.tsx:186-203`), `<caption class="sr-only">` and `th scope="col"` (`:40-51`), heading focus on preview/done (`:332-334`), `aria-busy` + `role="status"` while checking (`:110`), errors in `role="alert"` (`EntityFormDialog.tsx:120`), error rows carry an icon plus text (`:65-66`).
- [x] R1 — UI imports only `@/lib/**` and `../` ui modules; `pnpm check:layers` clean.
- [x] 6. Checks green — see above.

Ming verification after merge (not reviewer's): browser flow from the ticket test plan (template → upload with one bad row → error table, Import disabled → fix → Import → "N rooms and M seats" and list reloads; Manager sees no button).

### Issues
None.

### Rules (CLAUDE.md)
No violations found. R1 (check:layers clean), R3 (no config/secrets), R4 (only plan files changed), R5 (checks green, new logic tested), R6/R7 (server untouched; client never retries a confirm), D36, D52 (Button, EntityFormDialog, Icon).

### Blockers from review agents
None.

### Nits (do not block)
- `ImportRoomsDialog` container logic (busy ref, runId stale guard, `onDone`) has no direct test; the pure view and state helpers are covered, as in the DEV-13 device dialog. A container test with a fake api would pin the double-submit guard.
- `template()` (`ImportRoomsDialog.tsx:359`) has no `runId`/open guard; a template error arriving after the dialog moved on is only shown in the pick phase, so harmless.
- The preview `h3` carries `role="status"` (`ImportRoomsDialog.tsx:140-145`), which replaces its heading role for assistive tech; same as the device dialog, so change both together if at all.
- Issue table rows use `key={i}`; fine for a static list.

### Follow-ups (out of scope)
- Valid-rows preview table (needs client CSV parsing or an API change; plan question 2 / D205).
- Neutral wording for `import_no_rows`/`import_busy` in `src/ui/copy/api.ts` would let rooms drop the local override.
