## Findings (SIM-138 consult: IA and interaction)

**Current state**
- `src/lib/nav.ts:4-18,50-64`: `NavId` and `NAV_ITEMS` are a flat list. `deviceTypes` (`category`), `mapItems` (`chair`) and `characters` (`palette`) are separate `minTier: "admin"`, `placement: "rail"` items. There is no group concept. `isActive` (`nav.ts:94-97`) is a prefix match on `href`. `navItemsFor` (`nav.ts:75`) has no group handling.
- `src/ui/AppShellView.tsx:52-54,83-136` renders one `Link` per item. The same markup serves the sidebar, the rail and the bottom bar, switching by classes only. The active indicator is the `data-slot="nav-indicator"` span (`:99-105`), and `aria-current="page"` (`:92`) gives the filled icon and `bg-canvas`. Rail tooltips are CSS-only (`:120-126`, `md:rail:block`).
- The `<nav>` is `md:rail:overflow-visible` so tooltips can escape (`:68`). Under `short` (max-height 720 px, `globals.css:35`) it becomes `overflow-y-auto`, which would clip any absolutely positioned flyout.
- The mobile bar is `flex-1 min-w-16`, with `overflow-x-auto` on the inner wrapper (`:83,93-94`). Replacing 3 Admin items with 1 shortens the bar, which helps.
- The shell is a presentational component, so it has no client state. `SidebarToggle` (`src/ui/SidebarToggle.tsx:15-48`) is the existing client-component pattern. It stores the sidebar choice in `localStorage` via `@/lib/sidebar` (`:36`) and uses `aria-expanded` (`:44`). `HelpFab.tsx:39-57,108-119` is the existing popup pattern: Escape closes and refocuses the trigger, an outside `pointerdown` closes it, `pathname` change closes it, and the trigger has `aria-expanded` and `aria-controls`. Reuse that logic for the flyout.
- Icons are limited to `ICON_NAMES` (`src/lib/icons.ts:5-54`). The font subset must be updated and the list stays alphabetical. There is no `tune`, `settings`, `expand_more` or `chevron` icon yet.
- Copy: `shellCopy.nav` is `satisfies Record<NavId, string>` (`src/ui/copy/shell.ts:55-70`). Adding a `NavId` forces a copy entry. Page titles and empty strings are in `shellCopy.pages` (`:108-124`). There is no `characters` or `theme` entry yet, and none for `configurations`. A copy guard exists (`src/ui/README.md:18`): no literals in components, and `// copy-ok: <reason>` is the escape hatch.
- Page access: each page checks the tier itself (`CharactersPage.tsx:93-94`, `DeviceTypesPage.tsx:27-28`) and renders a `forbidden` view. The `/configurations` page must do the same (SYS-01). Hiding in the nav is UX only.
- Spec (`docs/spec-v1.md:1066-1076`) fixes the order (Device types, Map items, Characters, Theme), the group behaviour and the rail/mobile behaviour. It leaves the group icon, the label wording beyond "Configurations", card copy and persistence to the plan.

## Recommendations

1. **Nav model (`nav.ts`)**
   - Add `NavId` values `configurations` (group) and `theme`, plus a `children` or `group: "configurations"` field. Keep `NavItem` flat with `parent?: NavId` so `navItemsFor` and its tests stay simple.
   - Group `href` is `/configurations`. This is the mobile target and the no-JS fallback.
   - Export `CONFIGURATIONS_PATH` and a helper `navTreeFor(tier)` returning top-level items with `children`.
   - Define the group's active state as "any child active, or pathname equals `/configurations`". Do not use the prefix rule on `/configurations`, because the children do not live under it (URLs are unchanged).
   - Admin only (`minTier: "admin"`), as with `audit`.
   - `placement: "rail"` for the group. Children are `placement: "rail"` with `parent`. Existing consumers must not render children as top-level, so filter explicitly. Keep `roomEditor` as is.
   - Theme `href` is `/configurations/theme`. Confirm the SIM-139 path first. SIM-139 may already fix it; check its ticket. Recommend `/configurations/theme` so it nests naturally. The other three children keep their old URLs.
   - Until SIM-139 lands, land SIM-139 first or have the plan include a `THEME_PAGE_EXISTS` flag. Preferred: land in order, because a link to a 404 would be a defect. If the ordering cannot be guaranteed, a minimal placeholder page is out of scope (R4), so show Theme only once the route exists.

