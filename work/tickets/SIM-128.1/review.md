## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1463 files)
- `pnpm typecheck` — exit 0 (route types generated, tsc clean)
- `pnpm check:layers` — exit 0, "check-layers: 1407 files, no violations"
- `pnpm test` — exit 0, "Test Files 548 passed | 1 skipped (549); Tests 5440 passed | 7 skipped (5447)" (matches impl-log)
- `pnpm build` — exit 0, "Compiled successfully"
- `pnpm test:db` — CI-only; this ticket changes no server/DB code.

### Acceptance criteria
- [x] Only an Admin sees the selection checkboxes and the bulk action bar; Managers and Users see the list unchanged — evidence: `DevicesPage.tsx:128` `enabled: session ? canBulk(session.tier) : false` (`canBulk` = tier `admin`, `src/lib/devices/rules.ts:15`); `useBulkDevices.tsx:72` returns no `selection`/bar/result/dialogs when disabled (all hooks run before that return); `DeviceTable.test.tsx` › "no selection prop: no checkbox in the markup"; `DevicesView.test.tsx` › "no selection: no bulk bar and no select-all". Users are redirected earlier (unchanged).
- [x] "Select all" selects every device of the current filter; changing the filter clears the selection; bar shows count, hidden at 0 — evidence: `device-selection.test.ts` › "toggleAll from none or some selects every listed id; from all clears", "visibleSelection is empty when the state's filter differs from the current filter", "visibleSelection prunes ids no longer in the list", "headerState none / some / all"; `BulkActionBar.test.tsx` › "shows the count and the four actions; all disabled while busy"; bar rendered only when `ids.length > 0` (`useBulkDevices.tsx` `bar` expression); `DevicesView.test.tsx` › "with selection and a bar…", "bulk bar absent when bulkBar is null".
- [x] Assign asks for member, optional note, optional expiry with the same validation as the single dialog; Take back and Delete confirm with the count — evidence: code read `BulkDialogs.tsx:65` uses the same `toAssignBody(form, memberId, today)` as `AssignDeviceDialog.tsx:145`, same `AssignDeviceFields mode="assign"`, `expiryMin("assign", null, today)`; `BulkDialogs.test.tsx` › "take-back body states the count and the skip hint", "delete body states the count, that it can't be undone and the skip hint"; titles/submits carry the count (`copy/devices.ts` `assignTitle`/`takeBackTitle`/`deleteTitle`). Existing `AssignDeviceDialog` tests still green (full suite pass).
- [x] After an action the page shows done count and each skipped device (name, inventory number, reason), reloads the list and clears the selection — evidence: `bulk-result.test.ts` › "joins skipped ids to the snapshot name and inventory number, in report order", "unknown id falls back…", "unknown skip code uses the generic reason", "each known code maps to its copy", "Vietnamese names keep their diacritics", "done 0 gives tone alert"; `BulkResult.test.tsx` › "renders the done line and one row per skipped device…", "caps rows at 200…"; code read `useBulkDevices.tsx:95-115`: report → `setSummary`, `await refreshAll()` (:104), `setState(EMPTY_SELECTION(filter))` (:105), focus result heading.
- [x] Export selected downloads the CSV of the selected devices — evidence: `bulk-api.test.ts` › "exportCsv returns blob, filename and skipped count (missing or junk gives 0)"; `useBulkDevices.tsx:126` `saveBlob(r.blob, r.filename)` with the selected ids.

For Ming to verify in a local run (no browser run was done; plan's "Local run" items): Manager sees no checkboxes/bar; select all on "All" then switch to "Unplaced" clears; bulk Assign with no member / past date shows the single-dialog errors; mixed Assign shows owned devices skipped "Has an owner."; Export selected downloads `simap-devices-*.csv` with exactly the selected rows; 390 px layout of the select-all row and the bar.

### Issues
#### Issue 1 — 🟡 should-fix — planned tests missing
- **Where**: `src/ui/devices/DevicesView.test.tsx` (bulk describe, ~line 404-425); `src/ui/devices/BulkDialogs.test.tsx`
- **Expected**: plan "Tests to write" lists `DevicesView.test.tsx` › "truncated: select-all label reads 'Select all 1000 shown'" and `BulkDialogs.test.tsx` › "assign dialog renders title 'Assign 3 devices'…".
- **Actual**: neither exists. impl-log explains the assign dialog (hooks) is not statically rendered; the truncated-label test is missing without a note.
- **Fix instruction** (next time this area is touched; does not block): add a `DevicesView` case with `selection.selectAllLabel = devicesCopy.bulk.selectAll(1000, true)` asserting "Select all 1000 shown", and a copy-level assertion for `assignTitle(3)` / `assignSubmit(1)` singular/plural.

### Rules (CLAUDE.md)
No violations found. R1: new files are `src/ui/**` importing only `@/lib/**` and ui modules; `check:layers` clean. R7: no auto-retry of bulk POSTs; single in-flight guard (`running` ref) plus `busy`; 401/403 codes treated as `written: false`. R3: no config. R4: all changed source files are in the plan's file list (`useBulkDevices.tsx` vs planned `.ts` is justified in impl-log, JSX); other changed files are orchestrator board bookkeeping (`work/backlog.md`, SIM-127/SIM-128 `ticket.md`) and this ticket's work files. No High path changed. D36: all strings in `devicesCopy.bulk`.

### Blockers from review agents
None (no review trigger path changed).

### Nits (do not block)
- `BulkActionBar.tsx` count `<p role="status">` and `BulkResult` `role="status"/"alert"` sit inside/near the existing `aria-live` notice wrapper; nested live regions may double-announce in some screen readers.
- `runReport` / `onExport` reset `running`/`busy` only on the normal path; fine because `refreshAll` and the API helpers never throw, but a `try/finally` would make it robust to a future throwing refresh.
- The bar can stay visible during a same-filter reload (`status === "loading"`) while the checkboxes are hidden; harmless since the ids are pruned to listed items.

### Follow-ups (out of scope)
- Destructive styling / initial focus on Cancel for single and bulk Delete (`EntityFormDialog` change), as noted in plan and impl-log.
- "Select skipped" after a result (UX consult); NTF-01 hint in the bulk assign dialog.
