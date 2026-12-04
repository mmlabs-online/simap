Verdict: REWORK
## Attempt 1 — 2026-12-04

### Checks (run by reviewer)
- `pnpm format:check` — exit 0, "All matched files use the correct format." (1516 files).
- `pnpm typecheck` — exit 0 (next typegen + tsc clean).
- `pnpm check:layers` — exit 0, "check-layers: 1419 files, no violations".
- `pnpm test` — exit 0, "Test Files 556 passed | 1 skipped (557); Tests 5541 passed | 7 skipped". The known `contact-sheet.test.ts` CLI flake did not fire this run (impl-log reported it failing; that is the documented pre-existing flake, not a mismatch in the changed code).
- `pnpm build` — exit 0.
- Static render (fixture data, `renderToStaticMarkup` + built CSS, headless Chrome): Items section renders after Hair styles with Tops (empty note), Outfits (Recolourable pills, pressed Preview with check icon, first-up/last-down disabled), Headwear, Face. Icon glyphs show as ligature text only because the icon font is not loaded in the static page.

### Acceptance criteria
- [x] Only Admins see the section — evidence: `CharactersPage.tsx:83-103` returns the forbidden view (with inert `NO_ITEMS`) before `CharactersLoaded` mounts, so `useLoaded(wardrobeApi.load)` (`CharactersPage.tsx:111-112`) never runs below Admin; Items section only inside the `access === "ok"` ready branch (`CharactersView.tsx:157`); `CharactersView.test.tsx › forbidden` asserts no Items heading and no item rows.
- [x] Changes persist and preview correctly — evidence: `wardrobe-api.test.ts` (PATCH encoded id + JSON `{hidden}` body + content-type; PUT `/api/wardrobe-items/order` `{slot, ids}` reading `items`; 422 `invalid_order`; ApiAccessError never throws), matching `src/lib/validate/wardrobe.ts` and the GAME-017 routes. Reorder sends the full slot list including hidden (`CharactersPage.tsx` `onMove`: `moveId(itemsOf(itemsData, item.slot).map(i => i.id), …)`; `characters-state.test.ts › moveId on item ids keeps hidden items`). Every successful item write awaits `reloadItems()` inside `holdLock`, so the shared `busy` lock holds until the reload lands (GAME-015 fix kept). `lookWithItem` parity with `characterOfStored` for every `SEED_WARDROBE_ITEMS` row passes (`characters-state.test.ts › lookWithItem parity`); `NO_RECOLOUR === WHITE` (`resolve.ts:17`). Preview derives from the reloaded DTO by id.
- [x] Plain UI kit — evidence: `ItemList.tsx` uses only `Button`, `Card`, `Pill`, `DialogField`; existing `clean UI kit: no pixel classes` test now covers the ready markup with Items.
- [x] List by slot, rename, reorder, hide/show — evidence: `CharactersView.test.tsx › items` (order of four h3, empty note, rows/pills/counts, move disabled ends, no last-visible hint, Preview aria-pressed/disabled+note, inline rename maxLength, row vs slot error, busy disables 24 mutating buttons).
- [ ] Items failing to load do not break the colour lists (plan Assumption 6 / Approach 4) — FAILED, see Issue 1.

Accessibility otherwise fine: every button has a name-bearing `aria-label` (`row.*Label(name)`), Preview uses `aria-pressed` + check icon + variant (not colour alone), Hidden/Recolourable are text pills, errors are `role="alert"`, the status line is `role="status"`, loading uses `aria-busy` scoped to the Items section.

### Issues
#### Issue 1 — 🔴 blocker — regression / accessibility (colour-list focus restore depends on items)
- **Where**: `src/ui/characters/CharactersPage.tsx:153` (and deps at `:161`).
- **Expected**: The GAME-015 focus restore after a colour or hair-style move works whether or not the items GET succeeded (plan Assumption 6: "the colour and hair lists keep working").
- **Actual**: The guard `if (!key || !data || !itemsData || busy) return;` returns early while `itemsData` is null. When the items load fails (or is still loading), a colour Move leaves keyboard focus unrestored, and `focusAfter.current` keeps the stale key; when a later Items Retry succeeds the effect fires and jumps focus to that old colour move button. The guard is not needed for item moves either: `writeItem` awaits `reloadItems()` inside `holdLock`, so `itemsData` is already set when `busy` clears (and when the reload fails there are no item buttons, the `querySelector` misses harmlessly).
- **Fix instruction**: Remove `!itemsData` from the early-return condition (keep `itemsData` in the dependency array so the effect re-runs after an item reload). No other change. Add the scenario ("items load error, move a colour, focus lands on the moved row") to the manual checks in impl-log.

### Deviations (impl-log) judged
- Item handlers in `ItemsViewProps.handlers` (with `onRetry`) instead of `CharactersHandlers`; item-only args — accepted, cleaner, same behaviour.
- `settleItem` returns the existing `Settled` type — accepted.
- Starting a rename clears the other kind's rename; any write clears both error states — accepted (consistent single-edit UI, small, inside the touched file).
- Parity test builds the base look with `characterOfStored` instead of `sampleLook` — accepted; it compares against the production path exactly, which is the stronger check.
- `counts` / `hiddenToggle` parameter widened structurally — planned, no behaviour change.

### Rules (CLAUDE.md)
No violations found. R1: ui imports only ui and `@/lib/**` (`check:layers` clean; `characterOfStored` only in a test). R4: only planned files changed (12 product/test files + ticket files). R5: checks green, new logic tested. D36: all new copy in `src/ui/copy/characters.ts` (`items` block). R7: no client 401/403 mapping; PATCH/PUT idempotent. Token guard: no token, storage or env access added.

### Blockers from review agents
None.

### Nits (do not block)
- `wardrobe-api.ts` `reorderItems` returns `ok` with `value: undefined` if the body lacks `items`; harmless today (value unused), but `load`-style validation would be consistent.
- `CharactersView.tsx:205` uses `items.data!` inside the `&& items.data &&` guard; a local const would avoid the non-null assertion.

### Follow-ups (out of scope)
- Plan Assumption 6 says "and vice versa", but the Items section only renders when the options GET is ready (as the plan's own AC1 placement requires). A failed options load hides Items too. Fine for now since the preview needs options; revisit with GAME-023 if Items should stand alone.
