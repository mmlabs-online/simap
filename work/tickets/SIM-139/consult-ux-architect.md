**Consult: SIM-139 Configurations → Theme page (layout and flow)**

Nothing for seasons exists in `src` yet (grep for "season" finds no files), so SIM-136, SIM-137 and SIM-138 are not built. Several points below depend on them.

**Findings**
- The spec fixes the control as a season dropdown ("None" plus every season), a light and dark preview, and Save. It is the Configurations → Theme sub-entry, Admin only, in the clean UI kit (docs/spec-v1.md:1032-1034; OQ-101 at :1944-1948; SHL-05 at :1066-1076; D52 at :612). Ticket scope is at work/tickets/SIM-139/ticket.md:24-27.
- The page must say three things: the season applies to every member with no opt-out (spec :1035-1037), it stays on until an Admin turns it off (:1034, OQ-103), and the Admin sees it at once while other members see it on their next `/api/me` read or tab refocus, not instantly (:1058-1061).
- The preview can only show the tokens a season may override (spec :1038-1042): `--color-workspace-primary`, `--color-workspace-hover`, `--color-workspace-action`, `--color-workspace-action-hover`, `--color-pixel-primary`, `--color-pixel-hover` and `--color-focus`. Text, surface and status tokens stay base, so the preview must keep them base too.
- Existing pattern: `src/app/(app)/device-types/page.tsx:1-5` is a thin route that renders a UI component. `src/ui/deviceTypes/DeviceTypesPage.tsx:26-41` gates on `session?.tier` and shows a no-access view below Admin without mounting data hooks. That tier check is UX only (R6). The copy is `src/ui/copy/deviceTypes.ts:6` (`noAccess: "Only admins can manage device types."`). The API is wrapped by `useApiFetch` (:45-46).
- The dark base tokens use `[data-theme="dark"]` as a plain attribute selector (`src/app/globals.css:14`), not tied to `<html>`. A wrapper element with `data-theme="light"` or `"dark"` therefore re-themes its own subtree. The focus ring is a global rule on `button, a, [tabindex], input, select` using `--color-focus` (`src/app/globals.css:207-210`). Pixel-accent uses of `--color-pixel-primary` are at `globals.css:241`, `:345`, `:372` and `:382`.
- The ticket says "the project's not-allowed handling" (ticket.md:33). `DeviceTypesPage` is the existing example: a no-access message from copy.

**Recommendations**
1. **Files** (ticket.md:41):
   - `src/app/(app)/<SIM-138 path>/page.tsx` stays thin and renders `ThemeSettingsPage` from `@/ui`.
   - `src/ui/theme/ThemeSettingsPage.tsx` holds the tier gate and loading.
   - `src/ui/theme/ThemeSettingsView.tsx` is a pure view, so the UI test can drive it with a mocked fetch.
   - `src/ui/theme/SeasonPreview.tsx` holds the preview.
   - `src/ui/copy/theme.ts` holds the copy.
   - Check `src/ui/copy/no-literals.test.ts` to confirm no literal strings are left in the components.
2. **Page layout** (one Card, single column, max about 40rem, same container as the other Configurations pages):
   - H1 "Theme" and a one-line lead: "Choose a seasonal colour theme for your whole organization."
   - **Season** label and select ("None" first, then the registry names in registry order). Below it, a hint with the same three lines everywhere: "Applies to every member of this organization, in light and dark mode. Members cannot turn it off. It stays on until an admin sets it to None."
   - **Preview** section, with the select's draft value driving it.
   - Footer row: the Save button on the right, with the status text left of it or under it.
