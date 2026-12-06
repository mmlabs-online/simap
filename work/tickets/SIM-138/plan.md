Status: READY

# Plan — SIM-138: Configurations nav group for Admin settings pages

## Scope summary
`docs/spec-v1.md` §6 **SHL-05 Configurations menu (Admin; D147, Ming 2026-12-06; P1)** (lines 1066-1076):
> The nav has one Admin-only entry **Configurations** (in place of the separate Device types, Map items and
> Characters entries) with four sub-entries, in this order: **Device types**, **Map items**, **Characters** and
> **Theme** (SHL-04). The existing pages keep their URLs; Theme is a new Admin page. Managers and Users do not see the
> entry (hiding is UX only; the APIs enforce permissions, SYS-01).

> In the expanded sidebar Configurations is a group that opens and closes and shows its sub-entries indented; it
> opens by itself and shows the active indicator when the current page is one of them. On the icons-only rail
> (SHL-03) the Configurations icon opens a small menu beside it with the four sub-entries; on the mobile bottom bar
> it opens a Configurations page that lists the four sub-pages as cards (OQ-107).

> Later Admin-only org settings pages (for example Settings → AI, LAY-08) are added as Configurations
> sub-entries, not as separate nav entries (OQ-108).

`work/decisions.md` D147: "one Admin-only nav entry "Configurations" replaces the separate Device types, Map items and
Characters entries and holds four sub-entries: Device types, Map items, Characters and Theme (the SHL-04 season page).
Existing page URLs stay. On the icons-only rail the Configurations icon opens a small menu with the sub-entries; on the
mobile bottom bar it opens a Configurations page listing the sub-pages as cards (OQ-107)."

Ticket Technical notes: "Theme sub-entry may point to a page that SIM-139 adds; until then show it only when the page
exists, or land both in order (plan decides)." **Decision:** the batch lands in the order SIM-136 → 137 → 138 → 139,
one PR at a time, so the Theme page does not exist when this PR merges. Theme is defined in the model at
`/configurations/theme` behind a build-time flag `THEME_PAGE_READY = false` in `src/lib/nav.ts`. SIM-139 sets it to
`true`. The nav and the `/configurations` cards read the same model, so both show 3 sub-entries now and 4 after SIM-139.

## Acceptance criteria → verification
| # | Criterion | How the reviewer verifies it |
|---|---|---|
| 1 | An Admin sees one Configurations entry in place of Device types, Map items and Characters. Managers and Users do not see it. `/device-types`, `/map-items` and `/characters` are unchanged. | `nav.test.ts` › "admin rail order ends with audit, configurations", "configurations and its children are admin only", "child hrefs keep their URLs". `AppShellView.test.tsx` › "admin on /rooms/A1: nav landmark, 10 links, one aria-current" and "manager and user have no Configurations entry or sub-entry links". |
| 2 | In the expanded sidebar the group opens and closes, lists its sub-entries in order (3 now, 4 after SIM-139; see Assumptions), and is open and marked active on any of their pages. | `AppShellView.test.tsx` › "expanded group is open on a child page with the child current" and "expanded group is closed off its pages". `nav.test.ts` › `isGroupActive` cases. Code review of the toggle `onClick` in `NavGroup.tsx`. Local run (`pnpm dev`, width ≥ 1280 px, Admin): clicking the header opens and closes the list, and loading `/map-items` opens the group with Map items marked. |
| 3 | On the rail the icon opens a menu with the sub-entries. It is keyboard and screen-reader usable, the label stays the accessible name, and it closes on Escape and on an outside click. | `NavGroup.test.tsx` › "rail trigger is a disclosure button named by its label" and "open rail flyout lists the sub-entries with a visible heading and hides the tooltip". `nav-flyout.test.ts` (position clamp). Code review of the dismiss effect (Escape returns focus to the trigger; outside `pointerdown`, focus leaving, pathname change, link click, resize and scroll all close it). Local run (rail mode, Admin): Tab to the icon, press Enter, Tab into the links, press Escape and focus returns to the icon; a click outside closes it; at window height < 720 px the flyout is not clipped. |
| 4 | On mobile the entry opens `/configurations`, which lists the sub-pages as cards. The entry is in the nav for Admins only. | `AppShellView.test.tsx` › "mobile Configurations entry links to /configurations and is current there". `ConfigurationsView.test.tsx` › "admin sees one card link per sub-page in model order" and "non-admin sees the no-access message and no links". Local run (width < 800 px, Admin): the bottom bar shows Configurations, and tapping it opens the cards page. |
| 5 | Copy is in `src/ui/copy/`, and the nav model tests are updated. | `src/ui/copy/no-literals.test.ts` and `copy.test.ts` pass. `nav.test.ts` is updated as listed below. `pnpm test` is green. |
| — | Checks | `pnpm format:check`, `pnpm typecheck && pnpm check:layers`, `pnpm test`, `pnpm build` are all green. |

