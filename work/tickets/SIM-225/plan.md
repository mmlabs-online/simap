Status: READY

# Plan — SIM-225: Redesign the My Portal Profile tab to match Ming's mockup

Size L in one ticket by Ming's choice ("gom thành 1 ticket", "Run SIM-225 now"): no split. The steps below are
ordered so each one leaves the checks green and can be reviewed on its own commit.

## Scope summary
- Ticket `work/tickets/SIM-225/ticket.md` › Scope P0 / P1 / P2 and *Kept decisions* (manual save, "Cookies").
- Spec POR-04/05/06 (Profile tab: name, email, photo, pixel character, Pet section) — UI only, no rule change.
- Spec PTS-09 (`docs/spec-v1.md:2783`): "In the POR-06 picker, a priced item the member has not unlocked shows its
  price and an **Unlock** action; it is enabled only when the spend balance covers the price." and VIS-08 *Picker and
  shop* (`docs/spec-v1.md:2579-2580`): "every visible pet with its name, price and Unlock action (PTS-09), and owned
  pets under "Owned"". This ticket moves the Unlock action into the locked card itself (the card is the action; the
  confirm dialog states the short balance and keeps its confirm disabled). Recorded as a new decision (step 12) and a
  one-line amendment in both spec lines — the spec stays the source of truth.
