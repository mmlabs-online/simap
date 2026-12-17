# Consult — frontend-developer (SIM-225)

## Findings

**Header initials**
- Header avatar: `src/ui/AppShellView.tsx:211` `<Avatar name={session.email.split("@")[0]} …>`. Profile card uses `savedName` (display name) at `ProfileTab.tsx:212`. `Avatar` computes initials via `initials()` from `@/lib/format` (`Avatar.tsx:49`).
- `AuthGate` already reads `/api/me` and builds `Session` from it (`AuthGate.tsx:330`, `:256-265`). `viewForMe` (`src/lib/identity/flow.ts:96-105`) has `member.displayName` but drops it for the "ready" view. `Session` (`src/lib/session.ts:6`) has no name field.
- No new API needed: add optional `displayName` to the ready `MeView` and `Session`, pass into `Avatar` in the shell with email-local-part fallback. Touches `flow.ts`, `session.ts`, `AuthGate.tsx:256`.
- After a name save the session copy is stale: `saveName` in `ProfileTab.tsx:135` has the new value — needs a way to update the session name (setter on shell actions or a tiny provider like `OwnPhotoProvider`).
- Add `displayName` to test session literals (`AppShellView.test.tsx`).

**Sticky preview + segmented controls**
- Preview lives in `LookStage` (`LookStage.tsx:48-78`): 4x + 1x canvases plus `LookGrid` (12 tiles, `LookGrid.tsx:49-87`). `PixelLookPicker` owns `pose` state (`PixelLookPicker.tsx:94`).
- Keep `PoseCell {dir, anim}` as state; `poseOfCell` (`pixel-look-preview.ts:91`) maps to a frame (walk 0, type 1) — mapping test trivial.
- Replace `LookGrid` with a new `PoseControls` component: two `role="radiogroup"` segmented controls (real radio inputs in labels) over `PREVIEW_POSES` and `PREVIEW_DIRS`; `copy.poses` / `copy.dirs` exist.
- Delete `LookGrid.tsx` + `LookGrid.test.tsx`; `LookStage` loses the import; caption wording changes.
- Stage wrapper `sticky top-[calc(var(--header-h))] z-10`; header is `h-16` (`AppShellView.tsx:133`).
- Sticky can silently fail: scroll container is `<main … overflow-auto>` (`AppShellView.tsx:223`) — fine as the sticky ancestor — but `SectionCard` or any wrapper with `overflow-hidden` breaks it; `LookStage` has `overflow-hidden` itself (fine, it is the sticky element). Check `SectionCard.tsx` for overflow.
- Sticky block needs solid bg (`bg-surface`) and z lower than the header (`z-[5]`).
- On phones the sticky block takes a lot of height: smaller canvas below `sm`, or only the 4x canvas.

**Option groups and radio names**
- 2-col grid goes on the `<div className="flex flex-col gap-3">` at `PixelLookPicker.tsx:320`.
- Swatches already set `aria-label={name}` (`:116`) from `o.name`; "Pants 1" names come from seed data. Add `title={name}` on the `<label>`.
- Card radios set `aria-label` only for locked/owned (`:148-154`); otherwise the name falls back to label text. The UUID name is likely from the `<canvas>`/`PreviewCanvas` content or the empty "none" card — verify in the DOM.
- Set `aria-label` explicitly on every card radio: item name + "locked, N cookies"/"owned" where it applies.

