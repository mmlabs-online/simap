# Review — SIM-225

## Attempt 1 — 2026-12-17
Verdict: PASS

### Checks (run by reviewer)
Branch `claude/vibrant-babbage-isu35h`, diff base `origin/main`.
- `pnpm format:check` — "All matched files use the correct format.", exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2485 files, no violations"
- `pnpm test` — "Test Files 982 passed | 1 skipped (983)", "Tests 10195 passed | 7 skipped (10202)", exit 0
- `pnpm build` — "Compiled successfully", exit 0
- `pnpm test:db` — CI only (needs Postgres); no server, SQL or migration change in the diff.
All four match the impl-log summary.

### Acceptance criteria
- [x] 1a Save bar never clipped, FAB never over it — evidence: `FormFooterBar.test.tsx` › "sticky: data-slot=save-bar, sticky bottom-0, bg-surface, end padding, buttons flex-wrap", "Save label is rendered in full while idle and busy"; `HelpFab.test.tsx` › "lifts above a save bar via body:has rule on phone and md"; `ProfileTabView.test.tsx` › "footer is the sticky save bar". Code read: no `overflow` ancestor between `<main>` (`AppShellView.tsx:240`, the scroll container) and the bar or the stage, so `sticky` can work. Visual check at 360/768/1280 not run (no browser): carried to the PR.
- [x] 1b Disabled style everywhere — evidence: `Button.tsx:10-11` (`disabled:bg-disabled-bg disabled:text-disabled-fg disabled:border-border`, no opacity); `kit.test.tsx:149-`; `tokens.test.ts:147-149` AA pairs (light + dark parity). Text is `#5f6877`, not the brief's `#9aa3b0` (2.2:1) — Assumption for Ming, recorded in D215.
- [x] 2 Same initials from the display name — evidence: `AppShellView.test.tsx:100` ("Minh Châu" → MC, not MN from `mo.ng@`); `flow.test.ts` › "ready view carries member.displayName; absent without a member or with an empty name"; `dev-flow.test.ts`; `ProfileTab.tsx` calls `setDisplayName` after a saved name; `apiFetch` identity is stable in both gates, so replacing the session does not reload the form.
- [x] 3a Accessible names are labels, never ids; locked items are buttons — evidence: `PixelLookPicker.test.tsx:273` "every radio has an aria-label from copy, none matches a UUID"; `LookOptionCard.test.tsx` › "free card…", "owned…", "locked: a type=button named with lock and price…".
- [x] 3b Swatch `title` + `aria-label` — evidence: `PixelLookPicker.test.tsx` › "swatch label has title=name and the input aria-label=name"; `PixelLookPicker.tsx:108,116`.
- [x] 4 Sticky preview, Pose/Facing same frame — evidence: `pixel-look-preview.test.ts` › "4 poses x 3 dirs map to the old grid frames"; `PoseControls.test.tsx` (3 tests); `LookStage.test.tsx` › "stage is sticky top-0 with an opaque background". Stage and options share one parent (`PixelLookPicker.tsx:218`), so the stage sticks across the options. Manual scroll not run: carried to the PR.
- [x] 5 In-card lock, dialog, selected after unlock, no detached Unlock — evidence: `LookOptionCard.test.tsx` › "locked onClick calls onUnlock(id); disabled while saving"; `PixelLookPicker.test.tsx` › "no Unlock button outside a card…"; `wardrobe-shop-state.test.ts` › "select is true for ok and already_unlocked"; `pixel-look-state.test.ts` › "chooseOffered…"; `usePixelLook.ts:136-139`. The worn-before-pricing card keeps an Unlock button inside its card (plan Assumption, D215).
- [x] 6 Photo joins manual save — evidence: `photo-draft.test.ts` (7 tests), `own-photo-store.test.ts` › "save(bytes,type) puts once…", "save after dispose does not swap"; `ProfilePhotoSection.test.tsx` (2 tests); `ProfileTab.tsx` (dirty includes `photoDirty`, `commitPhoto` in the Save `Promise.all`, Cancel and unmount revoke previews). Manual upload → Cancel → Save not run: carried to the PR.
- [x] 7a Org chip + avatar menu — evidence: `AppShellView.test.tsx` › "org chip…", "the header has the avatar menu trigger and no Sign out or Refresh permissions button"; `AvatarMenu.test.tsx` (4 tests). See Issue 1 (should-fix).
- [x] 7b Sidebar headings per tier — evidence: `nav.test.ts` › `navSectionsFor` (3 tests incl. "covers every rail entry exactly once"); `AppShellView.test.tsx` › "sidebar headings per tier; hidden below md and sr-only in the rail".
- [x] 7c 44 px, 4.5:1, real controls, not hue alone, stacking — evidence: `min-h-control`/`min-w-control` assertions in `AvatarMenu`, `PoseControls`, `LookOptionCard` tests; `tokens.test.ts` pairs; check icon + `border-2` in `PoseControls.test.tsx` and `PixelLookPicker.test.tsx` › "selection uses workspace-primary and a check icon"; `ProfileTabView.tsx:43` `grid-cols-1 lg:grid-cols-[…420px…]`. Responsive / keyboard / screen-reader pass not run: carried to the PR.
- [x] P2 accent, header icons, en-US, cookie line — evidence: tests above; `PushCardView.test.tsx` (2 tests); `ProfileTabView.test.tsx` › "Personal and Membership headers have an icon…"; `grep "colour|organisation" src/ui/copy/portal.ts` returns nothing.
- [x] Checks green — see above.