- SHL-05 / D147: the three Configurations variants (`src/ui/NavGroup.tsx:24-27`) are intentional; only verify.
- R1/R4/R5 from `CLAUDE.md`; D36 (UI copy in `src/ui/copy/*`).

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1a | Save bar: Save label never clipped; Help FAB never overlaps the bar (Profile tab only, opt-in) | `FormFooterBar.test.tsx` › "sticky: data-slot=save-bar, sticky bottom-0, end padding, buttons wrap"; `HelpFab.test.tsx` › "lifts above a save bar via body:has rule"; manual at 360/768/1280 px (below) |
| 1b | Disabled buttons use the new style everywhere (bg `--color-disabled-bg`, border `--color-border`, text `--color-disabled-fg`, `cursor-not-allowed`, no opacity) | `kit.test.tsx` › "disabled style: tokens, border, not-allowed, no opacity" (Button all variants + IconButton); `tokens.test.ts` AA pairs include `disabled-fg` on `disabled-bg` in light and dark |
| 2 | Header avatar and profile card show the same initials from the display name | `AppShellView.test.tsx` › "header avatar initials come from session.displayName; email local part only as fallback"; `flow.test.ts` › "ready view carries member.displayName"; `dev-flow.test.ts` same; manual: rename in Profile → header initials update after Save |
| 3a | Every look radio's accessible name is its human label (+ owned wording), never an id; locked items are buttons named "<name>, locked, N cookies" | `PixelLookPicker.test.tsx` › "every radio has an aria-label from copy, none matches a UUID"; `LookOptionCard.test.tsx` › "locked card is a type=button named with lock and price" |
| 3b | Swatches have `title` and `aria-label` with the option name | `PixelLookPicker.test.tsx` › "swatch label has title=name and input aria-label=name" |
| 4 | Preview + Pose/Facing segmented controls stay visible while scrolling; a pose + facing shows the same frame as the old grid cell | `pixel-look-preview.test.ts` › "poseOfCell: 4 poses x 3 dirs map to the old grid frames (walk 0, type 1)"; `PoseControls.test.tsx` › "two radiogroups, checked = pose, onChange keeps the other axis"; `LookStage.test.tsx` › "stage is sticky top-0 with opaque bg"; manual scroll check |
| 5 | Locked item shows price + lock inside its card; selecting it opens the unlock dialog; after success the item is selected in the draft; no detached Unlock button | `LookOptionCard.test.tsx` › "locked: dashed border, dimmed art only, lock+price pill, onClick → onUnlock(id)"; `PixelLookPicker.test.tsx` › "no Unlock button outside a card; no balance line"; `wardrobe-shop-state.test.ts` › "settleUnlock ok/already_unlocked sets effects.select"; `pixel-look-state.test.ts` › "chooseOffered picks the item into its key once unlocked; refuses while locked/busy" |
| 6 | Photo upload no longer saves on its own: marks dirty, Save uploads, Cancel discards | `photo-draft.test.ts` (stage/remove/discard/commit/shown URL/revoke); `own-photo-store.test.ts` › "save(bytes,type) puts and swaps"; `ProfilePhotoSection.test.tsx` › "pending preview and pending note; no saved/removed notice"; manual: upload → header avatar unchanged, footer "Unsaved changes" → Cancel restores → upload again → Save → header updates |
| 7a | Header: org chip ("ORGANIZATION" / org name) and an avatar menu with Profile, Refresh permissions, Sign out | `AppShellView.test.tsx` › "org chip has the caption and the name; switch chip is a button only with switchOrg"; "no sign-out or refresh button in the top bar"; `AvatarMenu.test.tsx` › "closed: trigger aria-expanded=false, no items"; "open: profile link (data-header-profile), refresh, sign out; no sign out with devToken; 44 px items" |
| 7b | Sidebar: Workspace / Me / Admin headings per tier, empty sections hidden | `nav.test.ts` › "navSectionsFor: user, manager, admin, pointsOn; empty sections dropped; order kept"; `AppShellView.test.tsx` › "headings only in the expanded sidebar (hidden md:block, sr-only in rail), none in the bottom bar" |
| 7c | ≥ 44 px targets, ≥ 4.5:1 text, real controls, selection not by hue alone, columns stack / controls wrap | Class assertions (`min-h-control` / `min-w-control`) in the tests above; `tokens.test.ts` pairs (disabled, readonly); `PixelLookPicker.test.tsx` and `PoseControls.test.tsx` › "selected has check icon / border weight"; `ProfileTabView.test.tsx` › "grid-cols-1, lg: 420px column"; manual responsive + keyboard pass |
| P2 | One accent (workspace-primary) for selection; green only for saved; section header with icon on every card; en-US copy; cookie count not inline | `PixelLookPicker.test.tsx` › "selection uses workspace-primary, no pixel-primary ring"; `PushCardView.test.tsx` › "header has the notifications icon"; `ProfileTabView.test.tsx` › "each card has an icon in its header"; `grep -n "colour\|organisation" src/ui/copy/portal.ts` returns nothing |
| — | Checks green | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` |

Manual pass (reviewer, `pnpm dev`, `/portal?tab=profile`, light and dark): 360×640, 768×1024, 1280×800 and a
landscape phone (640×360); scroll the options with the preview stuck under the header; Save label fully visible and
the Help FAB above the bar; unlock a pet (enough and short balance); photo upload → Cancel → upload → Save; keyboard
through the segmented controls, cards, avatar menu (Esc returns focus) and org chip; a screen reader reads card names.
Confirm Configurations: one variant visible and announced at each width (D147).

## Ming verification after merge
- Real phone (iOS Safari and Android Chrome): sticky preview + sticky save bar + bottom nav fit; the FAB sits above
  the bar with the safe-area inset.
- Confirm the defaults listed under Assumptions (disabled text colour, FAB lift, sidebar headings, D215 wording).

## Files to create / modify
No file matches a High path in `.claude/loop.config.md` (no `src/server/**`, no migrations, no config).

| File | Change | Required because | High path? |
|---|---|---|---|
| `src/styles/tokens.css` | Add `--color-disabled-bg` (#eceef1 / dark #2a2e38), `--color-disabled-fg` (#5f6877 / dark #a9b2c0), `--color-readonly` (#f1f3ee / dark #23262e) to `@theme static` (l.12-), `[data-theme="dark"]` (l.140-) and `:where([data-theme="light"])` (l.193-) | Disabled style, email field (tokens only: `AppShellView.test.tsx` "uses tokens only", `tokens.test.ts` parity) | no |
| `src/lib/color/tokens.test.ts` | TEXT_PAIRS (l.135) += `disabled-fg/disabled-bg`, `text-primary/readonly`, `text-secondary/readonly` | 4.5:1 constraint | no |
| `src/ui/Button.tsx` | `DISABLED` (l.10) → `disabled:cursor-not-allowed disabled:bg-disabled-bg disabled:text-disabled-fg disabled:border-border disabled:shadow-none`; borderless variants (`filled`, `pixel`, `text`, l.14-20) get `border border-transparent` so the disabled border causes no shift; `IconButton` (l.99) gets `disabled:cursor-not-allowed disabled:text-disabled-fg` (no fill on icon buttons) | P0 disabled style | no |
| `src/ui/kit.test.tsx` | Replace the `disabled:opacity-50` assertion (l.151) | P0 | no |
| `src/ui/FormFooterBar.tsx` | Opt-in `sticky?: boolean`: `data-slot="save-bar"`, `sticky bottom-0 z-10 bg-surface border-t shadow-card py-3 pe-16 md:pe-20 [@media(max-height:480px)]:static`; button group `flex flex-wrap justify-end gap-2` | P0 save bar; other routes unchanged (default false) | no |
| `src/ui/FormFooterBar.test.tsx` (new) | sticky vs default markup | AC 1a | no |
| `src/ui/HelpFab.tsx` | Root (l.68) adds `[body:has([data-slot=save-bar])_&]:bottom-[calc(--spacing(48)+env(safe-area-inset-bottom))] md:[body:has([data-slot=save-bar])_&]:bottom-24` (after the check-in rule so it wins on /portal) | P0 FAB never covers the bar | no |
| `src/ui/HelpFab.test.tsx` | Assert the save-bar rule | AC 1a | no |
| `src/lib/icons.ts` | Add `"warning"` (alphabetical, after `"volunteer_activism"`) | Push inline warning icon | no |
| `src/lib/session.ts` | `displayName?: string` on `Session` (l.6) | Header initials source | no |
| `src/lib/identity/flow.ts` | Ready `MeView` (l.68-77) gets `displayName?: string`; `viewForMe` (l.96-105) spreads `member.displayName` when present | Header initials from the existing `/api/me` read (no API change) | no |
| `src/lib/identity/dev-flow.ts` | Same field on the ready `DevView` (l.10-19) | Dev gate builds the same session | no |
| `src/lib/identity/flow.test.ts`, `src/lib/identity/dev-flow.test.ts` | displayName in ready view; absent without member | AC 2 | no |
| `src/ui/session.tsx` | `ShellActions.setDisplayName?: (name: string) => void` (l.6-10) | Header stays in sync after a name save | no |
| `src/ui/auth/AuthGate.tsx` | Session literal (l.256-265) adds `displayName`; actions (l.624-629) add `setDisplayName` that updates `view.session.displayName` when ready | AC 2 | no |
| `src/ui/auth/DevGate.tsx` | Session literal (l.129-138) adds `displayName`; actions (l.195) add `setDisplayName` | AC 2 in `pnpm dev` | no |
| `src/lib/nav.ts` | `NavSectionId = "workspace" \| "me" \| "admin"`, `NAV_SECTIONS` (workspace: dashboard, checkin, search, rooms, members; me: portal, missions; admin: devices, approvals, audit, configurations) and `navSectionsFor(tier, opts)` = `navItemsFor` rail items grouped, order of `navItemsFor` kept, empty sections dropped | P1 sidebar | no |
| `src/lib/nav.test.ts` | `navSectionsFor` cases | AC 7b | no |
| `src/ui/copy/shell.ts` | `navSections: { workspace: "Workspace", me: "Me", admin: "Admin" }`; `orgChip: { caption: "Organization", switchLabel: (org) => \`Switch organization, current: ${org}\` }`; `accountMenu: { open: "Account menu", close: "Close account menu" }` | D36 | no |
| `src/ui/AvatarMenu.tsx` (new) | Disclosure (HelpFab pattern, `HelpFab.tsx:38-61`): trigger `<button>` (Avatar 40 + RoleBadge from lg + `expand_more`, `aria-expanded`, `aria-controls`); panel `data-slot="avatar-menu-panel"` absolute right, holds name/email text, Profile `<Link data-header-profile>` (`portalTabHref("/portal","profile")`), Refresh permissions `<button>` (disabled without action), Sign out `<button>` (not rendered with `devToken`); all items `min-h-control`; closes on Esc (focus to trigger), outside pointerdown, focusout leaving the root, pathname change, item click; `initialOpen` test prop | P1 header | no |
| `src/ui/AvatarMenu.test.tsx` (new) | closed/open markup, devToken, 44 px | AC 7a | no |
| `src/ui/AppShellView.tsx` | Header: org chip outside the clipping wrapper (l.134-147; keeps the test at `AppShellView.test.tsx:29`) — a `<button>` when `actions.switchOrg`, else a static chip; caption `sr-only sm:not-sr-only` uppercase `text-caption text-text-secondary`; remove the top-bar Refresh / Sign out / profile link (l.190-215) and render `<AvatarMenu>` with `name={session.displayName ?? session.email.split("@")[0]}`; header class adds `has-[[data-slot=avatar-menu-panel]]:z-[35]` (as the notification panel, l.133). Sidebar (l.101-125): map `navSectionsFor` to `<div role="group" aria-labelledby>` per section, `contents md:flex md:flex-col md:gap-1`; heading `hidden md:block md:rail:sr-only`, rail separator `md:rail:border-t md:rail:border-divider` between sections | P1 header + sidebar, AC 2 | no |
| `src/ui/AppShellView.test.tsx` | Update header tests (l.53-76, 118-154, 228-245) for chip/menu; add initials and headings tests; add `displayName` to session literals | AC 2, 7a, 7b | no |
| `src/ui/NavGroup.tsx`, `src/ui/NavLink.tsx` | No change expected; verify only (D147). Touch only if the manual check finds a variant visible/announced at the wrong width, and record why | P0 Configurations check | no |
| `src/ui/portal/ProfileTabView.tsx` | Grid `grid-cols-1 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]` (l.43); `<FormFooterBar sticky …>` (l.58) | P1 columns, P0 bar | no |
| `src/ui/portal/ProfileTabView.test.tsx` | Column classes, sticky footer, headers with icons | AC 7c, P2 | no |
| `src/ui/portal/PersonalInfoCard.tsx` | Email `FilledInput` (l.79-87) gets `className` for `bg-readonly cursor-default` (lock trailing icon kept); check `FilledInput` forwards it, else wrap | P1 email | no |
| `src/ui/portal/MembershipCard.tsx` | Add `subtitle={copy.subtitle}` (one-line description) | P2 one header component | no |
| `src/ui/push/PushCardView.tsx` | `icon="notifications"` on the SectionCard; for `status === "server_off"` or `"unsupported"` return one inline warning instead of the card: `<p role="status" className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-tint p-3 text-label text-text-primary"><Icon name="warning" …/>{pushCopy.status[status]}</p>` | P1 push, P2 icon | no |
| `src/ui/push/PushCardView.test.tsx` | Inline warning for server_off/unsupported; icon otherwise | AC P1 push | no |
| `src/ui/portal/photo-draft.ts` (new) | Pure: `PhotoDraft = none \| replace{bytes,type,preview} \| remove`; `stagePhoto(prev, check, create)`, `stageRemove(prev, hasSaved)`, `discardPhoto(prev)`, `shownPhotoUrl(draft, savedUrl)`, `photoDirty(draft)`, `commitPhoto(draft, {save, remove})`; every replaced/discarded preview is returned for `revoke` | Kept decision: photo joins the manual save | no |
| `src/ui/portal/photo-draft.test.ts` (new) | Pure tests | AC 6 | no |
| `src/ui/portal/own-photo-store.ts` | Add `save(bytes, type)` = put + swap (the second half of `upload`, l.47-58); `upload` calls it | Commit prepared bytes on Save | no |
| `src/ui/portal/own-photo-store.test.ts` | `save` tests | AC 6 | no |
| `src/ui/portal/useOwnPhoto.tsx` | Expose `save(bytes, type)` on `OwnPhoto` (l.14-17, 53-57) | Commit path | no |
| `src/ui/portal/ProfilePhoto.tsx` | Becomes a controlled view: props `draft`, `onStage(file)`, `onStageRemove()`, `formBusy`; staging runs `preparePhoto` (busy "processing") and never calls `upload`/`remove`; errors via `photoErrorMessage` | AC 6 | no |
| `src/ui/portal/ProfilePhotoSection.tsx` | Show `shownPhotoUrl`; busy only "processing"; a pending note (`copy.photo.pendingNew` / `pendingRemove`) instead of saved/removed notices; inputs disabled while the form saves | AC 6 | no |
| `src/ui/portal/ProfilePhotoSection.test.tsx` | Update | AC 6 | no |
| `src/ui/portal/ProfileTab.tsx` | Own `photoDraft` state; `dirty ||= photoDirty` (l.133); `saveAll` adds `commitPhoto` to the `Promise.all` (l.156-159), failure keeps the draft and adds the message to `errors` (l.180-188); `cancel` (l.172) discards + revokes; revoke on unmount; after a saved name call `useShellActions().setDisplayName?.(value)` (l.164-167) | AC 2, 6 | no |
| `src/ui/portal/PixelLookPicker.tsx` | Accent: `swatchClass`/`cardClass` (l.21-25) `ring-workspace-primary`/`border-workspace-primary`, `has-[:checked]:border-2`; check icons (l.128, 174) `text-workspace-primary`; title icon (l.253) workspace-primary; `Pill` (l.254) tone neutral. Swatch `<label title={name}>` (l.108). Card radios always set `aria-label` (name, or `ownedName`, `copy.none`/`copy.noPet` for the empty card). Cards rendered through `LookOptionCard`; remove the detached price/Unlock block (l.177-211) and the inline balance line (l.302-307; keep the failed + retry and the notice). Options wrapper (l.320-323) `@container` parent + `grid grid-cols-1 gap-3 @lg:grid-cols-2`, pet fieldset `@lg:col-span-2` | P0 names, P1 pet/lock + grid, P2 accent/swatches/cookies | no |
| `src/ui/portal/LookOptionCard.tsx` (new) | Hook-free card: free/owned → `<label>` + sr-only radio (as today); locked (`o.lock`) → `<button type="button" aria-label={shop.lockedName(name, price)} onClick={() => onUnlock(id)} disabled={locked}>` with `border-dashed`, art `opacity-50` (art only), pill `inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface px-2 text-caption text-text-primary` with `lock` icon + `CookieIcon` + price; worn-but-unowned priced item (price, no lock, not owned): a bordered card wrapper holding the radio label (price pill without lock, `keepHint`) and a compact in-card "Unlock" `Button` (min-h-control) | P1 in-card lock, AC 5 | no |
| `src/ui/portal/LookOptionCard.test.tsx` (new) | Call the component as a function and invoke `onClick`; static markup for classes and names | AC 3a, 5 | no |
| `src/ui/portal/PixelLookPicker.test.tsx` | Rewrite tests at l.59, 199-270 for in-card lock; add name/UUID, swatch title, accent, no balance line, grid classes | AC 3, 5, P2 | no |
| `src/ui/portal/PoseControls.tsx` (new) | Two `<fieldset>` + `<legend>` ("Pose", "Facing") of sr-only radios in labels over `PREVIEW_POSES` / `PREVIEW_DIRS`; segments `min-h-control min-w-control flex-1`, container `flex flex-wrap gap-1`; selected `border-2 border-workspace-primary font-semibold` + check icon; `onChange({...pose, anim})` / `({...pose, dir})` | P1 pose picker | no |
| `src/ui/portal/PoseControls.test.tsx` (new) | Markup + handler | AC 4 | no |
| `src/ui/portal/LookStage.tsx` | Root (l.49) `sticky top-0 z-10 shadow-card [@media(max-height:480px)]:static` (opaque `bg-tile` kept); replace `<LookGrid>` (l.71) by `<PoseControls>`; below `sm` show only a 2x preview (`preview(2)` `sm:hidden`, 4x and 1x `hidden sm:flex`); `mapsCaption` `hidden sm:block` | P1 sticky preview; phone height | no |
| `src/ui/portal/LookStage.test.tsx` | Update (no grid; segmented controls; sticky classes) | AC 4 | no |
| `src/ui/portal/LookGrid.tsx`, `src/ui/portal/LookGrid.test.tsx` | Delete | Replaced by PoseControls | no |
| `src/ui/portal/PreviewCanvas.tsx` | No change (scale `2` is already allowed) | — | no |
| `src/ui/portal/pixel-look-preview.test.ts` | Mapping table test for `poseOfCell` | AC 4 | no |
| `src/ui/portal/pixel-look-state.ts` | `chooseOffered(s, id)`: the key whose offered list holds `id`, then `choose` (refuses locked / busy like `choose`, l.236-247) | Select after unlock | no |
| `src/ui/portal/pixel-look-state.test.ts` | `chooseOffered` cases (top, pet, still locked, busy, unknown id) | AC 5 | no |
| `src/ui/portal/wardrobe-shop-state.ts` | `ShopEffects.select: boolean` (l.69-80); true for `r.ok` and `already_unlocked` (l.96-110) | Select after unlock, testable | no |
| `src/ui/portal/wardrobe-shop-state.test.ts` | `select` per outcome | AC 5 | no |
| `src/ui/portal/usePixelLook.ts` | `confirmUnlock` (l.134-139): when `effects.select`, `setState(p => chooseOffered(withShop(p, …), item.id))` in the same update | AC 5 | no |
| `src/ui/portal/WardrobeUnlockDialog.tsx` | No change (already shows the short-balance reason and disables confirm, l.34, 55) | — | no |
| `src/ui/copy/portal.ts` | en-US: "Hair color" (l.170), "organization" (l.190); photo hint (l.141) drops "Photo changes save right away." → "Your new photo is kept when you save changes."; add `photo.pendingNew` ("New photo, not saved yet."), `photo.pendingRemove` ("Your photo will be removed when you save."); remove `photo.saved/removed/uploading/removing`, `shop.balance/balanceLoading/unlockLabel` and `gridLabel/cellUnavailable` once unused; add `character.poseLegend: "Pose"`, `facingLegend: "Facing"`; `membership.subtitle` ("Your organization and role in simap.") | D36, P2 locale | no |
| `work/decisions.md` | New row (next free number, D215 today): in-card unlock (amends PTS-09/VIS-08 wording), photo joins the manual save, disabled text #5f6877 instead of the mockup #9aa3b0 for 4.5:1 | Rule 1 / ticket Scope | no |
| `docs/spec-v1.md` | PTS-09 (l.2783-2784) and VIS-08 (l.2579-2580): append "(D215: the Unlock action is the locked item's card; the confirm shows a short balance and stays disabled)" | Spec stays the source of truth | no |

## Data model / migration
None. No schema, seed or look-model change (`PixelLookV2`, `PoseCell`, unlock API unchanged).

## API contract
None. `displayName` is read from the existing `GET /api/me` answer (`member.displayName`); no endpoint, request or
response change.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `src/ui/kit.test.tsx` › "disabled style: tokens, border, not-allowed, no opacity" (Button every variant, IconButton) | 1b |
| `src/lib/color/tokens.test.ts` › existing AA loop with the new pairs; parity tests cover the 3 blocks | 1b, 7c |
| `src/ui/FormFooterBar.test.tsx` › "default is in flow (no sticky, no data-slot)"; "sticky: data-slot=save-bar, sticky bottom-0, bg-surface, end padding, buttons flex-wrap"; "Save label rendered in full while busy/idle" | 1a |
| `src/ui/HelpFab.test.tsx` › "lifts above a save bar via body:has([data-slot=save-bar]) on phone and md" | 1a |
| `src/lib/identity/flow.test.ts` › "ready view carries member.displayName; super admin without member has none" | 2 |
| `src/lib/identity/dev-flow.test.ts` › "dev ready view carries displayName" | 2 |
| `src/ui/AppShellView.test.tsx` › "header avatar initials from displayName (Vietnamese name 'Minh Châu' → MC, email mo@… ignored); falls back to the email local part" | 2 |
| `src/ui/AppShellView.test.tsx` › "org chip: caption Organization + org name; a button named 'Switch organization, current: X' only with switchOrg; outside the clipping wrapper" | 7a |
| `src/ui/AppShellView.test.tsx` › "no Sign out or Refresh permissions button in the top bar; the avatar menu trigger is there" | 7a |
| `src/ui/AppShellView.test.tsx` › "sidebar headings per tier: user (Workspace, Me), manager (Workspace, Me, Admin), admin; headings hidden md:block and sr-only in rail; bottom bar has no visible heading" | 7b |
| `src/ui/AvatarMenu.test.tsx` › "closed: aria-expanded=false, no panel"; "open: profile link with data-header-profile and the profile href, Refresh permissions, Sign out, each min-h-control"; "devToken: no Sign out"; "missing actions: buttons disabled" | 7a, 7c |
| `src/lib/nav.test.ts` › "navSectionsFor: user → workspace [checkin, search], me [portal]; pointsOn adds missions; manager → admin [devices, approvals]; admin → + audit, configurations; empty sections dropped" | 7b |
| `src/ui/portal/pixel-look-preview.test.ts` › "poseOfCell: each of 4 poses x 3 dirs gives the old grid frame (stand 0, walk 0, sit 0, type 1)" | 4 |
| `src/ui/portal/PoseControls.test.tsx` › "two fieldsets with legends Pose and Facing, 4 and 3 radios, checked = current pose"; "selected segment has the check icon and border-2"; "onChange of a pose keeps dir; of a facing keeps anim" (call the component as a function, invoke the input's onChange) | 4, 7c |
| `src/ui/portal/LookStage.test.tsx` › "sticky top-0 with an opaque background; PoseControls render; no 'Poses and directions' grid" | 4 |
| `src/ui/portal/LookOptionCard.test.tsx` › "free card: radio aria-label = name"; "owned: 'X, owned'"; "locked: a type=button named 'X, locked, 100 cookies', border-dashed, opacity only on the art, pill with lock + price text, no radio"; "locked onClick → onUnlock(id)"; "locked disabled while saving"; "worn-unowned: radio selectable, price pill without lock, keep hint, in-card Unlock button" | 3a, 5 |
| `src/ui/portal/PixelLookPicker.test.tsx` › "every radio has an aria-label, none matches a UUID (Hair style, Top, Headwear, Face, Pet)" | 3a |
| `src/ui/portal/PixelLookPicker.test.tsx` › "swatch label has title=name and the input aria-label=name" | 3b |
| `src/ui/portal/PixelLookPicker.test.tsx` › "selection uses workspace-primary ring/border and a check icon; no pixel-primary ring" | P2, 7c |
| `src/ui/portal/PixelLookPicker.test.tsx` › "shop on: no 'You have N cookies' line; balance failed still shows Try again; no Unlock button outside a card" | 5, P2 |
| `src/ui/portal/PixelLookPicker.test.tsx` › "options grid: grid-cols-1 and @lg:grid-cols-2 inside an @container" | 7c |
| `src/ui/portal/wardrobe-shop-state.test.ts` › "settleUnlock: select true for ok and already_unlocked, false otherwise" | 5 |
| `src/ui/portal/pixel-look-state.test.ts` › "chooseOffered: once owned, picks a top/pet into its key; refuses a still-locked id, an unknown id and while busy" | 5 |
| `src/ui/portal/photo-draft.test.ts` › "stagePhoto ok → replace + preview, returns the previous preview to revoke"; "stagePhoto error → draft unchanged + code"; "stageRemove with a saved photo → remove; with only a pending photo → none + revoke"; "discardPhoto → none + revoke"; "shownPhotoUrl: preview / null / saved"; "commitPhoto calls save or remove once; failure keeps the draft; none → no call" | 6 |
| `src/ui/portal/own-photo-store.test.ts` › "save(bytes,type) puts once and swaps the URL; failure keeps the old URL; after dispose no swap" | 6 |
| `src/ui/portal/ProfilePhotoSection.test.tsx` › "pending new: preview shown and the pending note; pending remove: initials + note; no 'Photo saved.' notice; hint no longer says 'save right away'" | 6 |
| `src/ui/portal/ProfileTabView.test.tsx` › "grid-cols-1 and lg 420px column"; "footer is the sticky save bar"; "Personal, Membership and Push headers have an icon" | 1a, 7c, P2 |
| `src/ui/push/PushCardView.test.tsx` › "server_off and unsupported: one inline warning with the warning icon and one sentence, no card, no buttons"; "other statuses: card with the notifications icon" | P1 push, P2 |

## Approach
Each step ends with `pnpm typecheck && pnpm test` green; commit per step (`SIM-225: …`).

1. **Tokens + Button disabled** (tokens.css, tokens.test, Button, kit.test). Shared fix on every route (ticket scope).
2. **Save bar + FAB** (FormFooterBar `sticky`, HelpFab rule, ProfileTabView passes `sticky`, tests). The bar is a
   sticky child of `<main>` (the scroll container, `AppShellView.tsx:220-224`); no ancestor between them sets
   overflow (`page-content`, `Card`, `PortalTabs` checked).
3. **Display name in the session** (session.ts, flow.ts, dev-flow.ts, session.tsx, AuthGate, DevGate, tests). R1:
   all of it is lib/ui; no server import.
4. **Header: org chip + AvatarMenu** (AvatarMenu new, AppShellView, shell copy, tests).
5. **Sidebar sections** (nav.ts `navSectionsFor`, AppShellView, tests). Tier hiding stays UX only (SYS-01). Verify
   the three Configurations variants by hand (D147); no change unless one is visible or announced by mistake.
6. **Photo joins the manual save** (photo-draft new, own-photo-store `save`, useOwnPhoto, ProfilePhoto,
   ProfilePhotoSection, ProfileTab, copy, tests). Object URLs revoked on replace, discard, commit and unmount.
7. **Pose controls + sticky stage** (PoseControls new, LookStage, delete LookGrid, preview mapping test).
   `PixelLookPicker` keeps the `PoseCell` state (`PixelLookPicker.tsx:94`); `top-0` is correct because the header is
   outside the scroll container (the consultants' "header height" offset would leave a 64 px gap).
8. **In-card lock + select after unlock** (LookOptionCard new, PixelLookPicker, wardrobe-shop-state `select`,
   pixel-look-state `chooseOffered`, usePixelLook, tests). Locked items are buttons, not radios: they cannot be
   selected, and a button avoids the arrow-key problem the frontend consult raised (a non-disabled locked radio would
   open the dialog on every arrow press).
9. **Picker names, swatches, accent, grid, cookie line** (PixelLookPicker, tests).
10. **Columns, email, section headers, push inline** (ProfileTabView, PersonalInfoCard, MembershipCard,
    PushCardView, icons.ts, tests).
11. **Copy sweep** (portal.ts en-US, unused keys removed; `pnpm typecheck` finds leftovers).
12. **Decision + spec note** (decisions.md row, spec PTS-09/VIS-08 one-liners). Use the next free D number at commit
    time (D215 today).
13. Run all Checks (`pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build`), then the
    manual pass above; note results in `impl-log.md`.

Rules: R1 (only `src/lib` and `src/ui` change; new lib code is pure), R3 (no config), R4 (file list above; anything
else goes to follow-ups), R5 (tests above), R6/R7 untouched (no server code). Domain focus: the initials test uses a
Vietnamese name with diacritics; empty `displayName` falls back to the email local part.

## Specialist input used
- frontend-developer: adopted displayName via `viewForMe` + Session (no new API); PoseControls replacing LookGrid;
  select-after-unlock in `confirmUnlock`; remove the inline balance line; deferred photo with stage/commit/discard
  and blob revocation; disclosure (not `role=menu`) for the avatar menu; `navSectionsFor`; opt-in sticky
  `FormFooterBar`; `data-slot` + `body:has` FAB rule; tokens for disabled; transparent border to avoid shift.
  Adjusted: locked cards become buttons instead of non-disabled radios (avoids the arrow-key risk it raised);
  header-name refresh via a `setDisplayName` shell action rather than a new provider; sticky `top-0` instead of
  header height (header is outside `<main>`).
- ux-architect: adopted disabled tokens with #5f6877 / dark values; `--color-border-strong` for the lock pill border;
  segmented controls as fieldset/legend radios with border + check + weight; dimming the art only; rail headings
  sr-only with a divider, no headings in the bottom bar; container query for the 2-column option grid; landscape
  fallback (sticky off below 480 px height); compact phone stage. Rejected: hiding the FAB (Ming's default is lift);
  character card first when stacked (no source asks for a reorder; DOM order kept); `role=menu` for the avatar menu
  (disclosure is simpler and needs no arrow-key model).

## Assumptions
For Ming to confirm in the PR (defaults applied because Ming said "Run SIM-225 now"):
- Disabled text is `#5f6877` (light, ≈4.8:1 on `#eceef1`) and `#a9b2c0` on `#2a2e38` (dark), not the brief's
  `#9aa3b0` (≈2.2:1), to meet the ticket's 4.5:1 constraint. Icon buttons get the grey text but no grey fill.
- Save bar sticky only on the Profile tab (opt-in prop); the Help FAB is lifted above it (not hidden) and the bar
  keeps end padding.
- Sidebar headings show only in the expanded desktop sidebar; the rail gets dividers (headings sr-only); the bottom
  bar shows no headings. Because entries are grouped, a Manager/Admin's bottom bar order changes slightly (Devices
  and Approvals now follow My Portal/Missions). Home (`checkin`) sits under Workspace; Managers see the "Admin"
  heading over Devices and Approvals, as the ticket lists them.
- Option grid: 1 column until the card body is ≥ 32 rem (container query `@lg`), 2 columns above; the Pet group
  spans both.
- In-card unlock is recorded as a new decision (D215 or next free) with a one-line note in PTS-09 and VIS-08. A
  locked card always opens the confirm; a short balance shows the reason there and the confirm stays disabled.
- A priced item worn before it was priced (selectable, not owned) keeps a compact Unlock button inside its card,
  since a selectable card cannot also be the buy action; no Unlock button sits outside a card.
- The push inline warning covers `server_off` and `unsupported` (both mean push cannot be used here); `denied` and
  `ios_home_screen` keep the card because the member can act on them.
- en-US for copy on the touched screens only (`portal.ts`); the Admin Characters copy ("colour") is untouched.
- The header avatar name updates through a `setDisplayName` shell action after a successful name save; the session
  object is replaced, as `AuthGate.tsx:186` already does for the org name.
- No hotspot: the only other open tickets (GAME-043 IN_PROGRESS, SIM-224 PLANNING) do not list these files.
  `work/decisions.md` may need a renumber if another ticket takes D215 first.
- No API, schema or look-model change; `displayName` comes from the existing `/api/me` read.

## Blocking questions
None.

## Split proposal
None (Ming chose one ticket; the 13 steps above are the review slices).