**In-card lock / unlock**
- Today a priced item is a `<div className="flex w-32 …">` with label, price line, tonal Unlock `Button`, reason line (`:177-210`); radio `disabled` when `o.lock` (`:147`).
- Redesign: drop the wrapper and Button; put a `🔒 100` pill inside the label; dashed border + dimmed art when `o.lock`. Radio focusable and NOT disabled when locked; `onChange` for a locked item calls `p.onUnlock(o.id)` instead of `onChoose` (a disabled radio can't open the dialog). The `locked` (saving/loading) flag still disables all radios.
- `WardrobeUnlockDialog` is already a sibling of the form (`ProfileTab.tsx:252`); `onClose`/`onConfirm`/`check` unchanged. "Not enough cookies" reason already shows in the dialog (`WardrobeUnlockDialog.tsx:55`).
- Gap: after a successful unlock the item must be selected in the draft. `confirmUnlock` (`usePixelLook.ts:121-140`) calls `settleUnlock` and reloads owned/lists but does not `choose`. Add post-success `choose(key, item.id)`; the confirm item needs its key (lookup in groups).
- `unlockCheck`/`checkReason` stay for the dialog.
- Remove the inline balance line (`PixelLookPicker.tsx:303-306`); keep retry + notice.

**Deferred photo upload**
- Today `ProfilePhoto.tsx:55-68` calls `photo.upload(file)` / `photo.remove()` on pick; both write through the shared store (`own-photo-store.ts:47-67`), which swaps the shell avatar URL immediately. `ProfileForm` knows nothing about the photo.
- Plan: a pending slice in `useOwnPhoto`/store — `stage(file)` runs `preparePhoto` (client validation/resize, `profile-photo.ts`) and makes a local preview blob URL; `stageRemove()` marks removal; `commit()` runs put/remove then swaps; `discard()` revokes the preview. `ProfilePhotoSection` shows the pending preview; the shell keeps the saved URL until commit. Lift pending into `ProfileForm`: `dirty ||= photoPending`; `saveAll` adds the photo commit to the `Promise.all` at `ProfileTab.tsx:156`; `cancel` calls `discard`; photo errors join `errors` for `footerStatus`.
- `ProfilePhoto` / `ProfilePhotoSection` get onPick/onRemove props that stage instead of upload; the existing "saved" notice goes away.
- `useOwnPhoto.upload(file, onUploading)` can stay for `commit`. Keep `own-photo-store.test.ts` / `ProfilePhotoSection.test.tsx` mostly valid; add stage/commit/discard tests.

**Avatar dropdown a11y**
- No menu component exists. `HelpFab.tsx:38-61` is a disclosure with Esc, outside click, focus return — copy the pattern.
- Disclosure button (`aria-expanded`, `aria-controls`; `aria-haspopup="menu"` only with arrow keys). Simpler/safer: disclosure with real `<Link>` (profile) and `<button>` items, not `role=menu`.
- 44px targets; close on Esc, outside click, focusout, navigation. `refreshPermissions` / `signOut` can be undefined (disabled today, `AppShellView.tsx:194,201`); `signOut` hidden with a dev token (`:196`) — keep.
- Dropdown z above the header (`z-[5]`); header is its own stacking context.
- Keep the profile `Link`'s `data-header-profile` inside the menu.

**Org chip**
- `AppShellView.tsx:140-146` org name span, `:162-168` switch IconButton. Wrap both in a chip with an "ORGANIZATION" label; the switch stays a button with an accessible name including the org name.

**Sidebar headings**
- `navItemsFor()` returns a flat list (`nav.ts:141`), mapped at `AppShellView.tsx:101-125`. 12 entries, not 11: Home (`checkin`) first for users. Devices is `minTier: manager` (`nav.ts:103`); keep tier hiding.
- Add `NAV_SECTIONS` to `nav.ts` (`{id: "workspace"|"me"|"admin", items: NavId[]}`) and `navSectionsFor(tier, opts)` returning non-empty sections; headings in `shellCopy`.
- Headings desktop-only (`hidden md:block`); bottom bar (`flex-col-reverse` below md) no headings; nothing in the 64px rail (`md:rail:`) — divider instead.
- The three NavGroup variants are by design; the mobile one already uses `hidden`/`md:hidden`.
- Tests: `AppShellView.test.tsx` (31 nav matches), `NavGroup.test.tsx`, any `nav.test.ts`.

**Button disabled**
- `Button.tsx:10` `DISABLED = "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"`, shared by `Button` and `IconButton`. `kit.test.tsx:151` asserts `disabled:opacity-50` — update.
- Replace with tokens (`--color-disabled-bg`, `--color-disabled-fg` in `tokens.css`, with dark values).
- Contrast: `#9aa3b0` on `#eceef1` ≈ 2.2:1 — flag to Ming.
- Borderless variants (`filled`, `text`) need a border when disabled → 1px layout shift; use an inset ring or always-on transparent border.
- Other `disabled:opacity-50` copies (`HelpFab.tsx:14`, `SeatOverlay.test.tsx:380`, `MapItemCard.test.tsx:54`) are not in scope.

**Save bar and HelpFab**
- `FormFooterBar.tsx:32` is in flow, not sticky — the "sticky save bar" is new. HelpFab (`HelpFab.tsx:68`) is `fixed right-4 bottom-[calc(20·4px+safe-area)]` below md, `md:right-6 md:bottom-6`, `z-30`.
- Recommended: sticky `bottom-0` bar inside `<main>` with right padding ≥ FAB + gap; mark it `data-slot="save-bar"` and add `body:has([data-slot=save-bar])_&` to HelpFab (like the existing check-in rule) to lift or hide it.
- `FormFooterBar` is shared: add an opt-in `sticky` prop so other routes don't change.

**Other**
- `PushCard.tsx` / `PushCardView.tsx`: single inline warning when push is unsupported (tests in `PushCardView.test.tsx`).
- `SectionCard` is the shared section header: add the icon via `titleAdornment` in Push, Personal info and Membership if missing.
- Email field: `bg-[#f1f3ee]` (as a token) in `PersonalInfoCard.tsx`.
- Copy: `portal.ts` "colour" → "color" (Grep for `colour`). `ProfileTabView` columns → `lg:grid-cols-[minmax(0,420px)_1fr]`.

## Recommendations
1. Order: Button/tokens → FormFooterBar + HelpFab → Session `displayName` → photo draft → picker (stage, pose controls, in-card lock, grid) → header menu + sidebar → P2 copy sweep.
2. Reuse `usePixelLook.choose` and `confirmUnlock`; add select-after-unlock.
3. Record the PTS-09/VIS-08 in-card unlock as a decision.

## Risks
- Sticky fails if an ancestor between it and `<main>` sets overflow; manual scroll check needed.
- Locked radio no longer `disabled`: arrow keys select-on-focus (`onChange`) and could open the dialog repeatedly — handle via click/Space/Enter or a guard, and test.
- Deferred photo commit failing after name/look saved = partial save: per-part error, keep photo pending on failure.
- Blob URL leaks: revoke on discard, commit and unmount.
- Shared Button/HelpFab/shell edits alter every route; class-asserting tests (`kit.test.tsx:151`) need updates.

## Existing tests to update
`src/ui/kit.test.tsx:151`, `AppShellView.test.tsx`, `NavGroup.test.tsx`, `HelpFab.test.tsx`, `portal/PixelLookPicker.test.tsx`, `portal/LookStage.test.tsx`, `portal/LookGrid.test.tsx` (delete/replace), `portal/ProfileTabView.test.tsx`, `portal/ProfilePhotoSection.test.tsx`, `push/PushCardView.test.tsx`, `portal/WardrobeUnlockDialog.test.tsx` (probably unchanged), `own-photo-store.test.ts` (extend).

## Open questions
- Is 4.5:1 required for the disabled style (`#9aa3b0` on `#eceef1` ≈ 2.2:1)?
- Hide the HelpFab while the save bar shows, or lift it?
- Sticky save bar for every `FormFooterBar` user or only the Profile tab?
- Home (`checkin`) goes under Workspace? Users don't see Devices (Manager+)?
- A `needsProfile` member has no shell, so the display-name fallback matters only before a name is set.
