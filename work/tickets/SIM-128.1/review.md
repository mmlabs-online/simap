# Review — SIM-128.1

## Attempt 1 — 2026-12-04
Verdict: PASS

Scope reviewed: slice 1 only (selection, bar, Take back, Delete, Export selected, result panel). Bulk Assign is
SIM-128.2 (Ming 2026-12-04, ticket.md updated). The board/ticket-state sync for SIM-127, SIM-128, SIM-130, SIM-131, the
D130 split note and the new SIM-128.2 ticket are orchestrator bookkeeping, not implementer scope. `pnpm test:db` not
run: UI only, no DB or route change.

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format."
- `pnpm typecheck` — exit 0; `pnpm check:layers` — exit 0, "check-layers: 1407 files, no violations"
- `pnpm test` — exit 0, "Test Files 547 passed | 1 skipped (548); Tests 5439 passed | 7 skipped (5446)" (matches impl-log)
- `pnpm build` — exit 0
- `pnpm test:db` — not run (CI-only; no DB, migration or route change in this diff)

### Acceptance criteria
- [x] Only an Admin sees the selection checkboxes and the bulk action bar; Managers and Users see the list unchanged —
  evidence: `DevicesView.test.tsx` › "no selection prop: no checkbox and no bulk region" (pass); `DevicesPage.tsx`
  passes `selection`, `bulkBar`, `bulkResult` only when `bulkAllowed = canBulk(session.tier)` (`canBulk` = `tier ===
  "admin"`, `src/lib/devices/rules.ts:15`, the same rule the SIM-128 routes use); `DeviceTable.tsx` renders no checkbox
  column, select-all row or card checkbox without `selection`; existing DevicesView/DeviceTable tests unchanged and green.
- [x] "Select all" selects every device of the current filter; changing the filter clears the selection; the bar shows
  the selected count and is hidden when nothing is selected — evidence: `bulk-selection.test.ts` (toggleAll, partial →
  all, filterChanged, prune same-object, headerState, selectedIds list order); `BulkActionBar.test.tsx` › "count text and
  four buttons; renders nothing at 0"; `DevicesView.test.tsx` › "selection: header select-all and one checkbox per row
  (table and cards)…". Code read: all four former `setFilter` call sites in `DevicesPage.tsx` (onFilter, OverdueBanner
  onShowAll, form saved, import done) now go through `changeFilter`, which dispatches `filterChanged`. The list is capped
  at `DEVICE_LIMITS.list = 1000 = BULK_MAX_IDS` with no pagination; truncated hint shown when `truncated`.
- [x] Take back and Delete ask for confirmation with the count (Assign part is SIM-128.2) — evidence:
  `BulkConfirmDialog.test.tsx` › "take back / delete body and submit label carry the count; delete says it can't be
  undone"; `BulkConfirmDialog` uses `EntityFormDialog` with `dismissible={!submitting}`.
- [x] After an action the page shows how many devices were done and lists each skipped device (name, inventory number,
  reason), then reloads the list and clears the selection — evidence: `bulk-result.test.ts` (headline "Took back 2 of 2
  devices.", mixed rows in report order with the Vietnamese name "Máy in tầng 2", done = 0 → error tone, unknown device →
  "Unknown device" and "—", every skip code has a reason, unknown code → generic, 422 refusals refresh false,
  unavailable/internal refresh true); `BulkResultPanel.test.tsx`. Code read: `useBulkActions.ts` `confirm()` on a
  report closes the dialog, sets the result, dispatches `clear()`, awaits `refreshAll()`, then focuses the result
  heading.
- [x] Export selected downloads the CSV of the selected devices — evidence: `devices-api.test.ts` › "devices-api bulk"
  (POST `/api/devices/bulk/export` with `{ids}`, blob, filename from Content-Disposition with default, `X-Export-Skipped`
  parsing); `bulk-result.test.ts` › "exportNotice"; `useBulkActions.ts` `exportSelected()` calls `saveBlob`. The header
  name matches the route (`src/app/api/devices/bulk/export/route.ts:30`).

Ming verification after merge (from plan.md, carry into the PR):
- On a dev org (`pnpm dev` + dev token + `pnpm seed:dev`), as Admin select a mix of valid and invalid devices (owned,
  placed, pending transfer, org inventory) and run Take back, Delete and Export selected; check the result panel, the
  refreshed list and the CSV. As Manager: no checkboxes, no bar. At 390 px: card checkboxes work and the bar does not
  cover rows or collide with the HelpFab.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: all new code is under `src/ui/**` and imports only `@/lib/**` and ui (`../dashboard/save-blob`,
  `../dashboard/export-api` are ui → ui); `check:layers` clean.
- R3: no env, no secrets. R4: every changed `src/**` file is in the plan's file list; no out-of-plan files.
  R5: new pure logic (selection, settle, API client) is unit-tested. R2/R6/R7: no schema, server or route change.
- D36: all copy in `src/ui/copy/devices.ts`; the three new `.tsx` files are under the `screen-tokens` guard.

### Blockers from review agents
None.

### Nits (do not block)
- `useBulkActions.ts` `confirm()` / `exportSelected()` release `acting.current` and `submitting`/`exporting` without
  `try/finally`. `call()` never throws and `refreshAll()` resolves nulls on failure, so this is safe today; a
  `finally` would keep the shared `acting` guard from sticking if either ever throws (plan step 8.6 says "Always").
- The confirm and export flows in `useBulkActions.ts` have no unit test (no hook test infra; disclosed in impl-log).
  The decision logic they call (`settleBulk`, `selectedIds`, `exportNotice`) is tested.
- The `lg:hidden` "Select all" checkbox has no count in its accessible name, unlike the table header
  (`selectAll(n)`); consider `aria-label={copy.selectAll(devices.length)}` for parity.

### Follow-ups (out of scope)
- SIM-128.2: bulk Assign (already on the board).