**Manual checks and the missing browser.** The plan's manual pass (sticky behaviour at 360/768/1280 and 640x360,
light/dark, keyboard, screen reader, unlock with enough/short balance, photo Cancel/Save, D147 Configurations
variants per width) could not be run here. Per CLAUDE.md R5 a PASS needs green Checks and tests for new logic; both
are met, and every criterion has unit/component evidence for its logic and markup. The manual pass checks rendered
layout only, so its absence does not block PASS. It must go into the PR as Ming verification (list below). If Ming
finds a layout fault there, that becomes a BUG ticket.

Ming verification (carry into the PR, in addition to the plan's *Ming verification after merge*):
- `/portal?tab=profile` at 360x640, 768x1024, 1280x800, 640x360, light and dark: preview sticks under the header
  while the options scroll; the Save label shows in full; the Help FAB sits above the save bar. At 360x640 check
  that sticky stage + save bar + bottom nav leave enough room to scroll the options (the stage has two wrapped
  segmented rows there; `tight:` only turns sticky off at ≤ 480 px height).
- Unlock a pet with enough and with a short balance; after success the pet is selected and Save is enabled.
- Photo: upload → header avatar unchanged and "Unsaved changes" → Cancel restores → upload again → Save → header updates.
- Rename → Save → header initials update.
- Keyboard: segmented controls, locked cards, avatar menu (Esc returns focus), org chip; a screen reader reads card names.
- Configurations (ticket P0, D147): only one variant visible and announced at each width (no code change was made).

### Issues
#### Issue 1 — 🟡 should-fix — avatar menu closes on a blur without a related target
- **Where**: `src/ui/AvatarMenu.tsx:71-73`
- **Expected**: the menu closes when focus moves to an element outside it, as `NotificationBell.tsx:47-50` does
  (it checks `e.relatedTarget &&` first); outside clicks are already handled by the `pointerdown` listener.
- **Actual**: `!e.currentTarget.contains(e.relatedTarget)` is true when `relatedTarget` is null, so the menu closes
  when the user clicks the name/email text in the panel (Chrome), and in Safari / macOS Firefox (buttons do not take
  focus on click) a menu opened from the keyboard closes on mousedown of "Sign out" or "Refresh permissions", so
  the click is lost.
- **Fix instruction**: change the condition to
  `if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);`
  and add a test that calls the root's `onBlur` with `relatedTarget: null` and expects the panel to stay open.
  Not a blocker; fix it in this PR if a rework happens for another reason, else as a follow-up.

### Rules (CLAUDE.md)
No violations found. R1: only `src/lib` and `src/ui` changed, `check:layers` clean; new lib code (`nav.ts`
`navSectionsFor`) is pure. R3: no config or env. R4: every changed file is in the plan or justified in impl-log
*Out-of-plan files* (`src/app/globals.css` `tight` variant because `check-tokens` forbids the arbitrary media query;
`src/ui/screen-tokens.test.ts` pointing at the replaced `LookGrid`). `work/backlog.md` row comes from the
orchestrator's ticket-creation commit (059c53b / 7f90d31), not from the implementer. R5: checks green; new logic has
tests. R2/R6/R7: no schema, server or route-handler change. D36: new copy is in `src/ui/copy/{portal,shell}.ts`.
No High path touched. Spec PTS-09 / VIS-08 are amended in one line each and D215 records the in-card unlock, so the
spec stays the source of truth.

### Blockers from review agents
None (no review-trigger path changed).

### Nits (do not block)
- `src/ui/portal/LookStage.tsx:76`: class order `hidden border-t … sm:block text-caption …` is unsorted (oxfmt does not sort classes; cosmetic).
- `src/ui/FormFooterBar.tsx`: `pe-[calc(--spacing(16))]` could be `pe-16`; the sticky bar also has no start padding, so the status text sits on the card edge — check in the manual pass.
- `PoseControls.tsx` uses fixed radio names `look-pose` / `look-facing`; fine while there is one picker per page.

### Follow-ups (out of scope)
- Remove `shop.balance` from `src/ui/copy/portal.ts` together with its assertion in `src/ui/copy/cookie-copy.test.ts` (impl-log).
- Admin Characters copy still says "colour" / "organisation" (en-US sweep beyond the Profile tab).
- Default colour option names such as "Pants 1" come from seed/Admin data (ticket Out of scope).

## Attempt 2 — 2026-12-17
Verdict: REWORK

Scope: commits 3d0e68f0 and c9bc3ed9 (rework for Ming's UI review, ticket.md Notes l.119), plus Ming's "Keep as shown" on the sticky preview height (l.120). 325bc3e2 only moves the ticket State to REVIEW.

### Checks (run by reviewer)
Branch `claude/vibrant-babbage-isu35h`, diff base `origin/main`.
- `pnpm format:check` — "All matched files use the correct format.", exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2485 files, no violations"
- `pnpm test` — "Tests 10252 passed | 7 skipped (10259)", exit 0
- `pnpm build` — exit 0
- `pnpm test:db` — CI only; no server, SQL or migration change in attempt 2.
All match the impl-log attempt 2 summary (10252 passed, build exit 0).

### Acceptance criteria (Ming's UI review fix)
- [x] Compact sticky preview: only the 4x (2x on phone) figure, stage label and Pose/Facing controls are sticky; the 1x figure and maps caption sit below, not sticky — evidence: `LookStage.tsx:49-82`; `LookStage.test.tsx` › "the 1x preview and the maps caption sit outside the sticky block". Height as shown in the attempt 2 screenshots, accepted by Ming ("Keep as shown").
- [x] Pose segments do not overflow; controls wrap — evidence: `PoseControls.tsx:8` (`shrink-0 whitespace-nowrap`, no `flex-1`, `min-h-control min-w-control` kept), `PoseControls.tsx:33` (`flex-wrap gap-2`); orchestrator browser check at 1280x900 and 390x844. Legend stays a real (sr-only) `<legend>`, so the radiogroup name is unchanged; `PoseControls.test.tsx` still green.
- [x] Colour groups (Skin, Hair color, Shirt, Pants) in 2 columns first; card groups (Hair style, Top, Headwear, Face, Pet) each full width — evidence: `PixelLookPicker.tsx:277-288`; `PixelLookPicker.test.tsx` › legend order and "options: colour groups share a 2-column grid first; card groups are full-width equal-card grids".
- [x] Card groups use an even grid (`repeat(auto-fill, minmax(8rem, 1fr))`) — evidence: `globals.css` `@utility grid-cards`; `PixelLookPicker.tsx:193-198`, Owned sub-group `col-span-full grid grid-cards` (l.168-178); `LookOptionCard.tsx:111` `w-32` -> `w-full`; test asserts `grid grid-cards gap-1` and no `grid-cols-3`.
- [x] Group headings not hidden under the sticky stage — evidence: each fieldset has `scroll-mt-look-stage` (15rem, `globals.css`); orchestrator browser check. (Applies to scroll-into-view/focus, not free scrolling; acceptable.)
- [x] Phone save bar status on one line — evidence: `FormFooterBar.tsx:46-57`; `FormFooterBar.test.tsx` › "status stays on one line on a phone". But see Issue 1: the same truncation applies to error text.
- [x] Attempt 1 evidence still holds: full suite green; the only attempt-1 tests changed are the legend-order and option-grid tests, rewritten to the layout Ming asked for. Save bar, disabled style, initials, accessible names, nav, columns, pet lock, push notice, header and sidebar code untouched by attempt 2.

Scope: all 9 source files are attempt-1 files of this ticket; the two new `globals.css` utilities are justified in impl-log (check-tokens forbids arbitrary rem classes) and are additive (no other route uses them). No High path. No API or data-model change.

### Issues
#### Issue 1 — 🟡 should-fix — error message cut off on phone
- **Where**: `src/ui/FormFooterBar.tsx:53` (`<span className="truncate">{status.text}</span>`)
- **Expected**: Ming asked for the *status* line to stay on one line on a phone (the "All changes saved / Saved to your account" case). An error status must stay fully readable, because the footer is the only place several errors appear: `ProfileTab.tsx:217-226` joins `photoError`, `nameNotice` and the look save error into `footerStatus` (`profile-draft.ts:15`), and `photoError` / `nameNotice` are not shown anywhere else.
- **Actual**: `truncate` applies to every tone, so on a 390px phone a photo error such as "This image is too big to process. Try a photo under N MB." or two joined errors is cut to one line with an ellipsis. Screen readers still get the full `role="alert"` text, but sighted phone users cannot read why Save failed or what to do.
- **Fix instruction**: apply `truncate` only when `status.tone !== "error"`; for errors let the text wrap (keep `min-w-0`, add e.g. `break-words`). Keep the detail `hidden sm:inline`. Add a `FormFooterBar.test.tsx` case: an `error` status renders its text without `truncate`, a `saved` status keeps `truncate`.

### Rules (CLAUDE.md)
No violations found. R1: only `src/ui/**` and `globals.css` changed, `check:layers` clean. R4: inside Ming's UI review scope. R5: checks green; new layout logic has tests. D36: no new copy strings.

### Blockers from review agents
None.

### Nits (do not block)
- `scroll-mt-look-stage` is a fixed 15rem estimate of the stage height; on phone the stacked controls make the stage taller than on desktop. Fine for now (orchestrator saw headings visible at 390x844); revisit if the stage changes.
- `PoseControls.tsx:28` class order puts `@2xl:w-14` before `font-semibold`; cosmetic.

### Follow-ups (out of scope)
- None new. Attempt 1 follow-ups (AvatarMenu onBlur, Admin copy en-US sweep, seed colour names) stand.

## Attempt 3 — 2026-12-17
Verdict: PASS

Scope: commit 498413fa only (fix for Attempt 2 Issue 1). The later commit acf11bca changes only the ticket.md state line.

### Checks (run by reviewer)
- `pnpm format:check` — "All matched files use the correct format.", exit 0
- `pnpm typecheck && pnpm check:layers` — exit 0; "check-layers: 2485 files, no violations"
- `pnpm test` — "Test Files 982 passed | 1 skipped (983)", "Tests 10253 passed | 7 skipped (10260)", exit 0. The first run in a sequence of back-to-back checks exited 1 (log not captured); an immediate re-run was fully green. Treated as a transient, not reproducible; implementer's 10253 matches.
- `pnpm build` — exit 0
- `pnpm test:db` — CI only; no server, SQL or migration change.

### Issue 1 verification (Attempt 2)
- [x] Error status wraps: `FormFooterBar.tsx:53` is now `className={isError ? "min-w-0 break-words" : "truncate"}`. Saved/other tones keep `truncate` (one-line phone status unchanged). Detail span still `hidden sm:inline`. `role="alert"` unchanged.
- [x] Test: `FormFooterBar.test.tsx` › "error status wraps instead of truncating" (asserts `break-words`, no `truncate`); existing saved-status test still asserts `class="truncate"`.

### Scope
Diff of 498413fa touches only `FormFooterBar.tsx`, `FormFooterBar.test.tsx` and `impl-log.md`. Nothing else changed. No High path.

### Rules (CLAUDE.md)
No violations. R1 clean, R4 inside scope, R5 green with new test.

### Ming verification after merge
Unchanged from earlier attempts (visual check on phone width of the save bar with a long error).

### Nits (do not block)
Same as Attempt 2.
