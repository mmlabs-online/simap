Verdict: PASS

## Attempt 2 — 2026-12-04
Verdict: PASS

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D136). Rework commit `22a65297`.

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0, route types generated, no tsc errors.
- `pnpm check:layers`: exit 0, "check-layers: 1383 files, no violations".
- `pnpm test`: exit 0, "Test Files 545 passed | 1 skipped (546)", "Tests 5440 passed | 7 skipped (5447)". That is attempt 1's 5437 plus the 3 new tests, with nothing lost.
- `pnpm build`: exit 0, `ƒ /characters` listed.
- These match the impl-log Attempt 2 claim (all exit 0).

### Attempt 1 issues
- Issue 1 (blocker, reload lock): fixed.
  - `CharactersPage.tsx:122-154`: `write` now runs inside `holdLock(() => setBusy(null), …)`. It awaits `reload()` on done, and on error when `settled.reload` is set. `busy` clears in a `finally` (`characters-state.ts:158-165`), so every mutating button stays disabled (`OptionList.tsx:150-180,234-260`, `AddColourForm.tsx:130`) until the reloaded DTO is in state. A failing `run()` or `load()` still releases the lock.
  - `reload` (`useCharacterOptions.ts:26-35`) sets state before it resolves, so `data` is fresh when `busy` drops.
  - The focus-restore effect returns early while `busy` and depends on `[data, busy]` (`CharactersPage.tsx:111-121`). It runs once the lock is released and the target button is enabled.
  - Test: `characters-state.test.ts › holdLock › releases only after the work (the reload) finishes, and on failure too` passes.
- Issue 2 (should-fix, draft hex without `#`): fixed.
  - `draftOf` (`characters-state.ts:152-156`) uses `hexInput`, and the page passes `draftOf(adding)` to `sampleLook` (`CharactersPage.tsx:101-104`).
  - Tests: `draftOf › normalises a hex typed without #` (`" A1B2C3 "` becomes `#a1b2c3`; invalid or closed gives null) and `draftOf › a hex typed without # is previewed` (pants colour `#a1b2c3`, part marked `draft`) pass.

### Acceptance criteria
- [x] Only Admins see the page. Unchanged since attempt 1 (`nav.ts`, `nav.test.ts`, `AppShellView.test.tsx`, forbidden view in `CharactersPage.tsx:60-77`), and the tests pass.
- [x] Changes persist and show in the preview. Attempt 1 evidence still holds (API tests, reorder sends the full id list, reload after every write). Both gaps are now closed (see above).
- [x] `last_option` refusal is shown clearly. Unchanged (`settleOption` tests, `OptionList.tsx` hint and row alert).
- [x] Uses the clean UI kit, not pixel styling. Unchanged, and `CharactersView.test.tsx › clean UI kit: no pixel classes` passes.

### Issues
None.

### Rules (CLAUDE.md)
- R1: `check:layers` is clean.
- R4: attempt 2 touches only `characters-state.ts`, `characters-state.test.ts`, `CharactersPage.tsx` and `AddColourForm.tsx`, all in the plan's file list. No out-of-plan files.
- R5: the new logic (`holdLock`, `draftOf`) has tests.
- No violations found.

### Blockers from review agents
None.

### Nits (do not block)
- Attempt 1 nits addressed: `maxLength` now uses `CHARACTER_OPTION_LIMITS.name`, and `PICKER_FALLBACK` has a comment. The comment still does not say the `"0".repeat(6)` form is there to avoid the token guard's hex regex.
- Still open from attempt 1: "limit of 100 colours" is hard-coded in `copy/characters.ts:66,96`, and the `flatNote` key name is misleading.
- No component-level test drives `write` itself; the lock is tested through `holdLock`. That is acceptable at this phase's light unit-test level. The impl-log manual check (move twice quickly) is the remaining evidence of the wiring.

### Follow-ups (out of scope)
- Same as attempt 1: pants art (`avatar.pants.*`) and a per-row hair-style head thumbnail.

## Attempt 1 — 2026-12-04
Verdict: REWORK

Diff base: `origin/feature/change-game-ui...HEAD` (GAME track, D136). Commits `beaa9cbc` (part A), `40f61b68` (part B).

