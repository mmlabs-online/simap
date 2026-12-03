# Review — SIM-107

## Attempt 1 — 2026-12-03
Verdict: PASS

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1387 files).
- `pnpm typecheck` — exit 0.
- `pnpm check:layers` — exit 0, "check-layers: 1331 files, no violations".
- `pnpm test` — exit 0, Test Files 517 passed | 1 skipped (518); Tests 5102 passed | 7 skipped (5109). Matches impl-log.
- `pnpm build` — exit 0.
- `pnpm test:db` — not run; no server, SQL or migration change in the diff.

### Acceptance criteria
- [x] Admins see every set with its mode, desk and chair; non-Admins not at all — evidence: `SeatSetsSection.test.tsx › ready: heading, labelled section, one li per set with mode, items and a dash`, `› Default and Hidden pills; a hidden set's button reads Show`; `MapItemsView.test.tsx › seatSets slot renders after the header when access is ok, also while loading or errored`, `› forbidden: the seatSets slot is not rendered`; `MapItemsView.tsx:171` renders `{allowed && seatSets}`, and the forbidden branch of `MapItemsPage` never mounts `MapItemsLoaded`, so non-Admins never call `/api/seat-sets`.
- [x] Desk and chair selects offer only eligible items; the unused field is hidden — evidence: `seat-sets-state.test.ts › seatSetOptions offers only eligible items, even regrouped; hidden ones are labelled`, `› keeps the current key when not eligible or unknown`, `› submitPlan create requires and nulls keys by mode`, `› submitPlan patch sends only changed fields`; `SeatSetDialog.test.tsx › desk_chair lists only eligible items per select`, `› desk mode has no chair select; chair mode no desk select`. The filter is SIM-106's `seatSetItemOk` (`src/lib/validate/seat-sets.ts`), the same code the server runs.
- [x] 409 `item_in_use` and 422 errors shown inline with the server message — evidence: `seat-sets-api.test.ts › 409 item_in_use keeps rooms; 422 returns the code`; `seat-sets-state.test.ts › seatSetErrorMessage maps codes`, `› settleSeatSet`; `SeatSetDialog.test.tsx › error renders inside an alert` (EntityFormDialog `role="alert"`, `EntityFormDialog.tsx:110-112`); `SeatSetsSection.test.tsx › rowError is an alert`. Contract check: PATCH route returns `{error:{code:"item_in_use",rooms}}` (`src/app/api/seat-sets/[id]/route.ts:15-19`), read by `errorOf` via the hoisted `apiCall`; `not_allowed` and the four `seat_set_*` codes exist in `src/lib/api/error.ts:20-24` with messages in `src/ui/copy/api.ts:75-78`. Set-specific `item_in_use` text is used, not the item-size text.
- [x] The default set cannot be hidden (control disabled with a reason) — evidence: `SeatSetsSection.test.tsx › default set: Hide is aria-disabled with a visible reason, not natively disabled` (asserts `aria-disabled="true"`, no `disabled`, `aria-describedby` pointing at a visible `<p id>`); `seat-sets-state.test.ts › hiddenToggle: default null; others flip`. `SeatSetsSection.tsx:80-90`: focusable button, accessible name "Hide seat set <name>", description = the visible reason, no-op click; the container's `toggle` also returns early on `hiddenToggle === null`.
- [x] Keyboard and screen reader labels; clean UI kit styling — evidence: `SeatSetDialog.test.tsx › create: title, name maxLength 60, mode fieldset with 3 radios, both selects`, `› fieldError name sets aria-invalid and aria-describedby to the message id`, `› submitting shows the saving label and disables Cancel`; `SeatSetsSection.test.tsx › button names`, `› loading is aria-busy; error has an alert and Retry`. Code review: only kit components (`Card`, `Button`, `Pill`, `EntityFormDialog`, `DialogField`, `DialogSelect`), native radios in a `fieldset`/`legend`, `ul`/`li` list, `h2` with `section aria-labelledby`; focus trap, Esc and focus return come from `EntityFormDialog`.
- Manual test plan (Standard room unchanged): not run by the reviewer (no local DB in this session); the diff touches no map rendering, server or seed code, so a Standard room cannot change through this ticket.

### Issues
None.

### Rules (CLAUDE.md)
No violations found.
- R1: the new files import only `@/lib/**` and `src/ui/**`; no `@/server` import (grep), `check:layers` clean.
- D36: every UI string is in `mapItemsCopy.seatSets` (`src/ui/copy/mapItems.ts`); `.tsx` files hold no literals; `no-literals`/copy tests green.
- R4: changed product files are exactly the plan's file list; no art, palette or seat-switch work. R3/R6/R7: no server or config change.
- R5: new logic has unit tests (api, state, both views, view slot).

### Blockers from review agents
None.

### Nits (do not block)
- `src/ui/copy/mapItems.ts` `seatSets.intro` hard-codes "Standard is the default." The default set can be renamed, so the intro can name a set that no longer exists; the Default pill already marks it. Consider "The default set is marked Default."
- `SeatSetsSection.tsx:80-90`: the aria-disabled Hide still gets the kit's `enabled:hover:border-border-strong` and `enabled:active:scale-95` feedback (the button is not natively disabled), so it looks pressable on hover/click. Cosmetic only.
- `SeatSetsSection.tsx:182-186`: the `role="status"` element is mounted together with its text; some screen readers announce only changes inside an already-present live region. An always-rendered, empty `role="status"` container would be more reliable.
- `seat-sets-state.ts:125`: `settleSeatSet` treats `not_found` as done, so an edit of a vanished set shows "<name> saved." There is no DELETE endpoint today, so this is unreachable in practice.

### Follow-ups (out of scope)
- None.
