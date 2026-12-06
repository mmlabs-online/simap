## Findings

**Nav model (`src/lib/nav.ts`)**
- The model is a flat `NavItem[]` (`nav.ts:20-27`, `:32-72`). Each item has `id`, `href`, `icon`, `minTier` and `placement`. `navItemsFor` filters by tier (`:75-87`). `isActive` is a prefix match on `href` (`:94-97`).
- `NavId` (`:4-18`) is used in four other places:
  - `shellCopy.nav` is `satisfies Record<NavId,string>` (`src/ui/copy/shell.ts:55-70`).
  - `badges` and `badgeLabels` are `Partial<Record<NavId,…>>` (`AppShellView.tsx:39,41`).
  - `badge.byNav` (`shell.ts:102-105`).
  - Tests: `copy.test.ts:28-29` requires a label for every `navItemsFor("admin")` id. `icons.test.ts:11` requires every item's icon to be in `ICON_NAMES`.
- `nav.test.ts` has hard-coded lists that will break:
  - the admin count of 13 (`:36`);
  - the admin rail order (`:59-74`);
  - the per-id admin-only tests for `deviceTypes`, `mapItems` and `characters` (`:44-58`).
- `AppShellView.test.tsx` also has hard-coded lists:
  - the "12 links" test with its `hrefs` list (`:156-167` onward);
  - the `nav-indicator` count test (`:419-425`);
  - the nav control-scale test (`:401-410`);
  - the rail tooltip and `sr-only` test (`:530-542`).
- Nav items render as `<Link>` only (`AppShellView.tsx:84-135`). Every `<a>` has an `aria-current`, an indicator span, a label span and a CSS-only tooltip span (`:117-126`).
- **The rail is CSS-only.** It is the `rail` custom variant on `html[data-nav=collapsed]` or `html:not([data-nav])` below 1280px (`globals.css:21-32`). `AppShellView` has no JS state for it. `SidebarToggle` reads the state itself via `matchMedia` and `dataset.nav` (`SidebarToggle.tsx:18-31`). This drives the design below.
- `AppShellView` is a server-renderable presentational component with no `"use client"`, and its tests use `renderToStaticMarkup`. Interactive pieces are separate client components, as with `SidebarToggle` and `HelpFab`.
- A ready pattern for the popover exists in `HelpFab.tsx:34-57`:
  - a `pointerdown` handler outside the root closes it;
  - Escape closes it and returns focus to the trigger;
  - a pathname change closes it;
  - the trigger carries `aria-expanded` and `aria-controls`.
- `TabBar` (`TabBar.tsx`) is for tabs, not nav, and is not reusable here. `tab-keys.nextTabIndex` could be reused for arrow keys in the menu.
- No `/configurations` or theme page exists yet. The `(app)` folder has `device-types`, `map-items` and `characters`, and each page is a one-liner such as `<DeviceTypesPage />` (`device-types/page.tsx:3-5`). `src/ui/index` re-exports the page components, so the new page should follow that.

## Recommendations

1. **Model (AC1, AC2).**
   - Add `NavId` values `configurations` and `theme`.
   - Add an optional `children?: readonly NavItem[]` field on the `configurations` item (`minTier: "admin"`, `placement: "rail"`, `href: "/configurations"`).
   - Make the four children `deviceTypes`, `mapItems`, `characters` and `theme`. Give them `placement: "rail"` and the existing hrefs, and add `theme` at its SIM-139 path.
   - Remove the three old top-level entries.
   - Keep `navItemsFor` returning top-level items only, so `AppShellView`'s `placement === "rail"` filter and the `checkin`/`dashboard` remap in `navItemsFor` are unaffected.
   - Export `isGroupActive(item, pathname)`, which is true if any child is active or the group's own `/configurations` href is active. The sidebar auto-opens when this is true. `isActive(group)` itself can stay the prefix match, because `/configurations` is not a prefix of the child URLs.
   - Do not restructure `NavId` into a tree. Keeping child ids in `NavId` keeps the `shellCopy.nav` and `byNav` typing working.

2. **Copy.**
   - Add labels for `configurations` and `theme` to `shell.ts:55-70`.
   - Add `shellCopy.configurations` with a group toggle `aria-label`, a menu label and the cards-page title and descriptions.
   - Add an icon for the group. `category` and `palette` are already taken, so a new one such as `settings` or `tune` is needed. It must be added to `ICON_NAMES` (`src/lib/icons.ts`), and `icons.test.ts` will check it. Verify whether the icon font or subset needs regenerating.