### Checks (run by reviewer)
- `pnpm format:check`: exit 0, "All matched files use the correct format."
- `pnpm typecheck`: exit 0, route types generated, no tsc errors.
- `pnpm check:layers`: exit 0, "check-layers: 1383 files, no violations".
- `pnpm test`: exit 0, "Test Files 545 passed | 1 skipped (546)", "Tests 5437 passed | 7 skipped (5444)". This includes the token guard, `LookStage.test.tsx` (unmodified) and the existing `previewOps` tests.
- `pnpm build`: exit 0, `ƒ /characters` listed.
- These match the impl-log numbers.

### Acceptance criteria
- [x] Only Admins see the page.
  - `nav.ts:58-64`: `minTier: "admin"`, placed right after mapItems.
  - `nav.test.ts › characters is admin only`. The count is now 13 and the rail order includes `characters`.
  - `AppShellView.test.tsx:156-171`: the exact href list includes `/characters`.
  - `CharactersPage.tsx:59-77`: below Admin, it returns the forbidden view before `CharactersLoaded`, so no `useCharacterOptions` or `useAtlas` is mounted.
  - `CharactersView.test.tsx › forbidden …` passes.
- [ ] Changes persist and show in the preview. Most of this holds:
  - All six API calls hit the GAME-014 routes with the right methods and bodies (`characters-api.ts`, `characters-api.test.ts`).
  - Reorder sends the full id list, hidden ids included (`CharactersPage.tsx:204-208`, `moveId` tests).
  - Every write is followed by `reload()`, and the preview is derived from the reloaded DTO (`sampleLook … reloaded DTO`).
  - However, the single in-flight lock is released before the reload lands (Issue 1), and a valid draft hex typed without `#` is silently not previewed (Issue 2).
- [x] `last_option` refusal is shown clearly.
  - `settleOption` maps it to `errors.lastOption(kindLower)` with reload (`characters-state.ts:89-119`), tested.
  - Hide stays enabled, with `aria-describedby` pointing to the last-visible hint (`OptionList.tsx:155-190`).
  - The `role="alert"` renders inside the clicked row (`OptionList.tsx:191-195`).
  - Seen in the reviewer's static render: "Keep at least one visible hair colour. Show another before hiding this one." appears in row Hair 1.
- [x] Uses the clean UI kit, not pixel styling.
  - Only `Card`, `Button`, `Pill`, `FilterChips` and `DialogField` are used. Grepping `pixel|px-outline` in the non-test `src/ui/characters/*.tsx` finds only a type import.
  - The dotted stage and canvas are limited to `CharacterPreview` (D133).
  - `CharactersView.test.tsx › clean UI kit: no pixel classes` passes.

Other focus points (verified):
- Error codes: `option_name_taken` and `option_limit` (form or row), `invalid_option`, `invalid_order` (reload plus `staleOrder`), and `not_found` (done plus reload) are mapped. Anything else falls back to `apiErrorMessage`.
- No colour-only meaning:
  - Swatches are `aria-hidden`, with the hex and the tone hexes shown as text.
  - Hidden rows have a "Hidden" pill.
  - The selected Preview button has a check icon plus `aria-pressed`.
  - Errors and hints are text.
- Accessibility:
  - Move, Hide/Show, Rename and Preview have per-name `aria-label`s.
  - The first Up and the last Down are `disabled`.
  - The page has a `role="status"` line, and row, list and form errors use `role="alert"`.
- Tones:
  - Rows use `ColourDto.tones`, and the add form uses `colourTones` (`AddColourForm.tsx:336`).
  - The `rampFor` formula is not copied.
- Preview refactor:
  - `previewOps` keeps its signature and delegates (`pixel-look-preview.ts:51-67`). Its equality test is in the new block.
  - `LookPreview`'s props are unchanged and it renders `PreviewCanvas`, a verbatim move of the old effect and markup.
  - `PixelHead` and `LookStage` are untouched, and `LookStage.test.tsx` passes unmodified.
- Pants fallback:
  - `samplePreview` retries with `pants: null` and reports `pantsDrawn: false` (`characters-state.ts:197-207`), tested.
  - `public/sprites/office.json` has 0 `avatar.pants` frames, so this path is live.
- Token-guard workarounds:
  - Using `lg:grid-cols-3` (2+1) instead of a 20rem column is fine.
  - The generated fixture hexes in `test-options.ts` are fine, because it is a non-`.test` file used only by tests.
  - `PICKER_FALLBACK` is a nit, listed below.
- The impl-log claims match the code and the check output.

