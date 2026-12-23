## Consult: SIM-271.1 (UI)

### Findings

**Models to copy**
- Page: `/home/user/simap/src/ui/theme/ThemeSettingsPage.tsx`. Below Admin it renders the forbidden view and mounts no data hook. It uses `useLoaded(api.get)` and a `busy` ref against double submit.
- View: `ThemeSettingsView.tsx` (pure; loading, error with Retry, ready; `role="alert"` / `role="status"`).
- API client: `theme-api.ts` (result object, never throws, a 2xx with an unreadable body counts as written).
- Dialog: `announcements/AnnouncementDialogs.tsx` over `EntityFormDialog`. With no fields, initial focus falls on Cancel. Focus returns to the trigger on close.
- Route file: `src/app/(app)/configurations/theme/page.tsx` imports from `@/ui`, so export the new page there.
- `MaintenanceView` in `ui/auth/views.tsx` is already the member screen. Use other names, for example `MaintenanceSettingsPage` / `MaintenanceSettingsView`.

**Shell layout** (`src/ui/AppShellView.tsx`)
- The content column is `<header>` (h-16, flex-none) then `<main>` (flex-1, min-h-0, overflow-auto). On mobile the nav is at the bottom (`flex-col-reverse`).
- A `flex-none` sibling between `</header>` and `<main>` only shrinks main. I found no `calc(100dvh - header)` on any page, so map pages adapt. Their map just gets about 44px less.
- There is no in-flow announcement banner to stack with. The announcement is the modal `WhatsNewDialog` (`isBannerVisible` is only a name), and `OverdueBanner` sits inside the Devices page.
- The mobile notification panel is `fixed top-16` and the header rises to z-35 while it is open, so it covers the notice correctly. The notice needs no z-index.

**Session state**
- `setDisplayName` (`AuthGate.tsx:658`, `DevGate.tsx:210`) is the pattern for a shell action that patches `session`.
- "Refresh permissions" already re-reads `/api/me` in both gates (`AuthGate.tsx:450-460`, `DevGate.tsx:173-177`) and rebuilds `session` without remounting. It only needs the new field mapped.
- The field has to pass through `me/route.ts` `body()` (shared by GET and PATCH), `flow.ts` (parser near line 162-176, `viewForMe` near 99-107, the two types), `dev-flow.ts`, both gates' session objects, and `lib/session.ts`.

**Tests that enumerate nav entries**
- `src/lib/nav.test.ts`: the id lists (about lines 54-100 and 188-201), the hrefs (110-121) and the active paths (163-177).
- `src/ui/AppShellView.test.tsx`: Configurations group hrefs (about 501-513). The top-level list at 209 does not change.
- `src/ui/NavGroup.test.tsx`: hrefs at about 38-47.
- `src/ui/configurations/ConfigurationsView.test.tsx`: hrefs and id list (13-48).
- Typecheck also forces `NavId`, `ConfigChildId`, `shellCopy.nav` and `configurationsCopy.descriptions`. The `lock` icon is already in `src/lib/icons.ts`.

### Recommendations

1. **(AC1)** Add `{id:"maintenance", href:"/configurations/maintenance", icon:"lock", minTier:"admin"}` after `ai`. Copy goes in `src/ui/copy/maintenance.ts` (D36).
2. **(AC1)** Show the current state as text, with one `Button` whose label flips between "Turn on maintenance" and "Turn off maintenance". This is clearer than `role="switch"` when turning on needs a confirmation. Keeping one DOM button also keeps focus after the dialog closes. The button must not still be disabled at the moment the dialog restores focus.
3. **(AC1)** The dialog says that Managers and Users will be locked out, that Admins keep access, and that notifications and push are still sent (A3). Set `dismissible={!saving}`.
4. **(AC2)** No optimistic update. A failed turn-on shows its error in the dialog; a failed turn-off shows an inline `role="alert"`. After any failed PUT, re-run GET: a network error or 503 can hide a write that succeeded.
5. **(AC3)** `/api/me` adds `...(ctx.maintenance ? { maintenance: true } : {})`, so the existing exact-body tests stay valid. Add `Session.maintenance?: boolean`.
6. **(AC3)** Add `setMaintenance(orgId, on)` to `ShellActions` in both gates. Patch only when the view is ready and `session.orgId === orgId`, so a slow PUT cannot mark another org after a switch.
7. **(AC3)** Also call it when the page's GET answers. Otherwise a stale tab can show "Off" on the page while the notice says on, or the reverse.
8. **(AC3, AC4)** Notice:
   - Render it in `AppShellView` between header and main, only when `session.tier === "admin" && session.maintenance`.
   - Make it a `<section aria-label=...>` with one short sentence and a `next/link` to the page, `min-h-control`, wrapping allowed at 360px.
   - Use `border-b border-warning bg-warning-tint`, `text-text-primary` for the sentence and an underlined link with a visible focus style.
   - Do not use `role="alert"`: it is a persistent state, and the page's always-mounted `role="status"` announces the change.
9. **(Test plan)**
   - Notice: shown for an Admin with the flag; hidden without it, for other tiers and when signed out.
   - `flow` and `dev-flow` mapping, and `/api/me` with the switch on and off.
   - The org guard in the setter, ideally as a small pure function, since the gates are hard to test.
   - Forbidden view mounts no fetch, and a failed save keeps the stored state.
10. **(Screenshots)** Use `next dev` with the dev gate and have Playwright answer `/api/me` and `/api/org/maintenance`. Capture page, dialog and notice, in light and dark, at desktop and mobile widths, plus one map page with the notice.

### Risks
- A `/api/me` read started before the PUT (a "Refresh permissions" in flight) can overwrite the patched flag with the old value. This is narrow, and reopening the page fixes it under recommendation 7. I would accept it.
- On short mobile screens the check-in map loses about 44px while the notice is up, so keep the notice to one line where possible.
- Client-side navigation does not re-read `/api/me`, so other Admins see the change only on a full reload or "Refresh permissions" (matches A4).

### Open questions
- Recommendation 7 updates another Admin's notice slightly earlier than A4 states. I read it as compatible with AC3, so it needs no question to Ming unless the plan wants A4 taken strictly.