2. **Group icon and label**
   - Label: "Configurations" (`shellCopy.nav.configurations`). Icon: `tune`, or `settings` if Ming prefers the familiar gear. Add the chosen name to `ICON_NAMES` in alphabetical order (`settings` after `search`, `tune` after `sync`, or similar). Add `palette` is already used by Characters, so Theme should use a different icon: `brush` or `contrast`. Pick one that is not `palette`. `contrast` fits colour themes and avoids duplicating Characters.
   - Add an `expand_more` icon for the group chevron (rotate 180 degrees when open; `motion-reduce` safe).
   - Child icons: reuse the existing ones (`category`, `chair`, `palette`) so the rail menu and sidebar stay recognisable. Sub-entry icons are optional in the expanded sidebar. Recommend showing none there, with indentation only (`md:pl-11`, aligned under the group's label), and showing icons in the flyout and the cards.

3. **Expanded sidebar group**
   - Render the group row as a `<button>` (not a link) with `aria-expanded` and `aria-controls` pointing at a `<ul>` of child links. This is the disclosure pattern, so no `role="menu"`. Enter and Space toggle. Child links tab in order.
   - Auto-open when a child is active (derived state: `open = userOpen ?? childActive`). When the user navigates to a child page, open it. Do not force it closed when they navigate away.
   - While a child is active, the group row can still be closed by the user, but then it carries the active indicator on the group row (see 4) so the location is not lost.
   - Persistence: do not persist. Spec only requires "opens by itself when active" (`spec:1071`). The default is closed, auto-open on an active child, session-only state in a small client component (`NavGroup`). A localStorage key would add a new storage contract and a first-paint flash concern (the SHL-03 init script exists only for the sidebar). If Ming wants persistence, it needs its own key and an init decision. Flag as an open question; default no.
   - Keep `AppShellView` presentational: put the group in a new client component (`ui/NavGroup.tsx`) that takes the group item, children, `pathname` and the copy. The AppShellView test environment renders without a router (`AppShellView.tsx:19-21`), so pass `pathname` as a prop, as now.

4. **Active indicator**
   - Child link: same `aria-current="page"` styling and `nav-indicator` bar as top-level links (reuse the class string; extract a shared `NAV_LINK_CLASS` constant to avoid drift).
   - Group row: when open and a child is active, show no indicator on the group row (the child carries it) but make the group label `font-semibold text-text-primary` (a "contains current" state, no `aria-current`). When closed and a child is active, show the group indicator bar and the filled icon. Do not set `aria-current="page"` on the group, since the group is not the current page. Exception: on `/configurations` itself (mobile card page), the group link has `aria-current="page"`.
   - In the rail and bottom bar there is no child visible, so the group icon gets the indicator and the filled icon whenever any child (or `/configurations`) is active.

5. **Rail flyout (SHL-03)**
   - Trigger: a button with the group icon, `aria-haspopup="true"` (disclosure; plain links inside, no `role="menu"` to avoid needing roving-focus arrow-key semantics), `aria-expanded`, `aria-controls`, and the accessible name "Configurations" (keep the `sr-only` label as in `:117`). Its hover tooltip (`:120-126`) must be suppressed while the flyout is open so they do not overlap.
   - Placement: to the right of the rail (`left-full ml-2`), top-aligned with the trigger, same surface style as the tooltip (`border-border bg-surface shadow-card rounded-lg`), `z-50` so it sits above page content (the nav is `md:z-[45]`, tooltips also need this per D97, `spec:1016`).
   - Clipping: in `short` viewports the nav is `overflow-y-auto` (`:68`), which clips an absolutely positioned child. Options: (a) render the flyout through a portal with fixed coordinates from the trigger's `getBoundingClientRect`, or (b) use `position: fixed` with computed top. Recommend (a) or (b) and a clamp so the flyout stays inside the viewport (bottom edge). This is the main technical risk; the existing tooltips already have the same limitation, so at minimum verify it at height under 720 px.
   - Behaviour: opens on click or Enter/Space (not hover-only, because touch and keyboard must work). Focus moves to the first link on open (or stays on the trigger and Tab enters, then Escape returns focus to the trigger; the `HelpFab` pattern keeps focus on the trigger, which is acceptable). Closes on Escape (focus back to the trigger), outside `pointerdown`, route change and link click. Reuse the `HelpFab.tsx:41-57` effect, ideally extracted into a shared `useDismiss` hook (change within ticket scope, or copy it; extraction touches HelpFab and its tests, so prefer copy-then-follow-up if the plan wants to keep the diff small).
   - The flyout shows a header with the group label (visible text) so a sighted user sees the name, since the rail hides labels. Child links show icon + label, with the active child marked `aria-current="page"` and the indicator.
   - The same DOM must also work when the sidebar toggles between expanded and rail with the menu open: close it on toggle and on width change (the sidebar mode is a CSS variant, so a single component must handle both layouts with `md:rail:` classes; or render both the group and flyout and hide one by CSS, which duplicates ids, so generate ids with `useId`).

6. **Mobile `/configurations` page**
   - Mobile bottom bar: the Configurations item is a plain `Link` to `/configurations` (same as any item, no group UI, no flyout). On `md` and up the group is not a link in the expanded sidebar, but `/configurations` must still render for a desktop Admin who types it (it is the same card page; no redirect). Do not hide the page on desktop.
   - Route: `src/app/(app)/configurations/page.tsx` rendering `ConfigurationsPage` from `@/ui` (R1: pages import from `ui`, like `device-types/page.tsx:1-5`). `ConfigurationsPage` checks `session.tier` and shows the existing forbidden view for non-Admins, like the sibling pages.
   - Layout: use the standard page wrapper (`page-content`, as in `AppShellView.tsx:224`), a `PageHeader` with `title` "Configurations" (and no subtitle needed). `PageHeader` renders an `h2` (`PageHeader.tsx:22`); check what the sibling pages do for the page `h1` and match. Below it, a single-column list of cards on mobile (`grid gap-3`), and `sm:grid-cols-2` on wider screens.
   - Card: `Card interactive` (`Card.tsx:7-17`) wrapped in or containing a `Link` (the whole card is the link, 56 px+ tall touch target, `min-h-control` consistent with `AppShellView.tsx:94`). Content: leading icon in a tinted chip (like the `CHIP` style in `HelpFab`), name as a heading (`text-subtitle`), one-line description in `text-label text-text-secondary`, optional trailing `arrow_forward` (already in `ICON_NAMES`). Use `h3` inside cards under the page's `h2`, or use the link text only and no heading. Order is the spec order.
   - Suggested one-line descriptions (English, in `src/ui/copy/configurations.ts` or `shell.ts`; the copy rule says per feature under `src/ui/copy/<feature>.ts`, D36, so prefer a new `configurations.ts` for the page, and keep only the nav labels in `shell.ts`):
     - Device types: "Define the kinds of device your organization tracks."
     - Map items: "Manage the furniture and objects placed on room maps."
     - Characters: "Set up the sprite options members use for their avatar." (check the real purpose in the Characters page copy before fixing the sentence)
     - Theme: "Turn a seasonal colour theme on or off for everyone." (matches SHL-04)
   - Cards derive from the same nav model (children of the group), so the order and the Admin gate cannot drift from the nav. Only the description comes from copy, keyed by `NavId`, with `satisfies Record<ConfigChildId, string>`.

7. **Copy and tests**
   - `shellCopy.nav`: add `configurations: "Configurations"` and `theme: "Theme"` (required by `satisfies Record<NavId, string>`). Add `shellCopy.pages.configurations` if the title is shared. Add a group-level copy for the flyout, e.g. `configurationsMenu: { open: ..., close: ... }` only if you use visible/aria text beyond the label. Keep the accessible name as the plain label (AC3).
   - Tests: `nav.test.ts` (tier visibility: Admin has `configurations`, Manager and User do not, old three top-level entries gone, child order, `isActive`-style helper for group and children, `/configurations` active). `AppShellView.test.tsx`: sub-entries render indented and open on a child path, closed otherwise, `aria-expanded` toggles, rail flyout Escape and outside click, and the mobile card page lists four links in order. The repo test env is node (no jsdom, `accountId.test.ts:6`), so use static render for markup assertions and test the open/close logic as a pure function or reducer in `src/lib`. This matters: Escape/outside-click behaviour cannot be tested with DOM events here, so isolate it in a testable pure function or accept manual verification.
   - Check existing tests that count nav entries or reference `deviceTypes`, `mapItems` and `characters` as top-level items (grep `AppShellView.test.tsx` and `nav.test.ts`), and any `badges` keyed by those ids.

## Risks
- Flyout clipping in `short` viewports and under the `overflow-y-auto` nav (see 5). Verify at height below 720 px.
- A single group component serving expanded and rail via CSS variants can duplicate focusable elements or ids; use one DOM tree plus variants, or `useId`.
- Theme link points at a page that does not exist until SIM-139 (404 for Admins). Sequence the tickets or gate the child.
- `aria-current` on a group row would be misleading; use the "contains current" styling instead.
- New icons need the Google Fonts subset list updated alphabetically (`icons.ts:2-4`); a missing name renders as text.
- Hiding the old three entries only in the nav leaves `/device-types` etc. reachable by URL. That is intended (SYS-01), but each page keeps its own tier check.
- Mobile: a desktop Admin who resizes to mobile on a child page sees the bar's Configurations item as active (child active). Make the group's active state include child paths, otherwise no bar item is marked.

## Open questions
1. Group icon: `tune` or the gear `settings`? Theme sub-entry icon (`contrast` vs `brush`)? (Plan can default to `tune` and `contrast`.)
2. Should the expanded-sidebar open state persist across reloads? Recommended default: no.
3. Theme page URL: confirm `/configurations/theme` with SIM-139, and the ticket order.
4. Description sentences for the four cards (suggested above); Ming may want to word them.
5. Extract a shared dismiss hook from `HelpFab.tsx` (touches an out-of-ticket file) or duplicate it for now?
6. Should `/configurations` redirect desktop viewports to the first child, or always render the cards? Recommended: always render (simpler, no redirect logic, consistent with SYS-01).