### Issues
#### Issue 1 — 🔴 blocker — correctness (race / silent revert of a reorder)
- **Where**: `src/ui/characters/CharactersPage.tsx:135-145` (`write`).
- **Expected**: the plan (Approach 7) says `busy` is "one page-wide lock, so moves stay serial and `ids` are never stale locally". Every mutating button stays disabled until the reloaded DTO is in state.
- **Actual**:
  - `setBusy(null)` runs right after the write resolves, and `reload()` is fire-and-forget (`void reload()`). For the whole GET round trip, the buttons are enabled while `data` still holds the pre-write order.
  - Example with list `[a,b,c]`: "Move a down" sends `[b,a,c]`. Before the reload lands, the Admin clicks "Move c up", which `moveId` computes on the stale `[a,b,c]`, sending `[a,c,b]`. The server accepts it (same id set), so the first move is silently reverted.
  - Hide/Show and rename have the same stale window. Their `isLastVisible` hint and rows are also stale, but the server judges those, so they are less harmful.
- **Fix instruction**:
  - In `write`, `await reload()` (on done, and on error when `settled.reload` is true) before `setBusy(null)`. Use `try/finally` so `busy` is always cleared.
  - The focus-restore effect (`CharactersPage.tsx:111-121`) must still find an enabled button. Make it depend on `[data, busy]` and return early while `busy !== null`. Then it runs once the lock is released and the target button is no longer disabled.
  - Note the change in the impl-log manual checks (move twice quickly; focus lands on the moved row's button).

#### Issue 2 — 🟡 should-fix — draft preview ignores a valid hex without `#`
- **Where**: `src/ui/characters/CharactersPage.tsx:102`, together with `characters-state.ts:162`.
- **Expected**: the plan (assumption 8) says the hex text "accepts `#rrggbb` with or without `#` … normalised … before the preview or submit". Typing `2a9d8f` should preview the draft, because Add accepts it via `addPlan`.
- **Actual**:
  - The page checks validity with `hexInput(adding.hex)` but passes the raw `adding.hex` as the draft.
  - `sampleLook` then calls `normaliseHex`, which needs the leading `#`, so it gets null and the draft is silently dropped.
  - The preview keeps showing the selected row while the tone chips and Add accept the value.
- **Fix instruction**:
  - Pass the normalised value: `const hex = adding ? hexInput(adding.hex) : null; const draft = adding && hex ? { kind: adding.kind, hex } : null;`.
  - Add a `sampleLook` test case with a draft such as `"#A1B2C3"` that must come out lowercase. Alternatively, make `sampleLook` use `hexInput` instead of `normaliseHex` and test `"a1b2c3"`.

### Rules (CLAUDE.md)
- R1: no violations (`check:layers` is clean). The page file imports only `@/ui`. UI imports only `@/lib/*` and `src/ui`.
- D36: all copy is in `src/ui/copy/characters.ts`. The nav label is in `shell.ts`.
- R4: no out-of-plan files. Every changed file is in the plan's file list.
- R5: new logic has tests, except for the two issues above.
- R7: the client maps no 401/403 itself.

### Blockers from review agents
None.

### Nits (do not block)
- `AddColourForm.tsx:356`: `maxLength={40}` is a literal. Use `CHARACTER_OPTION_LIMITS.name`, as `OptionList.tsx:101` does.
- `copy/characters.ts:66,96`: "limit of 100 colours" is hard-coded. A function of `CHARACTER_OPTION_LIMITS.perList` would keep it in sync.
- `AddColourForm.tsx:288`: `` `#${"0".repeat(6)}` `` only exists to dodge the token guard's hex regex. A short comment saying so (or an allowlist reason) would be more honest than the current one.
- `copy/characters.ts:64`: `flatNote` reads as a general note ("There is no contrast rule"), not the "flat tones" warning the plan named. That is acceptable, but the key name is misleading.

### Follow-ups (out of scope)
- Pants art (`avatar.pants.*`): when it lands, the pants note disappears with no code change.
- Per-row hair-style head thumbnail (assumption 6).

### Visual
- A static render of the pure `CharactersView` with fixtures, using the built app CSS, is at `/tmp/claude-0/-home-user-simap/e235f573-a2eb-5f50-a4b0-fb18e021cb33/scratchpad/game-015-view.png`.
- The icon font is not loaded in that render, so icon names show as text. The atlas is null, so the preview shows its placeholders.