3. **Preview** (the AC says "light and dark preview of the chosen season's colours", ticket.md:35):
   - Two side-by-side panels, stacked on narrow screens. Each is a wrapper with `data-theme="light"` or `"dark"` (the dark selector is at `globals.css:14`), plus whatever attribute or class SIM-137 uses to apply a season's tokens. Apply the draft season's palette to the wrapper, not to `<html>`, so the live page does not change before Save. This needs SIM-137 to expose a way to apply a palette to a subtree. If it can only set `<html>`, ask SIM-137 to emit the palette as an inline style object or a scoped attribute selector.
   - Panel label "Light" or "Dark", set as text, not colour only.
   - Each panel contains:
     - a primary button, a hover-state sample (workspace-action and workspace-action-hover), and a secondary or outline button, which are the real kit Button component;
     - a link or active-nav-style sample using workspace-primary;
     - a focus-ring sample: a focusable-looking element with the same `outline: 2px solid var(--color-focus); outline-offset: 2px` forced on, labelled "Focus ring";
     - a pixel-accent sample, a small strip or tile using `--color-pixel-primary` and `-hover`, in the style of `globals.css:241` and `:372`.
   - Sample elements are `aria-hidden` or non-interactive (not tabbable, or `inert`), with the panel as `role="group"` plus an `aria-label` such as "Light preview". Otherwise 14 fake controls end up in the tab order.
   - Show text and surface from base tokens, so the Admin sees that only accents change.
   - For None, show the base palette with the caption "No season: the normal colours".
   - Add one caption saying previews show colours only: "Colours only. Seasons do not add decorations."
4. **Save and states**:
   - Save is disabled while the draft equals the saved value or while a save is in flight, and shows a "Saving…" label.
   - Success: a text status in a `role="status"` region (polite), for example "Theme saved. It is on for all members." or "Theme turned off.". It clears when the draft changes again.
   - Error: a `role="alert"` message from `apiErrorMessage` (the existing API-copy helper in `src/ui/copy/api.ts`; verify), and the dropdown keeps the draft so the Admin can retry. The AC says the previous value is kept (ticket.md:36). That means the saved or applied season is not changed, because the controller is only called after a 2xx. Show the saved value in a line such as "Current: Christmas".
   - Load: a skeleton or "Loading…" until the saved value arrives. A load failure shows an error with a Retry button. Disable the select until load succeeds.
   - If the stored key is no longer in the list, treat it as None (spec :1031) and show None.
   - Save calls `PUT /api/org/settings` and then calls the SIM-137 controller or cache update. Do not touch it before success. Per R7, 401/403 handling lives in `apiFetch` and no write happens before auth.
5. **Gate**: Manager and User get the no-access message from copy, for example "Only admins can change the theme.", with no fetch (same as `DeviceTypesPage`, :28-40).
6. **Copy**: put `themeCopy` in `src/ui/copy/theme.ts` with title, lead, labels, hint, preview labels and captions, and the status and error strings. Season display names come from the SIM-137 registry, not from copy (ticket.md:38). For the "None" option use copy.
7. **Tests** (ticket.md:38, :45): load shows the current season; the select and preview update the draft; Save success calls `PUT` and the controller; Save failure shows the error and keeps the previous value; a Manager sees no-access and no fetch.

**Risks**
- The preview depends on SIM-137 exposing palettes for a subtree. If the controller only writes to `<html>`, the preview could flash the real page. Settle this in the SIM-137 interface before planning.
- The wording "stays on" could be read as an end date. Keep it plain.
- The light panel is shown inside a dark UI (or the reverse). Check that the wrapper sets the base surface and text tokens as well as the attribute. Otherwise text would inherit the outer colour.
- The page lives under Configurations on the mobile bottom bar via the cards page (spec :1073-1074), so the card target must match the path that SIM-138 links to.

**Open questions**
- What path does SIM-138 link to for Theme (for example `/configurations/theme`)?
- What API does SIM-137 give for applying a season palette to a subtree, and for reading the registry?
- Should the "Current" line also show who changed it and when (OrgSeason keeps "updated by" and "updated at", spec :148)? That is only worth adding if the SIM-136 GET returns them.
- The Save success message could also remind the Admin that other members pick it up on their next page load or tab focus (spec :1058-1061). Confirm whether that line is wanted.