## Ming verification after merge
- On a real phone, the bottom bar Configurations entry opens the cards page and each card opens its page.
- With a real screen reader (VoiceOver), the rail trigger is announced as "Configurations, collapsed/expanded, button" and the flyout links are reachable.
- After SIM-139 merges, Theme appears as the 4th sub-entry and the 4th card (the flag is flipped there).

## Files to create / modify
| File | Change | Required because | High path? |
|---|---|---|---|
| `src/lib/nav.ts` | Add `NavId` values `"configurations"` and `"theme"`. Add `children?: readonly NavItem[]` to `NavItem`. Add `CONFIGURATIONS_PATH = "/configurations"`, `THEME_PATH = "/configurations/theme"` and `THEME_PAGE_READY = false` (with a comment that SIM-139 flips it). Replace the 3 entries at `:50-64` with one group `{ id: "configurations", href: CONFIGURATIONS_PATH, icon: "tune", minTier: "admin", placement: "rail", children }`, where children are deviceTypes, mapItems and characters (same hrefs and icons) plus theme (`icon: "contrast"`), the last filtered by the flag. Add `isGroupActive(item, pathname)` and `configurationItemsFor(tier)`. | AC1, AC2, AC4; the single source for nav and cards | No |
| `src/lib/nav.test.ts` | Update the count (`:36`, 13 → 11) and the rail order (`:59-74`). Replace the per-id admin-only tests (`:44-58`) with group tests. Add `isGroupActive` and `configurationItemsFor` tests. | AC1, AC2, AC5 | No |
| `src/lib/nav-flyout.ts` (new) | Pure function `flyoutPosition(trigger: {top; right}, height, viewportHeight, gap = 8, margin = 8) → {top; left}` that clamps the flyout inside the viewport. | AC3: avoids clipping by `md:rail:short:overflow-y-auto` (`AppShellView.tsx:68`); pure, so it can be unit tested | No |
| `src/lib/nav-flyout.test.ts` (new) | Unit tests for `flyoutPosition`. | R5 | No |
| `src/lib/icons.ts` | Add `contrast`, `expand_more` and `tune` in alphabetical order. The font subset URL is built from this list (`:58-63`), so no font file needs regenerating. | Group icon, Theme icon, chevron | No |
| `src/lib/icons.test.ts` | "covers every nav icon" (`:10-12`) also walks `children`. | AC5 | No |
| `src/ui/copy/shell.ts` | `nav` (`:55-70`): add `configurations: "Configurations"` and `theme: "Theme"` (required by `satisfies Record<NavId, string>`). | AC5 | No |
| `src/ui/copy/configurations.ts` (new) | `configurationsCopy`: `title`, `noAccess` and `descriptions` (`satisfies Record<ConfigChildId, string>`). | AC4, D36 | No |
| `src/ui/copy/copy.test.ts` | "labels cover every NavId" (`:28-29`) also walks `children`. | AC5 | No |
| `src/ui/NavLink.tsx` (new, no `"use client"`) | Extract the `<Link>` markup at `AppShellView.tsx:89-133` without changing it. Props: `item`, `label`, `active` (indicator and filled icon), `current` (`aria-current="page"`), optional badge `{ text, srLabel }`, optional extra `className`. When `active && !current`, append `bg-canvas font-semibold text-text-primary` (the "contains current" state used only by the group's mobile link). | Shared by AppShellView and NavGroup; the class strings must not drift | No |
| `src/ui/NavGroup.tsx` (new, `"use client"`) | Renders the group in three variants chosen by CSS: the mobile link, the expanded disclosure and the rail flyout (see Approach). Takes `item`, `pathname`, an `initialFlyoutOpen` prop (tests only, as in `HelpFab.tsx:31`) and no router hook. | AC2, AC3, AC4 | No |
| `src/ui/NavGroup.test.tsx` (new) | Static-render tests of the expanded and rail variants. | AC2, AC3 | No |
| `src/ui/AppShellView.tsx` | Render `item.children ? <NavGroup …/> : <NavLink …/>` in the nav map (`:84-135`). Badge logic moves into NavLink props, with the same output. | AC1-AC4 | No |
| `src/ui/AppShellView.test.tsx` | Update the link list (`:156-172`). Add the tests listed below. | AC1-AC5 | No |
| `src/ui/configurations/ConfigurationsView.tsx` (new) | Pure cards page body. Props: `access: "ok" \| "forbidden"`, `items: NavItem[]`. Uses `page-content`. | AC4 | No |
| `src/ui/configurations/ConfigurationsPage.tsx` (new, `"use client"`) | `useSession()`. Below Admin it renders the view with `access="forbidden"`, as `DeviceTypesPage.tsx:26-42` does. Otherwise it passes `configurationItemsFor(session.tier)`. | AC4, SYS-01 | No |
| `src/ui/configurations/ConfigurationsView.test.tsx` (new) | Static-render tests. | AC4 | No |
| `src/ui/index.ts` | `export { ConfigurationsPage } from "./configurations/ConfigurationsPage";` (next to `:36-38`). | R1: pages import from `@/ui` | No |
| `src/app/(app)/configurations/page.tsx` (new) | One-liner rendering `<ConfigurationsPage />`, as `device-types/page.tsx:1-5` does. | AC4 | No |
| `src/ui/page-container.test.ts` | Add `"ui/configurations/ConfigurationsView.tsx"` to `CONTENT` (`:18-37`). | Keeps the page-container guard covering the new page | No |

No file matches a High path in `loop.config.md`.

## Data model / migration
None.

## API contract
None. The new `/configurations` route is a page that calls no API.

## Tests to write
| Test (file › name) | Covers |
|---|---|
| `nav.test.ts` › "admin sees all items incl. roomEditor" (count 11) | AC1 |
| `nav.test.ts` › "rail items keep seatMGT order": `[dashboard, checkin, search, rooms, devices, members, portal, approvals, audit, configurations]` | AC1 |
| `nav.test.ts` › "configurations and its children are admin only": admin has `configurations`; manager and user have neither it nor `deviceTypes`, `mapItems`, `characters` or `theme` at the top level; the old ids are no longer top-level for admin | AC1 |
| `nav.test.ts` › "configurations children in spec order; Theme hidden until SIM-139": children ids are `[deviceTypes, mapItems, characters]`; `THEME_PATH === "/configurations/theme"`; group href is `/configurations` with icon `tune` | AC1, AC2, flag |
| `nav.test.ts` › "child hrefs keep their URLs": `/device-types`, `/map-items`, `/characters` | AC1 |
| `nav.test.ts` › "isGroupActive": true for `/device-types`, `/device-types/x`, `/map-items`, `/characters`, `/configurations`, `/configurations/theme`; false for `/device-typesx`, `/configurationsx`, `/rooms`, `/`; a non-group item behaves as `isActive` | AC2 |
| `nav.test.ts` › "configurationItemsFor": admin gets the children in order; manager and user get `[]` | AC4 |
| `nav-flyout.test.ts` › "places the flyout right of the trigger, top-aligned" / "clamps up near the viewport bottom" / "never above the top margin when taller than the viewport" | AC3 |
| `icons.test.ts` › "covers every nav icon" (now includes children) | AC5 |
| `copy.test.ts` › "labels cover every NavId and Tier" (now includes children) | AC5 |
| `AppShellView.test.tsx` › "admin on /rooms/A1: nav landmark, 10 links, one aria-current": hrefs end `…, "/audit", "/configurations"` | AC1 |
| `AppShellView.test.tsx` › "manager and user have no Configurations entry or sub-entry links": no `/configurations`, `/device-types`, `/map-items` or `/characters` href, and no `shellCopy.nav.configurations` text in the nav | AC1 |
| `AppShellView.test.tsx` › "expanded group is open on a child page with the child current": admin on `/map-items`. The expanded header button has `aria-expanded="true"` and an `aria-controls` that matches the list id. The list holds `data-slot="nav-subitem"` links `/device-types`, `/map-items`, `/characters` in order, with the indent class, and no `/configurations/theme`. Exactly one `aria-current="page"`, on `/map-items`. Exactly one `nav-indicator` inside each variant container (`data-slot="nav-group-mobile"`, `"nav-group-expanded"`, `"nav-group-rail"`). | AC2 |
| `AppShellView.test.tsx` › "expanded group is closed off its pages": admin on `/rooms`. The header has `aria-expanded="false"`, there is no sub-item link and no indicator in the group | AC2 |
| `AppShellView.test.tsx` › "mobile Configurations entry links to /configurations and is current there": on `/configurations` the mobile link has `aria-current="page"`; on `/characters` it has the indicator and filled icon but no `aria-current` | AC4 |
| Existing `AppShellView.test.tsx` tests at `:401-412`, `:414-428` and `:530-543` stay green unchanged (they render off the group's pages, so no sub-item links are in the markup, and the mobile link is a NavLink with the same markup) | regression |
| `NavGroup.test.tsx` › "rail trigger is a disclosure button named by its label": the rail-variant `<button>` has `aria-expanded="false"`, no `aria-haspopup` and no `aria-label`; its `md:rail:sr-only`/`sr-only` label text is "Configurations"; it has a `nav-tooltip` span | AC3 |
| `NavGroup.test.tsx` › "open rail flyout lists the sub-entries with a visible heading and hides the tooltip": `initialFlyoutOpen`. The trigger has `aria-expanded="true"` and `aria-controls` = flyout id. The flyout has a visible heading with the label and a list labelled by it, holding the sub-entry links with icons in order. The trigger has no `nav-tooltip`. The flyout has the `fixed` and `z-50` classes | AC3 |
| `NavGroup.test.tsx` › "variant containers are CSS-exclusive": mobile has `md:hidden`, expanded has `hidden md:block md:rail:hidden`, rail has `hidden md:rail:block` | AC2-AC4, a11y (hidden variants use `display:none`, never `sr-only`) |
| `ConfigurationsView.test.tsx` › "admin sees one card link per sub-page in model order": hrefs `[/device-types, /map-items, /characters]`, each with its nav label and description; `h1` = title | AC4 |
| `ConfigurationsView.test.tsx` › "non-admin sees the no-access message and no links" | AC4, SYS-01 |

## Approach
1. **Model (`src/lib/nav.ts`).** Make the changes in the files table.
   - `isGroupActive(item, p) = isActive(item, p) || (item.children ?? []).some((c) => isActive(c, p))`. The prefix rule on `/configurations` also covers `/configurations/theme`.
   - `navItemsFor` still returns top-level items only, so the checkin/dashboard remap (`:77-86`) is untouched.
   - `configurationItemsFor(tier)` returns the group's children for Admin and `[]` otherwise.
   - Export `type ConfigChildId = "deviceTypes" | "mapItems" | "characters" | "theme"`.
2. **Icons and copy.** Add `contrast`, `expand_more` and `tune` to `ICON_NAMES`. Add the nav labels to `shell.ts`. Create `configurations.ts` with:
   - `title: "Configurations"`
   - `noAccess: "Only admins can change configurations."`
   - descriptions:
     - deviceTypes: "Define the kinds of device your organization tracks."
     - mapItems: "Manage the furniture and objects placed on room maps."
     - characters: "Choose the colours and hair styles members can pick for their character." (taken from `charactersCopy.intro`)
     - theme: "Turn a seasonal colour theme on or off for everyone."
3. **`NavLink` extraction.** Move `AppShellView.tsx:89-133` into `NavLink.tsx` without changing it. Run the existing AppShellView tests before adding anything else; they must pass unchanged. This is a refactor step only.
4. **`NavGroup` (client).** Wrap everything in `<div data-slot="nav-group" ref={root}>` with three children. Display utilities pick the visible variant, so the hidden ones are out of the accessibility tree. Use `useId` for the list and flyout ids.
   - **Mobile** (`data-slot="nav-group-mobile"`, `md:hidden` wrapper): `<NavLink item={group} active={isGroupActive} current={isActive(group, pathname)} />`. It sets `aria-current` only on `/configurations` (and on `/configurations/theme` after SIM-139, which is under the group's own path). Its list-item layout (`flex-1 min-w-16`) matches the other bottom-bar entries; put `flex-1 min-w-16` on the wrapper as well if the flex child changes.
   - **Expanded** (`data-slot="nav-group-expanded"`, `hidden md:block md:rail:hidden`):
     - A `<button type="button" aria-expanded={open} aria-controls={listId}>` with the desktop nav-link layout (`relative flex items-center gap-3 w-full min-h-control px-3 rounded-lg state-layer text-text-secondary hover:text-text-primary`). It contains the icon, a label span (`text-label whitespace-nowrap`; **do not** start it with `text-caption md:text-label`, because that class prefix is what the test at `:410` counts per `<a>`) and a trailing `expand_more` chevron (`rotate-180` when open, `motion-reduce:transition-none`).
     - The header shows the indicator and filled icon when `groupActive && !(open && anyChildActive)`. It is bold when `groupActive`. It never has `aria-current`.
     - When `open`, render `<ul id={listId}>` of `<Link data-slot="nav-subitem">` children. Indent them with `pl-14`, so the text sits under the header label (12 px padding + 32 px icon + 12 px gap). Give them `min-h-control`, `aria-current="page"` and the indicator span when active, and the same `aria-[current=page]:` styles. They have no icon.
     - State: `const [open, setOpen] = useState(groupActive)`, plus `useEffect(() => { if (groupActive) setOpen(true); }, [pathname])`. The group opens by itself when you navigate into it and is never forced closed. The state is not persisted (orchestrator note; UX consult §3).
   - **Rail** (`data-slot="nav-group-rail"`, `relative hidden md:rail:block`):
     - A trigger `<button type="button" ref={trigger} aria-expanded={flyoutOpen} aria-controls={flyoutOpen ? flyoutId : undefined}>` with the rail nav-link look (`md:rail:justify-center`, `min-h-control`, rounded).
     - It contains the icon (filled, with the indicator when `groupActive`) and an `sr-only` label, which is the accessible name (AC3). The `nav-tooltip` span (classes copied from `:120-126`) is rendered only while the flyout is closed.
     - When `flyoutOpen`, render the flyout as a child of `root`: `<div id={flyoutId} className="fixed z-50 min-w-48 max-h-[calc(100dvh-16px)] overflow-y-auto rounded-lg border border-border bg-surface p-1 shadow-card" style={{top, left}}>`. Inside: a visible heading `<p id=headingId className="px-3 py-2 text-caption font-semibold text-text-secondary">` with the label, and `<ul aria-labelledby={headingId}>` of `<Link data-slot="nav-subitem">` children with icon and label, `aria-current` and the indicator when active, and `onClick` that closes the flyout.
     - Position: a `useLayoutEffect` on open reads `trigger.getBoundingClientRect()` and the flyout's `offsetHeight` and calls `flyoutPosition(...)`. `position: fixed` escapes the `md:rail:short:overflow-y-auto` clip (`AppShellView.tsx:68`); nav and its ancestors have no transform.
     - Dismiss: copy the effect at `HelpFab.tsx:39-57`. Outside `pointerdown` closes it. Escape closes it and focuses the trigger. A `pathname` change closes it. Also close on `focusout` when `relatedTarget` is non-null and outside `root`, on `resize`, and on capture-phase `scroll` whose target is not inside the flyout.
     - Focus stays on the trigger when the flyout opens; Tab enters the links, because the flyout follows the trigger in the DOM. No `role="menu"`, no `aria-haspopup` and no arrow-key contract: this is the disclosure pattern.
5. **AppShellView.** In the map at `:84`, render `item.children ? <NavGroup key item pathname /> : <NavLink …/>`. `AppShellView` stays a server-safe presentational component: no `"use client"`, `pathname` comes from props, and NavGroup imports no router hook. It already embeds client components (`SidebarToggle`, `HelpFab`), and the `/dev/shell` page (`src/app/dev/shell/page.tsx:18-24`) keeps working.
6. **Cards page.** `ConfigurationsView` renders `<div className="page-content flex flex-col gap-6"><h1 className="text-display text-text-primary">`, matching the title style of `DeviceTypesView.tsx:24-26`. For forbidden it renders the same Card and `role="alert"` block as `DeviceTypesView.tsx:27-37`. Otherwise it renders `<ul className="grid gap-3 sm:grid-cols-2">`. Each item is a `<Link className="block rounded-xl no-underline">` wrapping `<Card interactive className="flex items-center gap-4 p-4 min-h-16">`, which holds:
   - an icon chip (`size-10 rounded-full bg-workspace-primary/15 text-workspace-primary`);
   - `<h2 className="text-subtitle">` with `shellCopy.nav[id]`;
   - a `<p className="text-label text-text-secondary">` description;
   - a trailing `arrow_forward` icon.
   Add the thin `page.tsx` route and the `ui/index.ts` export.
7. **Tests.** Write the tests in the table, then run all four checks.

Rules:
- **R1:** `page.tsx` imports only from `@/ui`. The new ui files import from `@/lib` and `./`. The `src/lib` files are pure. Checked by `pnpm check:layers`.
- **R3/R6/R7:** not touched (no server or API change).
- **SYS-01:** hiding is UX only. `/configurations` refuses non-Admins in the UI the way its siblings do, and it reads no data.
- **D36:** all text is in `src/ui/copy/`, so the no-literals guard passes.
- **R5:** new logic (`isGroupActive`, `configurationItemsFor`, `flyoutPosition`) has unit tests.

## Specialist input used
- frontend-developer §1 (children on the group item; keep `NavId` flat; `navItemsFor` returns top-level only; `isGroupActive`): **adopted**.
- frontend-developer §3 and UX §5 (three CSS-selected variants, `md:rail:` classes, no JS knowledge of the rail for rendering): **adopted**. A single shared button for expanded and rail was **rejected**, because one `aria-expanded` cannot be right for both modes; there are two buttons in exclusive `display:none` containers.
- frontend-developer §3 and UX §5 (`aria-haspopup="true"` on the rail trigger): **rejected**. `aria-haspopup="true"` means `menu` to assistive tech, while the flyout is a disclosure list of links (both consults reject `role="menu"`). `aria-expanded` and `aria-controls` are enough.
- Flyout clipping on short viewports (both consults): **adopted** with option (b), `position: fixed` plus a pure, tested clamp. A portal was not needed.
- Indicator duplication (frontend-developer §3 last bullet): **adopted** as per-variant indicator assertions. Only one variant is visible at a time.
- UX §4 (no `aria-current` on the group row; "contains current" styling; indicator on the group row when closed, or in rail and the bottom bar): **adopted**.
- UX §3 (sub-entries without icons in the expanded list, indented under the label; icons in the flyout and cards): **adopted**.
- UX §3 and the orchestrator (no persistence of open state): **adopted**.
- UX §6 (cards page always renders on desktop, no redirect; Admin check as in sibling pages; per-feature copy file; descriptions): **adopted**. The Characters sentence is reworded from `charactersCopy.intro`.
- frontend-developer §3 last bullet (extract the shared link markup): **adopted** as `NavLink.tsx`, byte-identical.
- UX §5 (shared `useDismiss` hook): **not adopted**. It would touch `HelpFab.tsx` and its tests, so the effect is copied and the hook goes to a follow-up.
- frontend-developer §5 and UX §1 (Theme before SIM-139): **adopted** as the build-time flag, per the orchestrator.

## Assumptions
- **Icons:** `tune` for Configurations and `contrast` for Theme (consult defaults, orchestrator note), plus `expand_more` for the chevron. The sub-entries keep `category`, `chair` and `palette`.
- **Theme path:** `/configurations/theme` (`THEME_PATH`). SIM-139 must create `src/app/(app)/configurations/theme/page.tsx` and set `THEME_PAGE_READY = true`. SIM-139's tests then change the children assertion from 3 to 4 ids, and the AppShellView and ConfigurationsView href lists gain `/configurations/theme`. This PR covers AC2's "lists the four sub-entries" as "lists the defined sub-entries, 3 until SIM-139", per the ticket's Technical notes. That is a deliberate staging, not a scope cut.
- **Card descriptions:** the defaults in Approach step 2. Ming can reword them later in `src/ui/copy/configurations.ts`.
- **Desktop group header:** a button only, not a link to `/configurations` (the ticket says it "opens and closes"). `/configurations` still renders for a desktop Admin who types the URL.
- **Rail flyout focus:** focus stays on the trigger when it opens (the `HelpFab` pattern); there is no arrow-key navigation.
- **Interactive behaviour tests:** the test environment is `node` with no jsdom (`vitest.config.ts:16`). Escape, outside-click and focus-return behaviour is checked by code review and a local run; the pure position logic has unit tests.
- **Size:** about 350 changed lines of product code and about 250 of tests, over the ~400 guide when tests are counted. One slice is kept because an interim rail entry without its flyout would ship a broken rail. If the implementer goes clearly beyond this, record it in impl-log.
- **Hotspots:** SIM-139 (same batch, lands after this) edits `src/lib/nav.ts` (the flag), `src/ui/copy/shell.ts`, `src/ui/index.ts` and the tests named above; it must rebase on this PR. SIM-137 (lands before this) may touch `src/app/globals.css` or the tokens; this plan does not edit those. No `IN_PROGRESS`, `REVIEW` or `DONE` ticket on the board edits these files.

## Blocking questions
None.

## Split proposal
None. One slice (see the Size assumption).
