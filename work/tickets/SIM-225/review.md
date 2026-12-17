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