3. **Rendering split: three DOM variants, CSS-selected.** Because rail state is CSS-only, render the group in a client component, for example `NavGroup.tsx`. It renders both the expanded and the rail form and lets `md:rail:` classes choose between them. That avoids a hydration mismatch and any JS knowledge of the rail.
   - **Expanded sidebar (md and up, not rail).**
     - The group header is a `<button aria-expanded aria-controls>` with the same classes as a nav link. Add a chevron icon.
     - The sub-list is a `<ul>` of `<Link>` items, indented (for example `md:pl-9`).
     - Initial `open` is `isGroupActive`. Re-open when the pathname changes into a child.
     - The group indicator and `aria-current` go on the active child only. The group header shows the indicator and bold text when a child is active, but with no `aria-current`.
     - This keeps the test "one `aria-current`" (`AppShellView.test.tsx:156`) true.
     - Hide the sub-list in rail with `md:rail:hidden`.
   - **Rail (md:rail).**
     - The same header button acts as the icon trigger.
     - Its label stays as `sr-only` text (as at `AppShellView.tsx:117`), which is the accessible name. Add `aria-haspopup="true"` and `aria-expanded`.
     - Use a separate rail-only `<ul>` (`hidden md:rail:block`), absolutely positioned at `left-full top-0 ml-2 z-20` as a flyout, in the same way as the existing tooltip (`:120-126`).
     - Because the nav has `md:rail:overflow-visible` (`:68`), the flyout is not clipped. `md:rail:short:overflow-y-auto` would clip it on short viewports, so use `position: fixed` computed from the trigger's rect, or a portal, for that case. Flag this for plan review.
     - A11y: use a plain disclosure (a list of links), not `role="menu"`. Do not use `role="menu"`, because it requires the full roving-arrow-key contract. The accessible name is the group label via `aria-label` on the list or `aria-labelledby`.
     - Focus: moves to the first link on open when the open came from the keyboard; Tab and Shift+Tab move through the links. Optionally add ArrowUp/ArrowDown with `nextTabIndex`.
     - Close on Escape (return focus to the trigger), on `pointerdown` outside, on navigation, and on focus leaving the container. Copy the `HelpFab.tsx:41-57` effect.
     - Tooltip (D97 "label as tooltip"): keep the `nav-tooltip` span on the trigger, but hide it while open (`group-aria-expanded:hidden`) so it does not overlap the flyout.
     - Rail trigger is a button, so `hover` should not open it (touch and keyboard parity). Click only.
   - **Mobile bottom bar (below md).** The same group renders as a single plain `<Link href="/configurations">` (icon plus label). Hide the header button and sub-list there (`max-md:hidden`) and show the link only on mobile (`md:hidden`). The bar uses `flex-1 min-w-16` with `overflow-x-auto` (`:83`), so one extra entry is fine. Active is `isGroupActive`.
   - To limit duplication, extract the link class string (`:93-97`) and the indicator and icon markup (`:99-116`) into a shared helper or `NavLink` component before adding the group.
   - A `data-slot="nav-indicator"` count of one per page must stay true (`:419-425`). Render the indicator on only one of the three variants, or let the tests count per variant. Because all variants are in the DOM (CSS hides them), the indicator would appear 2-3 times. Prefer rendering the indicator only on the header and trigger variants and only on the visible-by-CSS element, or update the test to exclude the hidden variants. Flag in plan.

4. **`/configurations` page (AC4).**
   - Add `src/app/(app)/configurations/page.tsx` as a one-liner, plus a `ConfigurationsPage` in `src/ui`.
   - It shows `Card` links to the four sub-pages built from the model's `children`, with copy in `shell.ts` or a new `copy/configurations.ts`.
   - Admin-only content: a non-Admin who types the URL should get the same refusal the sibling pages give. Check how `DeviceTypesPage` handles a non-Admin and mirror it. R1: the page must import only from `@/ui` and `@/lib`.
   - The group's own href serves the mobile bar and the cards page. On desktop the group header does not navigate.

