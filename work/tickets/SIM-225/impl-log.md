# Impl log — SIM-225

## Attempt 1 — 2026-12-17

Commits (all on `claude/vibrant-babbage-isu35h`, not pushed): 194f2b1 tokens + disabled style; 0be49c3 sticky save bar + FAB; bf04e35 display name in session; 6367dd5 org chip + AvatarMenu; 6a73d6f sidebar sections; 871c5db photo joins manual save; ca4e167 PoseControls + sticky stage; 5692f47 in-card lock/unlock + picker names/accent/grid (plan steps 8 and 9 in one commit); 2812fd9 columns, readonly email, headers, push warning; the en-US copy commit; 5669512 D215 + spec notes; 5818545 token-compliant classes (see Out-of-plan).

### Files touched
| File | Required because |
|---|---|
| `src/styles/tokens.css` | disabled-bg/fg, readonly tokens (3 blocks); `--width-profile-aside` for the 420 px column cap |
| `src/lib/color/tokens.test.ts` | AA pairs for the new tokens |
| `src/ui/Button.tsx`, `src/ui/kit.test.tsx` | real disabled style, transparent border on borderless variants, IconButton disabled text |
| `src/ui/FormFooterBar.tsx`, `FormFooterBar.test.tsx` (new) | opt-in sticky save bar with end padding |
| `src/ui/HelpFab.tsx`, `HelpFab.test.tsx` | lift above a save bar |
| `src/lib/session.ts`, `src/lib/identity/flow.ts`, `dev-flow.ts`, `flow.test.ts`, `dev-flow.test.ts`, `src/ui/session.tsx`, `src/ui/auth/AuthGate.tsx`, `DevGate.tsx` | `displayName` in the session + `setDisplayName` action |
| `src/ui/AvatarMenu.tsx`, `AvatarMenu.test.tsx` (new), `src/ui/AppShellView.tsx`, `AppShellView.test.tsx`, `src/ui/copy/shell.ts` | org chip, avatar menu (Profile, Refresh, Sign out), initials from display name, sidebar headings |
| `src/lib/nav.ts`, `nav.test.ts` | `navSectionsFor` |
| `src/ui/portal/photo-draft.ts` (+test, new), `own-photo-store.ts` (+test), `useOwnPhoto.tsx`, `ProfilePhoto.tsx`, `ProfilePhotoSection.tsx` (+test), `ProfileTab.tsx` | photo staged and committed on Save, Cancel discards, previews revoked |
| `src/ui/portal/PoseControls.tsx` (+test, new), `LookStage.tsx` (+test), `LookGrid.tsx`/`LookGrid.test.tsx` (deleted), `pixel-look-preview.test.ts`, `src/ui/screen-tokens.test.ts` | Pose/Facing segmented controls, sticky stage |
| `src/ui/portal/LookOptionCard.tsx` (+test, new), `PixelLookPicker.tsx` (+test), `wardrobe-shop-state.ts` (+test), `pixel-look-state.ts` (+test), `usePixelLook.ts` | in-card lock/price, names for every radio, swatch titles, workspace-primary accent, 2-column option grid, no inline balance line, select after unlock |
| `src/ui/portal/ProfileTabView.tsx` (+test), `PersonalInfoCard.tsx`, `MembershipCard.tsx`, `src/ui/push/PushCardView.tsx` (+test), `src/lib/icons.ts` | column cap, sticky bar, grey email, header icon/subtitle, inline push warning |
| `src/ui/copy/portal.ts` | en-US spelling, photo copy, pose legends, membership subtitle; removed unused photo/grid keys and `shop.balanceLoading` |
| `work/decisions.md`, `docs/spec-v1.md` | D215 and the PTS-09 / VIS-08 one-line notes |

### Tests added / changed
- New: `FormFooterBar.test.tsx`, `AvatarMenu.test.tsx`, `photo-draft.test.ts`, `PoseControls.test.tsx`, `LookOptionCard.test.tsx`.
- Changed/extended: `kit.test.tsx` (disabled style), `tokens.test.ts` (AA pairs), `HelpFab.test.tsx`, `flow.test.ts`, `dev-flow.test.ts`, `AppShellView.test.tsx` (chip, menu, initials MC vs MN fallback, headings, new nav order), `nav.test.ts`, `own-photo-store.test.ts` (`save`), `ProfilePhotoSection.test.tsx`, `LookStage.test.tsx`, `pixel-look-preview.test.ts` (poseOfCell mapping), `pixel-look-state.test.ts` (`chooseOffered`), `wardrobe-shop-state.test.ts` (`select`), `PixelLookPicker.test.tsx` (in-card lock, names not UUID, swatch title, accent, grid, no balance line), `ProfileTabView.test.tsx`, `PushCardView.test.tsx`, `screen-tokens.test.ts`.
- The bug-style "write the failing test first" rule did not apply (feature ticket).