5. **Theme before SIM-139.**
   - Preferred: land SIM-139 first, or in the same PR, so the link never 404s.
   - Otherwise, a build-time flag in the model, for example `children[].enabled`, with `theme` set `false` until SIM-139, and one line to flip it. Do not probe page existence at runtime.
   - The ticket text ("show it only when the page exists, or land both in order") allows either. The flag costs one edit in SIM-139 and keeps nav and cards consistent, because both read the same model.
   - Tests should then assert 3 children now and 4 after SIM-139. If both ship together, assert 4.
   - Whichever way it is done, there is a question about the Theme path (see Open questions). It needs a fixed href now.

6. **Tests (AC5).**
   - `nav.test.ts`:
     - admin has a `configurations` item with children `[deviceTypes, mapItems, characters, theme]` in that order;
     - manager and user see no `configurations` and none of the child ids at the top level;
     - the old top-level ids are gone;
     - update the count at `:36` and the order at `:59-74`;
     - add `isGroupActive` cases: `/device-types`, `/characters/x`, `/configurations`, `/device-typesx` (false), `/rooms` (false);
     - check that the existing URLs are unchanged.
   - `AppShellView.test.tsx`:
     - update the link list (`:156-167`);
     - add tests for aria-expanded and auto-open on a child path;
     - for manager and user, assert that `/configurations` and the child hrefs are absent;
     - add one-`aria-current` and indicator-count assertions;
     - keep the rail classes assertion (`md:rail:*`).
   - Interactive behaviour (Escape, outside click, focus return) needs a DOM test if the repo has one. If it has only `renderToStaticMarkup`, extract the open/close logic into a small hook or reducer in `src/lib` and unit test that.
   - `copy.test.ts` and `icons.test.ts` need the new labels and icon.
   - `AppShellView` also needs `badges` to be able to ignore `configurations` and `theme` (no badge). `badgeLabels` and `byNav` need no change.

## Risks
- Hydration and a11y duplication: the three DOM variants must not produce duplicated accessible names or focusable duplicates. CSS `hidden` (`display:none`) removes them from the a11y tree, which is fine, but any `sr-only` text (`:117`) is not removed. Make sure hidden variants use `hidden`, not `sr-only`.
- Rail flyout clipping with `md:rail:short:overflow-y-auto` (`AppShellView.tsx:68`), and the nav `z-[45]` against the main content.
- Existing tests assert many exact strings (indicator regex `:425`, label span class prefix `:410`, link class counts). Extracting a shared link component can break those regexes, so keep the class strings byte-identical or update the tests.
- R7/SYS-01: hiding is UX only. The pages and the API already enforce Admin. The new `/configurations` page is the only new route and needs the same guard as the siblings (confirm).
- Active-state edge: `/configurations` itself should mark the group active (mobile). `isActive` on a child with prefix match is fine.
- `AppShellView` stays "no router" presentational. `NavGroup` must take `pathname` as a prop, and must not call `usePathname`, to keep the `/dev/shell` page (`src/app/dev/shell/page.tsx:18-22`) and the tests working.
- Bundle: `NavGroup` is the first client component in the nav, and `AppShellView` is currently server-safe, so confirm the render path.
- Gate: `plan-approval`. The change touches the high-path shell files, so the plan needs Ming's approval.

## Open questions
1. What is the Theme page path (for example `/theme` or `/configurations/theme`)? SIM-139 fixes it, and SIM-138 needs a constant now. D147 might specify it.
2. Should the group header on desktop expanded also be a link to `/configurations`? The ticket says it opens and closes, so I assumed a button only.
3. Which icon for Configurations? A new `settings` or `tune` needs the icon set updated. Is that acceptable, or should an existing one be reused?
4. Does the repo have a DOM test environment (jsdom/testing-library) for the Escape and outside-click tests, or only static markup?
5. Land Theme first, behind a flag, or in the same PR as SIM-139? The plan must decide (ticket "Technical notes").

Files cited: /home/user/simap/src/lib/nav.ts, /home/user/simap/src/lib/nav.test.ts, /home/user/simap/src/ui/AppShellView.tsx, /home/user/simap/src/ui/AppShellView.test.tsx, /home/user/simap/src/ui/SidebarToggle.tsx, /home/user/simap/src/ui/HelpFab.tsx, /home/user/simap/src/ui/TabBar.tsx, /home/user/simap/src/ui/copy/shell.ts, /home/user/simap/src/app/globals.css, /home/user/simap/src/app/(app)/device-types/page.tsx.