### Checks (actual output summary)
- format:check: `All matched files use the correct format.` (exit 0)
- typecheck + check:layers: exit 0; `check-layers: 2485 files, no violations`
- test: `Test Files 982 passed | 1 skipped (983)`, `Tests 10195 passed | 7 skipped (10202)`
- build: `Compiled successfully`, exit 0
- Not done: the manual browser pass (360/768/1280/640x360, light and dark, keyboard, screen reader) needs a browser and a signed-in dev server; left to the reviewer/Ming.

### Out-of-plan files
- `src/app/globals.css` — added `@custom-variant tight (@media (max-height: 480px))`: `scripts/check-tokens.mjs` forbids the arbitrary `[@media(max-height:480px)]` the plan listed (`check-tokens.test.ts` failed).
- `src/ui/screen-tokens.test.ts` — its picker-token assertions pointed at `LookGrid.tsx` and `pixel-primary`; updated to `PoseControls.tsx` and `workspace-primary`.
- `src/ui/portal/pixel-look-preview.test.ts`, `src/ui/AppShellView.test.tsx` expected order — covered by plan; noted for completeness.

### Follow-ups (noticed, not done)
- `shop.balance` in `src/ui/copy/portal.ts` is now unused by UI code but still covered by `src/ui/copy/cookie-copy.test.ts`; remove both together later.
- `NavGroup`/`NavLink` (D147 Configurations variants) were not changed and not checked in a browser; only the tests ran. The ticket's "Configurations twice" claim should be confirmed by hand.
- The Admin Characters copy still uses "colour"/"organisation" (out of scope); `src/ui/checkin/chat-image.test.ts` has "organisation".
- Assumptions to confirm with Ming are listed in plan.md (disabled text #5f6877, FAB lift, sidebar headings, D215).

### Scope self-check
- Could the diff be smaller? No: each file is in the plan or listed above.
- Diff size: see `git diff --shortstat 194f2b1~1 HEAD` (+1417 / -481 over 60 files, new tests included).

## Attempt 2 (REWORK: 2026-12-17 UI review)

### Files touched
- `src/ui/portal/LookStage.tsx` — sticky block is now the 4x figure (2x on phone) beside the Pose/Facing controls plus the stage label (compact, p-2); the 1x figure and the maps caption moved to a non-sticky row below (`hidden sm:flex`). `tight:static` kept.
- `src/ui/portal/PoseControls.tsx` — controls stacked in two compact rows (legend inline, `px-2`), targets still `min-h-control`; wrap kept.
- `src/ui/portal/PixelLookPicker.tsx` — colour groups (skin, hair, shirt, pants) in one 2-column grid first; card groups (style, top, headwear, face, pet) full width with `grid-cards`; Owned sub-group spans the row and uses the same grid; each fieldset has `scroll-mt-look-stage`.
- `src/ui/portal/LookOptionCard.tsx` — the keep-hint wrapper `w-32` -> `w-full` so cards are equal width.
- `src/app/globals.css` — `@utility grid-cards` (auto-fill, minmax 8rem) and `@utility scroll-mt-look-stage` (15rem); needed because check-tokens rejects arbitrary rem classes.
- `src/ui/FormFooterBar.tsx` — status text truncates, the detail is `hidden sm:inline`, so the bar is one status line plus buttons on phone.
- Tests: `LookStage.test.tsx`, `PixelLookPicker.test.tsx` (order, grids, scroll margin), `FormFooterBar.test.tsx`.

### Checks
- format:check ok; typecheck + check:layers exit 0; `pnpm test`: all passing after updating the legend-order test (final run of `src/ui`: 415 files, 3938 tests passed; full run before that fix had 1 failure, the legend order, now fixed); build exit 0.
- Not done: manual browser measurement of the sticky height (the 15rem scroll margin is an estimate of the stage height).

### Follow-up: keep pose segments from overflowing
- `LookStage.tsx`: stage inner block is an `@container`; figure + controls sit in a row only from `@2xl` (42rem), otherwise the controls stack under the figure at full width.
- `PoseControls.tsx`: segments are `shrink-0 whitespace-nowrap px-3` (no `flex-1`), group `flex-wrap gap-2`; legend sits left of the row from `@2xl`, above it below. No arbitrary values.
- Checks: format:check ok; typecheck + check:layers exit 0; full `pnpm test` 10252 passed, 7 skipped; `pnpm build` exit 0. No test changes needed. Not verified in a browser.

## Attempt 3 — 2026-12-17 (REWORK, review attempt 2 Issue 1)
- `src/ui/FormFooterBar.tsx`: status text span uses `truncate` only for non-error tones; errors use `min-w-0 break-words` so they wrap. Required because: review Issue 1 (errors cut off on phone).
- `src/ui/FormFooterBar.test.tsx`: added case "error status wraps instead of truncating"; saved case still asserts `truncate`.
- Checks: format ok, format:check ok, typecheck + check:layers ok (2485 files, no violations), `pnpm test` 10253 passed | 7 skipped, `pnpm build` exit 0.
- Out-of-plan files: none. Follow-ups: none.
- Scope self-check: only the two files above changed.
